// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — The model browser server refuses an export with no CSP manifest
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { cspManifestGap } from "./serve-neuron-model-runtime.mjs";

test("a missing CSP manifest names React error 412 and a present one does not", () => {
  const root = mkdtempSync(join(tmpdir(), "csp-gap-"));
  try {
    const missing = cspManifestGap(root);
    assert.match(missing ?? "", /412/);
    assert.match(missing ?? "", /postbuild/);
    writeFileSync(join(root, ".csp-manifest.json"), "{}\n");
    assert.equal(cspManifestGap(root), null);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
