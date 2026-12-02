// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real-document tests for the pre-paint appearance script

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

const require = createRequire(import.meta.url);
const entry = resolve(dirname(fileURLToPath(import.meta.url)), "../public/ui-init.js");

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
    return {
      theme: root.getAttribute("data-theme"),
      lang: root.lang,
      dir: root.dir,
      dataset: { ...root.dataset },
      fontSize: root.style.fontSize,
    };
  } finally {
    for (const [name, descriptor] of Object.entries(previous)) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
    dom.window.close();
  }
}

test("the real document retains default appearance when no preferences were saved", async () => {
  assert.deepEqual(await run({ url: "http://localhost" }), {
    theme: null,
    lang: "",
    dir: "",
    dataset: {
      reduceMotion: "false",
      highContrast: "false",
      dyslexiaFont: "false",
      calmChrome: "false",
      sensoryLoad: "standard",
      cvdPalette: "none",
    },
    fontSize: "",
  });
});

test("theme, accessibility switches, calm chrome, sensory-load mode, valid CVD palette, and bounded scaling apply from saved preferences", async () => {
  for (const [scale, cvdPalette] of [[1.25, "protanopia"], [2, "deuteranopia"], [3, "tritanopia"]]) {
    const result = await run({ url: "http://localhost" }, {
      "fluctara-theme": "light",
      fluctara_accessibility: JSON.stringify({
        reducedMotion: true,
        highContrast: true,
        dyslexiaFont: true,
        calmChrome: true,
        sensoryLoadMode: "gentle",
        cvdPalette,
        fontScale: scale,
      }),
    });
    assert.deepEqual(result, {
      theme: "light",
      lang: "",
      dir: "",
      dataset: {
        theme: "light",
        reduceMotion: "true",
        highContrast: "true",
        dyslexiaFont: "true",
        calmChrome: "true",
        sensoryLoad: "gentle",
        cvdPalette,
      },
      fontSize: Math.min(2, scale) * 100 + "%",
    });
  }
});

test("invalid font scales and unknown CVD palettes fall back safely without changing font size", async () => {
  for (const raw of [
    '{"fontScale":"1.5"}',
    '{"fontScale":null}',
    '{"fontScale":0}',
    '{"fontScale":1}',
    '{"reducedMotion":"true","highContrast":1,"dyslexiaFont":null,"calmChrome":1,"sensoryLoadMode":"loud","cvdPalette":42}',
  ]) {
    const result = await run({ url: "http://localhost" }, { "fluctara-theme": "", fluctara_accessibility: raw });
    assert.deepEqual(result, {
      theme: null,
      lang: "",
      dir: "",
      dataset: {
        reduceMotion: "false",
        highContrast: "false",
        dyslexiaFont: "false",
        calmChrome: "false",
        sensoryLoad: "standard",
        cvdPalette: "none",
      },
      fontSize: "",
    });
  }
});

test("saved rendered languages set exact document lang/dir while unsupported stored tags fall back to en/ltr", async () => {
  const sk = await run({ url: "http://localhost" }, { fluctara_language: "sk" });
  assert.equal(sk.lang, "sk");
  assert.equal(sk.dir, "ltr");

  const pseudo = await run({ url: "http://localhost" }, { fluctara_language: "qps-rtl" });
  assert.equal(pseudo.lang, "qps-rtl");
  assert.equal(pseudo.dir, "rtl");

  const unsupported = await run({ url: "http://localhost" }, { fluctara_language: "ar" });
  assert.equal(unsupported.lang, "en");
  assert.equal(unsupported.dir, "ltr");
});

test("malformed saved JSON and null preserve the separately applied theme", async () => {
  for (const raw of ["{broken", "null"]) {
    assert.deepEqual(
      await run({ url: "http://localhost" }, { "fluctara-theme": "dark", fluctara_accessibility: raw }),
      { theme: "dark", lang: "", dir: "", dataset: { theme: "dark" }, fontSize: "" },
    );
  }
});

test("an actual opaque-origin document denies storage without preventing startup", async () => {
  assert.deepEqual(await run(), { theme: null, lang: "", dir: "", dataset: {}, fontSize: "" });
});
