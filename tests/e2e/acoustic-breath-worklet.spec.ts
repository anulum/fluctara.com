// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real Chromium acoustic breath AudioWorklet, SensorBus & navigation teardown E2E
import { expect, test, type Page } from "@playwright/test";

const MOCK_USER = {
  id: "u-acoustic-1",
  email: "breath@fluctara.test",
  display_name: "Breath Tester",
};

const MOCK_PATTERNS = {
  patterns: {
    coherence: {
      id: "coherence",
      name: "Heart Coherence",
      description: "Resonant 6 bpm breathing",
      inhale: 5,
      hold_in: 0,
      exhale: 5,
      hold_out: 0,
      frequency_hz: 0.1,
      breaths_per_min: 6,
      benefits: ["Coherence"],
      recommended_for: ["focus"],
    },
  },
};

async function stubAuthenticatedBreatheRoutes(page: Page): Promise<void> {
  await page.route("**/api/**", async (route) => {
    const url = route.request().url();
    if (url.includes("/auth/me")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(MOCK_USER),
      });
      return;
    }
    if (url.includes("/breath") || url.includes("/pacer")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(MOCK_PATTERNS),
      });
      return;
    }
    if (url.includes("/calibration/passport")) {
      await route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
      return;
    }
    await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
}

async function installSyntheticMicTracker(page: Page, rateHz: number): Promise<void> {
  await page.addInitScript((breathHz: number) => {
    const win = window as unknown as {
      __fluctaraMicTracks: MediaStreamTrack[];
      __fluctaraCaptureContexts: AudioContext[];
      __fluctaraGetUserMediaCalls: number;
    };
    win.__fluctaraMicTracks = [];
    win.__fluctaraCaptureContexts = [];
    win.__fluctaraGetUserMediaCalls = 0;

    const NativeAudioContext = window.AudioContext;
    class TrackedAudioContext extends NativeAudioContext {
      constructor(options?: AudioContextOptions) {
        super(options);
        win.__fluctaraCaptureContexts.push(this);
      }
    }
    Object.defineProperty(window, "AudioContext", {
      configurable: true,
      writable: true,
      value: TrackedAudioContext,
    });

    const createSyntheticBreathStream = (): MediaStream => {
      // Driver uses a native context outside TrackedAudioContext so we track only app-owned contexts.
      const synthCtx = new NativeAudioContext();
      const dest = synthCtx.createMediaStreamDestination();
      const carrier = synthCtx.createOscillator();
      carrier.type = "sine";
      carrier.frequency.value = 650;
      const carrier2 = synthCtx.createOscillator();
      carrier2.type = "sine";
      carrier2.frequency.value = 1150;
      const mod = synthCtx.createOscillator();
      mod.type = "sine";
      mod.frequency.value = breathHz;
      const modDepth = synthCtx.createGain();
      modDepth.gain.value = 0.25;
      const vca = synthCtx.createGain();
      vca.gain.value = 0.30;
      mod.connect(modDepth);
      modDepth.connect(vca.gain);
      carrier.connect(vca);
      carrier2.connect(vca);
      vca.connect(dest);
      carrier.start();
      carrier2.start();
      mod.start();

      const stream = dest.stream;
      for (const track of stream.getTracks()) {
        const origStop = track.stop.bind(track);
        track.stop = () => {
          origStop();
          void synthCtx.close().catch(() => undefined);
        };
        win.__fluctaraMicTracks.push(track);
      }
      return stream;
    };

    const mediaDevices = {
      getUserMedia: async (constraints: MediaStreamConstraints) => {
        if (constraints.video) {
          throw new Error("Unexpected camera constraint");
        }
        win.__fluctaraGetUserMediaCalls += 1;
        return createSyntheticBreathStream();
      },
    };
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: mediaDevices,
    });
  }, rateHz);
}

test.describe("Zero-hardware local acoustic breath-phase AudioWorklet", () => {
  // The offline worker answers from its verified copy, so a route could neither delay nor alter the module.
  test.use({ serviceWorkers: "block" });

  test("extracts 6 bpm and 12 bpm airflow cadences via verified immutable worklet, rejects noise/clipping, and emits zero speaker echo", async ({
    page,
  }) => {
    const requests: Array<{ url: string; method: string }> = [];
    page.on("request", (req) => {
      requests.push({ url: req.url(), method: req.method() });
    });

    await page.goto("/cosmos", { waitUntil: "networkidle" });
    const preCaptureCount = requests.length;

    const results = await page.evaluate(async () => {
      const manifestResp = await fetch("/runtime-module-integrity.json");
      if (!manifestResp.ok) throw new Error(`manifest HTTP ${manifestResp.status}`);
      const manifest = (await manifestResp.json()) as {
        immutable: Record<string, string>;
      };
      const immutableUrl = manifest.immutable["/breath-mic-worklet.js"];
      if (!immutableUrl || !immutableUrl.startsWith("/_next/static/worklets/breath-mic-worklet.")) {
        throw new Error(`missing immutable worklet url: ${String(immutableUrl)}`);
      }

      async function runScenario(
        kind: "breath_6bpm" | "breath_12bpm" | "flat_noise" | "silence" | "clipped_burst",
      ) {
        const sampleRate = 48000;
        const durationSec = 26;
        const length = sampleRate * durationSec;
        const ctx = new OfflineAudioContext(1, length, sampleRate);
        await ctx.audioWorklet.addModule(immutableUrl);

        const buffer = ctx.createBuffer(1, length, sampleRate);
        const ch = buffer.getChannelData(0);
        let seed = 1337;
        const nextNoise = () => {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          return (seed / 0xffffffff) * 2 - 1;
        };

        for (let i = 0; i < length; i++) {
          const t = i / sampleRate;
          if (kind === "silence") {
            ch[i] = 0;
          } else if (kind === "flat_noise") {
            ch[i] = 0.08 * nextNoise();
          } else if (kind === "clipped_burst") {
            ch[i] = i % 20 === 0 ? 1.0 : 0.05 * nextNoise();
          } else {
            const freqHz = kind === "breath_6bpm" ? 0.1 : 0.2;
            const env = 0.05 + 0.35 * (0.5 * (1 + Math.sin(2 * Math.PI * freqHz * t)));
            const carrier =
              0.55 * nextNoise() +
              0.25 * Math.sin(2 * Math.PI * 650 * t) +
              0.2 * Math.sin(2 * Math.PI * 1150 * t);
            ch[i] = env * carrier;
          }
        }

        const src = ctx.createBufferSource();
        src.buffer = buffer;
        const node = new AudioWorkletNode(ctx, "fluctara-breath-mic", {
          processorOptions: { minSnrDb: 6.0 },
        });
        const frames: Array<{
          breathRateBpm: number;
          phaseRad: number;
          snrDb: number;
          valid: boolean;
          trustClass: string;
        }> = [];
        node.port.onmessage = (ev) => {
          if (ev.data && ev.data.type === "breath_frame") {
            frames.push(ev.data);
          }
        };
        src.connect(node);
        node.connect(ctx.destination);
        src.start(0);

        const rendered = await ctx.startRendering();
        const out = rendered.getChannelData(0);
        let maxOutputAbs = 0;
        for (let i = 0; i < out.length; i++) {
          const a = Math.abs(out[i]);
          if (a > maxOutputAbs) maxOutputAbs = a;
        }
        const tail = frames.slice(-40);
        const lockedFrames = frames.filter((f) => f.valid);
        const trustSet = Array.from(new Set(frames.map((f) => f.trustClass)));
        const phases = lockedFrames.map((f) => f.phaseRad);
        return {
          totalFrames: frames.length,
          lockedCount: lockedFrames.length,
          finalTenBpm: tail.slice(-10).map((f) => f.breathRateBpm),
          finalTenValid: tail.slice(-10).map((f) => f.valid),
          trustClasses: trustSet,
          minPhaseRad: phases.length > 0 ? Math.min(...phases) : 0,
          maxPhaseRad: phases.length > 0 ? Math.max(...phases) : 0,
          maxOutputAbs,
        };
      }

      return {
        breath6: await runScenario("breath_6bpm"),
        breath12: await runScenario("breath_12bpm"),
        flatNoise: await runScenario("flat_noise"),
        silence: await runScenario("silence"),
        clipped: await runScenario("clipped_burst"),
      };
    });

    expect(results.breath6.maxOutputAbs).toBe(0);
    expect(results.breath12.maxOutputAbs).toBe(0);
    expect(results.breath6.finalTenValid.every(Boolean)).toBe(true);
    for (const bpm of results.breath6.finalTenBpm) {
      expect(Math.abs(bpm - 6.0)).toBeLessThanOrEqual(0.3);
    }
    expect(results.breath6.trustClasses).toContain("tier2_macro_control");
    expect(results.breath6.trustClasses).not.toContain("tier1_sub_cycle_phase_lock");
    expect(results.breath6.maxPhaseRad - results.breath6.minPhaseRad).toBeGreaterThan(4.5);

    expect(results.breath12.finalTenValid.every(Boolean)).toBe(true);
    for (const bpm of results.breath12.finalTenBpm) {
      expect(Math.abs(bpm - 12.0)).toBeLessThanOrEqual(0.3);
    }
    expect(results.breath12.trustClasses).not.toContain("tier1_sub_cycle_phase_lock");
    expect(results.flatNoise.lockedCount).toBe(0);
    expect(results.flatNoise.trustClasses).toEqual(["tier3_observational"]);
    expect(results.silence.lockedCount).toBe(0);
    expect(results.clipped.lockedCount).toBe(0);

    const postCapture = requests.slice(preCaptureCount);
    expect(
      postCapture.every(
        (r) =>
          r.method === "GET" &&
          (r.url.endsWith("/runtime-module-integrity.json") ||
            /\/_next\/static\/worklets\/breath-mic-worklet\.[0-9a-f]{16}\.js$/.test(r.url)),
      ),
    ).toBe(true);
  });

  test("delivers verified frames on /breathe into the local SensorBus consumer and cleans up on Stop", async ({
    page,
  }) => {
    await stubAuthenticatedBreatheRoutes(page);
    await installSyntheticMicTracker(page, 0.2); // 12 bpm synthetic airflow

    await page.goto("/breathe", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Enable Acoustic Breath Sensor" }).click();
    await expect(page.getByRole("button", { name: "Stop Acoustic Sensor" })).toBeVisible();

    const consumer = page.getByTestId("breathe-sensor-bus-consumer");
    await expect(consumer).toBeVisible();
    await expect(consumer).toContainText("browser:acoustic-breath:");

    await page.getByRole("button", { name: "Stop Acoustic Sensor" }).click();
    await expect(page.getByRole("button", { name: "Enable Acoustic Breath Sensor" })).toBeVisible();
    await expect(consumer).toHaveCount(0);

    const state = await page.evaluate(() => {
      const win = window as unknown as {
        __fluctaraMicTracks: MediaStreamTrack[];
        __fluctaraCaptureContexts: AudioContext[];
      };
      return {
        trackStates: win.__fluctaraMicTracks.map((t) => t.readyState),
        contextStates: win.__fluctaraCaptureContexts.map((c) => c.state),
      };
    });
    expect(state.trackStates.length).toBeGreaterThan(0);
    expect(state.trackStates.every((s) => s === "ended")).toBe(true);
    expect(state.contextStates.every((s) => s === "closed")).toBe(true);
  });

  test("stops microphone tracks and closes AudioContext when navigating away during a delayed worklet fetch", async ({
    page,
  }) => {
    await stubAuthenticatedBreatheRoutes(page);
    await installSyntheticMicTracker(page, 0.2);

    let releaseWorklet!: () => void;
    const workletBlocked = new Promise<void>((resolve) => {
      releaseWorklet = resolve;
    });
    let interceptedCount = 0;

    await page.route("**/_next/static/worklets/breath-mic-worklet.*.js", async (route) => {
      interceptedCount += 1;
      await workletBlocked;
      await route.continue();
    });

    await page.goto("/breathe", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Enable Acoustic Breath Sensor" }).click();
    await expect(page.getByRole("button", { name: "Cancel Startup" })).toBeVisible();

    // Wait until getUserMedia has acquired a live track and the worklet request is in flight.
    await expect
      .poll(async () => {
        const calls = await page.evaluate(
          () => (window as unknown as { __fluctaraGetUserMediaCalls: number }).__fluctaraGetUserMediaCalls,
        );
        return calls > 0 && interceptedCount > 0;
      })
      .toBe(true);

    // Navigate away via in-app route link while the worklet fetch is still pending.
    const sessionLink = page.locator('a[href="/session"]').first();
    await sessionLink.click();
    await page.waitForURL("**/session**");

    // Now release the delayed HTTP response and prove zero tracks or AudioContexts remain active.
    releaseWorklet();
    await page.waitForTimeout(300);

    const leaked = await page.evaluate(() => {
      const win = window as unknown as {
        __fluctaraMicTracks: MediaStreamTrack[];
        __fluctaraCaptureContexts: AudioContext[];
      };
      return {
        trackStates: win.__fluctaraMicTracks.map((t) => t.readyState),
        contextStates: win.__fluctaraCaptureContexts.map((c) => c.state),
      };
    });
    expect(leaked.trackStates.length).toBeGreaterThan(0);
    expect(leaked.trackStates.every((s) => s === "ended")).toBe(true);
    expect(leaked.contextStates.every((s) => s === "closed")).toBe(true);
  });

  test("refuses a tampered breath-mic-worklet module before registration and releases microphone immediately", async ({
    page,
  }) => {
    await stubAuthenticatedBreatheRoutes(page);
    await installSyntheticMicTracker(page, 0.2);

    await page.route("**/_next/static/worklets/breath-mic-worklet.*.js", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/javascript",
        body: "// tampered worklet payload\n",
      });
    });

    await page.goto("/breathe", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Enable Acoustic Breath Sensor" }).click();
    await expect(page.getByRole("region", { name: "Acoustic breath microphone sensor" }).getByRole("alert")).toContainText(/integrity check/i);

    const state = await page.evaluate(() => {
      const win = window as unknown as {
        __fluctaraMicTracks: MediaStreamTrack[];
        __fluctaraCaptureContexts: AudioContext[];
      };
      return {
        trackStates: win.__fluctaraMicTracks.map((t) => t.readyState),
        contextStates: win.__fluctaraCaptureContexts.map((c) => c.state),
      };
    });
    expect(state.trackStates.length).toBeGreaterThan(0);
    expect(state.trackStates.every((s) => s === "ended")).toBe(true);
    expect(state.contextStates.every((s) => s === "closed")).toBe(true);
  });

  test("stops a late-arriving microphone track when Cancel Startup is clicked before getUserMedia resolves", async ({
    page,
  }) => {
    await stubAuthenticatedBreatheRoutes(page);
    await page.addInitScript(() => {
      const win = window as unknown as {
        __lateTracks: MediaStreamTrack[];
        __lateContexts: AudioContext[];
        __resolveLateGum?: () => void;
      };
      win.__lateTracks = [];
      win.__lateContexts = [];
      const NativeAudioContext = window.AudioContext;
      class TrackedCtx extends NativeAudioContext {
        constructor(options?: AudioContextOptions) {
          super(options);
          win.__lateContexts.push(this);
        }
      }
      Object.defineProperty(window, "AudioContext", {
        configurable: true,
        writable: true,
        value: TrackedCtx,
      });
      Object.defineProperty(navigator, "mediaDevices", {
        configurable: true,
        value: {
          getUserMedia: () =>
            new Promise<MediaStream>((resolve) => {
              win.__resolveLateGum = () => {
                const synthCtx = new NativeAudioContext();
                const dest = synthCtx.createMediaStreamDestination();
                const osc = synthCtx.createOscillator();
                osc.connect(dest);
                osc.start();
                for (const track of dest.stream.getTracks()) {
                  const origStop = track.stop.bind(track);
                  track.stop = () => {
                    origStop();
                    void synthCtx.close().catch(() => undefined);
                  };
                  win.__lateTracks.push(track);
                }
                resolve(dest.stream);
              };
            }),
        },
      });
    });

    await page.goto("/breathe", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Enable Acoustic Breath Sensor" }).click();
    await expect(page.getByRole("button", { name: "Cancel Startup" })).toBeVisible();

    await page.getByRole("button", { name: "Cancel Startup" }).click();
    await expect(page.getByRole("button", { name: "Enable Acoustic Breath Sensor" })).toBeVisible();

    await page.evaluate(() => {
      (window as unknown as { __resolveLateGum?: () => void }).__resolveLateGum?.();
    });
    await page.waitForTimeout(250);

    const lateState = await page.evaluate(() => {
      const win = window as unknown as {
        __lateTracks: MediaStreamTrack[];
        __lateContexts: AudioContext[];
      };
      return {
        tracks: win.__lateTracks.map((t) => t.readyState),
        contexts: win.__lateContexts.length,
      };
    });
    expect(lateState.tracks).toEqual(["ended"]);
    expect(lateState.contexts).toBe(0);
  });

  test("advances /breathe visual pacer phase under continuous oscillating valid acoustic cadence reports", async ({
    page,
  }) => {
    await page.route("**/api/**", async (route) => {
      const url = route.request().url();
      if (url.includes("/auth/me")) {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(MOCK_USER),
        });
        return;
      }
      if (url.includes("/breath") || url.includes("/pacer")) {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            patterns: {
              fast: {
                id: "fast",
                name: "Fast Cadence",
                description: "Short test cycle",
                inhale: 1.0,
                hold_in: 0,
                exhale: 1.0,
                hold_out: 0,
                frequency_hz: 0.5,
                breaths_per_min: 6,
                benefits: [],
                recommended_for: [],
              },
            },
          }),
        });
        return;
      }
      if (url.includes("/calibration/passport")) {
        await route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
        return;
      }
      await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
    });

    await page.addInitScript(() => {
      const win = window as unknown as { __emitOscTick?: (bpm: number) => void; __tickSeq?: number };
      win.__tickSeq = 0;
      class FakeBreathWorklet extends EventTarget {
        port = {
          onmessage: null as ((ev: { data: unknown }) => void) | null,
          postMessage: () => undefined,
        };
        constructor() {
          super();
          win.__emitOscTick = (bpm: number) => {
            win.__tickSeq = (win.__tickSeq ?? 0) + 1;
            this.port.onmessage?.({
              data: {
                type: "breath_frame",
                frame: win.__tickSeq * 2400,
                timestampSec: win.__tickSeq * 0.05,
                envelopeRms: 0.08,
                breathRateBpm: bpm,
                phaseRad: (win.__tickSeq * 0.1) % (2 * Math.PI),
                snrDb: 12.0,
                quality: 0.9,
                valid: true,
                reason: "locked",
                trustClass: "tier2_macro_control",
              },
            });
          };
        }
        connect() {
          return this;
        }
        disconnect() {
          return undefined;
        }
      }
      Object.defineProperty(window, "AudioWorkletNode", {
        configurable: true,
        writable: true,
        value: FakeBreathWorklet,
      });
      const proto = AudioNode.prototype as unknown as {
        connect: (...args: unknown[]) => unknown;
      };
      const origConnect = proto.connect;
      proto.connect = function (this: AudioNode, dest: unknown, ...rest: unknown[]) {
        if (dest instanceof FakeBreathWorklet) return dest;
        return origConnect.apply(this, [dest, ...rest]);
      };
      const NativeCtx = window.AudioContext;
      class StubAddModuleCtx extends NativeCtx {
        override get audioWorklet(): AudioWorklet {
          return { addModule: async () => undefined } as unknown as AudioWorklet;
        }
      }
      Object.defineProperty(window, "AudioContext", {
        configurable: true,
        writable: true,
        value: StubAddModuleCtx,
      });
      Object.defineProperty(navigator, "mediaDevices", {
        configurable: true,
        value: {
          getUserMedia: async () => {
            const synthCtx = new NativeCtx();
            const dest = synthCtx.createMediaStreamDestination();
            return dest.stream;
          },
        },
      });
    });

    await page.goto("/breathe", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Start" }).click();
    await expect(page.getByTestId("pacer-circle")).toHaveText("Breathe in");

    await page.getByRole("button", { name: "Enable Acoustic Breath Sensor" }).click();
    await expect(page.getByRole("button", { name: "Stop Acoustic Sensor" })).toBeVisible();

    await page.evaluate(() => {
      (window as unknown as { __emitOscTick?: (bpm: number) => void }).__emitOscTick?.(6.12);
    });
    const checkbox = page.getByRole("checkbox", { name: /Adapt pacer tempo to acoustic cadence/i });
    await checkbox.click();

    for (let i = 0; i < 30; i++) {
      const bpm = i % 2 === 0 ? 5.88 : 6.12;
      await page.evaluate((v) => {
        (window as unknown as { __emitOscTick?: (b: number) => void }).__emitOscTick?.(v);
      }, bpm);
      await page.waitForTimeout(50);
    }

    await expect(page.getByTestId("pacer-circle")).toHaveText("Breathe out");
    await page.getByRole("button", { name: "Stop Acoustic Sensor" }).click();
  });
});
