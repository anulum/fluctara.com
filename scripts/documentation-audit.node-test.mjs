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
import { join, resolve } from "node:path";
import { auditDocumentation } from "./documentation-audit.mjs";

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
