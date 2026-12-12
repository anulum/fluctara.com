// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — CycloneDX SBOM of the app's runtime dependencies, read from the lockfile
//
// The SBOM lists every package the production dependencies of package.json pull in, as the
// lockfile resolved them: name, version, purl and the lockfile's integrity hash, with the
// dependency graph. A package reached only through optional dependencies (platform binaries,
// optional peers) is scoped `optional`. Development dependencies are not part of what ships.
// The document carries no timestamp or serial number, so the same manifest and lockfile always yield the
// same bytes and a drift check can compare them.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Committed SBOM location, relative to the repository root. */
export const SBOM_PATH = "config/runtime-sbom.cdx.json";

/** CycloneDX specification version of the document. */
export const SPEC_VERSION = "1.6";

/** Integrity algorithms the lockfile uses, by their CycloneDX names. */
const HASH_ALGORITHMS = new Map([
  ["sha1", "SHA-1"],
  ["sha256", "SHA-256"],
  ["sha384", "SHA-384"],
  ["sha512", "SHA-512"],
]);

/** Return the version without the peer-dependency suffix pnpm appends, e.g. `19.3.0(react@19.3.0)`. */
export function baseVersion(version) {
  const cut = version.indexOf("(");
  return cut === -1 ? version : version.slice(0, cut);
}

/** Return the package URL of an npm package; a scoped name's `@` is percent-encoded. */
export function packageUrl(name, version) {
  return `pkg:npm/${name.startsWith("@") ? `%40${name.slice(1)}` : name}@${version}`;
}

/** Turn a lockfile integrity string (`sha512-<base64>`) into a CycloneDX hash. */
export function integrityHash(integrity) {
  const dash = integrity.indexOf("-");
  const algorithm = HASH_ALGORITHMS.get(integrity.slice(0, dash));
  if (dash === -1 || !algorithm) throw new Error(`unsupported integrity: ${integrity.slice(0, 16)}`);
  return {
    /** CycloneDX algorithm name, e.g. `SHA-512`. */
    alg: algorithm,
    /** The digest in lowercase hexadecimal. */
    content: Buffer.from(integrity.slice(dash + 1), "base64").toString("hex"),
  };
}

/**
 * @typedef {object} ClosureEntry A package the runtime closure reached.
 * @property {string} name Package name.
 * @property {string} version Version without the peer-dependency suffix.
 * @property {boolean} required Whether a path of required (not optional) dependencies reaches it.
 * @property {Set<string>} dependsOn Package URLs of the packages it depends on.
 */

/**
 * Walk the lockfile from the root importer's production dependencies.
 *
 * @param {Record<string, any>} lock Parsed `pnpm-lock.yaml`.
 * @returns {Map<string, ClosureEntry>} Reached packages by snapshot key.
 */
export function runtimeClosure(lock) {
  const root = lock.importers?.["."]?.dependencies ?? {};
  const reached = new Map();
  const pending = Object.entries(root).map(([name, spec]) => [`${name}@${spec.version}`, name, spec.version, true]);
  while (pending.length) {
    const [key, name, version, required] = pending.pop();
    const known = reached.get(key);
    if (known && (known.required || !required)) continue;
    const snapshot = lock.snapshots?.[key];
    if (!snapshot) throw new Error(`lockfile has no snapshot for ${key}`);
    const entry = known ?? { name, version: baseVersion(version), required, dependsOn: new Set() };
    entry.required = entry.required || required;
    reached.set(key, entry);
    for (const [kind, optional] of [["dependencies", false], ["optionalDependencies", true]]) {
      for (const [child, childVersion] of Object.entries(snapshot[kind] ?? {})) {
        const childKey = `${child}@${childVersion}`;
        entry.dependsOn.add(packageUrl(child, baseVersion(childVersion)));
        pending.push([childKey, child, childVersion, required && !optional]);
      }
    }
  }
  return reached;
}

/** Build the CycloneDX document for `lock`, describing the application `pkg`. */
export function buildSbom(lock, pkg) {
  const byRef = new Map();
  for (const entry of runtimeClosure(lock).values()) {
    const ref = packageUrl(entry.name, entry.version);
    const known = byRef.get(ref);
    if (known) {
      known.required = known.required || entry.required;
      for (const dependency of entry.dependsOn) known.dependsOn.add(dependency);
      continue;
    }
    const resolution = lock.packages?.[`${entry.name}@${entry.version}`]?.resolution;
    if (!resolution?.integrity) throw new Error(`lockfile has no integrity for ${entry.name}@${entry.version}`);
    byRef.set(ref, { ...entry, dependsOn: new Set(entry.dependsOn), integrity: resolution.integrity });
  }
  const refs = [...byRef.keys()].sort();
  const application = packageUrl(pkg.name, pkg.version);
  const direct = Object.entries(lock.importers?.["."]?.dependencies ?? {}).map(([name, spec]) =>
    packageUrl(name, baseVersion(spec.version)),
  );
  /** @type {Array<[string, string[]]>} */
  const graph = [
    [application, [...new Set(direct)].sort()],
    ...refs.map((ref) => [ref, [...byRef.get(ref).dependsOn].sort()]),
  ];
  return {
    /** Always `CycloneDX`. */
    bomFormat: "CycloneDX",
    /** The CycloneDX specification version, {@link SPEC_VERSION}. */
    specVersion: SPEC_VERSION,
    /** Document version; the file is regenerated, never revised, so it stays 1. */
    version: 1,
    /** What the document describes and what produced it. */
    metadata: {
      /** The app itself. */
      component: {
        /** Always `application`. */
        type: "application",
        /** Package URL of the app, the root of the dependency graph. */
        "bom-ref": application,
        /** Stable product identifier for lifecycle and advisory records. */
        purl: application,
        /** Name from `package.json`. */
        name: pkg.name,
        /** Version from `package.json`. */
        version: pkg.version,
      },
      /** The generator. */
      tools: {
        /** This script, as the only tool. */
        components: [
          {
            /** Always `application`. */
            type: "application",
            /** Repository path of the generator. */
            name: "scripts/frontend-sbom.mjs",
          },
        ],
      },
    },
    /** One library per package URL, sorted by package URL. */
    components: refs.map((ref) => {
      const entry = byRef.get(ref);
      return {
        /** Always `library`. */
        type: "library",
        /** The package URL, which the dependency graph refers to. */
        "bom-ref": ref,
        /** Package name. */
        name: entry.name,
        /** Resolved version. */
        version: entry.version,
        /** `required`, or `optional` when only optional dependencies reach the package. */
        scope: entry.required ? "required" : "optional",
        /** Package URL. */
        purl: ref,
        /** The lockfile's integrity hash. */
        hashes: [integrityHash(entry.integrity)],
      };
    }),
    /** The app's direct dependencies, then each library's, all as sorted package URLs. */
    dependencies: graph.map(([ref, dependsOn]) => ({
      /** Package URL of the dependent. */
      ref,
      /** Package URLs it depends on. */
      dependsOn,
    })),
  };
}

/** Render the document as the committed bytes: two-space JSON with a final newline. */
export function renderSbom(document) {
  return `${JSON.stringify(document, null, 2)}\n`;
}

/**
 * Compare the committed SBOM with the lockfile (`--write` records it instead).
 *
 * @returns {number} Exit status: 0 when current or written, 1 when missing, stale or unreadable.
 */
export function main(argv = [], root = projectRoot, write = (line) => console.log(line)) {
  let text;
  let count;
  try {
    const lock = parse(readFileSync(join(root, "pnpm-lock.yaml"), "utf8"));
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    const document = buildSbom(lock, pkg);
    text = renderSbom(document);
    count = document.components.length;
  } catch (error) {
    write(`runtime SBOM could not be built: ${error.message}`);
    return 1;
  }
  const target = join(root, SBOM_PATH);
  if (argv.includes("--write")) {
    writeFileSync(target, text);
    write(`runtime SBOM written: ${count} components`);
    return 0;
  }
  let committed = "";
  try {
    committed = readFileSync(target, "utf8");
  } catch {
    write(`${SBOM_PATH} is missing; run pnpm runtime-sbom --write`);
    return 1;
  }
  if (committed !== text) {
    write(`${SBOM_PATH} is stale; run pnpm runtime-sbom --write and review the diff`);
    return 1;
  }
  write(`runtime SBOM current: ${count} components`);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
