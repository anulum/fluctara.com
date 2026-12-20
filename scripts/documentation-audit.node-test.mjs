// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Native documentation ratchet calibration

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, copyFileSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { auditDocumentation } from "./documentation-audit.mjs";
import { VERIFIED_MODULES, cleanDevModuleIntegrity, writeModuleIntegrity } from "./write-module-integrity.mjs";

/** Calibrate native measurement using the real band-classification module. */
test("native documentation debt cannot grow, including after reaching zero", async () => {
  const root = mkdtempSync(join(tmpdir(), "fluctara-doc-ratchet-"));
  try {
    mkdirSync(join(root, "src"));
    mkdirSync(join(root, "config"));
    for (const name of ["typedoc.json", "tsconfig.json", "tsconfig.docs.json", "package.json"]) {
      copyFileSync(resolve(name), join(root, name));
    }
    const options = JSON.parse(readFileSync(join(root, "typedoc.json"), "utf8"));
    options.entryPoints = ["src"];
    writeFileSync(join(root, "typedoc.json"), JSON.stringify(options));
    const path = join(root, "src/bands.ts");
    const original = readFileSync(resolve("src/lib/bands.ts"), "utf8");
    writeFileSync(path, original);
    const baseline = await auditDocumentation(root, true);
    assert.equal(baseline.undocumented, 1);
    const ceiling = join(root, "config/documentation-ceiling.json");
    const before = readFileSync(ceiling, "utf8");
    writeFileSync(path, original.replace(/\/\*\*[\s\S]*?\*\//, ""));
    await assert.rejects(auditDocumentation(root), /exceed ceiling 1/);
    await assert.rejects(auditDocumentation(root, true), /exceed ceiling 1/);
    assert.equal(readFileSync(ceiling, "utf8"), before);

    writeFileSync(path, original.replace("export type BandName", "/** EEG band labels used by the classifier. */\nexport type BandName"));
    assert.equal((await auditDocumentation(root, true)).undocumented, 0);
    writeFileSync(path, original);
    await assert.rejects(auditDocumentation(root), /exceed ceiling 0/);
    options.validation.notDocumented = false;
    writeFileSync(join(root, "typedoc.json"), JSON.stringify(options));
    await assert.rejects(auditDocumentation(root), /validation must remain enabled/);
    options.validation.notDocumented = true;
    options.exclude.push("**/bands.ts");
    writeFileSync(join(root, "typedoc.json"), JSON.stringify(options));
    await assert.rejects(auditDocumentation(root), /did not measure/);

  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

/** Development copies must leave source counts, ceilings and provenance unchanged. */
test("the development worklet build cannot change the source audit", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "fluctara-doc-worklets-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const assets = join(root, "public");
  mkdirSync(assets);
  mkdirSync(join(root, "config"));
  for (const name of ["typedoc.json", "tsconfig.json", "tsconfig.docs.json", "package.json"]) {
    copyFileSync(resolve(name), join(root, name));
  }
  const options = JSON.parse(readFileSync(join(root, "typedoc.json"), "utf8"));
  options.entryPoints = ["public"];
  writeFileSync(join(root, "typedoc.json"), JSON.stringify(options));
  for (const name of VERIFIED_MODULES) copyFileSync(resolve("public", name), join(assets, name));

  const manifest = writeModuleIntegrity(assets, { dev: true });
  const generated = join(assets, manifest.immutable["/closedloop-worklet.js"]);
  assert.equal(readFileSync(generated, "utf8"), readFileSync(join(assets, "closedloop-worklet.js"), "utf8"));
  const source = join(assets, "new-worklet.js");
  writeFileSync(source, "/** Linear gain. */\nexport const gain = 1;\n");
  const baseline = await auditDocumentation(root, true);
  assert.ok(Object.hasOwn(baseline.counts, "public/closedloop-worklet.js"));
  const ceiling = join(root, "config/documentation-ceiling.json");
  const before = readFileSync(ceiling, "utf8");
  assert.equal(baseline.counts["public/new-worklet.js"], 0);
  assert.ok(!Object.keys(baseline.counts).some((name) => name.startsWith("public/worklets-dev/")));
  // Exercise root normalisation while the absolute development-directory exclusion matters.
  const relativeRoot = relative(process.cwd(), root);
  assert.deepEqual(await auditDocumentation(relativeRoot, true), baseline);
  assert.equal(readFileSync(ceiling, "utf8"), before);
  cleanDevModuleIntegrity(assets);
  assert.deepEqual(await auditDocumentation(relativeRoot, true), baseline);
  assert.equal(readFileSync(ceiling, "utf8"), before);

  writeFileSync(source, "export const gain = 1;\n");
  await assert.rejects(auditDocumentation(root, true), /new-worklet\.js: 1 undocumented items exceed ceiling 0/);
  assert.equal(readFileSync(ceiling, "utf8"), before);
});
