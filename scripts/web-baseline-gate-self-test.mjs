// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Negative controls proving the web baseline fails closed.

import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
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

test("a CSP regression that permits script-src unsafe-inline fails policy validation", () => {
  const config = structuredClone(loadConfig());
  config.securityHeaders["Content-Security-Policy"] = config.securityHeaders[
    "Content-Security-Policy"
  ].replace("script-src 'self'", "script-src 'self' 'unsafe-inline'");
  assert.deepEqual(validateSecurityPolicy(config), ["CSP script-src must not permit unsafe-inline"]);
});

test("an unhashed inline script injected into exported HTML fails the build gate", () => {
  const temporary = mkdtempSync(join(tmpdir(), "fluctara-web-gate-csp-"));
  const candidate = join(temporary, "out");
  try {
    cpSync(join(projectRoot, "out"), candidate, { recursive: true });
    assessBuild(candidate);
    const indexPath = join(candidate, "index.html");
    const html = readFileSync(indexPath, "utf8");
    writeFileSync(indexPath, `${html}<script>window.__unhashed_injection = 1;</script>`);
    assert.throws(() => assessBuild(candidate), /inline script is missing a SHA-256 hash/);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
});
