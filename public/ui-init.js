// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Appearance before first paint

/** Apply stored appearance synchronously; inaccessible or invalid preferences keep the default shell. */
(function initializeUi() {
  const root = document.documentElement;
  try {
    const theme = localStorage.getItem("fluctara-theme");
    if (theme) root.setAttribute("data-theme", theme);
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
    if (typeof accessibility.fontScale === "number" && Number.isFinite(accessibility.fontScale) && accessibility.fontScale > 1) {
      root.style.fontSize = Math.min(2, accessibility.fontScale) * 100 + "%";
    }
  } catch {
    // Invalid or inaccessible preferences do not prevent the application from rendering.
  }
})();
