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
import { createHash } from "node:crypto";

let server: Server;
let origin: string;
let workletRequested: () => void;
let workletRelease: Promise<void>;
let admittedPayload: Buffer | undefined;
let grantRelease = Promise.resolve();
let tonalRequests = 0;
let releaseGrant = () => {};

test.beforeAll(async () => {
  const bundle = await build({
    stdin: {
      contents: 'export * from "./src/lib/ambient/bed-adapter"; export {createSessionPlayer} from "./src/lib/session-player"; export {scene} from "./src/lib/session-plans"; export {adoptPlanSession, planSessionState, setPlanAmbient, startPlanSession, stopPlanSession, subscribePlanSession} from "./src/lib/plan-session";',
      resolveDir: process.cwd(), loader: "ts",
    },
    bundle: true, write: false, format: "esm", platform: "browser",
    define: { "process.env.NEXT_PUBLIC_API_BASE": '"/api-test"' },
  });
  const worklet = await readFile("public/ambient-worklet.js");
  const tonal = await readFile("public/tonal-worklet.js");
  // The site serves a digest manifest + immutable content-hashed worklet URLs (src/lib/module-integrity.ts).
  const ambientHash = createHash("sha256").update(worklet).digest("hex");
  const tonalHash = createHash("sha256").update(tonal).digest("hex");
  const modules = {
    "/ambient-worklet.js": ambientHash,
    "/tonal-worklet.js": tonalHash,
  };
  const immutable = {
    "/ambient-worklet.js": `/_next/static/worklets/ambient-worklet.${ambientHash.slice(0, 16)}.js`,
    "/tonal-worklet.js": `/_next/static/worklets/tonal-worklet.${tonalHash.slice(0, 16)}.js`,
  };
  const integrityManifest = JSON.stringify({
    schema: "fluctara.module-integrity.v2",
    build: createHash("sha256").update(JSON.stringify({ modules, immutable })).digest("hex").slice(0, 16),
    modules,
    immutable,
  });
  server = createServer(async (request, response) => {
    if (request.url === "/bed.js") {
      response.setHeader("Content-Type", "text/javascript");
      response.end(bundle.outputFiles[0].text);
    } else if (request.url === immutable["/ambient-worklet.js"]) {
      workletRequested();
      await workletRelease;
      response.setHeader("Content-Type", "text/javascript");
      response.end(worklet);
    } else if (request.url === "/runtime-module-integrity.json") {
      response.setHeader("Content-Type", "application/json");
      response.end(integrityManifest);
    } else if (request.url === immutable["/tonal-worklet.js"]) {
      tonalRequests += 1;
      response.setHeader("Content-Type", "text/javascript");
      response.end(tonal);
    } else if (request.url === "/grant-admission") {
      releaseGrant();
      response.end("released");
    } else if (request.url === "/api-test/api/v1/audio/ambient/chunks" && admittedPayload) {
      let body = "";
      for await (const part of request) body += part;
      const input = JSON.parse(body);
      const { carrier, bed_gain_db, ...identity } = input;
      void carrier;
      void bed_gain_db;
      const pcm = Buffer.alloc(input.frame_count * 4);
      for (let offset = 0; offset < pcm.length; offset += 4) {
        admittedPayload.copy(pcm, offset, offset % admittedPayload.length, offset % admittedPayload.length + 4);
      }
      const header = Buffer.from(JSON.stringify({ ...identity,
        schema_version: "fluctara.ambient-chunk.v2", channels: 1, encoding: "f32le",
        kind: "rain", seed: "42", generator_version: "1.0.0",
        approved_use_window_seconds: 1_800, source_manifest_sha256: "a".repeat(64),
        admitted_bed_gain_db: -42, pcm_sha256: createHash("sha256").update(pcm).digest("hex"),
      }));
      const prefix = Buffer.alloc(4);
      prefix.writeUInt32LE(header.length);
      await grantRelease;
      response.setHeader("Content-Type", "application/octet-stream");
      response.end(Buffer.concat([prefix, header, pcm]));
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
      // The fixture source stands in for an approved one; refusal has its own test below.
    }, { contextFactory: () => context, isApprovedForListening: () => true });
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


test("a session plays without a background that is not approved for listening", async ({ page }) => {
  let requested = false;
  workletRequested = () => { requested = true; };
  workletRelease = Promise.resolve();
  await page.goto(origin);
  const result = await page.evaluate(async () => {
    const { createSessionPlayer, scene, PLAN_AMBIENT_VERSION } = await import(
      /* webpackIgnore: true */ `${location.origin}/bed.js`
    );
    const context = new AudioContext({ sampleRate: 48_000 });
    const messages: string[] = [];
    const player = createSessionPlayer({
      id: "bed-unapproved", name: "Unapproved bed", description: "Listening approval",
      targetLayer: 1, loop: false, masterVolume: 0.5,
      scenes: [scene("carrier", "Carrier", { type: "binaural", carrierHz: 200,
        beatHz: 10, amplitude: 0.1 }, { durationMs: 60_000 })],
      ambient: {
        version: PLAN_AMBIENT_VERSION, gainDb: -30,
        source: { source_id: "procedural-gentle-rain", source_version: "1.0.0",
          kind: "rain", seed: "42", generator_version: "1.0.0",
          approved_use_window_seconds: 1_800, source_manifest_sha256: "a".repeat(64) },
      },
    }, {
      contextFactory: () => context,
      onAmbientStatus: (status: { message?: string }) => messages.push(status.message ?? ""),
    });
    try {
      await player.start();
      await new Promise((resolve) => setTimeout(resolve, 300));
      return { playing: player.isPlaying, consumption: player.ambientConsumption(), messages };
    } finally {
      // The player owns the context it was given and closes it on dispose.
      player.dispose();
    }
  });
  expect(result.playing).toBe(true);
  expect(result.consumption).toBeNull();
  expect(result.messages).toEqual(["This background is not available for listening."]);
  expect(requested).toBe(false);
});

test("a plan session stopped on the refusal opens no audio and releases its admission", async ({ page }) => {
  // The production /plans bridge with the real player: a listener that stops the
  // session when it hears the refusal must leave no audio running.
  workletRequested = () => {};
  workletRelease = Promise.resolve();
  tonalRequests = 0;
  await page.goto(origin);
  const result = await page.evaluate(async () => {
    const bundle = await import(/* webpackIgnore: true */ `${location.origin}/bed.js`);
    const contexts: AudioContext[] = [];
    const Native = window.AudioContext;
    Reflect.set(window, "AudioContext", class extends Native {
      constructor(options?: AudioContextOptions) {
        super(options);
        contexts.push(this);
      }
    });
    bundle.adoptPlanSession("refusal-account");
    bundle.setPlanAmbient({
      version: bundle.PLAN_AMBIENT_VERSION, gainDb: -30,
      source: { source_id: "procedural-gentle-rain", source_version: "1.0.0",
        kind: "rain", seed: "42", generator_version: "1.0.0",
        approved_use_window_seconds: 1_800, source_manifest_sha256: "a".repeat(64) },
    });
    let stops = 0;
    const unsubscribe = bundle.subscribePlanSession(() => {
      const status = bundle.planSessionState().ambientStatus;
      if (status?.message === "This background is not available for listening." && stops === 0) {
        stops += 1;
        bundle.stopPlanSession();
      }
    });
    const counts = { cancels: 0, starts: 0 };
    const lease = {
      admissionId: "refusal-admission",
      cancel: async () => { counts.cancels += 1; },
      started: async () => { counts.starts += 1; },
    };
    await bundle.startPlanSession({ local: async () => lease }, {
      id: "refusal-plan", name: "Refusal plan", description: "Listening approval",
      targetLayer: 1, loop: false, masterVolume: 0.5,
      scenes: [bundle.scene("carrier", "Carrier", { type: "binaural", carrierHz: 200,
        beatHz: 10, amplitude: 0.1 }, { durationMs: 60_000 })],
    });
    await new Promise((resolve) => setTimeout(resolve, 500));
    unsubscribe();
    return {
      stops,
      running: bundle.planSessionState().running,
      runningContexts: contexts.filter((context) => context.state === "running").length,
      ...counts,
    };
  });
  expect(result).toEqual({ stops: 1, running: false, runningContexts: 0, cancels: 1, starts: 0 });
  expect(tonalRequests).toBe(0);
});

/** Exercise gain admission through HTTP, the real decoder/controller and AudioWorklet.
 * Repeated native fixture samples are transport test input, not source qualification.
 */
test("delayed admission never starts or raises a bed above the server ceiling", async ({ page }) => {
  const fixtures = JSON.parse(await readFile("tests/ambient/native-packets.json", "utf8"));
  const packet = Buffer.from(fixtures[0].packet, "base64");
  admittedPayload = packet.subarray(4 + packet.readUInt32LE(0));
  grantRelease = new Promise((resolve) => { releaseGrant = resolve; });
  workletRequested = () => {};
  workletRelease = Promise.resolve();
  await page.goto(origin);
  try {
    const result = await page.evaluate(async () => {
      const { createBedAdapter, PLAN_AMBIENT_VERSION } = await import(
        /* webpackIgnore: true */ `${location.origin}/bed.js`
      );
      const context = new AudioContext({ sampleRate: 48_000 });
      const master = context.createGain();
      master.gain.value = 0;
      master.connect(context.destination);
      let gain: GainNode;
      let resolvePlaying!: () => void;
      const playing = new Promise<void>((resolve) => { resolvePlaying = resolve; });
      const adapter = createBedAdapter(context, {
        version: PLAN_AMBIENT_VERSION, gainDb: -12,
        source: { source_id: "procedural-gentle-rain", source_version: "1.0.0",
          kind: "rain", seed: "42", generator_version: "1.0.0",
          approved_use_window_seconds: 1_800, source_manifest_sha256: "a".repeat(64) },
      }, (status: { state: string }) => { if (status.state === "playing") resolvePlaying(); },
      (node: GainNode) => { gain = node; }, {
        loop: false, scenes: [{ duration_ms: 60_000, transition_in_ms: 0,
          transition_curve: "linear", body: { type: "binaural", carrier_hz: 200,
            beat_hz: 10, amplitude: 0.3 } }],
      });
      try {
        await adapter.attach(master, { contextFrame: Math.round(context.currentTime * 48_000), contentFrame: 0 }, 0, 0);
        await new Promise((resolve) => setTimeout(resolve, 300));
        const beforeGrant = gain!.gain.value;
        await fetch("/grant-admission", { method: "POST" });
        await playing;
        const atStart = gain!.gain.value;
        adapter.setLevel(-6, 0);
        await new Promise((resolve) => setTimeout(resolve, 30));
        return { beforeGrant, atStart, afterRaise: gain!.gain.value };
      } finally {
        adapter.dispose();
        master.disconnect();
        await context.close();
      }
    });
    const ceiling = 10 ** (-42 / 20) + 1e-8;
    expect(result.beforeGrant).toBe(0);
    expect(result.atStart).toBeLessThanOrEqual(ceiling);
    expect(result.afterRaise).toBeLessThanOrEqual(ceiling);
  } finally {
    releaseGrant();
    admittedPayload = undefined;
  }
});
