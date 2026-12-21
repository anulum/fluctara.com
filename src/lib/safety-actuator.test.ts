// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Safety observation and haptic pulse tests

import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { buildDualSenseHapticReport } from "./haptics/dualsense-driver";
import { encodeJoyConLraQuad } from "./haptics/joycon-lra-driver";
import { sendBreathCue } from "./haptic-bridge";
import {
  canonicalFlightEntryHash,
  closedLoopSafetyObservation,
  closedSafetyOpticalScale,
  currentSafetyHapticScale,
  SAFETY_PENDING_STATUS,
  SAFETY_SUPERVISOR_RAMP_MS,
  safetyDoseDecision,
  safetySupervisorEngaged,
  safetySupervisorRise,
  presentSafetySample,
  rmssdFromRrIntervals,
  scaleHapticAmplitude,
  setSafetyHapticScale,
  signalQualityFromAnnotations,
  safetyPeakSample,
  safetySha256,
  useRampedSafetyDose,
} from "./safety-actuator";

describe("safety observation", () => {
  it("keeps a missing sample null and a present NaN as NaN", () => {
    expect(presentSafetySample(null)).toBeNull();
    expect(presentSafetySample(undefined)).toBeNull();
    expect(presentSafetySample(72)).toBe(72);
    expect(presentSafetySample(Number.NaN)).toBeNaN();
    const missing = closedLoopSafetyObservation({ nowMs: 10, hrBpm: null });
    expect(missing.hrBpm).toBeNull();
    expect(missing.rmssdMs).toBeNull();
    expect(missing.signalQuality).toBeNull();
    expect(missing.eegPeakUv).toBeNull();
    const invalid = closedLoopSafetyObservation({ nowMs: 10, hrBpm: Number.NaN });
    expect(invalid.hrBpm).toBeNaN();
    const supplied = closedLoopSafetyObservation({
      nowMs: 10,
      hrBpm: 70,
      rmssdMs: 18,
      rmssdBaselineMs: 40,
      signalQuality: 0.9,
      eegPeakUv: 12,
    });
    expect(supplied.rmssdMs).toBe(18);
    expect(supplied.rmssdBaselineMs).toBe(40);
    expect(supplied.signalQuality).toBe(0.9);
    expect(supplied.eegPeakUv).toBe(12);
  });

  it("computes RMSSD from intervals and grades frame quality", () => {
    expect(rmssdFromRrIntervals([1000])).toBeNull();
    expect(rmssdFromRrIntervals([800, 1000])).toBe(200);
    expect(rmssdFromRrIntervals([800, Number.NaN])).toBeNaN();
    expect(signalQualityFromAnnotations([])).toBeNull();
    expect(signalQualityFromAnnotations([{ severity: "information" }])).toBe(1);
    expect(signalQualityFromAnnotations([{ severity: "warning" }])).toBe(0.5);
    expect(signalQualityFromAnnotations([{ severity: "invalid" }])).toBe(0);
  });

  it("fails a missing optical scale closed and scales haptics down to silence", () => {
    expect(closedSafetyOpticalScale(undefined)).toBe(0);
    expect(closedSafetyOpticalScale(null)).toBe(0);
    expect(closedSafetyOpticalScale(Number.NaN)).toBe(0);
    expect(closedSafetyOpticalScale(0)).toBe(0);
    expect(closedSafetyOpticalScale(1)).toBe(1);
    setSafetyHapticScale(1);
    expect(scaleHapticAmplitude(0.8)).toBeCloseTo(0.8);
    setSafetyHapticScale(0);
    expect(scaleHapticAmplitude(0.8)).toBe(0);
    expect(currentSafetyHapticScale()).toBe(0);
    const vibrate = vi.fn(() => true);
    expect(sendBreathCue({ vibrate }, "inhale", true, true)).toBe(false);
    expect(vibrate).not.toHaveBeenCalled();
    const silent = buildDualSenseHapticReport("usb", { highBandAmplitude: 1, lowBandAmplitude: 1 });
    expect(silent.payload[2]).toBe(0);
    expect(silent.payload[3]).toBe(0);
    setSafetyHapticScale(1);
    const zero = encodeJoyConLraQuad({ lowFreqHz: 60, highFreqHz: 120, amplitude: 0 });
    setSafetyHapticScale(0);
    expect(encodeJoyConLraQuad({ lowFreqHz: 60, highFreqHz: 120, amplitude: 0.8 })).toEqual(zero);
    setSafetyHapticScale(0.5);
    expect(sendBreathCue({ vibrate }, "inhale", true, true)).toBe(true);
    expect(vibrate).toHaveBeenLastCalledWith([30]);
    setSafetyHapticScale(1);
  });

  it("reports the first non-finite sample instead of treating it as absent", () => {
    expect(safetyPeakSample([])).toBeNull();
    expect(safetyPeakSample([1, -4, 2])).toBe(4);
    expect(safetyPeakSample([1, Number.NaN, 3])).toBeNaN();
    expect(safetyPeakSample([Number.POSITIVE_INFINITY])).toBe(Number.POSITIVE_INFINITY);
  });

  it("keeps a server_macro run inactive at full optical scale", () => {
    expect(
      safetySupervisorEngaged({ engineChoice: "server_macro", running: true, starting: true }),
    ).toBe(false);
    expect(safetyDoseDecision({ engaged: false, optical: 0 })).toEqual({
      state: "inactive",
      opticalScale: 1,
      status: "",
    });
  });

  it("keeps an idle session at full dose and a running session dark until a decision", () => {
    expect(safetyDoseDecision({ engaged: false, optical: null })).toEqual({
      state: "inactive",
      opticalScale: 1,
      status: "",
    });
    expect(safetyDoseDecision({ engaged: false, optical: 0 })).toMatchObject({
      state: "inactive",
      opticalScale: 1,
    });
    expect(safetyDoseDecision({ engaged: true, optical: null })).toEqual({
      state: "pending",
      opticalScale: 0,
      status: SAFETY_PENDING_STATUS,
    });
    expect(safetyDoseDecision({ engaged: true, optical: Number.NaN }).status).toBe(
      SAFETY_PENDING_STATUS,
    );
    const trip = safetyDoseDecision({
      engaged: true,
      optical: 0,
      firstDecisionMs: 10,
      nowMs: 10,
    });
    expect(trip).toEqual({ state: "decided", opticalScale: 0, status: "" });
    const jumped = safetyDoseDecision({
      engaged: true,
      optical: 1,
      firstDecisionMs: 1000,
      nowMs: 1000,
    });
    expect(jumped.opticalScale).toBe(0);
    expect(safetySupervisorRise(1500)).toBeCloseTo(0.5);
    const mid = safetyDoseDecision({
      engaged: true,
      optical: 0.8,
      firstDecisionMs: 0,
      nowMs: 1500,
    });
    expect(mid.state).toBe("decided");
    expect(mid.opticalScale).toBeCloseTo(0.4);
    const settled = safetyDoseDecision({
      engaged: true,
      optical: 1,
      firstDecisionMs: 0,
      nowMs: 3000,
    });
    expect(settled.opticalScale).toBe(1);
  });

  it("hashes a flight entry with the native canonical bytes", () => {
    const empty = [...safetySha256(new Uint8Array())]
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
    expect(empty).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    const digest = canonicalFlightEntryHash(40, 1, 6, 0, 1, 1, new Uint8Array(32));
    const hex = [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    expect(hex).toBe("29e5176dab7c82136397b8c1372c3f6112ff3ce4d1e9424a9ffc7c60d250677b");
  });

  it("handles sparse arrays, leading non-finite intervals, non-finite ramp clocks and haptic fail-closed", () => {
    const sparsePeak: ArrayLike<number> = { length: 3, 1: -7 };
    expect(safetyPeakSample(sparsePeak)).toBe(7);
    expect(safetyPeakSample(null)).toBeNull();

    expect(rmssdFromRrIntervals(null)).toBeNull();
    expect(rmssdFromRrIntervals([Number.NaN, 900])).toBeNaN();
    const missingPrev: ArrayLike<number> = { length: 2, 1: 900 };
    const missingCurr: ArrayLike<number> = { length: 2, 0: 900 };
    expect(rmssdFromRrIntervals(missingPrev)).toBeNull();
    expect(rmssdFromRrIntervals(missingCurr)).toBeNull();

    expect(safetyDoseDecision({ engaged: true, optical: 1 })).toEqual({
      state: "decided",
      opticalScale: 0,
      status: "",
    });
    expect(
      safetyDoseDecision({
        engaged: true,
        optical: 1,
        firstDecisionMs: Number.NaN,
        nowMs: 100,
      }),
    ).toEqual({ state: "decided", opticalScale: 0, status: "" });

    setSafetyHapticScale(Number.NaN);
    expect(currentSafetyHapticScale()).toBe(0);
    setSafetyHapticScale(Number.POSITIVE_INFINITY);
    expect(currentSafetyHapticScale()).toBe(0);
    expect(scaleHapticAmplitude(Number.NaN, 1)).toBe(0);
    expect(scaleHapticAmplitude(-0.2, 1)).toBe(0);
    expect(scaleHapticAmplitude(0.5, Number.NaN)).toBe(0);
    setSafetyHapticScale(1);
  });

  it("ticks useRampedSafetyDose smoothly from 0 to target, clears on completion and unmount, and handles missing performance", () => {
    vi.useFakeTimers();
    let now = 1000;
    const perfSpy = vi.spyOn(performance, "now").mockImplementation(() => now);
    try {
      const { result, rerender, unmount } = renderHook(
        (props: Parameters<typeof useRampedSafetyDose>[0]) => useRampedSafetyDose(props),
        { initialProps: { engaged: false, optical: null as number | null, firstDecisionMs: null as number | null } },
      );
      expect(result.current).toEqual({ state: "inactive", opticalScale: 1, status: "" });

      rerender({ engaged: true, optical: null, firstDecisionMs: null });
      expect(result.current).toEqual({ state: "pending", opticalScale: 0, status: SAFETY_PENDING_STATUS });

      rerender({ engaged: true, optical: Number.NaN, firstDecisionMs: null });
      expect(result.current).toEqual({ state: "pending", opticalScale: 0, status: SAFETY_PENDING_STATUS });

      rerender({ engaged: true, optical: 0, firstDecisionMs: 1000 });
      expect(result.current).toEqual({ state: "decided", opticalScale: 0, status: "" });

      rerender({ engaged: true, optical: 0.8, firstDecisionMs: null });
      expect(result.current).toEqual({ state: "decided", opticalScale: 0, status: "" });

      rerender({ engaged: true, optical: 0.8, firstDecisionMs: 1000 });
      expect(result.current.opticalScale).toBe(0);

      now = 1000 + SAFETY_SUPERVISOR_RAMP_MS / 2;
      act(() => {
        vi.advanceTimersByTime(50);
      });
      expect(result.current.opticalScale).toBeCloseTo(0.4, 5);

      now = 1000 + SAFETY_SUPERVISOR_RAMP_MS;
      act(() => {
        vi.advanceTimersByTime(50);
      });
      expect(result.current.opticalScale).toBeCloseTo(0.8, 5);
      unmount();

      // Unmounting mid-ramp clears the interval without throwing.
      now = 5000;
      const mid = renderHook(() =>
        useRampedSafetyDose({ engaged: true, optical: 1, firstDecisionMs: 5000 }),
      );
      now = 5500;
      act(() => {
        vi.advanceTimersByTime(50);
      });
      expect(mid.result.current.opticalScale).toBeGreaterThan(0);
      mid.unmount();

      // Missing global performance falls back to 0 cleanly during SSR initialisation.
      perfSpy.mockRestore();
      vi.stubGlobal("performance", undefined);
      const ssr = renderHook(() => useRampedSafetyDose({ engaged: false, optical: null }));
      expect(ssr.result.current.opticalScale).toBe(1);
      ssr.unmount();
    } finally {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
      vi.useRealTimers();
    }
  });
});

describe("safety boundaries that mutation testing found untested", () => {
  it("keeps the person's own heart-rate bounds and falls back only when they are absent", () => {
    const own = closedLoopSafetyObservation({ nowMs: 1, hrBpm: 60, hrMinBpm: 55, hrMaxBpm: 90 });
    expect([own.hrMinBpm, own.hrMaxBpm]).toEqual([55, 90]);
    const unset = closedLoopSafetyObservation({ nowMs: 1, hrBpm: 60 });
    expect([unset.hrMinBpm, unset.hrMaxBpm]).toEqual([42, 115]);
  });

  it("averages successive differences and reports a missing or non-finite interval", () => {
    expect(rmssdFromRrIntervals([800, 810, 830])).toBeCloseTo(Math.sqrt(250), 12);
    expect(rmssdFromRrIntervals([800, null] as unknown as number[])).toBeNull();
    expect(rmssdFromRrIntervals([null, 800] as unknown as number[])).toBeNull();
    expect(rmssdFromRrIntervals([Infinity, 800])).toBe(Infinity);
    expect(rmssdFromRrIntervals([800, -Infinity])).toBe(-Infinity);
  });

  it("lets one bad annotation decide the quality of a frame", () => {
    expect(signalQualityFromAnnotations([{ severity: "info" }, { severity: "invalid" }])).toBe(0);
    expect(signalQualityFromAnnotations([{ severity: "info" }, { severity: "warning" }])).toBe(0.5);
  });

  it("shows the waiting status only while a decision is pending", () => {
    expect(safetyDoseDecision({ engaged: true, optical: null }).status).toBe("waiting for sensor signal");
    expect(safetyDoseDecision({ engaged: true, optical: 1, firstDecisionMs: 0, nowMs: 5000 })).toEqual({ state: "decided", opticalScale: 1, status: "" });
  });

  it("engages the supervisor for a starting or running worklet and never for server playback", () => {
    const engaged = (engineChoice: string, running: boolean, starting: boolean) => safetySupervisorEngaged({ engineChoice, running, starting });
    expect([engaged("worklet", true, false), engaged("worklet", false, true)]).toEqual([true, true]);
    expect([engaged("worklet", false, false), engaged("server_macro", true, true)]).toEqual([false, false]);
  });

  it("runs the ramp timer only while a positive decision ramps in, and stops it at the end", () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "performance"] });
    try {
      for (const idle of [
        { engaged: false, optical: 1, firstDecisionMs: 0 },
        { engaged: true, optical: null, firstDecisionMs: 0 },
        { engaged: true, optical: 0, firstDecisionMs: 0 },
        { engaged: true, optical: 1, firstDecisionMs: null },
      ]) {
        const view = renderHook(() => useRampedSafetyDose(idle));
        expect(vi.getTimerCount()).toBe(0);
        view.unmount();
      }
      const rampFrom = performance.now();
      const ramp = renderHook(() => useRampedSafetyDose({ engaged: true, optical: 1, firstDecisionMs: rampFrom }));
      expect(vi.getTimerCount()).toBe(1);
      expect(ramp.result.current.opticalScale).toBe(0);
      act(() => { vi.advanceTimersByTime(SAFETY_SUPERVISOR_RAMP_MS - 50); });
      expect(vi.getTimerCount()).toBe(1);
      act(() => { vi.advanceTimersByTime(50); });
      expect(vi.getTimerCount()).toBe(0);
      expect(ramp.result.current.opticalScale).toBe(1);
      ramp.unmount();
      const abandonedFrom = performance.now();
      const abandoned = renderHook(() => useRampedSafetyDose({ engaged: true, optical: 1, firstDecisionMs: abandonedFrom }));
      expect(vi.getTimerCount()).toBe(1);
      abandoned.unmount();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
