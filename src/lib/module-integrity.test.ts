// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for runtime module integrity (real WebCrypto digests, real WebAssembly bytes)
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CLOSEDLOOP_WASM_ASSET_PATH,
  clearCachedClosedLoopWasmModule,
  loadClosedLoopWasmModule,
} from "./closedloop-worklet-engine";
import {
  DEV_IMMUTABLE_WORKLET_PREFIX,
  MODULE_INTEGRITY_PATH,
  MODULE_INTEGRITY_SCHEMA,
  ModuleIntegrityError,
  clearModuleIntegrityCache,
  expectedImmutableModulePath,
  loadModuleIntegrityManifest,
  parseModuleIntegrityManifest,
  sha256Hex,
  verifiedModuleBytes,
  verifyRuntimeModule,
  type IntegrityFetcher,
} from "./module-integrity";

const wasm = readFileSync(resolve(process.cwd(), "public/fluctara_worklet_wasm_bg.wasm"));
const worklet = readFileSync(resolve(process.cwd(), "public/tonal-worklet.js"));
const wasmUrl = expectedImmutableModulePath(CLOSEDLOOP_WASM_ASSET_PATH, digest(wasm));

function buffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function digest(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function manifestFor(modules: Record<string, Uint8Array>, overrides: Record<string, unknown> = {}) {
  const digests = Object.fromEntries(Object.entries(modules).map(([path, bytes]) => [path, digest(bytes)]));
  const immutable = Object.fromEntries(
    Object.entries(digests).map(([path, hex]) => [path, expectedImmutableModulePath(path, hex)]),
  );
  return {
    schema: MODULE_INTEGRITY_SCHEMA,
    build: "0123456789abcdef",
    modules: digests,
    immutable,
    ...overrides,
  };
}

/** A fetcher serving `manifest` at the manifest URL and `files` by path; everything else is a 404. */
function serving(manifest: unknown, files: Record<string, Uint8Array>): IntegrityFetcher & { calls: string[] } {
  const calls: string[] = [];
  const fetcher = async (url: string) => {
    calls.push(url);
    if (url === MODULE_INTEGRITY_PATH) {
      const body = new TextEncoder().encode(JSON.stringify(manifest));
      return { ok: true, status: 200, arrayBuffer: async () => buffer(body) };
    }
    const file = files[url];
    if (!file) return { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) };
    return { ok: true, status: 200, arrayBuffer: async () => buffer(file) };
  };
  return Object.assign(fetcher, { calls });
}

afterEach(() => {
  clearModuleIntegrityCache();
  clearCachedClosedLoopWasmModule();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("WebAssembly is compiled only from verified bytes", () => {
  it("compiles an unmodified build's module", async () => {
    const fetcher = serving(manifestFor({ [CLOSEDLOOP_WASM_ASSET_PATH]: wasm }), {
      [wasmUrl]: wasm,
    });
    await expect(loadClosedLoopWasmModule(fetcher)).resolves.toBeInstanceOf(WebAssembly.Module);
    expect(fetcher.calls).toEqual([MODULE_INTEGRITY_PATH, wasmUrl]);
  });

  it("refuses a byte-flipped module before compiling it", async () => {
    const flipped = Uint8Array.from(wasm);
    flipped[flipped.length >> 1] ^= 0x01;
    const compile = vi.spyOn(WebAssembly, "compile");
    const fetcher = serving(manifestFor({ [CLOSEDLOOP_WASM_ASSET_PATH]: wasm }), {
      [wasmUrl]: flipped,
    });
    const refusal = loadClosedLoopWasmModule(fetcher);
    await expect(refusal).rejects.toBeInstanceOf(ModuleIntegrityError);
    await expect(refusal).rejects.toMatchObject({ failure: "mismatch", modulePath: CLOSEDLOOP_WASM_ASSET_PATH });
    expect(compile).not.toHaveBeenCalled();
  });

  it("refuses a stale manifest: another build's digest, or an older schema", async () => {
    const previousBuild = Uint8Array.from(wasm.subarray(0, wasm.length - 1));
    const priorManifest = manifestFor({ [CLOSEDLOOP_WASM_ASSET_PATH]: previousBuild });
    const stale = serving(priorManifest, { [priorManifest.immutable[CLOSEDLOOP_WASM_ASSET_PATH]]: wasm });
    await expect(loadClosedLoopWasmModule(stale)).rejects.toMatchObject({ failure: "mismatch" });
    const oldSchema = serving(
      manifestFor({ [CLOSEDLOOP_WASM_ASSET_PATH]: wasm }, { schema: "fluctara.module-integrity.v1" }),
      { [wasmUrl]: wasm },
    );
    await expect(loadClosedLoopWasmModule(oldSchema)).rejects.toMatchObject({ failure: "manifest" });
  });
});

describe("module integrity checks", () => {
  it("returns the verified bytes and the immutable content-hashed URL for a listed worklet", async () => {
    const manifest = manifestFor({ "/tonal-worklet.js": worklet });
    const immutableUrl = manifest.immutable["/tonal-worklet.js"];
    const fetcher = serving(manifest, { [immutableUrl]: worklet });
    const bytes = await verifiedModuleBytes("/tonal-worklet.js", fetcher);
    expect(new Uint8Array(bytes)).toEqual(new Uint8Array(worklet));
    await expect(verifyRuntimeModule("/tonal-worklet.js", fetcher)).resolves.toBe(immutableUrl);
    expect(fetcher.calls).toContain(immutableUrl);
    expect(fetcher.calls).not.toContain("/tonal-worklet.js");
  });

  it("refuses an unlisted module, an unreadable module and an altered worklet", async () => {
    const manifest = manifestFor({ "/tonal-worklet.js": worklet });
    const immutableUrl = manifest.immutable["/tonal-worklet.js"];
    const files = { [immutableUrl]: worklet };
    await expect(verifiedModuleBytes("/noise-worklet.js", serving(manifest, files))).rejects.toMatchObject({
      failure: "unlisted",
    });
    await expect(verifyRuntimeModule("/noise-worklet.js", serving(manifest, files))).rejects.toMatchObject({
      failure: "unlisted",
    });
    await expect(
      verifiedModuleBytes("/tonal-worklet.js", serving(manifest, {})),
    ).rejects.toMatchObject({ failure: "unavailable" });
    const throwing: IntegrityFetcher = async (url) => {
      if (url === MODULE_INTEGRITY_PATH) return serving(manifest, files)(url);
      throw new TypeError("network down");
    };
    await expect(verifiedModuleBytes("/tonal-worklet.js", throwing)).rejects.toMatchObject({
      failure: "unavailable",
    });
    const altered = new TextEncoder().encode(`${worklet.toString("utf8")}\n// injected`);
    await expect(
      verifyRuntimeModule("/tonal-worklet.js", serving(manifest, { [immutableUrl]: altered })),
    ).rejects.toMatchObject({ failure: "mismatch" });
  });

  it("refuses when the manifest is missing, unreadable or not JSON", async () => {
    const missing: IntegrityFetcher = async () => ({ ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) });
    await expect(verifiedModuleBytes("/tonal-worklet.js", missing)).rejects.toMatchObject({ failure: "manifest" });
    const garbage: IntegrityFetcher = async () => ({
      ok: true,
      status: 200,
      arrayBuffer: async () => buffer(new TextEncoder().encode("<html>")),
    });
    await expect(verifiedModuleBytes("/tonal-worklet.js", garbage)).rejects.toMatchObject({ failure: "manifest" });
    const offline: IntegrityFetcher = async () => {
      throw new TypeError("offline");
    };
    await expect(verifiedModuleBytes("/tonal-worklet.js", offline)).rejects.toMatchObject({ failure: "manifest" });
  });

  it("tells the listener what happened without technical detail", async () => {
    const error = new ModuleIntegrityError("/vagal-worklet.js", "mismatch");
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("ModuleIntegrityError");
    expect(error.message).toBe(
      "This audio module did not pass its integrity check, so it was not started. " +
        "Reload the page; if this continues, the site is being updated.",
    );
    expect(error.modulePath).toBe("/vagal-worklet.js");
  });

  it("hashes with WebCrypto exactly as the build does", async () => {
    expect(await sha256Hex(buffer(worklet))).toBe(digest(worklet));
  });
});

describe("manifest parsing", () => {
  const valid = manifestFor({ "/tonal-worklet.js": worklet });

  it("accepts a v2 manifest and freezes its module map", () => {
    const parsed = parseModuleIntegrityManifest(valid);
    expect(parsed).toEqual(valid);
    expect(Object.isFrozen(parsed?.modules)).toBe(true);
  });

  it("accepts the hashed development path only in development", () => {
    const manifest = manifestFor({ [CLOSEDLOOP_WASM_ASSET_PATH]: wasm }, {
      immutable: {
        [CLOSEDLOOP_WASM_ASSET_PATH]: expectedImmutableModulePath(
          CLOSEDLOOP_WASM_ASSET_PATH, digest(wasm), DEV_IMMUTABLE_WORKLET_PREFIX,
        ),
      },
    });
    vi.stubEnv("NODE_ENV", "development");
    expect(parseModuleIntegrityManifest(manifest)).toEqual(manifest);
    vi.stubEnv("NODE_ENV", "production");
    expect(parseModuleIntegrityManifest(manifest)).toBeNull();
  });

  it.each([
    ["null", null],
    ["a string", "manifest"],
    ["another schema", { ...valid, schema: "other" }],
    ["a build that is not 16 hex digits", { ...valid, build: "XYZ" }],
    ["a missing build", { ...valid, build: undefined }],
    ["modules as an array", { ...valid, modules: [] }],
    ["modules missing", { ...valid, modules: null }],
    ["no modules", { ...valid, modules: {} }],
    ["a relative module path", { ...valid, modules: { "tonal-worklet.js": digest(worklet) } }],
    ["a short digest", { ...valid, modules: { "/tonal-worklet.js": "abc" } }],
    ["an upper-case digest", { ...valid, modules: { "/tonal-worklet.js": digest(worklet).toUpperCase() } }],
    ["a non-string digest", { ...valid, modules: { "/tonal-worklet.js": 7 } }],
    ["a non-runtime extension", manifestFor({ "/tonal-worklet.txt": worklet })],
    ["WASM without an immutable URL", manifestFor({ [CLOSEDLOOP_WASM_ASSET_PATH]: wasm }, { immutable: {} })],
    ["missing immutable map", { ...valid, immutable: null }],
    ["array immutable map", { ...valid, immutable: [] }],
    ["mismatched immutable worklet hash", { ...valid, immutable: { "/tonal-worklet.js": "/_next/static/worklets/tonal-worklet.0000000000000000.js" } }],
    ["extra immutable worklet entry", { ...valid, immutable: { ...valid.immutable, "/noise-worklet.js": "/_next/static/worklets/noise-worklet.0123456789abcdef.js" } }],
  ])("refuses %s", (_label, value) => {
    expect(parseModuleIntegrityManifest(value)).toBeNull();
  });
});

describe("the page-load manifest cache", () => {
  it("fetches the manifest once, and again after a failure or a reset", async () => {
    const manifest = manifestFor({ "/tonal-worklet.js": worklet });
    const immutableUrl = manifest.immutable["/tonal-worklet.js"];
    const fetcher = serving(manifest, { [immutableUrl]: worklet });
    const fetchMock = vi.fn(fetcher);
    vi.stubGlobal("fetch", fetchMock);
    await verifyRuntimeModule("/tonal-worklet.js");
    await verifyRuntimeModule("/tonal-worklet.js");
    expect(fetchMock.mock.calls.filter(([url]) => url === MODULE_INTEGRITY_PATH)).toHaveLength(1);

    clearModuleIntegrityCache();
    fetchMock.mockImplementationOnce(async () => ({
      ok: false,
      status: 503,
      arrayBuffer: async () => new ArrayBuffer(0),
    }));
    await expect(loadModuleIntegrityManifest("/tonal-worklet.js")).rejects.toMatchObject({ failure: "manifest" });
    await expect(loadModuleIntegrityManifest("/tonal-worklet.js")).resolves.toEqual(manifest);
    expect(fetchMock.mock.calls.filter(([url]) => url === MODULE_INTEGRITY_PATH)).toHaveLength(3);
  });
});
