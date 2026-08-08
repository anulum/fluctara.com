// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Negative controls proving the web baseline fails closed.

import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { assessBuild, loadConfig, validateSecurityPolicy } from "./web-baseline-gate.mjs";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

test("a partial deploy with a missing hashed asset fails closed", () => {
  const temporary = mkdtempSync(join(tmpdir(), "fluctara-web-gate-"));
  const candidate = join(temporary, "out");
  try {
    cpSync(join(projectRoot, "out"), candidate, { recursive: true });
    assessBuild(candidate);
    const html = readFileSync(join(candidate, "index.html"), "utf8");
    const asset = html.match(/<script\b[^>]*\bsrc=["']([^"']+\.js)["']/i)?.[1];
    assert.ok(asset, "fixture must reference a JavaScript asset");
    unlinkSync(join(candidate, asset.replace(/^\//, "")));
    assert.throws(() => assessBuild(candidate), /HTML references missing asset/);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
});

test("a CSP regression that permits eval fails policy validation", () => {
  const config = structuredClone(loadConfig());
  config.securityHeaders["Content-Security-Policy"] += " 'unsafe-eval'";
  assert.deepEqual(validateSecurityPolicy(config), ["CSP must not permit unsafe-eval"]);
});
