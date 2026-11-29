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

  test("executes /closedloop-worklet.js + /fluctara_wasm_bg.wasm under production CSP with sub-5 ms actuation, dichotic PAC, and A2DP refusal", async ({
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
      const wasmResp = await fetch("/fluctara_wasm_bg.wasm");
      if (!wasmResp.ok) {
        throw new Error(`WASM HTTP ${wasmResp.status}`);
      }
      const contentType = wasmResp.headers.get("content-type") ?? "";
      const wasmModule = await WebAssembly.compile(await wasmResp.arrayBuffer());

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
    let rolloutSwapped = false;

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
    const manifest = await page.evaluate(async () => (await fetch("/module-integrity.json")).json());
    expect(manifest.schema).toBe("fluctara.module-integrity.v1");
    expect(Object.keys(manifest.modules)).toEqual(
      expect.arrayContaining(["/fluctara_wasm_bg.wasm", "/closedloop-worklet.js", "/tonal-worklet.js"]),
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
    expect(rolloutSwapped).toBe(true);
    await page.getByRole("button", { name: "Stop session" }).click();
  });
});
