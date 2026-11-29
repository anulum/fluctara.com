// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — 14-bit MIDI wire codec for Fluctara parameters (paired CC, NRPN and MPE messages)

import {
  DEFAULT_MIDI_SAFETY_BOUNDS,
  evaluateInboundMidiSafety,
  type MidiControlParameter,
  type MidiSafetyBounds,
  type ParameterBound,
} from "./midi-safety";

/** Maximum 14-bit unsigned MIDI value (`2^14 - 1 = 16383`). */
export const MIDI_14BIT_MAX = 16_383 as const;

/** Default 14-bit CC MSB controller numbers (paired with `msb + 32` LSB). */
export const MIDI_14BIT_CC_MAP: Readonly<Record<MidiControlParameter, number>> = Object.freeze({
  carrier_hz: 16,
  beat_hz: 17,
  breath_phase: 18,
  kuramoto_r: 19,
  master_gain: 7,
  visual_strobe_hz: 20,
});

/** Default 14-bit NRPN parameter numbers for Fluctara telemetry & control. */
export const MIDI_NRPN_PARAMETER_MAP: Readonly<Record<MidiControlParameter, number>> = Object.freeze({
  carrier_hz: 0x0100,
  beat_hz: 0x0101,
  breath_phase: 0x0102,
  kuramoto_r: 0x0103,
  master_gain: 0x0104,
  visual_strobe_hz: 0x0105,
});

/** Physical decode range mapped linearly across `0..16383` (wider than safety bounds so out-of-range inputs fail closed). */
const WIRE_DECODE_RANGE: Readonly<Record<MidiControlParameter, ParameterBound>> = Object.freeze({
  carrier_hz: { min: 0, max: 2000 },
  beat_hz: { min: 0, max: 200 },
  breath_phase: { min: 0, max: 2 * Math.PI },
  kuramoto_r: { min: 0, max: 1 },
  master_gain: { min: 0, max: 1.5 },
  visual_strobe_hz: { min: 0, max: 60 },
});

/** Per-voice MIDI Polyphonic Expression (MPE) modulation update. */
export interface MpeVoiceEvent {
  /** Member MIDI channel (`1..14`, zero-based `0..15`). */
  readonly channel: number;
  /** Event kind. */
  readonly kind: "note_on" | "note_off" | "pitch_bend" | "pressure" | "slide";
  /** MIDI note number (`0..127`) for note events, otherwise `null`. */
  readonly note: number | null;
  /** Normalised value: velocity `[0, 1]`, pitch bend `[-1, 1]`, pressure `[0, 1]`, or slide `[0, 1]`. */
  readonly value: number;
}

/** Map a 14-bit unsigned MIDI value (`0..16383`) into a parameter's wire physical range. */
export function decodeMidi14ToPhysical(
  parameter: MidiControlParameter,
  value14: number,
): number {
  const clamped = Math.max(0, Math.min(MIDI_14BIT_MAX, Math.round(value14)));
  const range = WIRE_DECODE_RANGE[parameter];
  return range.min + (clamped / MIDI_14BIT_MAX) * (range.max - range.min);
}

/**
 * Compute the closed interval of representable 14-bit MIDI codes `[codeMin, codeMax]` whose
 * decoded physical values satisfy `bound.min <= decode(code) <= bound.max`.
 *
 * Returns `null` when the active safety interval contains zero representable 14-bit codes.
 */
export function representableMidi14CodeRange(
  parameter: MidiControlParameter,
  bounds: Readonly<MidiSafetyBounds> = DEFAULT_MIDI_SAFETY_BOUNDS,
): {
  /** Smallest code inside the active safety interval. */
  readonly minCode: number;
  /** Largest code inside the active safety interval. */
  readonly maxCode: number;
} | null {
  const bound = bounds[parameter];
  if (!Number.isFinite(bound.min) || !Number.isFinite(bound.max) || bound.min > bound.max) {
    return null;
  }

  // decodeMidi14ToPhysical is monotonically non-decreasing in code ∈ [0, MIDI_14BIT_MAX].
  // Search both endpoints directly against the decoded-value predicate so floating-point
  // inversion rounding can never discard an inbound-valid code (including singleton intervals).
  let lo = 0;
  let hi = MIDI_14BIT_MAX + 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (decodeMidi14ToPhysical(parameter, mid) >= bound.min) {
      hi = mid;
    } else {
      lo = mid + 1;
    }
  }
  const minCode = lo;

  lo = -1;
  hi = MIDI_14BIT_MAX;
  while (lo < hi) {
    const mid = (lo + hi + 1) >>> 1;
    if (decodeMidi14ToPhysical(parameter, mid) <= bound.max) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  const maxCode = lo;

  if (minCode > maxCode || minCode > MIDI_14BIT_MAX || maxCode < 0) {
    return null;
  }
  return { minCode, maxCode };
}

/**
 * Map a physical value inside a parameter's safety bounds into a representable 14-bit unsigned
 * MIDI integer (`0..16383`) whose decoded value is guaranteed to be accepted by the same bounds.
 *
 * Throws a `RangeError` if the effective safety interval has no representable 14-bit code.
 */
export function encodePhysicalToMidi14(
  parameter: MidiControlParameter,
  physicalValue: number,
  bounds: Readonly<MidiSafetyBounds> = DEFAULT_MIDI_SAFETY_BOUNDS,
): number {
  const representable = representableMidi14CodeRange(parameter, bounds);
  if (!representable) {
    const b = bounds[parameter];
    throw new RangeError(
      `Active safety interval [${b.min}, ${b.max}] for ${parameter} has no representable 14-bit MIDI code`,
    );
  }
  const decision = evaluateInboundMidiSafety(parameter, physicalValue, bounds);
  const range = WIRE_DECODE_RANGE[parameter];
  const norm = (decision.safeValue - range.min) / Math.max(1e-12, range.max - range.min);
  const nearest = Math.round(norm * MIDI_14BIT_MAX);
  return Math.max(representable.minCode, Math.min(representable.maxCode, nearest));
}

/** Encode a 14-bit CC pair (`[0xB0|ch, ccMsb, msb]` + `[0xB0|ch, ccMsb+32, lsb]`). */
export function encode14BitCc(
  channel: number,
  ccMsb: number,
  value14: number,
): readonly [Uint8Array, Uint8Array] {
  if (!Number.isInteger(channel) || channel < 0 || channel > 15) {
    throw new Error("MIDI channel must be an integer in 0..15");
  }
  if (!Number.isInteger(ccMsb) || ccMsb < 0 || ccMsb > 31) {
    throw new Error("14-bit CC MSB controller number must be an integer in 0..31");
  }
  const v = Math.max(0, Math.min(MIDI_14BIT_MAX, Math.round(value14)));
  const status = 0xb0 | channel;
  return [
    new Uint8Array([status, ccMsb, (v >> 7) & 0x7f]),
    new Uint8Array([status, ccMsb + 32, v & 0x7f]),
  ];
}

/** Encode a 4-message NRPN sequence (`CC 99`, `CC 98`, `CC 6`, `CC 38`) plus RPN/NRPN null reset (`CC 101=127`, `CC 100=127`). */
export function encodeNrpn14Bit(
  channel: number,
  parameterNumber: number,
  value14: number,
): readonly Uint8Array[] {
  if (!Number.isInteger(channel) || channel < 0 || channel > 15) {
    throw new Error("MIDI channel must be an integer in 0..15");
  }
  const p = Math.max(0, Math.min(MIDI_14BIT_MAX, Math.round(parameterNumber)));
  const v = Math.max(0, Math.min(MIDI_14BIT_MAX, Math.round(value14)));
  const status = 0xb0 | channel;
  return [
    new Uint8Array([status, 99, (p >> 7) & 0x7f]),
    new Uint8Array([status, 98, p & 0x7f]),
    new Uint8Array([status, 6, (v >> 7) & 0x7f]),
    new Uint8Array([status, 38, v & 0x7f]),
    new Uint8Array([status, 101, 127]),
    new Uint8Array([status, 100, 127]),
  ];
}

/** Encode an MPE member-channel modulation message (`note_on`, `note_off`, `pitch_bend`, `pressure`, `slide`). */
export function encodeMpeMessage(event: MpeVoiceEvent): Uint8Array {
  if (!Number.isInteger(event.channel) || event.channel < 0 || event.channel > 15) {
    throw new Error("MPE channel must be an integer in 0..15");
  }
  const ch = event.channel;
  switch (event.kind) {
    case "note_on": {
      const note = Math.max(0, Math.min(127, Math.round(event.note ?? 60)));
      const vel = Math.max(1, Math.min(127, Math.round(event.value * 127)));
      return new Uint8Array([0x90 | ch, note, vel]);
    }
    case "note_off": {
      const note = Math.max(0, Math.min(127, Math.round(event.note ?? 60)));
      const vel = Math.max(0, Math.min(127, Math.round(event.value * 127)));
      return new Uint8Array([0x80 | ch, note, vel]);
    }
    case "pitch_bend": {
      const clamped = Math.max(-1, Math.min(1, event.value));
      const raw14 = Math.max(0, Math.min(MIDI_14BIT_MAX, Math.round((clamped + 1) * 8192)));
      return new Uint8Array([0xe0 | ch, raw14 & 0x7f, (raw14 >> 7) & 0x7f]);
    }
    case "pressure": {
      const val7 = Math.max(0, Math.min(127, Math.round(event.value * 127)));
      return new Uint8Array([0xd0 | ch, val7]);
    }
    case "slide": {
      const val7 = Math.max(0, Math.min(127, Math.round(event.value * 127)));
      return new Uint8Array([0xb0 | ch, 74, val7]);
    }
  }
}
