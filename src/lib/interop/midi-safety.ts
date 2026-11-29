// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Web MIDI safety bounds narrowed by the Personal Constraint Compiler and inbound value gating

import type { PersonalConstraintResult } from "@/lib/api";

/** Canonical Fluctara continuous parameters controllable via 14-bit CC or NRPN. */
export type MidiControlParameter =
  | "carrier_hz"
  | "beat_hz"
  | "breath_phase"
  | "kuramoto_r"
  | "master_gain"
  | "visual_strobe_hz";

/** Closed numeric safety interval `[min, max]` for one controllable parameter. */
export interface ParameterBound {
  /** Inclusive lower bound. */
  readonly min: number;
  /** Inclusive upper bound. */
  readonly max: number;
}

/**
 * Safety & PersonalConstraintCompiler bounds enforced on every inbound Web MIDI message.
 * `visual_strobe_hz` is strictly capped at `3.0 Hz` (ITU-R BT.1702-3 photosafety boundary).
 */
export interface MidiSafetyBounds {
  /** Allowed carrier frequency bounds in hertz. */
  readonly carrier_hz: ParameterBound;
  /** Allowed beat/modulation frequency bounds in hertz. */
  readonly beat_hz: ParameterBound;
  /** Allowed wrapped breath-phase bounds in radians. */
  readonly breath_phase: ParameterBound;
  /** Allowed normalised Kuramoto order parameter bounds. */
  readonly kuramoto_r: ParameterBound;
  /** Allowed normalised master playback gain bounds. */
  readonly master_gain: ParameterBound;
  /** Allowed visual flicker/strobe frequency bounds (never exceeding 3.0 Hz). */
  readonly visual_strobe_hz: ParameterBound;
}

/** Provenance summary for the active compiled or fallback Web MIDI safety envelope. */
export interface CompiledMidiBoundsSummary {
  /** Active monotonically narrowed safety bounds enforced on every MIDI command. */
  readonly bounds: Readonly<MidiSafetyBounds>;
  /** Whether bounds incorporate an active PersonalConstraintResult or conservative defaults. */
  readonly source: "compiled_session" | "conservative_default";
  /** SHA-256 digest of the compiled constraint envelope, or `null` when using defaults. */
  readonly constraintSha256: string | null;
  /** Parameters narrowed tighter than baseline defaults by the active compiled envelope. */
  readonly narrowedParameters: readonly MidiControlParameter[];
}

/** Default conservative physiological and photosafety bounds for inbound MIDI control. */
export const DEFAULT_MIDI_SAFETY_BOUNDS: Readonly<MidiSafetyBounds> = Object.freeze({
  carrier_hz: { min: 40, max: 1000 },
  beat_hz: { min: 0.05, max: 80 },
  breath_phase: { min: 0, max: 2 * Math.PI },
  kuramoto_r: { min: 0, max: 1 },
  master_gain: { min: 0, max: 1 },
  visual_strobe_hz: { min: 0, max: 3.0 },
});

/** Validated outcome of applying safety bounds to an inbound MIDI parameter value. */
export interface MidiParameterDecision {
  /** Whether the inbound value fell strictly within the active safety bounds. */
  readonly accepted: boolean;
  /** Target Fluctara parameter name. */
  readonly parameter: MidiControlParameter;
  /** Raw decoded physical value before safety gating. */
  readonly rawValue: number;
  /** Clamped safe value inside `[min, max]` (for telemetry or optional clamping). */
  readonly safeValue: number;
  /** Machine-readable refusal reason when `accepted` is `false`, otherwise `null`. */
  readonly refusalReason: string | null;
}

function intersectBound(base: ParameterBound, min: number | null, max: number | null): ParameterBound {
  const nextMin = min !== null && Number.isFinite(min) ? Math.max(base.min, min) : base.min;
  const nextMax = max !== null && Number.isFinite(max) ? Math.min(base.max, max) : base.max;
  return { min: nextMin, max: nextMax };
}

function classifyLimitParameter(quantityId: string, modalityId: string): MidiControlParameter | null {
  const q = quantityId.trim().toLowerCase();
  const m = modalityId.trim().toLowerCase();
  if (
    q.includes("strobe") ||
    q.includes("flicker") ||
    q.includes("flash") ||
    (m.includes("visual") && q.includes("freq"))
  ) {
    return "visual_strobe_hz";
  }
  if (q.includes("carrier")) return "carrier_hz";
  if (q.includes("beat") || q.includes("modulation_freq") || q.includes("entrainment_hz")) {
    return "beat_hz";
  }
  if (q.includes("breath") && q.includes("phase")) return "breath_phase";
  if (q.includes("kuramoto")) return "kuramoto_r";
  if (
    q.includes("gain") ||
    q.includes("amplitude") ||
    q.includes("level") ||
    q.includes("intensity") ||
    q.includes("volume")
  ) {
    return "master_gain";
  }
  return null;
}

/**
 * Derive monotonically narrowed Web MIDI safety bounds from the active Personal Constraint
 * Compiler result and any active playback level ceiling.
 *
 * Mirrors `PersonalConstraintCompiler` semantics: compiled limits, qualification states, and
 * playback ceilings may ONLY narrow admitted bounds and can never widen defaults or exceed
 * the 3.0 Hz ITU-R BT.1702-3 photosafety boundary.
 *
 * @param compiled Active account's compiled PersonalConstraintResult, or `null` when none is compiled.
 * @param activeAudioLevelCeiling Optional active playback level ceiling in `[0, 1]`.
 * @param base Baseline conservative safety bounds (defaults to {@link DEFAULT_MIDI_SAFETY_BOUNDS}).
 * @returns Narrowed bounds together with compiled provenance metadata.
 */
export function narrowMidiBoundsFromCompiledSession(
  compiled: PersonalConstraintResult | null,
  activeAudioLevelCeiling: number | null = null,
  base: Readonly<MidiSafetyBounds> = DEFAULT_MIDI_SAFETY_BOUNDS,
): CompiledMidiBoundsSummary {
  const next: Record<MidiControlParameter, ParameterBound> = {
    carrier_hz: { ...base.carrier_hz },
    beat_hz: { ...base.beat_hz },
    breath_phase: { ...base.breath_phase },
    kuramoto_r: { ...base.kuramoto_r },
    master_gain: { ...base.master_gain },
    visual_strobe_hz: { min: base.visual_strobe_hz.min, max: Math.min(3.0, base.visual_strobe_hz.max) },
  };

  if (
    typeof activeAudioLevelCeiling === "number" &&
    Number.isFinite(activeAudioLevelCeiling) &&
    activeAudioLevelCeiling >= 0
  ) {
    next.master_gain = intersectBound(next.master_gain, null, activeAudioLevelCeiling);
  }

  if (compiled) {
    const channels = compiled.compilation?.ir?.channels ?? [];
    let hasLiveVisualChannel = false;

    for (const ch of channels) {
      const modality = ch.modality_id ?? "";
      const isVisual = modality.toLowerCase().includes("visual") || modality.toLowerCase().includes("optical");
      if (isVisual && ch.delivery_mode === "live_output" && ch.qualification_state !== "passive_read_only") {
        hasLiveVisualChannel = true;
      }

      if (ch.qualification_state === "passive_read_only" || ch.delivery_mode === "non_actuating_artifact") {
        if (isVisual) {
          next.visual_strobe_hz = intersectBound(next.visual_strobe_hz, 0, 0);
        } else {
          next.master_gain = intersectBound(next.master_gain, 0, 0);
        }
      } else if (ch.qualification_state === "unqualified_output") {
        next.master_gain = intersectBound(next.master_gain, null, 0.5);
      } else if (ch.qualification_state === "constrained_output") {
        next.master_gain = intersectBound(next.master_gain, null, 0.75);
      }

      for (const limit of ch.limits ?? []) {
        const param = classifyLimitParameter(limit.quantity_id, modality);
        if (!param) continue;
        // Normalised gain limits expressed on [0, 1] apply directly; skip dB/SPL limits without linear conversion.
        if (
          param === "master_gain" &&
          limit.unit_ucum &&
          limit.unit_ucum !== "1" &&
          limit.unit_ucum !== "{ratio}"
        ) {
          continue;
        }
        next[param] = intersectBound(next[param], limit.minimum, limit.maximum);
      }
    }

    for (const envelope of compiled.scalar_envelopes ?? []) {
      const param =
        classifyLimitParameter(envelope.quantity_id, "") ??
        classifyLimitParameter(envelope.adaptation_id, "");
      if (!param) continue;
      if (
        param === "master_gain" &&
        envelope.unit_ucum &&
        envelope.unit_ucum !== "1" &&
        envelope.unit_ucum !== "{ratio}"
      ) {
        continue;
      }
      next[param] = intersectBound(next[param], envelope.minimum, envelope.maximum);
    }

    // If no live visual channel was admitted by the compiled session, close visual strobe control.
    if (channels.length > 0 && !hasLiveVisualChannel) {
      next.visual_strobe_hz = intersectBound(next.visual_strobe_hz, 0, 0);
    }
  }

  // Enforce hard ITU-R BT.1702-3 photosafety cap unconditionally.
  next.visual_strobe_hz = intersectBound(next.visual_strobe_hz, 0, 3.0);

  const narrowedParameters = (Object.keys(next) as MidiControlParameter[]).filter(
    (param) =>
      next[param].min > next[param].max ||
      next[param].min > base[param].min ||
      next[param].max < base[param].max,
  );

  return {
    bounds: Object.freeze(next),
    source: compiled ? "compiled_session" : "conservative_default",
    constraintSha256: compiled?.constraint_sha256 ?? null,
    narrowedParameters,
  };
}

/**
 * Evaluate an inbound MIDI physical value against strict safety & PersonalConstraintCompiler
 * bounds. Fails closed (`accepted: false`) whenever the value is non-finite or lies outside
 * `[bound.min, bound.max]` (for example `visual_strobe_hz > 3.0 Hz` or out-of-range carrier/beat).
 */
export function evaluateInboundMidiSafety(
  parameter: MidiControlParameter,
  rawValue: number,
  bounds: Readonly<MidiSafetyBounds> = DEFAULT_MIDI_SAFETY_BOUNDS,
): MidiParameterDecision {
  const bound = bounds[parameter];
  if (!Number.isFinite(bound.min) || !Number.isFinite(bound.max) || bound.min > bound.max) {
    return {
      accepted: false,
      parameter,
      rawValue,
      safeValue: 0,
      refusalReason: `Active safety envelope for ${parameter} has no admitted overlap`,
    };
  }
  if (!Number.isFinite(rawValue)) {
    return {
      accepted: false,
      parameter,
      rawValue,
      safeValue: bound.min,
      refusalReason: `Non-finite inbound MIDI value for ${parameter}`,
    };
  }
  const safeValue = Math.min(bound.max, Math.max(bound.min, rawValue));
  if (rawValue < bound.min || rawValue > bound.max) {
    return {
      accepted: false,
      parameter,
      rawValue,
      safeValue,
      refusalReason: `Inbound MIDI ${parameter}=${rawValue.toFixed(3)} exceeds active bound [${bound.min}, ${bound.max}]`,
    };
  }
  return {
    accepted: true,
    parameter,
    rawValue,
    safeValue,
    refusalReason: null,
  };
}
