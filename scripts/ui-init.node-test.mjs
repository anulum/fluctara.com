// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Appearance before first paint

import assert from "node:assert/strict";
import { test } from "node:test";
import { JSDOM } from "jsdom";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const entry = fileURLToPath(new URL("../public/ui-init.js", import.meta.url));

/** Execute the shipped entry with an actual document and its own browser storage, then restore globals. */
async function run(options = {}, values = {}) {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", options);
  const previous = Object.fromEntries(["document", "localStorage"].map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  try {
    Object.defineProperty(globalThis, "document", { configurable: true, get: () => dom.window.document });
    Object.defineProperty(globalThis, "localStorage", { configurable: true, get: () => dom.window.localStorage });
    for (const [name, value] of Object.entries(values)) dom.window.localStorage.setItem(name, value);
    delete require.cache[entry];
    require(entry);
    const root = dom.window.document.documentElement;
    return { theme: root.getAttribute("data-theme"), dataset: { ...root.dataset }, fontSize: root.style.fontSize };
  } finally {
    for (const name of ["document", "localStorage"]) {
      if (previous[name]) Object.defineProperty(globalThis, name, previous[name]);
      else delete globalThis[name];
    }
    dom.window.close();
  }
}
test("the real document retains default appearance when no preferences were saved", async () => {
  assert.deepEqual(await run({ url: "http://localhost" }), {
    theme: null, dataset: { reduceMotion: "false", highContrast: "false", dyslexiaFont: "false", calmChrome: "false", sensoryLoad: "standard" }, fontSize: "",
  });
});
test("theme, all accessibility switches and bounded scaling are applied from actual saved preferences", async () => {
  for (const scale of [1.25, 2, 3]) {
    const result = await run({ url: "http://localhost" }, {
      "fluctara-theme": "light",
      fluctara_accessibility: JSON.stringify({ reducedMotion: true, highContrast: true, dyslexiaFont: true, calmChrome: true, sensoryLoadMode: "gentle", fontScale: scale }),
    });
    assert.deepEqual(result, { theme: "light", dataset: { theme: "light", reduceMotion: "true", highContrast: "true", dyslexiaFont: "true", calmChrome: "true", sensoryLoad: "gentle" }, fontSize: Math.min(2, scale) * 100 + "%" });
  }
});
test("invalid, nonfinite and non-enlarging font scales do not change font size", async () => {
  for (const raw of ['{}', '{"fontScale":"2"}', '{"fontScale":1e400}', '{"fontScale":0}', '{"fontScale":1}', '{"reducedMotion":"true","highContrast":1,"dyslexiaFont":null}']) {
    const result = await run({ url: "http://localhost" }, { "fluctara-theme": "", fluctara_accessibility: raw });
    assert.deepEqual(result, { theme: null, dataset: { reduceMotion: "false", highContrast: "false", dyslexiaFont: "false", calmChrome: "false", sensoryLoad: "standard" }, fontSize: "" });
  }
});
test("malformed saved JSON and null preserve the separately applied theme", async () => {
  for (const raw of ["{broken", "null"]) {
    const result = await run({ url: "http://localhost" }, { "fluctara-theme": "dark", fluctara_accessibility: raw });
    assert.deepEqual(result, { theme: "dark", dataset: { theme: "dark" }, fontSize: "" });
  }
});
test("an actual opaque-origin document denies storage without preventing startup", async () => {
  assert.deepEqual(await run(), { theme: null, dataset: {}, fontSize: "" });
});
