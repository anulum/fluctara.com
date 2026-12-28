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
import { assessBuild, loadConfig, parseServiceWorkerManifest, validateSecurityPolicy } from "./web-baseline-gate.mjs";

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

test("a worker that could never complete the offline copy fails the build gate", () => {
  const temporary = mkdtempSync(join(tmpdir(), "fluctara-web-gate-worker-"));
  const candidate = join(temporary, "out");
  try {
    cpSync(join(projectRoot, "out"), candidate, { recursive: true });
    const path = join(candidate, "sw.js");
    const worker = readFileSync(path, "utf8");
    const { assets, digests } = parseServiceWorkerManifest(worker);
    assert.equal(digests.length, assets.length * 6);

    // A page that changed after the worker was finished would be refused by every browser.
    writeFileSync(path, worker.replace(digests, `${digests[0] === "A" ? "B" : "A"}${digests.slice(1)}`));
    assert.throws(() => assessBuild(candidate), /^Error: service-worker digests differ from the exported files$/);
    writeFileSync(path, worker.replace(JSON.stringify(assets), JSON.stringify(["/", ...assets.slice(0, -1)])));
    assert.throws(() => assessBuild(candidate), /service-worker precache must end with the start page/);
    writeFileSync(path, worker.replace(`const PRECACHE_DIGESTS = "${digests}";`, ""));
    assert.throws(() => assessBuild(candidate), /service-worker build manifest is missing/);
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

test("weakening COOP or COEP below cross-origin isolation fails security policy validation", () => {
  const credentialless = structuredClone(loadConfig());
  credentialless.securityHeaders["Cross-Origin-Embedder-Policy"] = "credentialless";
  assert.deepEqual(validateSecurityPolicy(credentialless), [
    "Cross-Origin-Embedder-Policy must be require-corp, not credentialless",
  ]);
  const popups = structuredClone(loadConfig());
  popups.securityHeaders["Cross-Origin-Opener-Policy"] = "same-origin-allow-popups";
  assert.deepEqual(validateSecurityPolicy(popups), [
    "Cross-Origin-Opener-Policy must be same-origin, not same-origin-allow-popups",
  ]);
});

test("the API host must name its site in Cross-Origin-Resource-Policy", () => {
  assert.deepEqual(validateSecurityPolicy(loadConfig()), []);
  const sameOrigin = structuredClone(loadConfig());
  sameOrigin.apiSecurityHeaders["Cross-Origin-Resource-Policy"] = "same-origin";
  assert.deepEqual(validateSecurityPolicy(sameOrigin), []);
  const open = structuredClone(loadConfig());
  open.apiSecurityHeaders["Cross-Origin-Resource-Policy"] = "cross-origin";
  assert.deepEqual(validateSecurityPolicy(open), [
    "API Cross-Origin-Resource-Policy must be same-site or same-origin, not cross-origin",
  ]);
  const missing = structuredClone(loadConfig());
  delete missing.apiSecurityHeaders;
  assert.deepEqual(validateSecurityPolicy(missing), [
    "API Cross-Origin-Resource-Policy must be same-site or same-origin, not missing",
  ]);
});

test("dropping COEP fails security policy validation", () => {
  const config = structuredClone(loadConfig());
  delete config.securityHeaders["Cross-Origin-Embedder-Policy"];
  assert.deepEqual(validateSecurityPolicy(config), [
    "missing security header policy: Cross-Origin-Embedder-Policy",
  ]);
});
