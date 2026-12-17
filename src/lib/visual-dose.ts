// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Fail-closed calibrated browser visual-dose runtime
import type {
  CapabilityDescriptor,
  PersonalConstraintResult,
  QualificationClaim,
  VisualCalibrationProfile,
  VisualTransferPoint,
} from "./api";

/** Capability modalities that may carry calibrated visual-dose commands. */
export const VISUAL_MODALITIES = new Set(["visual_display", "optical_emitter"]);

/** ITU-R BT.1702-3 Guideline 1 upper flash-rate boundary (hertz) for unqualified modulation. */
export const MAXIMUM_GENERAL_FLASH_HZ = 3;

/**
 * Lower bound (hertz) for investigational gamma flicker on calibrated harmonic displays.
 *
 * Direct repetitive flashes in `(3, 30) Hz` fall in the primary photoparoxysmal provocation
 * band reported by the Epilepsy Foundation Working Group consensus (Fisher et al., *Epilepsia*
 * 46(9):1426–1441, 2005) and are refused even on harmonic displays. Because clinical
 * photosensitivity is also reported up to 60–65 Hz in part of the photosensitive population
 * (Harding & Jeavons, 1994; ITU-R BT.1702-3, 2023), clearing `>= 30 Hz` is not a safety claim:
 * protocols at `>= 30 Hz` remain investigational and require explicit user screening,
 * reduced-motion opt-out, and instrument-qualified harmonic refresh gating.
 */
export const MINIMUM_QUALIFIED_GAMMA_HZ = 30;

/** Relative tolerance when matching integer refresh multiples and quantised frame durations. */
const HARMONIC_TOLERANCE = 0.02;

/** Sliding window length in nanoseconds (1 s) for ITU-R BT.1702-3 opposing-change flash counting. */
const FLASH_WINDOW_NS = 1_000_000_000;

/** Maximum opposing luminance changes permitted in any 1 s window (3 flashes = 6 transitions). */
const MAXIMUM_FLASH_TRANSITIONS_PER_WINDOW = 6;

/** One compiled visual channel emitted by the multimodal compiler contract. */
export type VisualIrChannel = PersonalConstraintResult["compilation"]["ir"]["channels"][number];

/** Sub-3 Hz octave-folded fallback computed by {@link safeSubharmonicHz}. */
export interface SubharmonicFallback {
  /** Folded visual frequency in hertz (`<= ceilingHz`, or `0` for non-positive/non-finite input). */
  effectiveVisualHz: number;
  /** Power-of-two octave divisor applied to `frequencyHz`. */
  harmonicDivisor: number;
  /** Whether `frequencyHz` had to be gated below `ceilingHz`. */
  gatedToSubharmonic: boolean;
}

/** Harmonic refresh-rate divisibility decision preventing subharmonic strobe aliasing. */
export interface RefreshHarmonicityAssessment {
  /** Whether the display refresh period divides the requested flash period without aliasing. */
  harmonic: boolean;
  /** Delivered visual frequency in hertz (`flashHz` when harmonic or `<= 3 Hz`, else folded `<= 3 Hz`). */
  effectiveVisualHz: number;
  /** Power-of-two octave divisor applied when `gatedToSubharmonic` is `true` (`1` otherwise). */
  harmonicDivisor: number;
  /** Whether a runtime synthesizer would fold `flashHz` below 3 Hz (`assessVisualDose` blocks immutable IR). */
  gatedToSubharmonic: boolean;
  /** Integer display frames per flash cycle when harmonic above 3 Hz, or `null` otherwise. */
  framesPerCycle: number | null;
  /** Integer bright-state display frames per cycle (`floor(N/2)`), or `null` otherwise. */
  onFrames: number | null;
  /** Integer dark-state display frames per cycle (`N - floor(N/2)`), or `null` otherwise. */
  offFrames: number | null;
  /** Exact frame-quantised duty cycle (`onFrames / framesPerCycle`), or `null` otherwise. */
  dutyCycle: number | null;
  /** Human-readable explanation of the harmonicity or refusal decision. */
  reason: string;
}

/** Sliding 1-second opposing-luminance-change screening for a visual segment timeline. */
export interface FlashTimelineAssessment {
  /** Whether any 1-second window holds more than three flashes (`>= 7` opposing luminance changes). */
  exceedsGeneralFlashLimit: boolean;
  /** Whether every `> 3` flashes/s window belongs to one strictly periodic pulse train. */
  periodic: boolean;
  /** Whole-cycle flash rate in hertz from the densest 1-second window (`0` when sub-threshold/invalid). */
  cycleHz: number;
  /** Detected flash frequency above 3 Hz, or `null` when sub-threshold or non-finite. */
  flashHz: number | null;
  /** Maximum opposing-change pair count observed in any 1-second window. */
  peakWindowFlashes: number;
}

/** Conservative visual-executor decision for one exact compiled setup. */
export interface VisualDoseAssessment {
  /**
   * The decision: no visual channel (inactive), screening still to confirm, a static alternative
   * for reduced motion (substitution), refused (blocked), or cleared to run (ready).
   */
  kind: "inactive" | "screening_required" | "substitution" | "blocked" | "ready";
  /** Short owner-facing heading for the decision. */
  title: string;
  /** Owner-facing explanation of the decision. */
  detail: string;
  /** The compiled visual channels the decision covers. */
  channels: VisualIrChannel[];
  /** The calibration profile that cleared the display, or `null` when none applies. */
  profile: VisualCalibrationProfile | null;
  /** Display refresh rate the route needs, in hertz, or `null` when no flicker will run. */
  requiredRefreshHz: number | null;
  /** Repetitive flash frequency above 3 Hz detected in the compiled channel, or `null`. */
  flashFrequencyHz: number | null;
  /** Whether the visual output is investigational; only a route with no visual channel is not. */
  investigational: boolean;
}

/** Browser-observed timing and bound optical context written to delivery metadata. */
export interface VisualDoseEvidence {
  /** SHA-256 digest of the display calibration profile used. */
  profile_sha256: string;
  /** Identifier of the calibration run the profile came from. */
  calibration_id: string;
  /** Refresh rate in hertz, from the median animation-frame interval. */
  observed_refresh_hz: number;
  /** Number of animation frames observed (one more than the intervals measured). */
  frame_count: number;
  /** Frames presumed dropped: each interval counts as its multiple of the median interval, less one. */
  dropped_frames: number;
  /** Whether the longest interval exceeded the shortest by more than 15 %, suggesting variable refresh. */
  variable_refresh_observed: boolean;
  /** Longest observed animation-frame interval, in milliseconds. */
  maximum_frame_interval_ms: number;
  /** Viewing distance from the calibration geometry, in metres. */
  viewing_distance_m: number;
  /** Horizontal visual angle of the display from the calibration geometry, in degrees. */
  horizontal_field_deg: number;
  /** Vertical visual angle of the display from the calibration geometry, in degrees. */
  vertical_field_deg: number;
  /** Ambient illuminance recorded with the calibration, in lux. */
  ambient_illuminance_lx: number;
  /** Calibrated luminance uncertainty, in percent. */
  luminance_uncertainty_percent: number;
  /** Calibrated timing uncertainty, in milliseconds. */
  timing_uncertainty_ms: number;
  /** Marks that the display output was measured with an instrument during calibration. */
  physical_output_instrument_measured: true;
  /** Marks that frame timing was observed by the browser host, not by an instrument. */
  browser_timing_host_observed: true;
  /** Marks that no efficacy claim follows from this evidence. */
  efficacy_unverified: true;
}

/** Snapshot of the Web Audio output clock and hardware acoustic latency. */
export interface AudioClockSnapshot {
  /** Whether the bound audio transport is actively advancing. */
  readonly playing: boolean;
  /** Current `BaseAudioContext.currentTime` in seconds. */
  readonly contextTimeS: number;
  /** Output sample-frame timestamp in seconds from `AudioContext.getOutputTimestamp()`, if available. */
  readonly outputContextTimeS: number | null;
  /** Matching host `performance.now()` timestamp in milliseconds from `getOutputTimestamp()`, if available. */
  readonly outputPerformanceTimeMs: number | null;
  /** Hardware/OS output latency `AudioContext.outputLatency` in seconds (`>= 0`). */
  readonly outputLatencyS: number;
}

/** Read-only callback returning the active Web Audio clock snapshot, or `null` when unavailable. */
export type AudioClockReader = () => AudioClockSnapshot | null;

/** Read `reader` once; `null` when there is no reader yet or it has no reading. */
export function audioClockReading(reader: AudioClockReader | null): AudioClockSnapshot | null {
  return reader?.() ?? null;
}

/** Audio-locked visual presentation timestamp and frame-centre segment lookup coordinate. */
export interface AudioLockedVisualTiming {
  /** Cycle-aligned programme position at the start of the current display frame in nanoseconds (`>= 0`). */
  readonly elapsedNs: number;
  /** Frame-centre command lookup coordinate `(frame + 0.5) * frameNs` in nanoseconds. */
  readonly lookupNs: number;
  /** Ear-arrival acoustic clock position in seconds at `rafTimestampMs`, or `null` when unlocked. */
  readonly acousticTimeSec: number | null;
  /** True when presentation timing is locked to an advancing Web Audio output clock. */
  readonly audioLocked: boolean;
  /** Whole-frame offset between the acoustic clock and the current cycle-aligned vsync grid. */
  readonly audioOffsetFrames: number;
  /** Updated integer alignment offset (`cycleSlip` in whole cycles when periodic, whole frames otherwise). */
  readonly cycleSlip: number;
  /** Quantised audiovisual cortical phase offset in degrees (`360 / framesPerCycle` step when periodic). */
  readonly quantisedPhaseOffsetDeg: number;
}

/** Discrete frame-slot quantisation of an audiovisual cortical phase offset. */
export interface QuantisedPhaseOffset {
  /** Quantised phase offset in degrees within `[-maxAbsDeg, maxAbsDeg]`. */
  readonly phaseOffsetDeg: number;
  /** Phase step per display frame in degrees (`360 / framesPerCycle`, or `5` when non-periodic). */
  readonly stepDeg: number;
  /** Maximum symmetric slider bound in degrees (`floor(framesPerCycle / 2) * stepDeg`, or `180`). */
  readonly maxAbsDeg: number;
  /** Signed integer display-frame shift within each cycle (`0` when non-periodic). */
  readonly frameSlotShift: number;
}

/** Clamp a requested audiovisual cortical phase offset into `[-180, 180]` degrees. */
export function clampCorticalPhaseOffsetDeg(degrees: number): number {
  if (!Number.isFinite(degrees)) return 0;
  const clamped = Math.min(180, Math.max(-180, degrees));
  return clamped === 0 ? 0 : clamped;
}

/**
 * Quantise a cortical phase offset to exact display-frame multiples `360 / framesPerCycle`.
 *
 * When `framesPerCycle` is `null` or `< 2` (sub-3 Hz or non-periodic channels), preserves continuous
 * `[-180, 180]` clamping with a `5°` UI step and zero discrete slot shift.
 */
export function quantiseCorticalPhaseOffsetDeg(
  degrees: number,
  framesPerCycle: number | null,
): QuantisedPhaseOffset {
  const clamped = clampCorticalPhaseOffsetDeg(degrees);
  if (framesPerCycle === null || !Number.isFinite(framesPerCycle) || framesPerCycle < 2) {
    return {
      phaseOffsetDeg: clamped,
      stepDeg: 5,
      maxAbsDeg: 180,
      frameSlotShift: 0,
    };
  }
  const slots = Math.trunc(framesPerCycle);
  const stepDeg = 360 / slots;
  const maxSlots = Math.floor(slots / 2);
  const maxAbsDeg = maxSlots * stepDeg;
  const rawShift = Math.round(clamped / stepDeg);
  const boundedShift = Math.min(maxSlots, Math.max(-maxSlots, rawShift));
  const frameSlotShift = boundedShift === 0 ? 0 : boundedShift;
  const phaseOffsetDeg = frameSlotShift === 0 ? 0 : frameSlotShift * stepDeg;
  return {
    phaseOffsetDeg,
    stepDeg,
    maxAbsDeg,
    frameSlotShift,
  };
}

/** Read an {@link AudioClockSnapshot} from a Web Audio context without mutating transport state. */
export function readAudioContextClock(
  context: BaseAudioContext,
  playing: boolean,
): AudioClockSnapshot {
  const maybeAudioCtx = context as AudioContext & {
    getOutputTimestamp?: () => AudioTimestamp;
    outputLatency?: number;
    baseLatency?: number;
  };
  const stamp =
    typeof maybeAudioCtx.getOutputTimestamp === "function"
      ? maybeAudioCtx.getOutputTimestamp()
      : null;
  const outputContextTimeS =
    stamp && typeof stamp.contextTime === "number" && Number.isFinite(stamp.contextTime) && stamp.contextTime > 0
      ? stamp.contextTime
      : null;
  const outputPerformanceTimeMs =
    stamp &&
    typeof stamp.performanceTime === "number" &&
    Number.isFinite(stamp.performanceTime) &&
    stamp.performanceTime > 0
      ? stamp.performanceTime
      : null;
  const rawLatency =
    typeof maybeAudioCtx.outputLatency === "number" && Number.isFinite(maybeAudioCtx.outputLatency) && maybeAudioCtx.outputLatency >= 0
      ? maybeAudioCtx.outputLatency
      : typeof maybeAudioCtx.baseLatency === "number" && Number.isFinite(maybeAudioCtx.baseLatency) && maybeAudioCtx.baseLatency >= 0
        ? maybeAudioCtx.baseLatency
        : 0;
  return {
    playing,
    contextTimeS: Number.isFinite(context.currentTime) ? context.currentTime : 0,
    outputContextTimeS,
    outputPerformanceTimeMs,
    outputLatencyS: rawLatency,
  };
}

/**
 * Sample compiled visual commands on the display vsync frame grid at frame centres `(frame + 0.5) * T`,
 * locking long-horizon drift to `AudioContext.getOutputTimestamp() - outputLatency` in whole cycles
 * with half-cycle Schmitt hysteresis (`0.75 * cycleNs`) so output-timestamp jitter and clock drift
 * never alter the per-cycle ON-frame pattern.
 */
export function resolveAudioLockedVisualTimeNs({
  rafTimestampMs,
  visualStartMs,
  durationNs,
  flashFrequencyHz,
  refreshHz = 120,
  vsyncFrame,
  phaseOffsetDeg = 0,
  audioClock = null,
  audioAnchorSec = null,
  cycleSlip = 0,
}: {
  rafTimestampMs: number;
  visualStartMs: number;
  durationNs: number;
  flashFrequencyHz: number | null;
  refreshHz?: number;
  vsyncFrame?: number;
  phaseOffsetDeg?: number;
  audioClock?: AudioClockSnapshot | null;
  audioAnchorSec?: number | null;
  cycleSlip?: number;
}): AudioLockedVisualTiming {
  const safeRefreshHz = Number.isFinite(refreshHz) && refreshHz > 0 ? refreshHz : 120;
  const harmonicFrames =
    flashFrequencyHz !== null && Number.isFinite(flashFrequencyHz) && flashFrequencyHz > 0
      ? assessRefreshHarmonicity(flashFrequencyHz, safeRefreshHz).framesPerCycle
      : null;
  const cycleNs =
    harmonicFrames !== null && flashFrequencyHz !== null ? 1_000_000_000 / flashFrequencyHz : null;
  const frameNs =
    harmonicFrames !== null && cycleNs !== null
      ? cycleNs / harmonicFrames
      : 1_000_000_000 / safeRefreshHz;

  const hostElapsedNs = Math.max(0, (rafTimestampMs - visualStartMs) * 1_000_000);
  const frameIndex =
    vsyncFrame !== undefined && Number.isFinite(vsyncFrame)
      ? Math.max(0, Math.trunc(vsyncFrame))
      : Math.max(0, Math.round(hostElapsedNs / frameNs));

  let acousticTimeSec: number | null = null;
  let audioLocked = false;
  let nextCycleSlip = Number.isFinite(cycleSlip) ? Math.trunc(cycleSlip) : 0;
  let audioOffsetFrames = 0;

  if (audioClock && audioClock.playing && Number.isFinite(audioClock.contextTimeS)) {
    const extrapolatedSec =
      audioClock.outputContextTimeS !== null && audioClock.outputPerformanceTimeMs !== null
        ? audioClock.outputContextTimeS +
          (rafTimestampMs - audioClock.outputPerformanceTimeMs) / 1_000
        : audioClock.contextTimeS;
    acousticTimeSec = extrapolatedSec - Math.max(0, audioClock.outputLatencyS);
    audioLocked = true;

    if (audioAnchorSec !== null && Number.isFinite(audioAnchorSec)) {
      const acousticElapsedNs = Math.max(0, (acousticTimeSec - audioAnchorSec) * 1_000_000_000);
      if (harmonicFrames !== null && cycleNs !== null) {
        const slotInCycle = frameIndex % harmonicFrames;
        const preAlignedNs = (frameIndex + nextCycleSlip * harmonicFrames) * frameNs;
        const preResidualNs = acousticElapsedNs - preAlignedNs;
        // Re-align strictly by whole cycles at cycle boundaries when drift exceeds 0.75 cycles
        // (half-cycle + quarter-cycle Schmitt hysteresis deadband), never by single frames.
        if (slotInCycle === 0 && Math.abs(preResidualNs) > 0.75 * cycleNs) {
          nextCycleSlip += Math.round(preResidualNs / cycleNs);
        }
        const postResidualNs =
          acousticElapsedNs - (frameIndex + nextCycleSlip * harmonicFrames) * frameNs;
        audioOffsetFrames = Math.round(postResidualNs / frameNs);
      } else {
        const preResidualNs = acousticElapsedNs - (frameIndex + nextCycleSlip) * frameNs;
        if (Math.abs(preResidualNs) > 1.5 * frameNs) {
          nextCycleSlip += Math.round(preResidualNs / frameNs);
        }
        const postResidualNs = acousticElapsedNs - (frameIndex + nextCycleSlip) * frameNs;
        audioOffsetFrames = Math.round(postResidualNs / frameNs);
      }
    }
  } else {
    nextCycleSlip = 0;
  }

  const quantised = quantiseCorticalPhaseOffsetDeg(phaseOffsetDeg, harmonicFrames);
  const quantisedPhaseOffsetDeg = quantised.phaseOffsetDeg;

  if (harmonicFrames !== null && cycleNs !== null) {
    const vsyncCycle = Math.floor(frameIndex / harmonicFrames);
    const slotInCycle = frameIndex % harmonicFrames;
    const alignedCycle = Math.max(0, vsyncCycle + nextCycleSlip);
    const elapsedNs = alignedCycle * cycleNs + slotInCycle * frameNs;
    if (elapsedNs >= durationNs || durationNs <= 0) {
      return {
        elapsedNs,
        lookupNs: elapsedNs,
        acousticTimeSec,
        audioLocked,
        audioOffsetFrames,
        cycleSlip: nextCycleSlip,
        quantisedPhaseOffsetDeg,
      };
    }
    const shiftedSlot =
      (((slotInCycle + quantised.frameSlotShift) % harmonicFrames) + harmonicFrames) %
      harmonicFrames;
    const candidateNs = alignedCycle * cycleNs + (shiftedSlot + 0.5) * frameNs;
    const unshiftedCentreNs = alignedCycle * cycleNs + (slotInCycle + 0.5) * frameNs;
    const lookupNs =
      candidateNs < durationNs
        ? candidateNs
        : unshiftedCentreNs < durationNs
          ? unshiftedCentreNs
          : elapsedNs;
    return {
      elapsedNs,
      lookupNs,
      acousticTimeSec,
      audioLocked,
      audioOffsetFrames,
      cycleSlip: nextCycleSlip,
      quantisedPhaseOffsetDeg,
    };
  }

  const alignedFrame = Math.max(0, frameIndex + nextCycleSlip);
  const elapsedNs = alignedFrame * frameNs;
  if (elapsedNs >= durationNs || durationNs <= 0) {
    return {
      elapsedNs,
      lookupNs: elapsedNs,
      acousticTimeSec,
      audioLocked,
      audioOffsetFrames,
      cycleSlip: nextCycleSlip,
      quantisedPhaseOffsetDeg,
    };
  }
  const centreNs = (alignedFrame + 0.5) * frameNs;
  const lookupNs = centreNs < durationNs ? centreNs : elapsedNs;
  return {
    elapsedNs,
    lookupNs,
    acousticTimeSec,
    audioLocked,
    audioOffsetFrames,
    cycleSlip: nextCycleSlip,
    quantisedPhaseOffsetDeg,
  };
}

/** True when either system media preferences or the document accessibility root request reduced motion. */
export function isDocumentReducedMotion(): boolean {
  const systemReduced =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const documentReduced =
    typeof document !== "undefined" && document.documentElement.dataset.reduceMotion === "true";
  return systemReduced || documentReduced;
}

/**
 * Fold `frequencyHz` by powers of two until at or below `ceilingHz` (matching Python `safe_subharmonic_hz`).
 */
export function safeSubharmonicHz(
  frequencyHz: number,
  ceilingHz = MAXIMUM_GENERAL_FLASH_HZ,
): SubharmonicFallback {
  if (!Number.isFinite(ceilingHz) || ceilingHz <= 0) {
    throw new RangeError("ceilingHz must be finite and positive");
  }
  if (!Number.isFinite(frequencyHz) || frequencyHz <= 0) {
    return { effectiveVisualHz: 0, harmonicDivisor: 1, gatedToSubharmonic: true };
  }
  if (frequencyHz <= ceilingHz) {
    return { effectiveVisualHz: frequencyHz, harmonicDivisor: 1, gatedToSubharmonic: false };
  }
  const octaves = Math.ceil(Math.log2(frequencyHz / ceilingHz));
  const harmonicDivisor = 2 ** octaves;
  return {
    effectiveVisualHz: frequencyHz / harmonicDivisor,
    harmonicDivisor,
    gatedToSubharmonic: true,
  };
}

/**
 * Check whether a display refresh rate can present `flashHz` without subharmonic beat aliasing.
 *
 * Above 3 Hz (ITU-R BT.1702-3 Guideline 1), non-integer ratios such as 40 Hz on 60 Hz (1.5 frames)
 * or 144 Hz (3.6 frames) alias into the 15–25 Hz photoparoxysmal provocation band (20 Hz and 24 Hz).
 * Odd integer multiples such as 120 Hz for 40 Hz (3 frames/cycle) require a 1/3 duty cycle
 * (1 frame ON, 2 frames OFF) rather than alternating 2-frame and 1-frame pulses. When `harmonic`
 * is `false`, `effectiveVisualHz` reports the sub-3 Hz octave fallback for continuous visualisers,
 * whereas {@link assessVisualDose} refuses immutable compiled IR segments outright.
 */
export function assessRefreshHarmonicity(
  flashHz: number,
  refreshHz: number,
  variableRefresh = false,
  maximumRefreshHz?: number,
): RefreshHarmonicityAssessment {
  const fallback = safeSubharmonicHz(flashHz);
  if (!Number.isFinite(flashHz) || flashHz <= 0 || !Number.isFinite(refreshHz) || refreshHz <= 0) {
    return {
      harmonic: false,
      effectiveVisualHz: 0,
      harmonicDivisor: 1,
      gatedToSubharmonic: true,
      framesPerCycle: null,
      onFrames: null,
      offFrames: null,
      dutyCycle: null,
      reason: "Positive finite flash and display refresh frequencies are required.",
    };
  }
  if (flashHz <= MAXIMUM_GENERAL_FLASH_HZ) {
    return {
      harmonic: true,
      effectiveVisualHz: flashHz,
      harmonicDivisor: 1,
      gatedToSubharmonic: false,
      framesPerCycle: null,
      onFrames: null,
      offFrames: null,
      dutyCycle: null,
      reason: "Modulation at or below 3 Hz does not require integer refresh locking.",
    };
  }
  if (flashHz < MINIMUM_QUALIFIED_GAMMA_HZ) {
    return {
      harmonic: false,
      effectiveVisualHz: fallback.effectiveVisualHz,
      harmonicDivisor: fallback.harmonicDivisor,
      gatedToSubharmonic: true,
      framesPerCycle: null,
      onFrames: null,
      offFrames: null,
      dutyCycle: null,
      reason: `Direct repetitive flicker at ${flashHz.toFixed(1)} Hz falls inside the (3, 30) Hz photoparoxysmal provocation band and is refused even on a harmonic display.`,
    };
  }
  if (
    variableRefresh &&
    (maximumRefreshHz === undefined ||
      !Number.isFinite(maximumRefreshHz) ||
      Math.abs(maximumRefreshHz - refreshHz) > 0.5)
  ) {
    return {
      harmonic: false,
      effectiveVisualHz: fallback.effectiveVisualHz,
      harmonicDivisor: fallback.harmonicDivisor,
      gatedToSubharmonic: true,
      framesPerCycle: null,
      onFrames: null,
      offFrames: null,
      dutyCycle: null,
      reason:
        "Variable refresh rates drift across non-harmonic frame intervals and can alias high-rate flicker into 15–25 Hz beats. Lock the display to a fixed harmonic refresh rate.",
    };
  }
  const ratio = refreshHz / flashHz;
  const framesPerCycle = Math.round(ratio);
  if (framesPerCycle < 2 || Math.abs(ratio - framesPerCycle) / framesPerCycle > HARMONIC_TOLERANCE) {
    return {
      harmonic: false,
      effectiveVisualHz: fallback.effectiveVisualHz,
      harmonicDivisor: fallback.harmonicDivisor,
      gatedToSubharmonic: true,
      framesPerCycle: null,
      onFrames: null,
      offFrames: null,
      dutyCycle: null,
      reason: `A ${refreshHz.toFixed(0)} Hz display is not an integer multiple of ${flashHz.toFixed(1)} Hz and would alias into subharmonic beats; use a fixed harmonic refresh rate (for 40 Hz: 80, 120, 160, or 240 Hz).`,
    };
  }
  const onFrames = Math.floor(framesPerCycle / 2);
  const offFrames = framesPerCycle - onFrames;
  return {
    harmonic: true,
    effectiveVisualHz: flashHz,
    harmonicDivisor: 1,
    gatedToSubharmonic: false,
    framesPerCycle,
    onFrames,
    offFrames,
    dutyCycle: onFrames / framesPerCycle,
    reason:
      framesPerCycle % 2 === 0
        ? `Harmonic ${framesPerCycle}-frame cycle (${onFrames} ON / ${offFrames} OFF, 50 % duty).`
        : `Harmonic ${framesPerCycle}-frame cycle (${onFrames} ON / ${offFrames} OFF, 1/${framesPerCycle} duty avoiding subharmonic alternation).`,
  };
}

function blocked(
  title: string,
  detail: string,
  channels: VisualIrChannel[],
  profile: VisualCalibrationProfile | null = null,
  requiredRefreshHz: number | null = null,
  flashFrequencyHz: number | null = null,
): VisualDoseAssessment {
  return {
    kind: "blocked",
    title,
    detail,
    channels,
    profile,
    requiredRefreshHz,
    flashFrequencyHz,
    investigational: true,
  };
}

function finiteTransfer(transfer: VisualTransferPoint[]): boolean {
  if (transfer.length < 3 || transfer[0]?.drive !== 0 || transfer.at(-1)?.drive !== 1) {
    return false;
  }
  return transfer.every((point, index) => {
    const previous = transfer[index - 1];
    return (
      Number.isFinite(point.drive) &&
      Number.isFinite(point.luminance_cd_m2) &&
      point.luminance_cd_m2 > 0 &&
      (!previous ||
        (point.drive > previous.drive && point.luminance_cd_m2 > previous.luminance_cd_m2))
    );
  });
}

function requiredRefresh(channels: VisualIrChannel[], flashHz: number | null): number | null {
  const durations = channels.flatMap((channel) =>
    channel.segments.map((segment) => segment.duration_ns),
  );
  if (durations.length === 0 || durations.some((duration) => duration <= 0)) return null;
  const shortestScanHz = 1_000_000_000 / Math.min(...durations);
  // Frame-quantised periodic strobes lock directly to integer display scans
  // (within HARMONIC_TOLERANCE); unquantised envelopes keep a 20% scheduling margin.
  return flashHz !== null ? shortestScanHz * (1 - HARMONIC_TOLERANCE) : shortestScanHz * 1.2;
}

function isPeriodicWindow(win: number[]): boolean {
  const evenHalf = win[1] - win[0];
  const oddHalf = win[2] - win[1];
  for (let i = 0; i < win.length - 1; i++) {
    const half = win[i + 1] - win[i];
    const ref = i % 2 === 0 ? evenHalf : oddHalf;
    if (Math.abs(half - ref) / ref > HARMONIC_TOLERANCE) return false;
  }
  return true;
}

/**
 * Screen ordered `(duration_ns, target.value)` segments over all sliding 1-second windows.
 *
 * Matches Python `screen_flash_timeline` in `fluctara.visualization.photosensitivity`:
 * coalesces equal-luminance plateaus, collapses monotonic same-sign staircase steps to
 * their reversal boundaries, and checks every 1-second window exceeding three flashes.
 */
export function screenFlashTimeline(
  segments: ReadonlyArray<{ duration_ns: number; target: { value: number } }>,
): FlashTimelineAssessment {
  const plateaus: Array<{ durationNs: number; value: number }> = [];
  for (const segment of segments) {
    const { duration_ns: durationNs } = segment;
    const { value } = segment.target;
    if (!Number.isFinite(durationNs) || !Number.isFinite(value)) {
      return {
        exceedsGeneralFlashLimit: true,
        periodic: false,
        cycleHz: 0,
        flashHz: null,
        peakWindowFlashes: Number.POSITIVE_INFINITY,
      };
    }
    if (durationNs <= 0) continue;
    const previous = plateaus.at(-1);
    if (previous && previous.value === value) {
      previous.durationNs += durationNs;
    } else {
      plateaus.push({ durationNs, value });
    }
  }

  const transitionsNs: number[] = [];
  let elapsedNs = 0;
  let direction = 0;
  for (let i = 0; i < plateaus.length - 1; i++) {
    elapsedNs += plateaus[i].durationNs;
    const stepDir = plateaus[i + 1].value > plateaus[i].value ? 1 : -1;
    if (stepDir !== direction) {
      transitionsNs.push(elapsedNs);
      direction = stepDir;
    }
  }

  if (transitionsNs.length === 0) {
    return {
      exceedsGeneralFlashLimit: false,
      periodic: false,
      cycleHz: 0,
      flashHz: null,
      peakWindowFlashes: 0,
    };
  }

  let right = 0;
  let peakWindowFlashes = 0;
  let exceeds = false;
  let allWindowsPeriodic = true;
  let referencePeriodicHz: number | null = null;
  let bestCount = 0;
  let bestHz = 0;

  for (let left = 0; left < transitionsNs.length; left++) {
    const limitNs = transitionsNs[left] + FLASH_WINDOW_NS;
    while (right < transitionsNs.length && transitionsNs[right] < limitNs) {
      right += 1;
    }
    const count = right - left;
    const flashes = count / 2;
    if (flashes > peakWindowFlashes) peakWindowFlashes = flashes;
    if (count > MAXIMUM_FLASH_TRANSITIONS_PER_WINDOW) {
      exceeds = true;
      const win = transitionsNs.slice(left, right);
      const fullCycles = Math.floor((count - 1) / 2);
      const spanNs = win[2 * fullCycles] - win[0];
      const winHz = (fullCycles * 1_000_000_000) / spanNs;
      if (!isPeriodicWindow(win)) {
        allWindowsPeriodic = false;
      } else if (referencePeriodicHz === null) {
        referencePeriodicHz = winHz;
      } else if (Math.abs(winHz - referencePeriodicHz) / referencePeriodicHz > HARMONIC_TOLERANCE) {
        allWindowsPeriodic = false;
      }
      if (count > bestCount || (count === bestCount && winHz > bestHz)) {
        bestCount = count;
        bestHz = winHz;
      }
    }
  }

  if (!exceeds) {
    return {
      exceedsGeneralFlashLimit: false,
      periodic: false,
      cycleHz: 0,
      flashHz: null,
      peakWindowFlashes,
    };
  }
  return {
    exceedsGeneralFlashLimit: true,
    periodic: allWindowsPeriodic,
    cycleHz: bestHz,
    flashHz: bestHz,
    peakWindowFlashes,
  };
}

/** Return the cycle flash rate above 3 Hz in `channel`, or `null` if `<= 3` flashes/s. */
export function detectRepetitiveFlashHz(channel: VisualIrChannel): number | null {
  return screenFlashTimeline(channel.segments).flashHz;
}

/** Decide whether compiled visual IR can actuate this exact measured display. */
export function assessVisualDose({
  result,
  capability,
  qualification,
  profiles,
  reducedMotion,
  screeningConfirmed,
  now = Date.now(),
}: {
  result: PersonalConstraintResult;
  capability: CapabilityDescriptor | null;
  qualification: QualificationClaim | null;
  profiles: VisualCalibrationProfile[];
  reducedMotion: boolean;
  screeningConfirmed: boolean;
  now?: number;
}): VisualDoseAssessment {
  const channels = result.compilation.ir.channels.filter((channel) =>
    VISUAL_MODALITIES.has(channel.modality_id),
  );
  if (channels.length === 0) {
    return {
      kind: "inactive",
      title: "No visual output in this route",
      detail: "The compiled session has no visual actuator channel.",
      channels,
      profile: null,
      requiredRefreshHz: null,
      flashFrequencyHz: null,
      investigational: false,
    };
  }
  if (channels.length !== 1) {
    return blocked(
      "Visual layout unsupported",
      "This browser executor requires exactly one independently calibrated display channel.",
      channels,
    );
  }
  if (reducedMotion) {
    return {
      kind: "substitution",
      title: "Static visual alternative active",
      detail: "Reduced-motion preference disables flicker and animated visual output.",
      channels,
      profile: null,
      requiredRefreshHz: null,
      flashFrequencyHz: null,
      investigational: true,
    };
  }
  if (!screeningConfirmed) {
    return {
      kind: "screening_required",
      title: "Confirm visual screening before start",
      detail: "Do not start if flashing light may be unsafe or uncomfortable for you.",
      channels,
      profile: null,
      requiredRefreshHz: null,
      flashFrequencyHz: null,
      investigational: true,
    };
  }
  if (!capability || capability.descriptor_id !== result.capability_id) {
    return blocked("Display unavailable", "The compiled display capability is not current.", channels);
  }
  if (capability.revision !== result.capability_revision || capability.state !== "present") {
    return blocked(
      "Display unavailable",
      "The display capability is stale, degraded, disconnected, or unavailable.",
      channels,
    );
  }
  if (
    !qualification ||
    qualification.qualification_id !== result.qualification_id ||
    qualification.version !== result.qualification_version ||
    qualification.target.device_id !== capability.descriptor_id ||
    qualification.status !== "qualified"
  ) {
    return blocked(
      "Display is not qualified",
      "The exact active qualification does not match this compiled display route.",
      channels,
    );
  }
  const profile = profiles.find(
    (item) =>
      item.input.display_id === capability.descriptor_id &&
      item.input.capability_revision === capability.revision &&
      item.input.qualification_id === qualification.qualification_id &&
      item.input.qualification_version === qualification.version,
  );
  if (!profile || Date.parse(profile.input.expires_at) <= now) {
    return blocked(
      "Instrument calibration unavailable",
      "A current optical transfer curve for this exact display tuple is required.",
      channels,
    );
  }
  if (!finiteTransfer(profile.input.transfer)) {
    return blocked("Instrument calibration invalid", "The optical transfer curve is malformed.", channels);
  }
  const calibrationMatches = channels.every(
    (channel) =>
      channel.delivery_mode === "live_output" &&
      (channel.qualification_state === "qualified_output" ||
        channel.qualification_state === "constrained_output") &&
      channel.route?.device_profile_id === capability.descriptor_id &&
      channel.route.calibration_ref === profile.input.calibration_id,
  );
  if (!calibrationMatches) {
    return blocked(
      "Compiled route does not match calibration",
      "Every visual channel must bind the exact measured display and calibration.",
      channels,
      profile,
    );
  }
  const minimumLuminance = profile.input.transfer[0].luminance_cd_m2;
  const maximumLuminance = profile.input.transfer.at(-1)!.luminance_cd_m2;
  const commandsValid = channels.every((channel) =>
    channel.segments.every((segment) => {
      if (segment.quantity_id !== "luminance" || segment.target.unit_ucum !== "cd/m2") return false;
      const limit = channel.limits.find(
        (item) => item.quantity_id === "luminance" && item.unit_ucum === "cd/m2",
      );
      return (
        Boolean(limit) &&
        segment.target.value >= minimumLuminance &&
        segment.target.value <= maximumLuminance &&
        (limit?.minimum === null || segment.target.value >= (limit?.minimum ?? Infinity)) &&
        (limit?.maximum === null || segment.target.value <= (limit?.maximum ?? -Infinity))
      );
    }),
  );
  if (!commandsValid || channels.some((channel) => channel.segments.length === 0)) {
    return blocked(
      "Visual command unsupported",
      "Only calibrated luminance commands inside both optical and compiled limits can run.",
      channels,
      profile,
    );
  }
  const timeline = screenFlashTimeline(channels[0].segments);
  const flashHz = timeline.flashHz;
  const refresh = requiredRefresh(channels, timeline.periodic ? flashHz : null);
  if (refresh === null || profile.input.refresh.minimum_hz < refresh) {
    return blocked(
      "Display timing is insufficient",
      "Measured minimum refresh cannot reproduce the shortest compiled command state.",
      channels,
      profile,
      refresh,
      flashHz,
    );
  }
  if (timeline.exceedsGeneralFlashLimit) {
    if (!timeline.periodic) {
      return blocked(
        timeline.cycleHz < MINIMUM_QUALIFIED_GAMMA_HZ
          ? "Flash frequency in photoparoxysmal band"
          : "Irregular flash train above 3 Hz",
        "Visual channels exceeding 3 flashes per second must form one strictly periodic pulse train at or above 30 Hz.",
        channels,
        profile,
        refresh,
        flashHz,
      );
    }
    const harmonicity = assessRefreshHarmonicity(
      timeline.cycleHz,
      profile.input.refresh.minimum_hz,
      profile.input.refresh.variable_refresh,
      profile.input.refresh.maximum_hz,
    );
    if (!harmonicity.harmonic) {
      return blocked(
        timeline.cycleHz < MINIMUM_QUALIFIED_GAMMA_HZ
          ? "Flash frequency in photoparoxysmal band"
          : "Display refresh is not harmonic",
        harmonicity.reason,
        channels,
        profile,
        refresh,
        flashHz,
      );
    }
    const frameNs = 1_000_000_000 / profile.input.refresh.minimum_hz;
    const quantizedToFrames = channels[0].segments.every((segment) => {
      const frames = segment.duration_ns / frameNs;
      const rounded = Math.round(frames);
      return rounded >= 1 && Math.abs(frames - rounded) / rounded <= HARMONIC_TOLERANCE;
    });
    if (!quantizedToFrames) {
      return blocked(
        "Compiled duty cycle aliases on this refresh rate",
        `Each pulse state must span an integer number of ${profile.input.refresh.minimum_hz.toFixed(0)} Hz display frames (${harmonicity.reason}) so cycle lengths never alternate into subharmonic beats.`,
        channels,
        profile,
        refresh,
        flashHz,
      );
    }
  }
  return {
    kind: "ready",
    title: "Calibrated visual route ready",
    detail: "Output remains investigational and stops on timing or visibility faults.",
    channels,
    profile,
    requiredRefreshHz: refresh,
    flashFrequencyHz: flashHz,
    investigational: true,
  };
}

/** Invert the measured luminance transfer curve by linear interpolation. */
export function driveForLuminance(transfer: VisualTransferPoint[], luminanceCdM2: number): number {
  if (!finiteTransfer(transfer)) throw new TypeError("invalid visual transfer curve");
  if (luminanceCdM2 < transfer[0].luminance_cd_m2 || luminanceCdM2 > transfer.at(-1)!.luminance_cd_m2) {
    throw new RangeError("luminance is outside the instrument-measured transfer curve");
  }
  const upperIndex = transfer.findIndex((point) => point.luminance_cd_m2 >= luminanceCdM2);
  if (upperIndex <= 0) return transfer[0].drive;
  const lower = transfer[upperIndex - 1];
  const upper = transfer[upperIndex];
  const proportion =
    (luminanceCdM2 - lower.luminance_cd_m2) /
    (upper.luminance_cd_m2 - lower.luminance_cd_m2);
  return lower.drive + proportion * (upper.drive - lower.drive);
}

/** Select the compiled command active at elapsed host-monotonic time. */
export function visualCommandAt(channel: VisualIrChannel, elapsedNs: number) {
  return channel.segments.find(
    (segment) =>
      elapsedNs >= segment.offset_ns && elapsedNs < segment.offset_ns + segment.duration_ns,
  ) ?? null;
}

/** Summarise raw animation-frame intervals without claiming device telemetry. */
export function visualTimingEvidence(
  intervalsMs: number[],
  profile: VisualCalibrationProfile,
): VisualDoseEvidence {
  if (intervalsMs.length === 0 || intervalsMs.some((value) => !Number.isFinite(value) || value <= 0)) {
    throw new TypeError("positive animation-frame intervals are required");
  }
  const ordered = [...intervalsMs].sort((left, right) => left - right);
  const median = ordered[Math.floor(ordered.length / 2)];
  const droppedFrames = intervalsMs.reduce(
    (total, interval) => total + Math.max(0, Math.round(interval / median) - 1),
    0,
  );
  return {
    profile_sha256: profile.profile_sha256,
    calibration_id: profile.input.calibration_id,
    observed_refresh_hz: 1_000 / median,
    frame_count: intervalsMs.length + 1,
    dropped_frames: droppedFrames,
    variable_refresh_observed: ordered.at(-1)! / ordered[0] > 1.15,
    maximum_frame_interval_ms: ordered.at(-1)!,
    viewing_distance_m: profile.input.geometry.viewing_distance_m,
    horizontal_field_deg: profile.input.geometry.horizontal_field_deg,
    vertical_field_deg: profile.input.geometry.vertical_field_deg,
    ambient_illuminance_lx: profile.input.geometry.ambient_illuminance_lx,
    luminance_uncertainty_percent: profile.input.uncertainty.luminance_percent,
    timing_uncertainty_ms: profile.input.uncertainty.timing_ms,
    physical_output_instrument_measured: true,
    browser_timing_host_observed: true,
    efficacy_unverified: true,
  };
}
