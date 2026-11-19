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

/** Lower bound (hertz) for qualified harmonic gamma flicker; flashes in (3, 30) Hz are refused directly. */
export const MINIMUM_QUALIFIED_GAMMA_HZ = 30;

/** Relative tolerance when matching integer refresh multiples and quantized frame durations. */
const HARMONIC_TOLERANCE = 0.02;

/** One compiled visual channel emitted by the multimodal compiler contract. */
export type VisualIrChannel = PersonalConstraintResult["compilation"]["ir"]["channels"][number];

/** Harmonic refresh-rate divisibility decision preventing subharmonic strobe aliasing. */
export interface RefreshHarmonicityAssessment {
  /** Whether the display refresh period divides the requested flash period without aliasing. */
  harmonic: boolean;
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

/** Conservative visual-executor decision for one exact compiled setup. */
export interface VisualDoseAssessment {
  kind: "inactive" | "screening_required" | "substitution" | "blocked" | "ready";
  title: string;
  detail: string;
  channels: VisualIrChannel[];
  profile: VisualCalibrationProfile | null;
  requiredRefreshHz: number | null;
  /** Repetitive flash frequency above 3 Hz detected in the compiled channel, or `null`. */
  flashFrequencyHz: number | null;
  investigational: boolean;
}

/** Browser-observed timing and bound optical context written to delivery metadata. */
export interface VisualDoseEvidence {
  profile_sha256: string;
  calibration_id: string;
  observed_refresh_hz: number;
  frame_count: number;
  dropped_frames: number;
  variable_refresh_observed: boolean;
  maximum_frame_interval_ms: number;
  viewing_distance_m: number;
  horizontal_field_deg: number;
  vertical_field_deg: number;
  ambient_illuminance_lx: number;
  luminance_uncertainty_percent: number;
  timing_uncertainty_ms: number;
  physical_output_instrument_measured: true;
  browser_timing_host_observed: true;
  efficacy_unverified: true;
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
 * Check whether a display refresh rate can present `flashHz` without subharmonic beat aliasing.
 *
 * Above 3 Hz (ITU-R BT.1702-3 Guideline 1), non-integer ratios such as 40 Hz on 60 Hz (1.5 frames)
 * or 144 Hz (3.6 frames) alias into the 15–25 Hz photoparoxysmal provocation band (20 Hz and 24 Hz).
 * Odd integer multiples such as 120 Hz for 40 Hz (3 frames/cycle) require a 1/3 duty cycle
 * (1 frame ON, 2 frames OFF) rather than alternating 2-frame and 1-frame pulses.
 */
export function assessRefreshHarmonicity(
  flashHz: number,
  refreshHz: number,
  variableRefresh = false,
  maximumRefreshHz?: number,
): RefreshHarmonicityAssessment {
  if (!Number.isFinite(flashHz) || flashHz <= 0 || !Number.isFinite(refreshHz) || refreshHz <= 0) {
    return {
      harmonic: false,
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

function detectRepetitiveFlashHz(channel: VisualIrChannel): number | null {
  const { segments } = channel;
  if (segments.length < 4) return null;
  const pairCount = Math.floor(segments.length / 2);
  const firstPairNs = segments[0].duration_ns + segments[1].duration_ns;
  if (firstPairNs <= 0 || segments[0].target.value === segments[1].target.value) return null;
  for (let i = 0; i < pairCount; i++) {
    const a = segments[2 * i];
    const b = segments[2 * i + 1];
    if (a.target.value === b.target.value) return null;
    const periodNs = a.duration_ns + b.duration_ns;
    if (Math.abs(periodNs - firstPairNs) / firstPairNs > HARMONIC_TOLERANCE) return null;
  }
  const flashHz = 1_000_000_000 / firstPairNs;
  return flashHz > MAXIMUM_GENERAL_FLASH_HZ ? flashHz : null;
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
  const flashHz = detectRepetitiveFlashHz(channels[0]);
  const refresh = requiredRefresh(channels, flashHz);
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
  if (flashHz !== null) {
    const harmonicity = assessRefreshHarmonicity(
      flashHz,
      profile.input.refresh.minimum_hz,
      profile.input.refresh.variable_refresh,
      profile.input.refresh.maximum_hz,
    );
    if (!harmonicity.harmonic) {
      return blocked(
        flashHz < MINIMUM_QUALIFIED_GAMMA_HZ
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
