// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Runtime module integrity: SHA-256 digests and immutable module URL binding
//
// The build writes `/runtime-module-integrity.json` and content-hashed runtime modules under
// `/_next/static/worklets/` after the worklets are compacted. The manifest path stays outside
// the service worker precache. Before WebAssembly compiles, its fetched bytes are hashed and compiled
// directly in memory. Before an AudioWorklet registers, its immutable content-hashed URL is
// fetched, SHA-256 verified against the manifest, and returned to `audioWorklet.addModule(...)`,
// eliminating unhashed-URL rollout drift under strict `script-src 'self'` CSP without relaxing CSP
// to allow `blob:` URLs.

/** URL of the build's runtime-module digest manifest. */
export const MODULE_INTEGRITY_PATH = "/runtime-module-integrity.json" as const;

/** Manifest schema this app understands; any other schema is refused as stale or foreign. */
export const MODULE_INTEGRITY_SCHEMA = "fluctara.module-integrity.v2" as const;

/** Public directory prefix for immutable content-hashed worklet assets in production exports. */
export const IMMUTABLE_WORKLET_PREFIX = "/_next/static/worklets/" as const;

/** Development-only public prefix used by `next dev` to avoid the reserved `public/_next` folder. */
export const DEV_IMMUTABLE_WORKLET_PREFIX = "/worklets-dev/" as const;

/** Why a runtime module was refused. */
export type ModuleIntegrityFailure = "manifest" | "unavailable" | "unlisted" | "mismatch";

/** A runtime module failed its integrity check; the message is safe to show to a listener. */
export class ModuleIntegrityError extends Error {
  /** The module that was refused, for example `/tonal-worklet.js`. */
  readonly modulePath: string;
  /** Why it was refused. */
  readonly failure: ModuleIntegrityFailure;

  constructor(modulePath: string, failure: ModuleIntegrityFailure) {
    super(
      "This audio module did not pass its integrity check, so it was not started. " +
        "Reload the page; if this continues, the site is being updated.",
    );
    this.name = "ModuleIntegrityError";
    this.modulePath = modulePath;
    this.failure = failure;
  }
}

/** Minimal response shape the integrity checks read. */
export interface IntegrityFetchResponse {
  /** True when the HTTP status indicates success. */
  ok: boolean;
  /** Numeric HTTP status code. */
  status: number;
  /** Resolve the raw response bytes. */
  arrayBuffer(): Promise<ArrayBuffer>;
}

/** Fetch implementation used for the manifest and the modules (injectable for tests). */
export type IntegrityFetcher = (url: string) => Promise<IntegrityFetchResponse>;

/** The parsed manifest: build identifier, per-module SHA-256 digests, and immutable module URLs. */
export interface ModuleIntegrityManifest {
  /** Manifest schema identifier. */
  schema: typeof MODULE_INTEGRITY_SCHEMA;
  /** Build identifier: 16 hex digits derived from the module digests. */
  build: string;
  /** Lower-case SHA-256 hex digest per logical module URL. */
  modules: Readonly<Record<string, string>>;
  /** Content-hashed immutable URL under `/_next/static/worklets/` per logical runtime module. */
  immutable: Readonly<Record<string, string>>;
}

const HEX64 = /^[0-9a-f]{64}$/;
const HEX16 = /^[0-9a-f]{16}$/;

let manifestPromise: Promise<ModuleIntegrityManifest> | null = null;

/** Forget the cached manifest (tests start each case afresh). */
export function clearModuleIntegrityCache(): void {
  manifestPromise = null;
}

function defaultFetcher(url: string): Promise<IntegrityFetchResponse> {
  return fetch(url);
}

/** Derive the required immutable content-hashed URL for a runtime module path and digest. */
export function expectedImmutableModulePath(
  modulePath: string,
  digestHex: string,
  prefix: string = IMMUTABLE_WORKLET_PREFIX,
): string {
  const extension = modulePath.lastIndexOf(".");
  const stem = modulePath.slice(1, extension);
  return `${prefix}${stem}.${digestHex.slice(0, 16)}${modulePath.slice(extension)}`;
}

/** Lower-case hex SHA-256 of `bytes`, computed with WebCrypto. */
export async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, (value) => value.toString(16).padStart(2, "0")).join("");
}

/** Validate a decoded manifest, returning it typed or null when it is not a valid v1 manifest. */
export function parseModuleIntegrityManifest(value: unknown): ModuleIntegrityManifest | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  if (record.schema !== MODULE_INTEGRITY_SCHEMA) return null;
  if (typeof record.build !== "string" || !HEX16.test(record.build)) return null;
  const modules = record.modules;
  if (typeof modules !== "object" || modules === null || Array.isArray(modules)) return null;
  const entries = Object.entries(modules as Record<string, unknown>);
  if (entries.length === 0) return null;

  const rawImmutable = record.immutable;
  if (typeof rawImmutable !== "object" || rawImmutable === null || Array.isArray(rawImmutable)) {
    return null;
  }
  const immutableRecord = rawImmutable as Record<string, unknown>;
  const immutableOut: Record<string, string> = {};

  for (const [path, digest] of entries) {
    if (!path.startsWith("/") || typeof digest !== "string" || !HEX64.test(digest)) return null;
    if (!path.endsWith(".js") && !path.endsWith(".wasm")) return null;
    const bound = immutableRecord[path];
    const prodExpected = expectedImmutableModulePath(path, digest);
    const devAllowed =
      process.env.NODE_ENV !== "production" &&
      bound === expectedImmutableModulePath(path, digest, DEV_IMMUTABLE_WORKLET_PREFIX);
    if (bound !== prodExpected && !devAllowed) return null;
    immutableOut[path] = bound;
  }
  if (Object.keys(immutableRecord).length !== Object.keys(immutableOut).length) return null;

  return {
    schema: MODULE_INTEGRITY_SCHEMA,
    build: record.build,
    modules: Object.freeze(Object.fromEntries(entries as Array<[string, string]>)),
    immutable: Object.freeze(immutableOut),
  };
}

async function fetchManifest(
  fetcher: IntegrityFetcher,
  modulePath: string,
): Promise<ModuleIntegrityManifest> {
  let decoded: unknown;
  try {
    const response = await fetcher(MODULE_INTEGRITY_PATH);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    decoded = JSON.parse(new TextDecoder().decode(await response.arrayBuffer()));
  } catch {
    throw new ModuleIntegrityError(modulePath, "manifest");
  }
  const manifest = parseModuleIntegrityManifest(decoded);
  if (!manifest) throw new ModuleIntegrityError(modulePath, "manifest");
  return manifest;
}

/**
 * The build's manifest, fetched once per page load (or once per call when `fetcher` is injected).
 * A missing, unreadable or foreign manifest refuses `modulePath`.
 */
export function loadModuleIntegrityManifest(
  modulePath: string,
  fetcher?: IntegrityFetcher,
): Promise<ModuleIntegrityManifest> {
  if (fetcher) return fetchManifest(fetcher, modulePath);
  if (!manifestPromise) {
    manifestPromise = fetchManifest(defaultFetcher, modulePath).catch((error: unknown) => {
      manifestPromise = null;
      throw error;
    });
  }
  return manifestPromise;
}

async function fetchAndVerifyBytes(
  logicalPath: string,
  fetchUrl: string,
  expectedDigest: string,
  fetcher?: IntegrityFetcher,
): Promise<ArrayBuffer> {
  let bytes: ArrayBuffer;
  try {
    const response = await (fetcher ?? defaultFetcher)(fetchUrl);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    bytes = await response.arrayBuffer();
  } catch {
    throw new ModuleIntegrityError(logicalPath, "unavailable");
  }
  if ((await sha256Hex(bytes)) !== expectedDigest) {
    throw new ModuleIntegrityError(logicalPath, "mismatch");
  }
  return bytes;
}

/**
 * Fetch `modulePath` through its immutable content-hashed URL and return its
 * bytes only when their SHA-256 equals the manifest's entry.
 *
 * @throws ModuleIntegrityError when the manifest or the module cannot be read, the module is not
 * listed, or its digest differs (a tampered, stale or partly deployed module).
 */
export async function verifiedModuleBytes(
  modulePath: string,
  fetcher?: IntegrityFetcher,
): Promise<ArrayBuffer> {
  const manifest = await loadModuleIntegrityManifest(modulePath, fetcher);
  const expected = manifest.modules[modulePath];
  const fetchUrl = manifest.immutable[modulePath];
  if (!expected || !fetchUrl) throw new ModuleIntegrityError(modulePath, "unlisted");
  return fetchAndVerifyBytes(modulePath, fetchUrl, expected, fetcher);
}

/**
 * Verify an AudioWorklet module via its immutable content-hashed URL and return that immutable URL
 * for `audioWorklet.addModule(...)`, preventing rollout drift between verification and registration.
 */
export async function verifyRuntimeModule(
  modulePath: string,
  fetcher?: IntegrityFetcher,
): Promise<string> {
  const manifest = await loadModuleIntegrityManifest(modulePath, fetcher);
  const expected = manifest.modules[modulePath];
  const immutableUrl = manifest.immutable[modulePath];
  if (!expected || !immutableUrl) throw new ModuleIntegrityError(modulePath, "unlisted");
  await fetchAndVerifyBytes(modulePath, immutableUrl, expected, fetcher);
  return immutableUrl;
}
