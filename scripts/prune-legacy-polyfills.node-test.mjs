// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Nomodule export pruning preserves every modern-browser asset.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { pruneLegacyPolyfills } from "./prune-legacy-polyfills.mjs";

const project = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const script = join(project, "scripts/prune-legacy-polyfills.mjs");
const assetUrl = "/_next/static/chunks/polyfills-0123456789abcdef.js";
const tag = `<script src="${assetUrl}" noModule=""></script>`;

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "fluctara-nomodule-"));
  const chunks = join(root, "_next/static/chunks");
  mkdirSync(chunks, { recursive: true });
  writeFileSync(join(chunks, "polyfills-0123456789abcdef.js"), "legacy-only");
  writeFileSync(join(chunks, "main-0123456789abcdef.js"), "modern-app");
  writeFileSync(join(root, "index.html"), `<html><head>${tag}<script src="/_next/static/chunks/main-0123456789abcdef.js"></script></head></html>`);
  writeFileSync(join(root, "account.html"), `<html><head>${tag}</head><body>Account</body></html>`);
  writeFileSync(join(root, "offline.html"), "<html>Offline</html>");
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

test("removes only nomodule references and asset before service-worker manifesting", (t) => {
  const root = fixture(t);
  const result = pruneLegacyPolyfills(root);
  assert.deepEqual(result, { asset: assetUrl, removedBytes: 11 + 2 * Buffer.byteLength(tag), htmlFiles: 2 });
  assert.equal(existsSync(join(root, assetUrl.slice(1))), false);
  assert.equal(readFileSync(join(root, "index.html"), "utf8").includes(tag), false);
  assert.match(readFileSync(join(root, "index.html"), "utf8"), /main-0123456789abcdef\.js/);
  assert.equal(readFileSync(join(root, "offline.html"), "utf8"), "<html>Offline</html>");
});

for (const [name, mutate, expected] of [
  ["missing polyfill", (root) => rmSync(join(root, assetUrl.slice(1))), /exactly one/],
  ["duplicate polyfill", (root) => writeFileSync(join(root, "_next/static/chunks/polyfills-fedcba9876543210.js"), "legacy"), /exactly one/],
  ["wrong directory", (root) => { mkdirSync(join(root, "other")); writeFileSync(join(root, "other/polyfills-0123456789abcdef.js"), "legacy"); rmSync(join(root, assetUrl.slice(1))); }, /Unexpected nomodule polyfill location/],
  ["changed tag", (root) => writeFileSync(join(root, "account.html"), `<script src="${assetUrl}" nomodule></script>`), /Unexpected nomodule script reference/],
  ["duplicate tag", (root) => writeFileSync(join(root, "account.html"), tag + tag), /Unexpected nomodule script reference/],
  ["extra HTML reference", (root) => writeFileSync(join(root, "account.html"), tag + `<!-- ${assetUrl} -->`), /Unexpected nomodule script reference/],
  ["script dependency", (root) => writeFileSync(join(root, "_next/static/chunks/main-0123456789abcdef.js"), `import "${assetUrl}"`), /Non-HTML asset references/],
  ["no HTML references", (root) => { writeFileSync(join(root, "index.html"), "<html></html>"); writeFileSync(join(root, "account.html"), "<html></html>"); }, /No HTML page references/],
  ["symlink", (root) => symlinkSync(join(root, "index.html"), join(root, "aliased.html")), /Export contains a symlink/],
]) {
  test(`fails closed on ${name} without changing valid output`, (t) => {
    const root = fixture(t);
    mutate(root);
    const before = readFileSync(join(root, "index.html"), "utf8");
    assert.throws(() => pruneLegacyPolyfills(root), expected);
    assert.equal(readFileSync(join(root, "index.html"), "utf8"), before);
    assert.equal(existsSync(join(root, assetUrl.slice(1))), name === "missing polyfill" || name === "wrong directory" ? false : true);
  });
}

test("CLI accepts an explicit export root", (t) => {
  const root = fixture(t);
  const result = JSON.parse(execFileSync(process.execPath, [script, root], { encoding: "utf8" }));
  assert.equal(result.htmlFiles, 2);
  assert.equal(existsSync(join(root, assetUrl.slice(1))), false);
});

test("CLI defaults to the working directory's export", (t) => {
  const root = fixture(t);
  const namedRoot = join(root, "out");
  mkdirSync(namedRoot);
  const chunks = join(namedRoot, "_next/static/chunks");
  mkdirSync(chunks, { recursive: true });
  writeFileSync(join(chunks, "polyfills-0123456789abcdef.js"), "legacy-only");
  writeFileSync(join(namedRoot, "index.html"), tag);
  const result = JSON.parse(execFileSync(process.execPath, [script], { cwd: root, encoding: "utf8" }));
  assert.equal(result.htmlFiles, 1);
});

test("refuses a non-file polyfill before reading it", (t) => {
  const root = fixture(t);
  const path = join(root, assetUrl.slice(1));
  rmSync(path);
  execFileSync("mkfifo", [path]);
  assert.throws(() => pruneLegacyPolyfills(root), /not a regular file/);
});
