// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tactile stem specification: the contraindication screen and the rhythm-derived plan
//
// What a tactile stem plays and when it may play at all: the four-item somatic
// contraindication screen that gates every session, the rhythm input taken from a session
// scene or a Studio request, and the carrier, modulation and level plan derived from that
// rhythm inside the 25-80 Hz passband.

import type { Scene } from "../session-plans";
import type { VagalMode } from "../vagal-rhythm";
import { TACTILE_MAX_HZ, TACTILE_MIN_HZ, TACTILE_SUBBASS_CARRIER_HZ } from "./signal-bounds";

/** Four-item per-session somatic contraindication screen (never persisted). */
export interface TactileScreenConfirmation {
  /** Listener confirms absence of cardiac pacemaker, ICD, neurostimulator or electronic implant. */
  readonly noPacemakerOrImplant: boolean;
  /** Listener confirms absence of acute venous thrombosis or thrombophlebitis. */
  readonly noAcuteThrombosis: boolean;
  /** Listener confirms they are not pregnant when using a body-worn transducer. */
  readonly notPregnant: boolean;
  /** Listener confirms intact skin without wounds, inflammation or rash at the contact site. */
  readonly intactContactSkin: boolean;
}

/** Initial unchecked somatic screening state for a fresh session. */
export const EMPTY_TACTILE_SCREEN: TactileScreenConfirmation = Object.freeze({
  noPacemakerOrImplant: false,
  noAcuteThrombosis: false,
  notPregnant: false,
  intactContactSkin: false,
});

/** Return `true` only when all four somatic contraindication checks are confirmed. */
export function isTactileScreenComplete(screen: TactileScreenConfirmation): boolean {
  return (
    screen.noPacemakerOrImplant &&
    screen.noAcuteThrombosis &&
    screen.notPregnant &&
    screen.intactContactSkin
  );
}

/** Vagal preset rhythm descriptor driving the 25–80 Hz tactile stem. */
export interface TactileVagalRhythmInput {
  /** Discriminator selecting a vagal acoustic preset. */
  readonly kind: "vagal";
  /** Active vagal acoustic preset mode. */
  readonly mode: VagalMode;
}

/** Steady beat or pulse rhythm descriptor driving the 25–80 Hz tactile stem. */
export interface TactileSteadyRhythmInput {
  /** Discriminator selecting a steady beat or pulse frequency. */
  readonly kind: "steady";
  /** Session beat or pulse frequency in hertz, or `null` when the scene has no rhythm. */
  readonly rhythmHz: number | null;
}

/** Session rhythm descriptor from which the 25–80 Hz tactile stem is derived. */
export type TactileRhythmInput = TactileVagalRhythmInput | TactileSteadyRhythmInput;

/** Synthesised oscillator/envelope parameters inside `[25, 80] Hz`. */
export interface TactileStemSpec {
  /** Base tactile carrier frequency in `[25, 80] Hz`. */
  readonly carrierHz: number;
  /** Sinusoidal FM glide excursion in hertz (`0` when steady). */
  readonly glideHz: number;
  /** FM glide rate in hertz (`0` when steady). */
  readonly glideRateHz: number;
  /** Raised-cosine amplitude-modulation frequency in `(0, 25) Hz` (`0` for direct carrier). */
  readonly modulationHz: number;
  /** Optional slow burst-envelope frequency in hertz (`0.5 Hz` for 1 s on / 1 s off, else `0`). */
  readonly burstHz: number;
  /** Concise human-readable description of the active stem derivation. */
  readonly summary: string;
}

/**
 * Derive a `25–80 Hz` tactile stem specification from a `/plans` scene's own rhythm.
 *
 * Noise and unmodulated Solfeggio scenes carry no sub-80 Hz beat or pulse rhythm, returning
 * `{ kind: "steady", rhythmHz: null }` so the tactile stem stays silent during those scenes.
 *
 * @param scene Active plan scene, or `null` when no scene is playing.
 * @returns Rhythm input descriptor for {@link deriveTactileStemSpec}.
 */
export function tactileRhythmFromScene(scene: Scene | null): TactileRhythmInput {
  if (!scene) return { kind: "steady", rhythmHz: null };
  if (scene.body.type === "binaural") {
    return { kind: "steady", rhythmHz: scene.body.beatHz };
  }
  if (scene.body.type === "isochronic") {
    return { kind: "steady", rhythmHz: scene.body.pulseHz };
  }
  return { kind: "steady", rhythmHz: null };
}

/**
 * Map a session rhythm onto a `25–80 Hz` tactile stem specification.
 *
 * - Rhythms already inside `[25, 80] Hz` drive a direct fundamental tactile sine at `rhythmHz`.
 * - Vagal `"anti_stress"` (`25 ± 1.5 Hz` at `0.1 Hz`) centres its `± 1.5 Hz` glide at `26.5 Hz`
 *   so instantaneous frequency `25.0–28.0 Hz` remains strictly inside `[25, 80] Hz`.
 * - Sub-25 Hz rhythms (`(0, 25) Hz`) amplitude-modulate a `52.5 Hz` sub-bass carrier so both
 *   sidebands `52.5 ± rhythmHz` stay inside `(27.5, 77.5) Hz`.
 * - Rhythms above `80 Hz` fold down by powers of two into `[40, 80] Hz`.
 * - Non-positive or absent rhythms return `null` (silent stem).
 *
 * @param input Rhythm descriptor from the active session.
 * @returns Derived stem specification, or `null` when no rhythm is present.
 */
export function deriveTactileStemSpec(input: TactileRhythmInput): TactileStemSpec | null {
  if (input.kind === "vagal") {
    switch (input.mode) {
      case "anti_stress":
        return {
          carrierHz: 26.5,
          glideHz: 1.5,
          glideRateHz: 0.1,
          modulationHz: 0,
          burstHz: 0,
          summary: "26.5 ± 1.5 Hz direct glide (0.1 Hz sweep)",
        };
      case "anti_inflammatory":
        return {
          carrierHz: TACTILE_SUBBASS_CARRIER_HZ,
          glideHz: 0,
          glideRateHz: 0,
          modulationHz: 10,
          burstHz: 0.5,
          summary: "52.5 Hz sub-bass pulsed at 10 Hz (0.5 Hz envelope)",
        };
      case "low_frequency":
        return {
          carrierHz: TACTILE_SUBBASS_CARRIER_HZ,
          glideHz: 0,
          glideRateHz: 0,
          modulationHz: 1,
          burstHz: 0,
          summary: "52.5 Hz sub-bass modulated at 1 Hz",
        };
      case "ssp_inspired":
        return {
          carrierHz: TACTILE_SUBBASS_CARRIER_HZ,
          glideHz: 0,
          glideRateHz: 0,
          modulationHz: 0.1,
          burstHz: 0,
          summary: "52.5 Hz sub-bass modulated at 0.1 Hz",
        };
    }
  }

  const raw = input.rhythmHz;
  if (raw === null || !Number.isFinite(raw) || raw <= 0) return null;
  if (raw >= TACTILE_MIN_HZ && raw <= TACTILE_MAX_HZ) {
    const rounded = Math.round(raw * 100) / 100;
    return {
      carrierHz: raw,
      glideHz: 0,
      glideRateHz: 0,
      modulationHz: 0,
      burstHz: 0,
      summary: `${rounded} Hz direct tactile carrier`,
    };
  }
  if (raw > TACTILE_MAX_HZ) {
    let folded = raw;
    while (folded > TACTILE_MAX_HZ) folded /= 2;
    const rounded = Math.round(folded * 100) / 100;
    return {
      carrierHz: folded,
      glideHz: 0,
      glideRateHz: 0,
      modulationHz: 0,
      burstHz: 0,
      summary: `${rounded} Hz subharmonic tactile carrier`,
    };
  }
  const rounded = Math.round(raw * 100) / 100;
  return {
    carrierHz: TACTILE_SUBBASS_CARRIER_HZ,
    glideHz: 0,
    glideRateHz: 0,
    modulationHz: raw,
    burstHz: 0,
    summary: `52.5 Hz sub-bass modulated at ${rounded} Hz`,
  };
}

/**
 * Derive a `25–80 Hz` tactile rhythm descriptor from an audited Studio generator request body.
 * Recognises beat, pulse, and modulation frequency keys; returns silent `{ rhythmHz: null }`
 * for unmodulated noise or pure-carrier renders.
 *
 * @param body Frozen Studio generator request parameters.
 * @returns Rhythm input descriptor for {@link deriveTactileStemSpec}.
 */
export function tactileRhythmFromStudioRequest(
  body: Readonly<Record<string, unknown>>,
): TactileRhythmInput {
  const rhythmKeys = [
    "beat_frequency",
    "beat_hz",
    "pulse_frequency",
    "pulse_hz",
    "modulation_frequency",
    "modulation_hz",
    "rhythm_hz",
  ] as const;
  for (const key of rhythmKeys) {
    const raw = body[key];
    if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
      return { kind: "steady", rhythmHz: raw };
    }
  }
  return { kind: "steady", rhythmHz: null };
}
