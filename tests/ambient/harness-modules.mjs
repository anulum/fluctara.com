// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Modules the browser harness will serve
//
// Separate from serve.mjs so the list can be checked without starting a server.
// A module missing here is not a unit-test failure and not a type error: the
// harness simply answers 404 at import time and the whole graph fails to load.
// That is how the session player became unloadable in the browser while every
// unit test stayed green, so `harness-modules.test.ts` now walks this graph.

/** URL path to on-disk source, for every module the harness may serve. */
export const HARNESS_MODULES = new Map([
  ["/tests/ambient/browser", "tests/ambient/browser.ts"],
  ["/tests/ambient/browser-controller", "tests/ambient/browser-controller.ts"],
  ["/tests/ambient/browser-pause", "tests/ambient/browser-pause.ts"],
  ["/tests/ambient/session-output.browser", "tests/ambient/session-output.browser.ts"],
  ["/tests/ambient/carrier-mix.browser", "tests/ambient/carrier-mix.browser.ts"],
  ["/tests/ambient/carrier-qualification.browser", "tests/ambient/carrier-qualification.browser.ts"],
  ["/tests/ambient/session-plan.browser", "tests/ambient/session-plan.browser.ts"],
  ["/tests/ambient/session-plan-acceptance.browser", "tests/ambient/session-plan-acceptance.browser.ts"],
  ["/tests/ambient/session-stems.browser", "tests/ambient/session-stems.browser.ts"],
  ["/tests/ambient/stem-sum", "tests/ambient/stem-sum.ts"],
  ...["session-player", "session-timeline", "studio-automation", "noise-stream", "crossfade", "signal-graph"].map((name) => [`/src/lib/${name}`, `src/lib/${name}.ts`]),
  ...["tonal-stream", "tonal-phase", "scene-render", "generators", "session-plans"].map((name) => [`/src/lib/${name}`, `src/lib/${name}.ts`]),
  ...["audio-graph", "calibration-compensation", "module-integrity"].map((name) => [`/src/lib/${name}`, `src/lib/${name}.ts`]),
  ["/src/lib/session-output", "src/lib/session-output.ts"],
  ["/src/lib/channel-route", "src/lib/channel-route.ts"],
  ...["api", "packet", "contracts", "stream", "controller", "queue", "source", "plan-window",
      "bed-adapter", "headroom", "bed-scope", "carrier", "listening-approval"].map((name) => [`/src/lib/ambient/${name}`, `src/lib/ambient/${name}.ts`]),
  ...["api", "api-request-deadline", "abort-signals", "config", "privacy-choice"].map((name) => [`/src/lib/${name}`, `src/lib/${name}.ts`]),
  ["/src/lib/visual-catalogue", "src/lib/visual-catalogue.ts"],
  ["/src/lib/inspection/evidence", "src/lib/inspection/evidence.ts"],
  ["/src/lib/inspection/observation", "src/lib/inspection/observation.ts"],
  ["/src/lib/inspection/comparison", "src/lib/inspection/comparison.ts"],
  ["/src/lib/session-transition", "src/lib/session-transition.ts"],
  ...["transport", "cosmic", "analytics", "membership", "therapy", "gamification", "devices", "schedule", "health-data", "evs", "sessions", "space-weather", "genus", "mail", "presets", "onboarding", "i18n", "protocols", "protocolgen", "delivery", "biometrics", "capabilities", "evidence-graphs", "visual", "qualification", "stream", "breath", "personalization", "session-history", "scpn", "privacy", "context-profile", "auth"].map((name) => [`/src/lib/api-client/${name}`, `src/lib/api-client/${name}.ts`]),
  ...["audio-render-queue", "audio-resources", "failure-text", "capability-policy", "membership-access", "scpn-contracts"].map((name) => [`/src/lib/${name}`, `src/lib/${name}.ts`]),
  ...["level-targeting", "audio-interruption"].map((name) => [`/src/lib/${name}`, `src/lib/${name}.ts`]),
]);
