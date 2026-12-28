// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Node filesystem tests for deterministic offline build finalization.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { collectPrecacheAssets, finalizeServiceWorker } from "./finalize-service-worker.mjs";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "fluctara-worker-"));
  mkdirSync(join(root, "_next", "static", "chunks"), { recursive: true });
  writeFileSync(join(root, "index.html"), "home");
  writeFileSync(join(root, "session.html"), "session");
  writeFileSync(join(root, "session.txt"), "route-data");
  writeFileSync(join(root, "module-integrity.json"), "legacy manifest");
  writeFileSync(join(root, "runtime-module-integrity.json"), "current manifest");
  writeFileSync(join(root, "fluctara_wasm_bg.wasm"), "legacy wasm");
  writeFileSync(join(root, "tonal-worklet.js"), "legacy worklet");
  mkdirSync(join(root, "runtime-wasm-current"));
  writeFileSync(join(root, "runtime-wasm-current", "fluctara_wasm_bg.6816ab67f96f6924.wasm"), "");
  writeFileSync(join(root, "_next", "static", "chunks", "fluctara_wasm_bg.6816ab67f96f6924.wasm"), "hashed wasm");
  writeFileSync(join(root, "offline.html"), "offline");
  writeFileSync(join(root, "_next", "static", "chunks", "app.js"), "bootstrap");
  writeFileSync(join(root, ".csp-manifest.json"), "{}");
  writeFileSync(join(root, ".csp-headers.caddy"), "# internal");
  cpSync(join(projectRoot, "public", "sw.js"), join(root, "sw.js"));
  return root;
}

test("finalization covers the exported route, route data, and hashed bootstrap", () => {
  const root = fixture();
  try {
    // Build files come first, because every page needs them; the start page at the end proves a whole copy.
    const files = [
      ["/_next/static/chunks/app.js", "bootstrap"],
      ["/_next/static/chunks/fluctara_wasm_bg.6816ab67f96f6924.wasm", "hashed wasm"],
      ["/offline.html", "offline"],
      ["/session", "session"],
      ["/session.txt", "route-data"],
      ["/", "home"],
    ];
    assert.deepEqual(collectPrecacheAssets(root), files.map(([url]) => url));
    const result = finalizeServiceWorker(root);
    const worker = readFileSync(join(root, "sw.js"), "utf8");
    assert.match(result.cacheName, /^fluctara-shell-[a-f0-9]{16}$/);
    assert.equal(result.assets, 6);
    assert.ok(worker.includes(`const CACHE_NAME = "${result.cacheName}"`));
    assert.ok(worker.includes('"/_next/static/chunks/app.js"'));
    const digests = files.map(([, content]) => createHash("sha256").update(content).digest("base64").slice(0, 6));
    assert.ok(worker.includes(`const PRECACHE_DIGESTS = "${digests.join("")}";`));
    assert.ok(!worker.includes("build-placeholder"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("content changes produce a different cache namespace", () => {
  const root = fixture();
  try {
    const first = finalizeServiceWorker(root).cacheName;
    cpSync(join(projectRoot, "public", "sw.js"), join(root, "sw.js"));
    writeFileSync(join(root, "session.txt"), "new-route-data");
    const second = finalizeServiceWorker(root).cacheName;
    assert.notEqual(first, second);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("an already-finalized worker fails closed, and so does one without the place for the digests", () => {
  const root = fixture();
  try {
    finalizeServiceWorker(root);
    assert.throws(() => finalizeServiceWorker(root), /template placeholders are missing/);
    const source = readFileSync(join(projectRoot, "public", "sw.js"), "utf8");
    writeFileSync(join(root, "sw.js"), source.replace('const PRECACHE_DIGESTS = "";', ""));
    assert.throws(() => finalizeServiceWorker(root), /template placeholders are missing/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
