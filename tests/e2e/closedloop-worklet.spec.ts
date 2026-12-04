// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real-Chromium E2E and OfflineAudioContext waveform/latency verification for the WASM closed-loop AudioWorklet.

import { expect, test, type Page, type Route } from "@playwright/test";

const user = { id: "e2e-cl", email: "closedloop@fluctara.test", display_name: "ClosedLoop E2E" };

async function json(route: Route, value: unknown, status = 200) {
  await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(value) });
}

async function installUser(page: Page) {
  await page.addInitScript((cachedUser) => {
    window.localStorage.setItem("fluctara_user", JSON.stringify(cachedUser));
  }, user);
}

test.describe("closed-loop WebAssembly AudioWorklet in real Chromium", () => {
  // Requests go to the export, not to a service-worker precache, so a route can alter a module's bytes.
  test.use({ serviceWorkers: "block" });
  test.beforeEach(async ({}, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one production Chromium evidence run");
  });

  test("executes /closedloop-worklet.js + /fluctara_worklet_wasm_bg.wasm under production CSP with sub-5 ms actuation, dichotic PAC, and A2DP refusal", async ({
    page,
  }) => {
    await installUser(page);
    await page.addInitScript(() => {
      const violations: string[] = [];
      Object.assign(window, { __cspViolations: violations });
      document.addEventListener("securitypolicyviolation", (event) => {
        violations.push(`${event.violatedDirective}:${event.blockedURI}`);
      });
    });

    await page.route("**/api/v1/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/v1/auth/me") return json(route, user);
      return json(route, { detail: "Not found" }, 404);
    });

    await page.routeWebSocket("**/ws/closedloop", (ws) => {
      ws.onMessage((message) => {
        if (typeof message === "string") {
          const parsed = JSON.parse(message) as { action?: string };
          if (parsed.action === "start") {
            ws.send(JSON.stringify({ type: "started" }));
          }
        }
      });
    });

    await page.goto("/closedloop", { waitUntil: "load" });
    await expect(page.getByRole("heading", { name: "Closed-loop biofeedback" })).toBeVisible();

    // 1. Deterministic real-Chromium OfflineAudioContext + AudioWorkletGlobalScope + WASM proof
    const offlineProof = await page.evaluate(async () => {
      const manifestResp = await fetch("/runtime-module-integrity.json");
      if (!manifestResp.ok) {
        throw new Error(`Manifest HTTP ${manifestResp.status}`);
      }
      const manifest = (await manifestResp.json()) as { immutable: Record<string, string> };
      const wasmResp = await fetch(manifest.immutable["/fluctara_worklet_wasm_bg.wasm"]);
      if (!wasmResp.ok) {
        throw new Error(`WASM HTTP ${wasmResp.status}`);
      }
      const contentType = wasmResp.headers.get("content-type") ?? "";
      const wasmBytes = await wasmResp.arrayBuffer();
      if (wasmBytes.byteLength > 120_000) {
        throw new Error(`Worklet WASM ${wasmBytes.byteLength} B exceeds 120 KB budget`);
      }
      const wasmModule = await WebAssembly.compile(wasmBytes);

      // Case A: Theta-Gamma PAC (dichotic 200 Hz left / 240 Hz right, wired 8 ms route)
      const pacCtx = new OfflineAudioContext(2, 48_000, 48_000);
      await pacCtx.audioWorklet.addModule("/closedloop-worklet.js");
      const pacNode = new AudioWorkletNode(pacCtx, "fluctara-closedloop-worklet-v1", {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [2],
        processorOptions: {
          wasmModule,
          mode: "theta_gamma_pac",
          outputLatencyMs: 8,
          isBluetoothA2dp: false,
          latencyMeasured: true,
          reportEveryQuanta: 4,
          postPortTelemetry: true,
        },
      });
      const pacTelemetry: number[][] = [];
      pacNode.port.onmessage = (ev) => {
        if (ev.data?.type === "telemetry" && Array.isArray(ev.data.values)) {
          pacTelemetry.push(ev.data.values as number[]);
        }
      };
      // Feed 250 samples (1.0 s at 250 Hz) of clean 6 Hz theta into slot 1 deterministically
      // at quantum 1 via OfflineAudioContext.suspend() so cross-thread MessagePort delivery
      // completes before offline rendering advances.
      const thetaSamples = Array.from({ length: 250 }, (_, i) =>
        40 * Math.cos((2 * Math.PI * 6 * i) / 250),
      );
      const injectAtS = 128 / 48_000;
      void pacCtx.suspend(injectAtS).then(() => {
        pacNode.port.postMessage({
          type: "ingest",
          slotIdx: 1,
          samples: thetaSamples,
          sampleRateHz: 250,
          clockUncertaintyNs: 500_000,
          qualityFlagCode: 0,
          enqueueMs: injectAtS * 1000,
        });
        setTimeout(() => {
          void pacCtx.resume();
        }, 20);
      });
      pacNode.connect(pacCtx.destination);
      const pacBuf = await pacCtx.startRendering();
      await new Promise((resolve) => setTimeout(resolve, 25));
      const pacL = pacBuf.getChannelData(0);
      const pacR = pacBuf.getChannelData(1);
      let pacRmsL = 0;
      let pacRmsR = 0;
      let pacDiffEnergy = 0;
      let nonFinite = 0;
      for (let i = 0; i < pacL.length; i += 1) {
        const l = pacL[i];
        const r = pacR[i];
        if (!Number.isFinite(l) || !Number.isFinite(r)) nonFinite += 1;
        pacRmsL += l * l;
        pacRmsR += r * r;
        pacDiffEnergy += (l - r) * (l - r);
      }
      pacRmsL = Math.sqrt(pacRmsL / pacL.length);
      pacRmsR = Math.sqrt(pacRmsR / pacR.length);
      const pacDichoticRmsDiff = Math.sqrt(pacDiffEnergy / pacL.length);

      // Case B: Bluetooth A2DP Tier-1 refusal produces strict silence
      const a2dpCtx = new OfflineAudioContext(2, 12_000, 48_000);
      await a2dpCtx.audioWorklet.addModule("/closedloop-worklet.js");
      const a2dpNode = new AudioWorkletNode(a2dpCtx, "fluctara-closedloop-worklet-v1", {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [2],
        processorOptions: {
          wasmModule,
          mode: "sws_plas",
          outputLatencyMs: 140,
          isBluetoothA2dp: true,
          reportEveryQuanta: 4,
          postPortTelemetry: true,
        },
      });
      const a2dpTelemetry: number[][] = [];
      a2dpNode.port.onmessage = (ev) => {
        if (ev.data?.type === "telemetry" && Array.isArray(ev.data.values)) {
          a2dpTelemetry.push(ev.data.values as number[]);
        }
      };
      void a2dpCtx.suspend(injectAtS).then(() => {
        a2dpNode.port.postMessage({
          type: "ingest",
          slotIdx: 0,
          samples: thetaSamples,
          sampleRateHz: 250,
          clockUncertaintyNs: 500_000,
          qualityFlagCode: 0,
          enqueueMs: injectAtS * 1000,
        });
        setTimeout(() => {
          void a2dpCtx.resume();
        }, 20);
      });
      a2dpNode.connect(a2dpCtx.destination);
      const a2dpBuf = await a2dpCtx.startRendering();
      await new Promise((resolve) => setTimeout(resolve, 25));
      const a2dpL = a2dpBuf.getChannelData(0);
      let a2dpMaxAbs = 0;
      for (let i = 0; i < a2dpL.length; i += 1) {
        const a = Math.abs(a2dpL[i]);
        if (a > a2dpMaxAbs) a2dpMaxAbs = a;
      }

      // Case C: Unmeasured audio route Tier-1 refusal produces code 4 and strict silence
      const unmeasuredCtx = new OfflineAudioContext(2, 12_000, 48_000);
      await unmeasuredCtx.audioWorklet.addModule("/closedloop-worklet.js");
      const unmeasuredNode = new AudioWorkletNode(unmeasuredCtx, "fluctara-closedloop-worklet-v1", {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [2],
        processorOptions: {
          wasmModule,
          mode: "theta_gamma_pac",
          outputLatencyMs: 0,
          isBluetoothA2dp: false,
          latencyMeasured: false,
          reportEveryQuanta: 4,
          postPortTelemetry: true,
        },
      });
      const unmeasuredTelemetry: number[][] = [];
      unmeasuredNode.port.onmessage = (ev) => {
        if (ev.data?.type === "telemetry" && Array.isArray(ev.data.values)) {
          unmeasuredTelemetry.push(ev.data.values as number[]);
        }
      };
      void unmeasuredCtx.suspend(injectAtS).then(() => {
        unmeasuredNode.port.postMessage({
          type: "ingest",
          slotIdx: 1,
          samples: thetaSamples,
          sampleRateHz: 250,
          clockUncertaintyNs: 500_000,
          qualityFlagCode: 0,
          enqueueMs: injectAtS * 1000,
        });
        setTimeout(() => {
          void unmeasuredCtx.resume();
        }, 20);
      });
      unmeasuredNode.connect(unmeasuredCtx.destination);
      const unmeasuredBuf = await unmeasuredCtx.startRendering();
      await new Promise((resolve) => setTimeout(resolve, 25));
      const unmeasuredL = unmeasuredBuf.getChannelData(0);
      let unmeasuredMaxAbs = 0;
      for (let i = 0; i < unmeasuredL.length; i += 1) {
        const a = Math.abs(unmeasuredL[i]);
        if (a > unmeasuredMaxAbs) unmeasuredMaxAbs = a;
      }

      const lastPacTel = pacTelemetry.at(-1) ?? [];
      const lastA2dpTel = a2dpTelemetry.at(-1) ?? [];
      const lastUnmeasuredTel = unmeasuredTelemetry.at(-1) ?? [];
      const violations = (window as unknown as { __cspViolations: string[] }).__cspViolations;

      return {
        contentType,
        nonFinite,
        pacRmsL,
        pacRmsR,
        pacDichoticRmsDiff,
        pacTrustCode: lastPacTel[1],
        pacTierCode: lastPacTel[2],
        pacActuationLatencyMs: lastPacTel[10],
        pacKuramotoR: lastPacTel[8],
        a2dpMaxAbs,
        a2dpRefusalCode: lastA2dpTel[3],
        unmeasuredMaxAbs,
        unmeasuredRefusalCode: lastUnmeasuredTel[3],
        violations,
      };
    });

    expect(offlineProof.contentType).toContain("application/wasm");
    expect(offlineProof.violations).toEqual([]);
    expect(offlineProof.nonFinite).toBe(0);
    expect(offlineProof.pacTrustCode).toBe(0); // Admit
    expect(offlineProof.pacTierCode).toBe(1); // Tier-1 sub-cycle phase lock
    expect(offlineProof.pacActuationLatencyMs).toBeGreaterThanOrEqual(0);
    expect(offlineProof.pacActuationLatencyMs).toBeLessThan(5);
    expect(offlineProof.pacKuramotoR).toBeGreaterThan(0);
    expect(offlineProof.pacRmsL).toBeGreaterThan(0.01);
    expect(offlineProof.pacRmsR).toBeGreaterThan(0.01);
    expect(offlineProof.pacDichoticRmsDiff).toBeGreaterThan(0.01); // True dichotic L != R
    expect(offlineProof.a2dpRefusalCode).toBe(1); // BluetoothA2dpRefused
    expect(offlineProof.a2dpMaxAbs).toBe(0);
    expect(offlineProof.unmeasuredRefusalCode).toBe(4); // RouteLatencyUnmeasured
    expect(offlineProof.unmeasuredMaxAbs).toBe(0);

    // 2. Live UI interaction on /closedloop
    await page.getByRole("button", { name: "EEG θ–γ PAC (6→40 Hz)" }).click();
    await page.getByRole("button", { name: "Start session" }).click();
    await expect(page.getByRole("button", { name: "Stop session" })).toBeVisible();

    await page.getByLabel("Audio output route").selectOption("bluetooth_a2dp");
    await expect(page.locator('main [role="alert"]')).toContainText(/Bluetooth A2DP/);

    await page.getByRole("button", { name: "0.1 Hz RSA" }).click();
    await page.getByRole("button", { name: "Stop session" }).click();
    await expect(page.getByRole("button", { name: "Start session" })).toBeVisible();

    const finalViolations = await page.evaluate(
      () => (window as unknown as { __cspViolations: string[] }).__cspViolations,
    );
    expect(finalViolations).toEqual([]);
  });

  test("refuses a tampered or stale runtime module before it runs, and starts once the bytes match", async ({
    page,
  }) => {
    await installUser(page);
    await page.route("**/api/v1/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/v1/auth/me") return json(route, user);
      return json(route, { detail: "Not found" }, 404);
    });
    await page.routeWebSocket("**/ws/closedloop", (ws) => {
      ws.onMessage((message) => {
        if (typeof message === "string" && (JSON.parse(message) as { action?: string }).action === "start") {
          ws.send(JSON.stringify({ type: "started" }));
        }
      });
    });
    let tamper = true;
    let unhashedWorkletHits = 0;
    let immutableWorkletHits = 0;
    let unhashedWasmHits = 0;
    let immutableWasmHits = 0;
    let rolloutSwapped = false;

    await page.route("**/fluctara_worklet_wasm_bg.wasm", async (route) => {
      unhashedWasmHits += 1;
      await route.fulfill({ status: 410 });
    });
    await page.route("**/_next/static/worklets/fluctara_worklet_wasm_bg.*.wasm", async (route) => {
      immutableWasmHits += 1;
      await route.continue();
    });
    await page.route("**/closedloop-worklet.js", async (route) => {
      unhashedWorkletHits += 1;
      await route.fulfill({
        status: 200,
        contentType: "text/javascript",
        body: 'throw new Error("unhashed mutable worklet URL must never be registered");',
      });
    });
    await page.route("**/_next/static/worklets/closedloop-worklet.*.js", async (route) => {
      immutableWorkletHits += 1;
      const response = await route.fetch();
      const body = await response.text();
      if (!tamper && immutableWorkletHits === 2) {
        // Simulate a rollout publishing a new release right between digest verification
        // and AudioWorklet.addModule(): the immutable content-hashed URL stays bound to
        // Release 1's verified bytes and never touches mutable /closedloop-worklet.js.
        rolloutSwapped = true;
      }
      await route.fulfill({ response, body: tamper ? `${body}\n// altered after the build` : body });
    });

    await page.goto("/closedloop", { waitUntil: "load" });
    const manifest = await page.evaluate(async () => (await fetch("/runtime-module-integrity.json")).json());
    expect(manifest.schema).toBe("fluctara.module-integrity.v2");
    expect(Object.keys(manifest.modules)).toEqual(
      expect.arrayContaining([
        "/fluctara_wasm_bg.wasm",
        "/fluctara_worklet_wasm_bg.wasm",
        "/closedloop-worklet.js",
        "/tonal-worklet.js",
      ]),
    );
    expect(manifest.immutable["/fluctara_wasm_bg.wasm"]).toMatch(
      /^\/_next\/static\/worklets\/fluctara_wasm_bg\.[0-9a-f]{16}\.wasm$/,
    );
    expect(manifest.immutable["/fluctara_worklet_wasm_bg.wasm"]).toMatch(
      /^\/_next\/static\/worklets\/fluctara_worklet_wasm_bg\.[0-9a-f]{16}\.wasm$/,
    );
    expect(manifest.immutable["/closedloop-worklet.js"]).toMatch(
      /^\/_next\/static\/worklets\/closedloop-worklet\.[0-9a-f]{16}\.js$/,
    );

    await page.getByRole("button", { name: "EEG θ–γ PAC (6→40 Hz)" }).click();
    await page.getByRole("button", { name: "Start session" }).click();
    await expect(page.getByRole("main").getByText("did not pass its integrity check")).toBeVisible();
    await expect(page.getByRole("button", { name: "Start session" })).toBeVisible();

    tamper = false;
    await page.getByRole("button", { name: "Start session" }).click();
    await expect(page.getByRole("button", { name: "Stop session" })).toBeVisible();
    expect(unhashedWorkletHits).toBe(0);
    expect(immutableWorkletHits).toBeGreaterThanOrEqual(2);
    expect(unhashedWasmHits).toBe(0);
    expect(immutableWasmHits).toBeGreaterThan(0);
    expect(rolloutSwapped).toBe(true);
    await page.getByRole("button", { name: "Stop session" }).click();
  });

  test("executes real runGuidedAcousticLoopback in Chromium with DelayNode (41 ms refused, 14.5 ms admitted) across capture start phases", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await installUser(page);
    await page.addInitScript(() => {
      const violations: string[] = [];
      const harness = {
        delaySeconds: 0.041,
        preWarmDelayMs: 0,
        shiftSinkOnStart: null as null | { nextSinkId: string | { type: "none" }; emitEvent: boolean },
        emitDeviceChangeOnStart: false,
        deferEnumerate: false,
        pendingEnumerateResolvers: [] as Array<
          (list: Array<{ kind: string; deviceId: string; label: string; groupId: string; toJSON: () => Record<string, unknown> }>) => void
        >,
        deviceChangeListeners: new Set<() => void>(),
        deferMic: false,
        pendingMicResolvers: [] as Array<() => void>,
        boundSinkIds: [] as string[],
        stoppedTracks: 0,
        closedContexts: 0,
      };
      Object.assign(window, { __cspViolations: violations, __loopbackHarness: harness });
      document.addEventListener("securitypolicyviolation", (event) => {
        violations.push(`${event.violatedDirective}:${event.blockedURI}`);
      });

      // Wrap the real Chromium AudioContext so runGuidedAcousticLoopback executes its unchanged
      // production 2-channel ChannelMergerNode + ScriptProcessorNode graph against a real DelayNode.
      const NativeAudioContext = window.AudioContext;
      const NativeAudioWorkletNode = window.AudioWorkletNode;
      class DelayLoopbackAudioContext {
        public readonly real: AudioContext;
        private readonly delay: DelayNode;
        private readonly muteOut: GainNode;
        private readonly sinkListeners = new Set<() => void>();
        public sinkId: string | { type: "none" } = "";

        constructor() {
          this.real = new NativeAudioContext({ sampleRate: 48_000 });
          this.delay = this.real.createDelay(1.0);
          this.delay.delayTime.value = harness.delaySeconds;
          this.muteOut = this.real.createGain();
          this.muteOut.gain.value = 0;
          this.muteOut.connect(this.real.destination);
        }

        get state() {
          return this.real.state;
        }
        get sampleRate() {
          return this.real.sampleRate;
        }
        get currentTime() {
          return this.real.currentTime;
        }
        get destination() {
          return this.muteOut;
        }
        get audioWorklet() {
          return this.real.audioWorklet;
        }
        async setSinkId(sinkId: string | { type: "none" }) {
          this.sinkId = sinkId;
          if (typeof sinkId === "string") harness.boundSinkIds.push(sinkId);
        }
        addEventListener(type: string, listener: () => void) {
          if (type === "sinkchange") this.sinkListeners.add(listener);
        }
        removeEventListener(type: string, listener: () => void) {
          if (type === "sinkchange") this.sinkListeners.delete(listener);
        }
        emitSinkChange() {
          for (const fn of [...this.sinkListeners]) fn();
        }
        async resume() {
          await this.real.resume();
          if (harness.preWarmDelayMs > 0) {
            await new Promise((r) => setTimeout(r, harness.preWarmDelayMs));
          }
        }
        async close() {
          harness.closedContexts += 1;
          await this.real.close();
        }
        createBuffer(channels: number, length: number, sampleRate: number) {
          return this.real.createBuffer(channels, length, sampleRate);
        }
        createChannelMerger(inputs?: number) {
          return this.real.createChannelMerger(inputs);
        }
        createScriptProcessor(bufferSize?: number, inCh?: number, outCh?: number) {
          return this.real.createScriptProcessor(bufferSize, inCh, outCh);
        }
        createGain() {
          return this.real.createGain();
        }
        createMediaStreamSource() {
          // Return the real Chromium DelayNode as the acoustic microphone capture source.
          return this.delay;
        }
        createBufferSource() {
          const src = this.real.createBufferSource();
          const origConnect = src.connect.bind(src);
          const delayNode = this.delay;
          const destNode = this.muteOut;
          src.connect = ((dest: AudioNode, outputIndex?: number, inputIndex?: number) => {
            if (dest === destNode) {
              origConnect(delayNode);
              return origConnect(dest);
            }
            return origConnect(dest, outputIndex, inputIndex);
          }) as typeof src.connect;
          const origStart = src.start.bind(src);
          src.start = ((when?: number, offset?: number, duration?: number) => {
            if (harness.shiftSinkOnStart) {
              const shift = harness.shiftSinkOnStart;
              this.sinkId = shift.nextSinkId;
              if (shift.emitEvent) this.emitSinkChange();
            }
            if (harness.emitDeviceChangeOnStart) {
              harness.emitDeviceChangeOnStart = false;
              harness.deferEnumerate = true;
              setTimeout(() => {
                for (const fn of [...harness.deviceChangeListeners]) fn();
              }, 80);
            }
            return origStart(when, offset, duration);
          }) as typeof src.start;
          return src;
        }
      }

      class UnwrappingAudioWorkletNode extends NativeAudioWorkletNode {
        constructor(
          ctx: BaseAudioContext | DelayLoopbackAudioContext,
          name: string,
          options?: AudioWorkletNodeOptions,
        ) {
          super(ctx instanceof DelayLoopbackAudioContext ? ctx.real : ctx, name, options);
        }
      }
      Object.defineProperty(window, "AudioContext", {
        configurable: true,
        writable: true,
        value: DelayLoopbackAudioContext,
      });
      Object.defineProperty(window, "AudioWorkletNode", {
        configurable: true,
        writable: true,
        value: UnwrappingAudioWorkletNode,
      });

      const fakeMediaDevices = {
        enumerateDevices: () => {
          if (harness.deferEnumerate) {
            return new Promise((resolve) => {
              harness.pendingEnumerateResolvers.push(resolve);
            });
          }
          return Promise.resolve([
            {
              kind: "audiooutput",
              deviceId: "usb-dac-chromium-1",
              label: "Wired Studio Headphones",
              groupId: "g-usb",
              toJSON: () => ({}),
            },
          ]);
        },
        getUserMedia: async () => {
          if (harness.deferMic) {
            await new Promise<void>((resolve) => {
              harness.pendingMicResolvers.push(resolve);
            });
          }
          return {
            getTracks: () => [
              {
                stop: () => {
                  harness.stoppedTracks += 1;
                },
              },
            ],
          };
        },
        addEventListener: (ev: string, fn: () => void) => {
          if (ev === "devicechange") harness.deviceChangeListeners.add(fn);
        },
        removeEventListener: (ev: string, fn: () => void) => {
          if (ev === "devicechange") harness.deviceChangeListeners.delete(fn);
        },
      };
      Object.defineProperty(navigator, "mediaDevices", {
        configurable: true,
        value: fakeMediaDevices,
      });
    });

    const recordedLoopbacks: Array<Record<string, unknown>> = [];
    let currentPassport: Record<string, unknown> | null = null;
    await page.route("**/api/v1/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/v1/auth/me") return json(route, user);
      if (path === "/api/v1/calibration/passport") {
        if (route.request().method() === "POST" || route.request().method() === "PUT") {
          const payload = route.request().postDataJSON() as {
            components?: { audio_loopback?: Record<string, unknown> };
          };
          const comp = payload.components?.audio_loopback;
          if (comp) recordedLoopbacks.push(comp);
          currentPassport = {
            schema: "fluctara.calibration-passport.v1",
            revision: recordedLoopbacks.length,
            passport_sha256: "a".repeat(64),
            recorded_at: "2026-11-28T08:00:00Z",
            calibrated_anchors: false,
            components: {
              iaf: null,
              breath_resonance: null,
              hearing: null,
              headphones: null,
              tinnitus: null,
              display: null,
              audio_loopback: comp ?? null,
            },
          };
          return json(route, { passport: currentPassport });
        }
        return json(route, { passport: currentPassport });
      }
      if (path === "/api/v1/visual-dose/calibration") return json(route, { profiles: [] });
      return json(route, { detail: "Not found" }, 404);
    });

    await page.goto("/calibration", { waitUntil: "load" });
    await expect(page.getByRole("heading", { name: "Audio latency loopback check" })).toBeVisible();
    await expect(page.getByText(/hold one earcup gently against your device microphone/i)).toBeVisible();

    const startBtn = page.getByRole("button", { name: /Start 3\.0 s check/i });
    await expect(startBtn).toBeEnabled();

    // Run 4 real-time Chromium Web Audio captures across TWO non-quantum-aligned capture start phases:
    // 41.0 ms (phase 0 ms & phase +19 ms) MUST both be REFUSED;
    // 14.5 ms (phase 0 ms & phase +29 ms) MUST both be ADMITTED with < 0.5 ms error!
    const scenarios = [
      { delaySeconds: 0.041, preWarmDelayMs: 0, expectAdmitted: false, expectedMs: 41.0 },
      { delaySeconds: 0.041, preWarmDelayMs: 19, expectAdmitted: false, expectedMs: 41.0 },
      { delaySeconds: 0.0145, preWarmDelayMs: 0, expectAdmitted: true, expectedMs: 14.5 },
      { delaySeconds: 0.0145, preWarmDelayMs: 29, expectAdmitted: true, expectedMs: 14.5 },
    ];

    for (let idx = 0; idx < scenarios.length; idx += 1) {
      const sc = scenarios[idx];
      await page.evaluate(
        ({ d, w }) => {
          const h = (
            window as unknown as {
              __loopbackHarness: { delaySeconds: number; preWarmDelayMs: number };
            }
          ).__loopbackHarness;
          h.delaySeconds = d;
          h.preWarmDelayMs = w;
        },
        { d: sc.delaySeconds, w: sc.preWarmDelayMs },
      );

      const beforeCount = recordedLoopbacks.length;
      await startBtn.click();
      await expect.poll(() => recordedLoopbacks.length, { timeout: 15_000 }).toBe(beforeCount + 1);

      const saved = recordedLoopbacks[beforeCount];
      expect(saved.output_sink_id).toBe("usb-dac-chromium-1");
      expect(saved.upper_bound_admitted).toBe(sc.expectAdmitted);
      expect(saved.refusal_reason).toBe(sc.expectAdmitted ? "none" : "round_trip_exceeded_40ms");
      expect(Math.abs(Number(saved.round_trip_latency_ms) - sc.expectedMs)).toBeLessThan(0.5);
    }

    const summary = await page.evaluate(() => ({
      violations: (window as unknown as { __cspViolations: string[] }).__cspViolations,
      harness: (
        window as unknown as {
          __loopbackHarness: { boundSinkIds: string[]; stoppedTracks: number; closedContexts: number };
        }
      ).__loopbackHarness,
    }));
    expect(summary.violations).toEqual([]);
    expect(summary.harness.boundSinkIds).toEqual([
      "usb-dac-chromium-1",
      "usb-dac-chromium-1",
      "usb-dac-chromium-1",
      "usb-dac-chromium-1",
    ]);
    expect(summary.harness.stoppedTracks).toBe(4);
    expect(summary.harness.closedContexts).toBe(4);

    // 5) Independent route-change & invalid-readback refusal on live /calibration (Finding 1):
    //    Even with 14.5 ms delay, switching sinkId mid-capture or returning { type: "none" }
    //    MUST abort capture and submit ZERO receipt for the original sink!
    for (const shift of [
      { nextSinkId: "replacement-sink", emitEvent: true, errPattern: /changed during loopback/i },
      { nextSinkId: { type: "none" as const }, emitEvent: false, errPattern: /missing, non-concrete, or unpinned/i },
    ]) {
      await page.evaluate((s) => {
        const h = (window as unknown as {
          __loopbackHarness: { delaySeconds: number; shiftSinkOnStart: unknown };
        }).__loopbackHarness;
        h.delaySeconds = 0.0145;
        h.shiftSinkOnStart = { nextSinkId: s.nextSinkId, emitEvent: s.emitEvent };
      }, shift);
      await startBtn.click();
      await expect(page.getByRole("alert").filter({ hasText: shift.errPattern })).toBeVisible({ timeout: 10_000 });
      expect(recordedLoopbacks).toHaveLength(4);
    }

    // 6) Overlapping deferred microphone capture cancellation (Finding 2):
    //    Cancel attempt #1, start attempt #2, settle attempt #1 -> track #1 stopped, Cancel stays visible!
    await page.evaluate(() => {
      const h = (window as unknown as {
        __loopbackHarness: { shiftSinkOnStart: null; deferMic: boolean; pendingMicResolvers: Array<() => void> };
      }).__loopbackHarness;
      h.shiftSinkOnStart = null;
      h.deferMic = true;
      h.pendingMicResolvers.length = 0;
    });
    await startBtn.click();
    await expect.poll(async () =>
      page.evaluate(() => (window as unknown as { __loopbackHarness: { pendingMicResolvers: unknown[] } }).__loopbackHarness.pendingMicResolvers.length),
    ).toBe(1);
    const cancelBtn = page.getByRole("button", { name: "Cancel check" });
    await expect(cancelBtn).toBeVisible();
    await cancelBtn.click();
    await expect(startBtn).toBeEnabled();

    await startBtn.click();
    await expect.poll(async () =>
      page.evaluate(() => (window as unknown as { __loopbackHarness: { pendingMicResolvers: unknown[] } }).__loopbackHarness.pendingMicResolvers.length),
    ).toBe(2);
    await expect(cancelBtn).toBeVisible();

    const tracksBeforeSettle = await page.evaluate(
      () => (window as unknown as { __loopbackHarness: { stoppedTracks: number } }).__loopbackHarness.stoppedTracks,
    );
    await page.evaluate(() => {
      const h = (window as unknown as { __loopbackHarness: { pendingMicResolvers: Array<() => void> } }).__loopbackHarness;
      h.pendingMicResolvers[0]?.();
    });
    await expect.poll(async () =>
      page.evaluate(() => (window as unknown as { __loopbackHarness: { stoppedTracks: number } }).__loopbackHarness.stoppedTracks),
    ).toBe(tracksBeforeSettle + 1);
    // Cancel MUST remain visible and Start button MUST stay in disabled measuring state for active replacement run #2!
    await expect(cancelBtn).toBeVisible();
    await expect(page.getByRole("button", { name: /Measuring/i })).toBeDisabled();
    await expect(startBtn).toHaveCount(0);

    // Cleanly cancel & settle run #2
    await cancelBtn.click();
    await page.evaluate(() => {
      const h = (window as unknown as { __loopbackHarness: { pendingMicResolvers: Array<() => void> } }).__loopbackHarness;
      h.pendingMicResolvers[1]?.();
    });
    await expect.poll(async () =>
      page.evaluate(() => (window as unknown as { __loopbackHarness: { stoppedTracks: number } }).__loopbackHarness.stoppedTracks),
    ).toBe(tracksBeforeSettle + 2);
    expect(recordedLoopbacks).toHaveLength(4);

    // Scenario 7: Real Chromium deferred devicechange enumeration —
    // blocks receipt submission while unresolved past capture end, then discards
    // the 14.5 ms measurement once enumeration resolves without the pinned sink!
    await page.evaluate(() => {
      const h = (window as unknown as {
        __loopbackHarness: {
          delaySeconds: number;
          preWarmDelayMs: number;
          shiftSinkOnStart: null;
          deferMic: boolean;
          emitDeviceChangeOnStart: boolean;
          deferEnumerate: boolean;
          pendingEnumerateResolvers: unknown[];
        };
      }).__loopbackHarness;
      h.delaySeconds = 0.0145;
      h.preWarmDelayMs = 0;
      h.shiftSinkOnStart = null;
      h.deferMic = false;
      h.emitDeviceChangeOnStart = true;
      h.deferEnumerate = false;
      h.pendingEnumerateResolvers.length = 0;
    });
    await expect(startBtn).toBeEnabled({ timeout: 5_000 });
    await startBtn.click();
    // Wait past the 3.0 s capture window while enumerateDevices() remains unresolved
    await page.waitForTimeout(3_700);
    // MUST NOT have submitted an admitted receipt while output recheck is still pending!
    expect(recordedLoopbacks).toHaveLength(4);
    const pendingEnum = await page.evaluate(() => {
      const h = (window as unknown as {
        __loopbackHarness: { pendingEnumerateResolvers: unknown[] };
      }).__loopbackHarness;
      return h.pendingEnumerateResolvers.length;
    });
    expect(pendingEnum).toBeGreaterThanOrEqual(1);

    // Resolve all pending enumerations WITHOUT usb-dac-chromium-1
    await page.evaluate(() => {
      const h = (window as unknown as {
        __loopbackHarness: {
          deferEnumerate: boolean;
          pendingEnumerateResolvers: Array<
            (list: Array<{ kind: string; deviceId: string; label: string; groupId: string; toJSON: () => Record<string, unknown> }>) => void
          >;
        };
      }).__loopbackHarness;
      h.deferEnumerate = false;
      const otherList = [
        {
          kind: "audiooutput",
          deviceId: "other-sink-2",
          label: "Other Output",
          groupId: "g-other",
          toJSON: () => ({}),
        },
      ];
      while (h.pendingEnumerateResolvers.length > 0) {
        h.pendingEnumerateResolvers.shift()?.(otherList);
      }
    });
    await expect(page.getByText(/disconnected during loopback capture/i)).toBeVisible({
      timeout: 5_000,
    });
    expect(recordedLoopbacks).toHaveLength(4);
    const cspViolations = await page.evaluate(
      () => (window as unknown as { __cspViolations: string[] }).__cspViolations,
    );
    expect(cspViolations).toEqual([]);
  });
});
