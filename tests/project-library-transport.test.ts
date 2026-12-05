// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Project transport settles, and does not deliver late HTML
import { expect, it } from "vitest";
import { applyProjectTransport, settleProjectRoute, type ProjectRoute, type ProjectTransportGate } from "./project-library-transport";

/** Record how a fake route was settled. */
function fakeRoute(fetch: ProjectRoute["fetch"]): { route: ProjectRoute; calls: string[] } {
  const calls: string[] = [];
  const route: ProjectRoute = {
    abort: async () => { calls.push("abort"); },
    continue: async () => { calls.push("continue"); },
    fetch,
    fulfill: async () => { calls.push("fulfill"); },
  };
  return { route, calls };
}

it("aborts immediately and lets a pass request continue", async () => {
  const gate: ProjectTransportGate = { mode: "abort" };
  const aborted = fakeRoute(async () => { throw new Error("fetch must not run"); });
  await settleProjectRoute(aborted.route, gate);
  expect(aborted.calls).toEqual(["abort"]);

  gate.mode = "pass";
  const passed = fakeRoute(async () => { throw new Error("fetch must not run"); });
  await settleProjectRoute(passed.route, gate);
  expect(passed.calls).toEqual(["continue"]);
});

it("does not return from abort until Chromium has actually intercepted a probe", async () => {
  let handler: ((route: ProjectRoute) => Promise<void>) | undefined;
  const context = {
    route: async (_url: RegExp, next: (route: ProjectRoute) => Promise<void>) => { handler = next; },
  };
  const page = {
    context: () => context,
    evaluate: async () => {
      const hit = fakeRoute(async () => { throw new Error("the probe must not be fetched"); });
      await handler?.(hit.route);
    },
  };
  await applyProjectTransport(page, "abort", 200);
});

it("throws when the abort probe is never intercepted", async () => {
  const context = { route: async () => undefined };
  const page = {
    context: () => context,
    evaluate: async () => undefined,
  };
  await expect(applyProjectTransport(page, "abort", 40)).rejects.toThrow(
    "project transport did not intercept an abort probe",
  );
});

it("does not fulfill docs HTML after the mode has left html, and a thrown fetch still aborts", async () => {
  const gate: ProjectTransportGate = { mode: "html" };
  let release: (response: unknown) => void = () => {};
  const late = fakeRoute(() => new Promise((resolve) => { release = resolve; }));
  const pending = settleProjectRoute(late.route, gate);
  gate.mode = "pass";
  release({ body: "<html></html>" });
  await pending;
  expect(late.calls).toEqual(["abort"]);

  gate.mode = "html";
  const html = fakeRoute(async () => ({ body: "<html></html>" }));
  await settleProjectRoute(html.route, gate);
  expect(html.calls).toEqual(["fulfill"]);

  gate.mode = "html";
  const broken = fakeRoute(async () => { throw new Error("docs unavailable"); });
  await settleProjectRoute(broken.route, gate);
  expect(broken.calls).toEqual(["abort"]);
});
