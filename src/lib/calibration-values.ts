// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Calibration passport values offered to protocol renders and the breathing pacer
import type { BreathPattern } from "./api";
import type { BreathProvenance, CalibrationPassport, TinnitusProvenance } from "./calibration-passport-contracts";
import { PROTOCOL_AUDIO_SPECS, type NumberField, type ProtocolAudioKind } from "./protocol-audio";

/** Identifier of the breathing pattern built from the passport. */
export const PASSPORT_RESONANCE_PATTERN_ID = "passport-resonance";

/** A passport value a form may use, with where it came from; the user decides whether to apply it. */
export interface PassportSuggestion {
  /** Form field the value fills. */ key: string;
  /** Value in the field's unit. */ value: number;
  /** Unit shown with the value. */ unit: string;
  /** How the passport component was obtained. */ provenance: BreathProvenance | TinnitusProvenance;
  /** When it was measured or entered (ISO 8601). */ measuredAt: string;
}

/** The number field ``key`` of protocol ``kind``. */
export function numberField(kind: ProtocolAudioKind, key: string): NumberField {
  const field = PROTOCOL_AUDIO_SPECS[kind].fields.find((candidate) => candidate.key === key);
  if (field?.type !== "number") throw new Error(`${kind} has no number field ${key}`);
  return field;
}

function inRange(field: NumberField, value: number): boolean {
  return value >= field.min && value <= field.max;
}

/** The passport value protocol ``kind`` can use, when the passport holds one inside the field's bounds. */
export function protocolSuggestion(kind: ProtocolAudioKind, passport: CalibrationPassport | null): PassportSuggestion | null {
  const tinnitus = passport?.components.tinnitus ?? null;
  if (kind === "tinnitus" && tinnitus !== null) {
    const field = numberField("tinnitus", "tinnitus_frequency");
    const value = tinnitus.matched_frequency_hz;
    return inRange(field, value)
      ? { key: field.key, value, unit: field.unit, provenance: tinnitus.provenance, measuredAt: tinnitus.measured_at }
      : null;
  }
  const breath = passport?.components.breath_resonance ?? null;
  if (kind === "hrv" && breath !== null) {
    const field = numberField("hrv", "breathing_rate");
    const value = Math.round(breath.frequency_hz * 600) / 10;
    return inRange(field, value)
      ? { key: field.key, value, unit: field.unit, provenance: breath.provenance, measuredAt: breath.measured_at }
      : null;
  }
  return null;
}

/** A paced pattern at the passport's resonance breathing rate (equal inhale and exhale), or ``null``. */
export function resonancePattern(passport: CalibrationPassport | null): BreathPattern | null {
  const breath = passport?.components.breath_resonance ?? null;
  if (breath === null) return null;
  const perMinute = Math.round(breath.frequency_hz * 600) / 10;
  const half = Math.round(300 / perMinute) / 10;
  const source = breath.provenance === "measured_hrv_sweep" ? "measured by a complete resonance test" : "entered by you";
  return {
    id: PASSPORT_RESONANCE_PATTERN_ID,
    name: "Your resonance breathing",
    description: `${perMinute.toFixed(1)} breaths per minute from your calibration passport (${source}, ${breath.measured_at.slice(0, 10)}).`,
    inhale: half,
    hold_in: 0,
    exhale: half,
    hold_out: 0,
    frequency_hz: breath.frequency_hz,
    breaths_per_min: perMinute,
    benefits: [],
    recommended_for: [],
  };
}
