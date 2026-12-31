// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Unit tests for cross-origin-isolated local-WASM default resolution

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  probeClosedLoopEnvironment,
  resolveInitialClosedLoopEngine,
} from "./closedloop-defaults";
import { assessAudioRouteLatency } from "./closedloop-worklet-engine";

describe("closedloop-defaults", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("defaults to local WebAssembly 0.1 Hz RSA when crossOriginIsolated with unmeasured route", () => {
    const res = resolveInitialClosedLoopEngine({
      crossOriginIsolated: true,
      hasSharedArrayBuffer: true,
      hasAudioWorklet: true,
      routeAssessment: null,
    });
    expect(res.engine).toBe("rsa_baroreflex");
    expect(res.localWasmCapable).toBe(true);
    expect(res.tier1Qualified).toBe(false);
    expect(res.tier1QualificationNote).toMatch(/sensor and audio delays together.*at most 40 ms/i);
    expect(res.tier1QualificationNote).toMatch(/loopback.*under 40 ms/i);
    expect(res.fallbackReason).toBeNull();
  });

  it.each(["sws_plas", "theta_gamma_pac"] as const)(
    "can start %s at a combined 40 ms but keeps RSA at a 40 ms loopback",
    (preferTier1Mode) => {
      const environment = {
        crossOriginIsolated: true,
        hasSharedArrayBuffer: true,
        hasAudioWorklet: true,
        preferTier1Mode,
      };
      const wired = { sampleRateHz: 48_000, transportKind: "wired" } as const;
      const combined = resolveInitialClosedLoopEngine({
        ...environment,
        routeAssessment: assessAudioRouteLatency({
          ...wired, calibratedLoopbackMs: 36, sensorLatencyMs: 4,
        }),
      });
      expect(combined.engine).toBe(preferTier1Mode);
      expect(combined.tier1QualificationNote).toBeNull();
      const refused = resolveInitialClosedLoopEngine({
        ...environment,
        routeAssessment: assessAudioRouteLatency({ ...wired, calibratedLoopbackMs: 40 }),
      });
      expect(refused.engine).toBe("rsa_baroreflex");
      expect(refused.tier1Qualified).toBe(false);
      expect(refused.tier1QualificationNote).toMatch(/loopback.*under 40 ms/i);
    },
  );

  it("refuses Tier-1 default when route assessment is unmeasured or Bluetooth A2DP", () => {
    const a2dp = assessAudioRouteLatency({
      baseLatencyS: 0.005,
      outputLatencyS: 0.01,
      sampleRateHz: 48_000,
      transportKind: "bluetooth_a2dp",
    });
    const refused = resolveInitialClosedLoopEngine({
      crossOriginIsolated: true,
      hasSharedArrayBuffer: true,
      hasAudioWorklet: true,
      preferTier1Mode: "sws_plas",
      routeAssessment: a2dp,
    });
    expect(refused.engine).toBe("rsa_baroreflex");
    expect(refused.tier1Qualified).toBe(false);
    expect(refused.tier1QualificationNote).toMatch(/Tier-1/);

    const qualified = assessAudioRouteLatency({
      baseLatencyS: 0.005,
      outputLatencyS: 0.01,
      sampleRateHz: 48_000,
      transportKind: "wired",
      sensorLatencyMs: 4,
    });
    const tier1 = resolveInitialClosedLoopEngine({
      crossOriginIsolated: true,
      hasSharedArrayBuffer: true,
      hasAudioWorklet: true,
      preferTier1Mode: "sws_plas",
      routeAssessment: qualified,
    });
    expect(tier1.engine).toBe("sws_plas");
    expect(tier1.localWasmCapable).toBe(true);
    expect(tier1.tier1Qualified).toBe(true);
    expect(tier1.tier1QualificationNote).toBeNull();
    expect(tier1.fallbackReason).toBeNull();
  });

  it("keeps 0.1 Hz RSA on a qualified wired route when no Tier-1 mode is preferred, without a boundary note", () => {
    const qualified = assessAudioRouteLatency({
      baseLatencyS: 0.005,
      outputLatencyS: 0.01,
      sampleRateHz: 48_000,
      transportKind: "wired",
      sensorLatencyMs: 4,
    });
    expect(qualified.tier1Admissible).toBe(true);
    for (const preferTier1Mode of [undefined, "rsa_baroreflex"] as const) {
      const res = resolveInitialClosedLoopEngine({
        crossOriginIsolated: true,
        hasSharedArrayBuffer: true,
        hasAudioWorklet: true,
        preferTier1Mode,
        routeAssessment: qualified,
      });
      expect(res).toEqual({
        engine: "rsa_baroreflex",
        localWasmCapable: true,
        tier1Qualified: true,
        tier1QualificationNote: null,
        fallbackReason: null,
      });
    }
  });

  it("falls back explicitly to server_macro with a reason when COOP/COEP or SAB/Worklet is absent", () => {
    const noIso = resolveInitialClosedLoopEngine({
      crossOriginIsolated: false,
      hasSharedArrayBuffer: true,
      hasAudioWorklet: true,
    });
    expect(noIso.engine).toBe("server_macro");
    expect(noIso.localWasmCapable).toBe(false);
    expect(noIso.tier1Qualified).toBe(false);
    expect(noIso.tier1QualificationNote).toBeNull();
    expect(noIso.fallbackReason).toMatch(/cross-origin isolation/i);

    const noSab = resolveInitialClosedLoopEngine({
      crossOriginIsolated: true,
      hasSharedArrayBuffer: false,
      hasAudioWorklet: true,
    });
    expect(noSab.engine).toBe("server_macro");
    expect(noSab.localWasmCapable).toBe(false);
    expect(noSab.fallbackReason).toMatch(/SharedArrayBuffer/i);

    const noWorklet = resolveInitialClosedLoopEngine({
      crossOriginIsolated: true,
      hasSharedArrayBuffer: true,
      hasAudioWorklet: false,
    });
    expect(noWorklet.engine).toBe("server_macro");
    expect(noWorklet.localWasmCapable).toBe(false);
    expect(noWorklet.fallbackReason).toMatch(/AudioWorklet/i);
  });

  it("probes global browser capabilities cleanly (including webkitAudioContext fallback)", () => {
    vi.stubGlobal("crossOriginIsolated", true);
    vi.stubGlobal("SharedArrayBuffer", ArrayBuffer);
    vi.stubGlobal("AudioContext", undefined);
    vi.stubGlobal("webkitAudioContext", function MockWebkitAudioContext() {});
    vi.stubGlobal("AudioWorkletNode", function MockWorkletNode() {});

    const probed = probeClosedLoopEnvironment();
    expect(probed).toEqual({
      crossOriginIsolated: true,
      hasSharedArrayBuffer: true,
      hasAudioWorklet: true,
      routeAssessment: null,
    });
    expect(resolveInitialClosedLoopEngine().engine).toBe("rsa_baroreflex");
  });
});
