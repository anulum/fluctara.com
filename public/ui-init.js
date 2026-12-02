// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Trusted Types policy and appearance before first paint

// fluctara-trusted-types-default-policy: the parser-blocking script at the top of <body> registers the default
// policy before the page content, hydration and the service-worker registration. Next.js chunks use nextjs#bundler.
/** Register a fail-closed default Trusted Types policy permitting only shipped same-origin scripts. */
(function registerTrustedTypes() {
  const tt = typeof window !== "undefined" ? window.trustedTypes : undefined;
  if (!tt || typeof tt.createPolicy !== "function" || tt.defaultPolicy) return;
  const ALLOWED = new Set([
    "/sw.js", "/ui-init.js", "/ambient-worklet.js",
    "/closedloop-worklet.js", "/noise-worklet.js", "/tonal-worklet.js", "/vagal-worklet.js",
  ]);
  const CHUNK = /^\/_next\/static\/[A-Za-z0-9._\/-]+\.js$/;
  tt.createPolicy("default", {
    createScriptURL(input) {
      const url = new URL(String(input), window.location.origin);
      if (url.origin !== window.location.origin) throw new TypeError("Cross-origin script URL blocked");
      if (!ALLOWED.has(url.pathname) && !CHUNK.test(url.pathname)) throw new TypeError("Unlisted script URL blocked");
      return url.pathname + url.search;
    },
    createScript() { throw new TypeError("Dynamic script execution blocked"); },
    createHTML() { throw new TypeError("Dynamic HTML injection blocked"); },
  });
})();

/** Apply stored appearance, rendered language direction, sensory-load mode, and CVD palette before paint. */
(function initializeUi() {
  const root = document.documentElement;
  const renderedLtr = new Set(["en", "sk"]);
  const cvdModes = new Set(["none", "protanopia", "deuteranopia", "tritanopia"]);
  try {
    const theme = localStorage.getItem("fluctara-theme");
    if (theme) root.setAttribute("data-theme", theme);
  } catch {
    // Storage can be unavailable in a restricted browser context.
  }
  try {
    const rawLang = (localStorage.getItem("fluctara_language") || "").trim().toLowerCase();
    if (rawLang) {
      if (rawLang === "qps-rtl") {
        root.lang = "qps-rtl";
        root.dir = "rtl";
      } else {
        root.lang = renderedLtr.has(rawLang) ? rawLang : "en";
        root.dir = "ltr";
      }
    }
  } catch {
    // Storage can be unavailable in a restricted browser context.
  }
  try {
    const accessibility = JSON.parse(localStorage.getItem("fluctara_accessibility") || "{}");
    root.dataset.reduceMotion = accessibility.reducedMotion === true ? "true" : "false";
    root.dataset.highContrast = accessibility.highContrast === true ? "true" : "false";
    root.dataset.dyslexiaFont = accessibility.dyslexiaFont === true ? "true" : "false";
    root.dataset.calmChrome = accessibility.calmChrome === true ? "true" : "false";
    root.dataset.sensoryLoad = accessibility.sensoryLoadMode === "gentle" ? "gentle" : "standard";
    root.dataset.cvdPalette = cvdModes.has(accessibility.cvdPalette) ? accessibility.cvdPalette : "none";
    if (typeof accessibility.fontScale === "number" && Number.isFinite(accessibility.fontScale) && accessibility.fontScale > 1) {
      root.style.fontSize = Math.min(2, accessibility.fontScale) * 100 + "%";
    }
  } catch {
    // Invalid or inaccessible preferences do not prevent the application from rendering.
  }
})();
