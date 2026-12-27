// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the runtime SBOM generator and its drift check
//
// The committed SBOM must equal what the lockfile yields; the small lockfiles below pin the
// rules: peer suffixes, scoped package URLs, optional scope, merged peer variants and the
// refusals for a lockfile the generator cannot describe honestly.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { stringify } from "yaml";
import {
  SBOM_PATH,
  SPEC_VERSION,
  baseVersion,
  buildSbom,
  integrityHash,
  main,
  packageUrl,
  renderSbom,
  runtimeClosure,
} from "./frontend-sbom.mjs";

const repository = fileURLToPath(new URL("..", import.meta.url));
const SHA512 = `sha512-${Buffer.alloc(64, 1).toString("base64")}`;
const pkg = { name: "fluctara-app", version: "1.0.0" };

function lockOf(packages, snapshots, dependencies) {
  return { importers: { ".": { dependencies } }, packages, snapshots };
}

test("the committed runtime SBOM matches the lockfile", () => {
  const lines = [];
  assert.equal(main([], repository, (line) => lines.push(line)), 0, lines.join("\n"));
  const document = JSON.parse(readFileSync(join(repository, SBOM_PATH), "utf8"));
  assert.equal(document.specVersion, SPEC_VERSION);
  const manifest = JSON.parse(readFileSync(join(repository, "package.json"), "utf8"));
  const root = document.metadata.component;
  assert.equal(root.purl, `pkg:npm/${manifest.name}@${manifest.version}`);
  assert.equal(root["bom-ref"], root.purl);
  const products = new Set([root.purl]);
  for (const component of document.components) {
    const expected = `pkg:npm/${component.name.replace(/^@/, "%40")}@${component.version}`;
    assert.equal(component.purl, expected);
    assert.equal(component["bom-ref"], expected);
    products.add(expected);
  }
  assert.equal(products.size, document.components.length + 1);
  assert.deepEqual(new Set(document.dependencies.map(({ ref }) => ref)), products);
  for (const { dependsOn } of document.dependencies) {
    for (const dependency of dependsOn) assert.ok(products.has(dependency), dependency);
  }
  const names = document.components.map((component) => component.name);
  for (const shipped of ["next", "react", "react-dom", "geist"]) assert.ok(names.includes(shipped), shipped);
  assert.ok(!names.includes("vitest"), "development dependencies are not part of the runtime SBOM");
});

test("versions lose their peer suffix and scoped names are percent-encoded", () => {
  assert.equal(baseVersion("19.3.0(react@19.3.0)"), "19.3.0");
  assert.equal(baseVersion("1.2.3"), "1.2.3");
  assert.equal(packageUrl("@next/env", "16.4.5"), "pkg:npm/%40next/env@16.4.5");
  assert.equal(packageUrl("react", "19.3.0"), "pkg:npm/react@19.3.0");
});

test("integrity strings become CycloneDX hashes and unknown ones are refused", () => {
  assert.deepEqual(integrityHash(SHA512), { alg: "SHA-512", content: "01".repeat(64) });
  assert.deepEqual(integrityHash("sha1-AAAA"), { alg: "SHA-1", content: "000000" });
  assert.throws(() => integrityHash("md5-AAAA"), /unsupported integrity/);
  assert.throws(() => integrityHash("nodash"), /unsupported integrity/);
});

test("the closure follows production dependencies and scopes optional-only packages", () => {
  const lock = lockOf(
    {},
    {
      "app-lib@1.0.0(peer@2.0.0)": { dependencies: { shared: "1.0.0" }, optionalDependencies: { native: "3.0.0" } },
      "other@1.0.0": { optionalDependencies: { shared: "1.0.0" }, dependencies: { "app-lib": "1.0.0(peer@2.0.0)" } },
      "shared@1.0.0": { dependencies: { other: "1.0.0" } },
      "native@3.0.0": {},
    },
    { "app-lib": { version: "1.0.0(peer@2.0.0)" } },
  );
  const reached = runtimeClosure(lock);
  assert.equal(reached.get("app-lib@1.0.0(peer@2.0.0)").version, "1.0.0");
  assert.equal(reached.get("native@3.0.0").required, false);
  assert.equal(reached.get("shared@1.0.0").required, true);
  assert.equal(reached.get("other@1.0.0").required, true);
  assert.deepEqual([...reached.get("app-lib@1.0.0(peer@2.0.0)").dependsOn].sort(), [
    "pkg:npm/native@3.0.0",
    "pkg:npm/shared@1.0.0",
  ]);
  assert.equal(runtimeClosure({}).size, 0);
  assert.throws(() => runtimeClosure(lockOf({}, {}, { ghost: { version: "1.0.0" } })), /no snapshot for ghost@1.0.0/);
});

test("an optional path found first is promoted when a required path reaches the package", () => {
  const lock = lockOf(
    {},
    {
      "a@1.0.0": { optionalDependencies: { c: "1.0.0" } },
      "b@1.0.0": { dependencies: { c: "1.0.0" } },
      "c@1.0.0": { dependencies: { d: "1.0.0" } },
      "d@1.0.0": {},
    },
    { b: { version: "1.0.0" }, a: { version: "1.0.0" } },
  );
  const reached = runtimeClosure(lock);
  assert.equal(reached.get("c@1.0.0").required, true);
  assert.equal(reached.get("d@1.0.0").required, true);
});

test("the document merges peer variants, lists the graph and refuses a package without integrity", () => {
  const packages = {
    "react@19.3.0": { resolution: { integrity: SHA512 } },
    "styled@5.0.0": { resolution: { integrity: SHA512 } },
    "@scope/util@2.0.0": { resolution: { integrity: SHA512 } },
  };
  const snapshots = {
    "react@19.3.0": {},
    "styled@5.0.0(react@19.3.0)": { dependencies: { react: "19.3.0" } },
    "styled@5.0.0(other@1.0.0)": { optionalDependencies: { "@scope/util": "2.0.0" } },
    "@scope/util@2.0.0": {},
  };
  const lock = lockOf(packages, snapshots, {
    react: { version: "19.3.0" },
    styled: { version: "5.0.0(react@19.3.0)" },
  });
  lock.snapshots["react@19.3.0"] = { optionalDependencies: { styled: "5.0.0(other@1.0.0)" } };
  const document = buildSbom(lock, pkg);
  assert.equal(document.metadata.component["bom-ref"], "pkg:npm/fluctara-app@1.0.0");
  assert.deepEqual(
    document.components.map((component) => [component.name, component.scope]),
    [
      ["@scope/util", "optional"],
      ["react", "required"],
      ["styled", "required"],
    ],
  );
  const styled = document.dependencies.find((dependency) => dependency.ref === "pkg:npm/styled@5.0.0");
  assert.deepEqual(styled.dependsOn, ["pkg:npm/%40scope/util@2.0.0", "pkg:npm/react@19.3.0"]);
  assert.deepEqual(document.dependencies[0].dependsOn, ["pkg:npm/react@19.3.0", "pkg:npm/styled@5.0.0"]);
  assert.equal(renderSbom(document), `${JSON.stringify(document, null, 2)}\n`);
  assert.deepEqual(buildSbom({}, pkg).components, []);
  delete packages["@scope/util@2.0.0"];
  assert.throws(() => buildSbom(lock, pkg), /no integrity for @scope\/util@2.0.0/);
});

test("a package met first through an optional peer variant is still required when a required variant exists", () => {
  const lock = lockOf(
    {
      "a@1.0.0": { resolution: { integrity: SHA512 } },
      "styled@5.0.0": { resolution: { integrity: SHA512 } },
    },
    {
      "a@1.0.0": { optionalDependencies: { styled: "5.0.0(other@1.0.0)" } },
      "styled@5.0.0(other@1.0.0)": {},
      "styled@5.0.0(react@19.3.0)": {},
    },
    { styled: { version: "5.0.0(react@19.3.0)" }, a: { version: "1.0.0" } },
  );
  const keys = [...runtimeClosure(lock).keys()];
  assert.ok(keys.indexOf("styled@5.0.0(other@1.0.0)") < keys.indexOf("styled@5.0.0(react@19.3.0)"));
  const styled = buildSbom(lock, pkg).components.find((component) => component.name === "styled");
  assert.equal(styled.scope, "required");
});

test("the drift check writes, accepts, and refuses a missing, stale or unreadable SBOM", () => {
  const root = mkdtempSync(join(tmpdir(), "frontend-sbom-"));
  try {
    mkdirSync(join(root, "config"));
    const lock = lockOf(
      { "react@19.3.0": { resolution: { integrity: SHA512 } } },
      { "react@19.3.0": {} },
      { react: { specifier: "19.3.0", version: "19.3.0" } },
    );
    writeFileSync(join(root, "pnpm-lock.yaml"), stringify(lock));
    writeFileSync(join(root, "package.json"), JSON.stringify(pkg));
    const lines = [];
    const run = (...argv) => main(argv, root, (line) => lines.push(line));
    assert.equal(run(), 1);
    assert.match(lines.at(-1), /is missing; run pnpm runtime-sbom --write/);
    assert.equal(run("--write"), 0);
    assert.equal(lines.at(-1), "runtime SBOM written: 1 components");
    assert.equal(run(), 0);
    assert.equal(lines.at(-1), "runtime SBOM current: 1 components");
    assert.equal(main([], root), 0);
    writeFileSync(join(root, SBOM_PATH), "{}\n");
    assert.equal(run(), 1);
    assert.match(lines.at(-1), /is stale; run pnpm runtime-sbom --write/);
    writeFileSync(
      join(root, "pnpm-lock.yaml"),
      stringify(lockOf({}, { "react@19.3.0": {} }, { react: { version: "19.3.0" } })),
    );
    assert.equal(run(), 1);
    assert.equal(lines.at(-1), "runtime SBOM could not be built: lockfile has no integrity for react@19.3.0");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the CLI entry point verifies the committed runtime SBOM and stays silent on import", () => {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const script = join(root, "scripts/frontend-sbom.mjs");
  const run = spawnSync(process.execPath, [script], { cwd: root, encoding: "utf8", timeout: 600_000 });
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /runtime SBOM current:/);

  const imported = spawnSync(process.execPath, ["--input-type=module", "-e", `await import(${JSON.stringify(script)});`], {
    cwd: root,
    encoding: "utf8",
    timeout: 600_000,
  });
  assert.equal(imported.status, 0, imported.stderr);
  assert.equal(imported.stdout, "");
});
