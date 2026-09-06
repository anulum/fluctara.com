// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Ambient attachment cancellation in a real AudioContext

import { test, expect } from "@playwright/test";
import { build } from "esbuild";
import { createServer, type Server } from "node:http";
import { readFile } from "node:fs/promises";

let server: Server;
let origin: string;
let workletRequested: () => void;
let workletRelease: Promise<void>;

test.beforeAll(async () => {
  const bundle = await build({
    stdin: {
      contents: 'export * from "./src/lib/ambient/bed-adapter"; export {createSessionPlayer} from "./src/lib/session-player"; export {scene} from "./src/lib/session-plans";',
      resolveDir: process.cwd(), loader: "ts",
    },
    bundle: true, write: false, format: "esm", platform: "browser",
    define: { "process.env.NEXT_PUBLIC_API_BASE": '"/api-test"' },
  });
  const worklet = await readFile("public/ambient-worklet.js");
  const tonal = await readFile("public/tonal-worklet.js");
  server = createServer(async (request, response) => {
    if (request.url === "/bed.js") {
      response.setHeader("Content-Type", "text/javascript");
      response.end(bundle.outputFiles[0].text);
    } else if (request.url === "/ambient-worklet.js") {
      workletRequested();
      await workletRelease;
      response.setHeader("Content-Type", "text/javascript");
      response.end(worklet);
    } else if (request.url === "/tonal-worklet.js") {
      response.setHeader("Content-Type", "text/javascript");
      response.end(tonal);
    } else {
      response.setHeader("Content-Type", "text/html");
      response.end("<title>Ambient lifecycle</title>");
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing test server port");
  origin = `http://127.0.0.1:${address.port}`;
});

test.afterAll(async () => {
  server?.closeAllConnections();
  if (server) await new Promise<void>((resolve, reject) =>
    server.close((error) => error ? reject(error) : resolve()));
});

for (const action of ["stop", "dispose", "route", "seek", "duplicate"] as const) {
  test(`ambient worklet loading respects ${action}`, async ({ page }) => {
    let allowLoad!: () => void;
    workletRelease = new Promise<void>((resolve) => { allowLoad = resolve; });
    const loading = new Promise<void>((resolve) => { workletRequested = resolve; });
    await page.goto(origin);
    const result = page.evaluate(async (action) => {
      const { createBedAdapter, PLAN_AMBIENT_VERSION } = await import(
        /* webpackIgnore: true */ `${location.origin}/bed.js`
      );
      const context = new AudioContext({ sampleRate: 48_000 });
      await context.suspend();
      const master = context.createGain();
      master.connect(context.destination);
      let attachments = 0;
      const adapter = createBedAdapter(context, {
        version: PLAN_AMBIENT_VERSION, gainDb: -30,
        source: {
          source_id: "procedural-gentle-rain", source_version: "1.0.0",
          kind: "rain", seed: "42", generator_version: "1.0.0",
          approved_use_window_seconds: 1_800, source_manifest_sha256: "a".repeat(64),
        },
      }, () => {}, () => { attachments += 1; });
      const anchor = { contextFrame: Math.round(context.currentTime * context.sampleRate), contentFrame: 0 };
      try {
        const attaching = adapter.attach(master, anchor, 0, 0);
        let next: Promise<void> | undefined;
        if (action === "route") adapter.routeChanged(false);
        else if (action === "seek") next = adapter.reanchor(master, { ...anchor, contentFrame: 24_000 }, 1, 1);
        else if (action === "duplicate") next = adapter.attach(master, anchor, 0, 0);
        else adapter[action]();
        await Promise.all([attaching, next]);
        return { attachments, attached: adapter.attached,
          startFrame: adapter.consumption()?.startFrame ?? null };
      } finally {
        adapter.dispose();
        master.disconnect();
        await context.close();
      }
    }, action);
    try {
      await Promise.race([loading, result.then(() => { throw new Error("Worklet was not requested"); })]);
    } finally {
      allowLoad();
    }
    const observed = await result;
    const retainsBed = action === "seek" || action === "duplicate";
    expect(observed.attachments).toBe(retainsBed ? 1 : 0);
    expect(observed.attached).toBe(retainsBed);
    if (action === "seek") expect(observed.startFrame).toBe(24_000);
  });
}


for (const action of ["complete", "stop", "level"] as const) {
  test(`source replacement fade respects ${action}`, async ({ page }) => {
    workletRequested = () => {};
    workletRelease = Promise.resolve();
    await page.goto(origin);
    const result = await page.evaluate(async (action) => {
      const { createBedAdapter, PLAN_AMBIENT_VERSION, LEVEL_RAMP_S } = await import(
        /* webpackIgnore: true */ `${location.origin}/bed.js`
      );
      const context = new AudioContext({ sampleRate: 48_000 });
      await context.resume();
      const master = context.createGain();
      master.connect(context.destination);
      const gains: GainNode[] = [];
      const config = {
        version: PLAN_AMBIENT_VERSION, gainDb: -30,
        source: {
          source_id: "procedural-gentle-rain", source_version: "1.0.0",
          kind: "rain", seed: "42", generator_version: "1.0.0",
          approved_use_window_seconds: 1_800, source_manifest_sha256: "a".repeat(64),
        },
      };
      const adapter = createBedAdapter(context, config, () => {}, (gain: GainNode) => gains.push(gain));
      try {
        const anchor = { contextFrame: 0, contentFrame: 0 };
        await adapter.attach(master, anchor, 0, 0);
        const before = context.currentTime;
        const replacing = adapter.replaceSource({ ...config,
          source: { ...config.source, source_id: "procedural-forest", kind: "forest" },
        }, master, anchor, 0, 1);
        const during = { attached: adapter.attached, attachments: gains.length };
        if (action === "stop") adapter.stop();
        else if (action === "level") adapter.setLevel(-24);
        await replacing;
        return { during, elapsed: context.currentTime - before, minimum: LEVEL_RAMP_S,
          attachments: gains.length, attached: adapter.attached,
          oldGain: gains[0].gain.value, source: adapter.sourceId };
      } finally {
        adapter.dispose();
        master.disconnect();
        await context.close();
      }
    }, action);
    expect(result.during).toEqual({ attached: true, attachments: 1 });
    if (action === "complete") {
      expect(result.elapsed).toBeGreaterThanOrEqual(result.minimum);
      expect(result.oldGain).toBeCloseTo(0, 6);
      expect(result.attachments).toBe(2);
      expect(result.source).toBe("procedural-forest");
    } else {
      expect(result.attachments).toBe(1);
      expect(result.attached).toBe(action === "level");
      expect(result.source).toBe("procedural-gentle-rain");
    }
  });
}


test("session Stop wins over a pending resume with a real ambient adapter", async ({ page }) => {
  workletRequested = () => {};
  workletRelease = Promise.resolve();
  await page.goto(origin);
  const result = await page.evaluate(async () => {
    const { createSessionPlayer, scene, PLAN_AMBIENT_VERSION } = await import(
      /* webpackIgnore: true */ `${location.origin}/bed.js`
    );
    const context = new AudioContext({ sampleRate: 48_000 });
    const player = createSessionPlayer({
      id: "bed-resume", name: "Bed resume", description: "Transport regression",
      targetLayer: 1, loop: false, masterVolume: 0.5,
      scenes: [scene("carrier", "Carrier", { type: "binaural", carrierHz: 200,
        beatHz: 10, amplitude: 0.1 }, { durationMs: 60_000 })],
      ambient: {
        version: PLAN_AMBIENT_VERSION, gainDb: -30,
        source: { source_id: "procedural-gentle-rain", source_version: "1.0.0",
          kind: "rain", seed: "42", generator_version: "1.0.0",
          approved_use_window_seconds: 1_800, source_manifest_sha256: "a".repeat(64) },
      },
    }, { contextFactory: () => context });
    try {
      await player.start();
      await player.pause();
      const resuming = player.resume();
      player.stop();
      await resuming;
      return { playing: player.isPlaying, state: context.state };
    } finally {
      player.dispose();
    }
  });
  expect(result.playing).toBe(false);
  expect(result.state).not.toBe("running");
});
