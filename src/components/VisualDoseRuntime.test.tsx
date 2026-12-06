// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — VisualDoseRuntime DOM-ref drive, reduced-motion, and harmonic timing tests
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  CapabilityDescriptor,
  PersonalConstraintResult,
  QualificationClaim,
  VisualCalibrationProfile,
} from "@/lib/api";
import { safetyDoseDecision } from "@/lib/safety-actuator";
import { VisualDoseRuntime, applyFieldDrive } from "./VisualDoseRuntime";

/** Open-loop compiled route: the supervisor is not engaged, so the dose stays at 1. */
function openLoopOpticalScale(): number {
  return safetyDoseDecision({ engaged: false, optical: null }).opticalScale;
}

type RafCallback = (timestamp: number) => void;

const CAPABILITY = {
  descriptor_id: "display-1",
  revision: 4,
  state: "present",
} as CapabilityDescriptor;

const QUALIFICATION = {
  qualification_id: "qualification.visual-1",
  version: 3,
  status: "qualified",
  target: { device_id: "display-1" },
} as QualificationClaim;

const PROFILE_120: VisualCalibrationProfile = {
  schema: "fluctara.visual-calibration-profile.v1",
  revision: 1,
  profile_sha256: "1".repeat(64),
  input: {
    idempotency_key: "measurement-1",
    profile_id: "profile-1",
    expected_revision: 0,
    display_id: "display-1",
    display_fingerprint: "2".repeat(64),
    capability_revision: 4,
    qualification_id: "qualification.visual-1",
    qualification_version: 3,
    calibration_id: "calibration.visual-1",
    instrument_id: "meter-1",
    instrument_calibration_ref: "lab-record-1",
    measured_at: "2026-08-13T08:00:00Z",
    expires_at: "2030-08-13T08:00:00Z",
    transfer: [
      { drive: 0, luminance_cd_m2: 0.2, cie_x: 0.31, cie_y: 0.33 },
      { drive: 0.5, luminance_cd_m2: 45, cie_x: 0.31, cie_y: 0.33 },
      { drive: 1, luminance_cd_m2: 120, cie_x: 0.31, cie_y: 0.33 },
    ],
    geometry: {
      viewing_distance_m: 0.7,
      horizontal_field_deg: 35,
      vertical_field_deg: 22,
      ambient_illuminance_lx: 80,
    },
    refresh: { minimum_hz: 120, maximum_hz: 120, variable_refresh: false },
    uncertainty: {
      luminance_percent: 2,
      chromaticity_xy: 0.002,
      timing_ms: 0.1,
      coverage_factor: 2,
    },
  },
};

function make40HzOneThirdResult(cycles = 6): PersonalConstraintResult {
  const segments: PersonalConstraintResult["compilation"]["ir"]["channels"][number]["segments"] = [];
  let offset = 0;
  for (let i = 0; i < cycles; i++) {
    segments.push({
      segment_id: `on-${i}`,
      offset_ns: offset,
      duration_ns: 8_333_333,
      quantity_id: "luminance",
      target: { value: 45, unit_ucum: "cd/m2" },
    });
    offset += 8_333_333;
    segments.push({
      segment_id: `off-${i}`,
      offset_ns: offset,
      duration_ns: 16_666_667,
      quantity_id: "luminance",
      target: { value: 0.2, unit_ucum: "cd/m2" },
    });
    offset += 16_666_667;
  }
  return {
    schema: "fluctara.personal-constraint-result.v1",
    capability_id: "display-1",
    capability_revision: 4,
    qualification_id: "qualification.visual-1",
    qualification_version: 3,
    compilation: {
      ir: {
        ir_id: "ir-40hz",
        timing: { duration_ns: offset },
        channels: [
          {
            channel_id: "visual-main",
            modality_id: "visual_display",
            emitted_energy_modality_id: null,
            site: { site_id: "visual_field" },
            delivery_mode: "live_output",
            qualification_state: "qualified_output",
            route: {
              device_profile_id: "display-1",
              setup_profile_id: "setup-1",
              actuator_id: "display.pixels",
              physical_channel_ids: ["display.pixels"],
              calibration_ref: "calibration.visual-1",
            },
            command_ttl_ns: 20_000_000,
            stop_group_id: "visual",
            safety_policy_ref_ids: ["safety-v1"],
            limits: [
              {
                limit_id: "visual-luminance",
                quantity_id: "luminance",
                unit_ucum: "cd/m2",
                minimum: 0.2,
                maximum: 120,
                certainty: "qualified_device_profile",
                policy_ref_id: "safety-v1",
                source_refs: ["profile"],
              },
            ],
            segments,
          },
        ],
      },
    },
  } as PersonalConstraintResult;
}

describe("VisualDoseRuntime", () => {
  let rafQueue: Map<number, RafCallback>;
  let nextRafId: number;
  let mediaReduced: boolean;
  let mediaListeners: Set<() => void>;

  beforeEach(() => {
    rafQueue = new Map();
    nextRafId = 1;
    mediaReduced = false;
    mediaListeners = new Set();
    delete document.documentElement.dataset.reduceMotion;
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "visible",
    });
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: vi.fn(
        (query: string) =>
          ({
            matches: query === "(prefers-reduced-motion: reduce)" ? mediaReduced : false,
            media: query,
            addEventListener: (_event: string, cb: () => void) => mediaListeners.add(cb),
            removeEventListener: (_event: string, cb: () => void) => mediaListeners.delete(cb),
          }) as unknown as MediaQueryList,
      ),
    });
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb: FrameRequestCallback) => {
      const id = nextRafId++;
      rafQueue.set(id, cb);
      return id;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id: number) => {
      rafQueue.delete(id);
    });
  });

  afterEach(() => {
    cleanup();
    delete document.documentElement.dataset.reduceMotion;
    vi.restoreAllMocks();
  });

  function flushFrame(timestampMs: number) {
    const entry = rafQueue.entries().next().value as [number, RafCallback] | undefined;
    if (!entry) throw new Error("Expected a pending animation frame");
    rafQueue.delete(entry[0]);
    act(() => {
      entry[1](timestampMs);
    });
  }

  it("updates visual-field DOM drive directly at 120 Hz, delivers timing evidence, and completes cleanly", () => {
    const onDelivered = vi.fn();
    const onStopped = vi.fn();
    render(
      <VisualDoseRuntime safetyOpticalScale={openLoopOpticalScale()}
        result={make40HzOneThirdResult(5)}
        capability={CAPABILITY}
        qualification={QUALIFICATION}
        profiles={[PROFILE_120]}
        onDelivered={onDelivered}
        onStopped={onStopped}
      />,
    );

    const startBtn = screen.getByRole("button", { name: "Start visual output" });
    expect(startBtn).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox"));
    expect(startBtn).toBeEnabled();
    fireEvent.click(startBtn);

    const field = screen.getByTestId("visual-field");
    expect(field).toHaveAttribute("data-running", "true");

    // 9 frames at 8.333 ms (120 Hz): frame 0 ON (drive 0.5), frame 1 OFF (drive 0), frame 2 OFF, frame 3 ON...
    for (let i = 0; i <= 8; i++) {
      flushFrame(1000 + i * (1000 / 120));
      if (i === 0) {
        expect(field).toHaveAttribute("data-drive", "0.500000");
        expect(field.style.backgroundColor).toBe("rgb(128, 128, 128)");
      }
      if (i === 1) {
        expect(field).toHaveAttribute("data-drive", "0.000000");
      }
    }
    expect(onDelivered).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Running with host-observed frame timing.",
    );

    // Additional valid frame does not re-emit onDelivered; completion stops and resets drive to 0.
    flushFrame(1000 + 9 * (1000 / 120));
    expect(onDelivered).toHaveBeenCalledTimes(1);
    flushFrame(1200);
    expect(onStopped).toHaveBeenCalledWith(
      "visual-main",
      expect.objectContaining({ calibration_id: "calibration.visual-1" }),
      "Visual programme completed and stopped locally.",
    );
    expect(field).toHaveAttribute("data-drive", "0.000000");
  });

  it("stops immediately when dataset.reduceMotion or visibility changes mid-session, or on user Stop", async () => {
    const onStopped = vi.fn();
    const initialRun = render(
      <VisualDoseRuntime safetyOpticalScale={openLoopOpticalScale()}
        result={make40HzOneThirdResult(6)}
        capability={CAPABILITY}
        qualification={QUALIFICATION}
        profiles={[PROFILE_120]}
        onDelivered={vi.fn()}
        onStopped={onStopped}
      />,
    );
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Start visual output" }));
    flushFrame(500);

    await act(async () => {
      document.documentElement.dataset.reduceMotion = "true";
    });
    expect(onStopped).toHaveBeenLastCalledWith(
      "visual-main",
      null,
      "Stopped because reduced-motion preference became active.",
    );
    expect(screen.queryByRole("checkbox")).toBeNull();

    await act(async () => {
      delete document.documentElement.dataset.reduceMotion;
    });
    fireEvent.click(screen.getByRole("button", { name: "Start visual output" }));
    flushFrame(600);
    flushFrame(608.333);
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "hidden",
    });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(onStopped).toHaveBeenLastCalledWith(
      "visual-main",
      expect.any(Object),
      "Stopped because the page lost visibility.",
    );

    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "visible",
    });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    fireEvent.click(screen.getByRole("button", { name: "Start visual output" }));
    fireEvent.click(screen.getByRole("button", { name: "Stop visual output" }));
    expect(onStopped).toHaveBeenLastCalledWith(
      "visual-main",
      null,
      "Stopped locally by the user.",
    );
    initialRun.unmount();

    // Unmounting while running closes the visual channel receipt rather than leaving it open.
    const unmountRun = render(
      <VisualDoseRuntime safetyOpticalScale={openLoopOpticalScale()}
        result={make40HzOneThirdResult(6)}
        capability={CAPABILITY}
        qualification={QUALIFICATION}
        profiles={[PROFILE_120]}
        onDelivered={vi.fn()}
        onStopped={onStopped}
      />,
    );
    fireEvent.click(unmountRun.getByRole("checkbox"));
    fireEvent.click(unmountRun.getByRole("button", { name: "Start visual output" }));
    flushFrame(700);
    flushFrame(708.333);
    unmountRun.unmount();
    expect(onStopped).toHaveBeenLastCalledWith(
      "visual-main",
      expect.any(Object),
      "Stopped because the session page was left.",
    );

    const unmountBeforeFrames = render(
      <VisualDoseRuntime safetyOpticalScale={openLoopOpticalScale()}
        result={make40HzOneThirdResult(6)}
        capability={CAPABILITY}
        qualification={QUALIFICATION}
        profiles={[PROFILE_120]}
        onDelivered={vi.fn()}
        onStopped={onStopped}
      />,
    );
    fireEvent.click(unmountBeforeFrames.getByRole("checkbox"));
    fireEvent.click(unmountBeforeFrames.getByRole("button", { name: "Start visual output" }));
    unmountBeforeFrames.unmount();
    expect(onStopped).toHaveBeenLastCalledWith(
      "visual-main",
      null,
      "Stopped because the session page was left.",
    );
  });

  it("fails closed on non-harmonic observed refresh, slow refresh, uncovered intervals, and optical-envelope faults", () => {
    const onStopped = vi.fn();
    const { rerender, unmount } = render(
      <VisualDoseRuntime safetyOpticalScale={openLoopOpticalScale()}
        result={make40HzOneThirdResult(10)}
        capability={CAPABILITY}
        qualification={QUALIFICATION}
        profiles={[PROFILE_120]}
        onDelivered={vi.fn()}
        onStopped={onStopped}
      />,
    );
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Start visual output" }));

    // Simulate 144 Hz observed browser frames (~6.944 ms): >= requiredRefresh (90 Hz), but non-harmonic for 40 Hz!
    for (let i = 0; i <= 8; i++) {
      flushFrame(2000 + i * (1000 / 144));
    }
    expect(onStopped).toHaveBeenLastCalledWith(
      "visual-main",
      expect.any(Object),
      "Stopped because observed browser frame timing would alias the flicker frequency.",
    );

    // Simulate slow 60 Hz observed frames on a non-repetitive 2-segment channel (10 ms -> 120 Hz required): fails requiredRefreshHz check.
    const twoSegResult = make40HzOneThirdResult(1);
    twoSegResult.compilation.ir.timing.duration_ns = 500_000_000;
    twoSegResult.compilation.ir.channels[0].segments[0].duration_ns = 10_000_000;
    twoSegResult.compilation.ir.channels[0].segments[1].offset_ns = 10_000_000;
    twoSegResult.compilation.ir.channels[0].segments[1].duration_ns = 490_000_000;
    rerender(
      <VisualDoseRuntime safetyOpticalScale={openLoopOpticalScale()}
        result={twoSegResult}
        capability={CAPABILITY}
        qualification={QUALIFICATION}
        profiles={[PROFILE_120]}
        onDelivered={vi.fn()}
        onStopped={onStopped}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Start visual output" }));
    for (let i = 0; i <= 8; i++) {
      flushFrame(3000 + i * (1000 / 60));
    }
    expect(onStopped).toHaveBeenLastCalledWith(
      "visual-main",
      expect.any(Object),
      "Stopped because observed browser frame timing cannot reproduce the programme.",
    );

    // Uncovered interval gap in segments stops fail-closed.
    const gapped = make40HzOneThirdResult(4);
    gapped.compilation.ir.channels[0].segments[0].offset_ns = 5_000_000;
    rerender(
      <VisualDoseRuntime safetyOpticalScale={openLoopOpticalScale()}
        result={gapped}
        capability={CAPABILITY}
        qualification={QUALIFICATION}
        profiles={[PROFILE_120]}
        onDelivered={vi.fn()}
        onStopped={onStopped}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Start visual output" }));
    flushFrame(4000);
    expect(onStopped).toHaveBeenLastCalledWith(
      "visual-main",
      null,
      "Stopped because compiled visual timing has an uncovered interval.",
    );

    // Mutated segment outside transfer range during active run stops fail-closed.
    const liveMutated = make40HzOneThirdResult(4);
    rerender(
      <VisualDoseRuntime safetyOpticalScale={openLoopOpticalScale()}
        result={liveMutated}
        capability={CAPABILITY}
        qualification={QUALIFICATION}
        profiles={[PROFILE_120]}
        onDelivered={vi.fn()}
        onStopped={onStopped}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Start visual output" }));
    liveMutated.compilation.ir.channels[0].segments[0].target.value = 999;
    flushFrame(5000);
    expect(onStopped).toHaveBeenLastCalledWith(
      "visual-main",
      null,
      "Stopped because a visual command left the measured optical envelope.",
    );

    // Guard branches: applyFieldDrive(null), stale RAF tick after stop, and DOM-tampered Start click when unscreened or blocked.
    applyFieldDrive(null, 0.5);

    const readyAgain = make40HzOneThirdResult(4);
    rerender(
      <VisualDoseRuntime safetyOpticalScale={openLoopOpticalScale()}
        result={readyAgain}
        capability={CAPABILITY}
        qualification={QUALIFICATION}
        profiles={[PROFILE_120]}
        onDelivered={vi.fn()}
        onStopped={onStopped}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Start visual output" }));
    const staleEntry = rafQueue.entries().next().value as [number, RafCallback];
    fireEvent.click(screen.getByRole("button", { name: "Stop visual output" }));
    act(() => {
      staleEntry[1](6000);
    });

    const blocked144: VisualCalibrationProfile = {
      ...PROFILE_120,
      input: {
        ...PROFILE_120.input,
        refresh: { minimum_hz: 144, maximum_hz: 144, variable_refresh: false },
      },
    };
    rerender(
      <VisualDoseRuntime safetyOpticalScale={openLoopOpticalScale()}
        result={readyAgain}
        capability={CAPABILITY}
        qualification={QUALIFICATION}
        profiles={[blocked144]}
        onDelivered={vi.fn()}
        onStopped={onStopped}
      />,
    );
    const tamperedBlockedStart = screen.getByRole("button", { name: "Start visual output" });
    tamperedBlockedStart.removeAttribute("disabled");
    fireEvent.click(tamperedBlockedStart);
    expect(rafQueue.size).toBe(0);

    fireEvent.click(screen.getByRole("checkbox"));
    const tamperedUnscreenedStart = screen.getByRole("button", { name: "Start visual output" });
    tamperedUnscreenedStart.removeAttribute("disabled");
    fireEvent.click(tamperedUnscreenedStart);
    expect(rafQueue.size).toBe(0);

    unmount();
  });

  it("locks 40 Hz presentation to AudioClockReader on the vsync frame grid, quantises and disables the phase slider during a dose, and keeps 1 ON frame/cycle across 1,000 jittered cycles", () => {
    let clockSnap: ReturnType<NonNullable<Parameters<typeof VisualDoseRuntime>[0]["audioClock"]>> = {
      playing: true,
      contextTimeS: 10.0,
      outputContextTimeS: 10.0,
      outputPerformanceTimeMs: 1000,
      outputLatencyS: 0.01,
    };
    const onDelivered = vi.fn();
    const { rerender } = render(
      <VisualDoseRuntime safetyOpticalScale={openLoopOpticalScale()}
        result={make40HzOneThirdResult(6)}
        capability={CAPABILITY}
        qualification={QUALIFICATION}
        profiles={[PROFILE_120]}
        audioClock={() => clockSnap}
        onDelivered={onDelivered}
        onStopped={vi.fn()}
      />,
    );

    const slider = screen.getByRole("slider", { name: "Audiovisual phase offset (degrees)" });
    expect(slider).toHaveAttribute("min", "-120");
    expect(slider).toHaveAttribute("max", "120");
    expect(slider).toHaveAttribute("step", "120");
    expect(slider).not.toBeDisabled();

    // Intermediate degrees snap to exact 360 / framesPerCycle = 120° slot multiples:
    fireEvent.change(slider, { target: { value: "55" } });
    const field = screen.getByTestId("visual-field");
    expect(field).toHaveAttribute("data-phase-offset-deg", "0");
    fireEvent.change(slider, { target: { value: "-120" } });
    expect(field).toHaveAttribute("data-phase-offset-deg", "-120");

    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Start visual output" }));
    expect(slider).toBeDisabled();

    // Frame 0 with -120° phase shift samples slot 2 at its centre (20.833 ms -> OFF):
    flushFrame(1000);
    expect(field).toHaveAttribute("data-audio-locked", "true");
    expect(field).toHaveAttribute("data-drive", "0.000000");

    // Frame 1 (+8.5 ms) samples slot 0 at its centre (4.167 ms -> ON):
    flushFrame(1008.5);
    expect(field).toHaveAttribute("data-drive", "0.500000");

    // Non-finite contextTimeS falls back cleanly, and stopping re-enables the phase slider:
    clockSnap = {
      playing: true,
      contextTimeS: Number.NaN,
      outputContextTimeS: null,
      outputPerformanceTimeMs: null,
      outputLatencyS: 0,
    };
    fireEvent.click(screen.getByRole("button", { name: "Stop visual output" }));
    expect(slider).not.toBeDisabled();
    expect(field).toHaveAttribute("data-audio-locked", "false");
    fireEvent.click(screen.getByRole("button", { name: "Start visual output" }));
    flushFrame(2000);
    expect(field).toHaveAttribute("data-audio-locked", "false");

    // Stopping audio mid-session clears audio lock without interrupting visual frames:
    clockSnap = null;
    flushFrame(2000 + 1000 / 120);
    expect(field).toHaveAttribute("data-audio-locked", "false");
    fireEvent.click(screen.getByRole("button", { name: "Stop visual output" }));

    // 1,000-cycle (3,000-frame) end-to-end runtime verification under +-2 ms audio jitter + 50 ppm drift:
    const longResult = make40HzOneThirdResult(1_010);
    let prng = 0x1234_5678;
    const nextSignedUnit = () => {
      prng = (Math.imul(prng, 1_664_525) + 1_013_904_223) >>> 0;
      return (prng / 0xffff_ffff) * 2 - 1;
    };

    for (const allowedDeg of [-120, 0, 120] as const) {
      rerender(
        <VisualDoseRuntime safetyOpticalScale={openLoopOpticalScale()}
          result={longResult}
          capability={CAPABILITY}
          qualification={QUALIFICATION}
          profiles={[PROFILE_120]}
          audioClock={() => clockSnap}
          onDelivered={onDelivered}
          onStopped={vi.fn()}
        />,
      );
      fireEvent.change(slider, { target: { value: String(allowedDeg) } });
      expect(field).toHaveAttribute("data-phase-offset-deg", String(allowedDeg));
      fireEvent.click(screen.getByRole("button", { name: "Start visual output" }));

      let onInCycle = 0;
      for (let k = 0; k < 3_000; k++) {
        const hostMs = 5_000 + k * (1_000 / 120);
        const rafMs = Math.floor(hostMs / 0.1) * 0.1;
        const jitterSec = (nextSignedUnit() * 2.0) / 1_000;
        const driftedSec = ((k * (1_000 / 120)) / 1_000) * (1 + 50e-6);
        clockSnap = {
          playing: true,
          contextTimeS: 20 + driftedSec + jitterSec,
          outputContextTimeS: 20 + driftedSec + jitterSec,
          outputPerformanceTimeMs: rafMs,
          outputLatencyS: 0.012,
        };
        if (k < 10) {
          flushFrame(rafMs);
        } else {
          const entry = rafQueue.entries().next().value as [number, RafCallback];
          rafQueue.delete(entry[0]);
          entry[1](rafMs);
        }
        if (field.getAttribute("data-drive") === "0.500000") onInCycle += 1;
        if ((k + 1) % 3 === 0) {
          expect(onInCycle).toBe(1);
          onInCycle = 0;
        }
      }
      fireEvent.click(screen.getByRole("button", { name: "Stop visual output" }));
    }

    // Cover null-capability, mismatched-profile, empty-profile, and inactive-channel framesPerCycle branches:
    rerender(
      <VisualDoseRuntime safetyOpticalScale={openLoopOpticalScale()}
        result={make40HzOneThirdResult(2)}
        capability={null}
        qualification={QUALIFICATION}
        profiles={[PROFILE_120]}
        onDelivered={onDelivered}
        onStopped={vi.fn()}
      />,
    );
    expect(slider).toHaveAttribute("step", "5");

    rerender(
      <VisualDoseRuntime safetyOpticalScale={openLoopOpticalScale()}
        result={make40HzOneThirdResult(2)}
        capability={CAPABILITY}
        qualification={QUALIFICATION}
        profiles={[
          { ...PROFILE_120, input: { ...PROFILE_120.input, display_id: "other-display" } },
          { ...PROFILE_120, input: { ...PROFILE_120.input, capability_revision: 99 } },
          { ...PROFILE_120, input: { ...PROFILE_120.input, qualification_id: "other-qual" } },
          { ...PROFILE_120, input: { ...PROFILE_120.input, qualification_version: 99 } },
        ]}
        onDelivered={onDelivered}
        onStopped={vi.fn()}
      />,
    );
    expect(slider).toHaveAttribute("step", "5");

    const emptyChannelsResult = make40HzOneThirdResult(1);
    emptyChannelsResult.compilation.ir.channels = [];
    rerender(
      <VisualDoseRuntime safetyOpticalScale={openLoopOpticalScale()}
        result={emptyChannelsResult}
        capability={CAPABILITY}
        qualification={QUALIFICATION}
        profiles={[PROFILE_120]}
        onDelivered={onDelivered}
        onStopped={vi.fn()}
      />,
    );
    expect(slider).toHaveAttribute("step", "5");
  });

  it("darkens a pending supervisor and ramps the first decision through the real dose", () => {
    const pending = safetyDoseDecision({ engaged: true, optical: null });
    expect(pending).toMatchObject({
      state: "pending",
      opticalScale: 0,
      status: "waiting for sensor signal",
    });
    const tripped = safetyDoseDecision({
      engaged: true,
      optical: 0,
      firstDecisionMs: 0,
      nowMs: 0,
    });
    expect(tripped).toMatchObject({ state: "decided", opticalScale: 0, status: "" });
    const rising = safetyDoseDecision({
      engaged: true,
      optical: 1,
      firstDecisionMs: 0,
      nowMs: 1500,
    });
    expect(rising.state).toBe("decided");
    expect(rising.opticalScale).toBeGreaterThan(0);
    expect(rising.opticalScale).toBeLessThan(1);
    const settled = safetyDoseDecision({
      engaged: true,
      optical: 1,
      firstDecisionMs: 0,
      nowMs: 3000,
    });
    expect(settled.opticalScale).toBe(1);

    const onDelivered = vi.fn();
    render(
      <VisualDoseRuntime
        safetyOpticalScale={pending.opticalScale}
        result={make40HzOneThirdResult(5)}
        capability={CAPABILITY}
        qualification={QUALIFICATION}
        profiles={[PROFILE_120]}
        onDelivered={onDelivered}
        onStopped={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Start visual output" }));
    const field = screen.getByTestId("visual-field");
    flushFrame(1000);
    expect(field).toHaveAttribute("data-drive", "0.000000");

    cleanup();
    render(
      <VisualDoseRuntime
        safetyOpticalScale={rising.opticalScale}
        result={make40HzOneThirdResult(5)}
        capability={CAPABILITY}
        qualification={QUALIFICATION}
        profiles={[PROFILE_120]}
        onDelivered={onDelivered}
        onStopped={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Start visual output" }));
    const ramped = screen.getByTestId("visual-field");
    flushFrame(1000);
    expect(ramped).toHaveAttribute("data-drive", (0.5 * rising.opticalScale).toFixed(6));
  });
});
