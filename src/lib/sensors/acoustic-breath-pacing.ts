// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Acoustic breath trust clamping, phase arithmetic and bounded macro pacing

import {
  ACOUSTIC_BREATH_MAX_CYCLE_SCALE,
  ACOUSTIC_BREATH_MIN_CYCLE_SCALE,
  type AcousticBreathStage,
  type AcousticBreathTrustClass,
  wrapBreathPhase,
} from "./acoustic-breath-frame";
import type { LocalAcousticBreathEvent } from "./acoustic-breath-bus";

/** Bounded macro breath-pacing projection computed for local /breathe consumers. */
export interface MacroBreathPacingProjection {
  /** Active consumer trust mode (never Tier-1 sub-cycle). */
  trustClass: AcousticBreathTrustClass;
  /** True only when Tier-2 periodicity lock holds. */
  locked: boolean;
  /** Measured breaths per minute when locked, otherwise null. */
  measuredBpm: number | null;
  /** Selected pattern target breaths per minute. */
  targetBpm: number;
  /** Signed difference (measured - target) in breaths/min, or null when unlocked. */
  cadenceDeltaBpm: number | null;
  /** Bounded macro pacer cycle scale factor in [0.85, 1.15] (1.0 when unlocked / Tier-3). */
  suggestedCycleScale: number;
  /** Breath cycle quadrant when locked, otherwise null. */
  stage: AcousticBreathStage | null;
  /** Wrapped respiratory phase in radians when locked, otherwise null. */
  phaseRad: number | null;
  /** Canonical frame identifier driving this projection. */
  frameId: string;
  /** Canonical stream identifier driving this projection. */
  streamId: string;
  /** Timing uncertainty carried by the frame in nanoseconds. */
  uncertaintyNs: number;
}

/**
 * Classify wrapped respiratory phase [0, 2*pi) into a readable cycle stage.
 *
 * @param phaseRad Phase angle in radians [0, 2*pi).
 * @returns Readable cycle stage ("inhale", "peak", "exhale", or "trough").
 */
export function classifyBreathPhaseLabel(phaseRad: number): AcousticBreathStage {
  const p = wrapBreathPhase(phaseRad);
  if (p < Math.PI * 0.4) return "inhale";
  if (p < Math.PI * 0.75) return "peak";
  if (p < Math.PI * 1.45) return "exhale";
  return "trough";
}

/**
 * Project a local SensorBus acoustic breath event into a bounded macro pacer recommendation.
 *
 * Tier-3 observational ticks always return a neutral cycle scale of 1.0; Tier-2 locked ticks
 * gently nudge macro cycle duration within [0.85, 1.15] so the pacer can track natural cadence
 * without ever performing sub-cycle phase locking.
 *
 * @param event Validated local SensorBus acoustic breath event.
 * @param targetBpm Selected breathing pattern target rate in breaths/min.
 * @returns Bounded MacroBreathPacingProjection for /breathe UI and pacer timing.
 */
export function computeMacroBreathPacing(
  event: LocalAcousticBreathEvent,
  targetBpm: number,
): MacroBreathPacingProjection {
  const safeTarget = Number.isFinite(targetBpm) && targetBpm > 0 ? targetBpm : 6.0;
  const { telemetry, frame } = event;
  const locked = telemetry.valid && telemetry.trustClass === "tier2_macro_control" && telemetry.breathRateBpm > 0;
  if (!locked) {
    return {
      trustClass: "tier3_observational",
      locked: false,
      measuredBpm: null,
      targetBpm: safeTarget,
      cadenceDeltaBpm: null,
      suggestedCycleScale: 1.0,
      stage: null,
      phaseRad: null,
      frameId: frame.frame_id,
      streamId: frame.stream_id,
      uncertaintyNs: frame.time.uncertainty_ns,
    };
  }
  const rawScale = safeTarget / telemetry.breathRateBpm;
  const clampedScale = Math.min(
    ACOUSTIC_BREATH_MAX_CYCLE_SCALE,
    Math.max(ACOUSTIC_BREATH_MIN_CYCLE_SCALE, rawScale),
  );
  return {
    trustClass: "tier2_macro_control",
    locked: true,
    measuredBpm: telemetry.breathRateBpm,
    targetBpm: safeTarget,
    cadenceDeltaBpm: telemetry.breathRateBpm - safeTarget,
    suggestedCycleScale: clampedScale,
    stage: classifyBreathPhaseLabel(telemetry.phaseRad),
    phaseRad: telemetry.phaseRad,
    frameId: frame.frame_id,
    streamId: frame.stream_id,
    uncertaintyNs: frame.time.uncertainty_ns,
  };
}
