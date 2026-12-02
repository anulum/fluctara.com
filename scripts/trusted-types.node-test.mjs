// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Complete behavioural coverage for the default Trusted Types policy in ui-init.js.

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const entry = fileURLToPath(new URL("../public/ui-init.js", import.meta.url));

/** A document whose root records what the appearance code writes, so the whole of ui-init.js can run. */
function minimalDocument() {
  const attributes = {};
  return {
    documentElement: {
      dataset: {},
      style: {},
      setAttribute(name, value) {
        attributes[name] = value;
      },
    },
  };
}

function runWithWindow(windowValue, fn = () => {}) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  const previousDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
  try {
    if (windowValue === undefined) {
      delete globalThis.window;
    } else {
      Object.defineProperty(globalThis, "window", { configurable: true, value: windowValue });
    }
    Object.defineProperty(globalThis, "document", { configurable: true, value: minimalDocument() });
    delete require.cache[entry];
    require(entry);
    return fn();
  } finally {
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else delete globalThis.window;
    if (previousDocument) Object.defineProperty(globalThis, "document", previousDocument);
    else delete globalThis.document;
  }
}

test("no-ops cleanly when window, trustedTypes, or createPolicy is absent or already registered", () => {
  runWithWindow(undefined);
  runWithWindow({});
  runWithWindow({ trustedTypes: {} });
  let called = false;
  runWithWindow({
    trustedTypes: {
      defaultPolicy: { name: "default" },
      createPolicy() {
        called = true;
      },
    },
  });
  assert.equal(called, false);
});

test("registers strict default policy allowing only shipped same-origin scripts and blocking HTML/script sinks", () => {
  let registeredName = null;
  let rules = null;
  runWithWindow(
    {
      location: { origin: "https://app.fluctara.com" },
      trustedTypes: {
        defaultPolicy: null,
        createPolicy(name, policyRules) {
          registeredName = name;
          rules = policyRules;
          return policyRules;
        },
      },
    },
    () => {
      assert.equal(registeredName, "default");
      assert.ok(rules);

      for (const allowed of [
        "/sw.js",
        "/ui-init.js",
        "/ambient-worklet.js",
        "/closedloop-worklet.js",
        "/noise-worklet.js",
        "/tonal-worklet.js",
        "/vagal-worklet.js",
        "/_next/static/chunks/app/login/page-1234abcd.js",
        "https://app.fluctara.com/_next/static/chunks/main.js?v=1",
      ]) {
        const out = rules.createScriptURL(allowed);
        assert.ok(out.startsWith("/"), out);
      }

      assert.throws(() => rules.createScriptURL("https://evil.example/sw.js"), /Cross-origin script URL blocked/);
      assert.throws(() => rules.createScriptURL("javascript:alert(1)"), /Cross-origin script URL blocked/);
      assert.throws(() => rules.createScriptURL("/api/v1/untrusted.js"), /Unlisted script URL blocked/);
      // The policy now lives in ui-init.js, so the retired separate policy script is no longer a shipped URL.
      assert.throws(() => rules.createScriptURL("/trusted-types.js"), /Unlisted script URL blocked/);
      assert.throws(() => rules.createScriptURL("/_next/static/../evil.js"), /Unlisted script URL blocked/);
      assert.throws(() => rules.createScript("alert(1)"), /Dynamic script execution blocked/);
      assert.throws(() => rules.createHTML("<img src=x onerror=alert(1)>"), /Dynamic HTML injection blocked/);
    },
  );
});
