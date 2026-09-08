// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — The carrier as the backend contracts read it
//
// Two contracts describe the same carrier: a plan window attests what a capture
// played, and a v2 chunk request declares what a bed will be mixed under. Both
// re-key the player's camelCase scene bodies into the snake_case discriminated
// union the backend reads, and the mapping is written once, here, so a third
// caller cannot introduce a third spelling of it.

import type { CrossfadeCurve } from "../crossfade";
import type { NoiseScene, SceneBody, SessionPlan } from "../session-plans";

/** One scene body, keyed as the backend contracts' discriminated union reads it. */
export type WireSceneBody =
  | {
      /** Stereo beat carrier. */
      type: "binaural";
      /** Left-channel carrier frequency in hertz; the right channel adds beat_hz. */
      carrier_hz: number;
      /** Frequency difference between ears in hertz. */
      beat_hz: number;
      /** Linear signal amplitude before scene crossfades. */
      amplitude: number;
    }
  | {
      /** Pulsed carrier. */
      type: "isochronic";
      /** Carrier frequency in hertz. */
      carrier_hz: number;
      /** Pulse repetition rate in hertz. */
      pulse_hz: number;
      /** Linear signal amplitude before scene crossfades. */
      amplitude: number;
      /** Fraction of each pulse period spent on. */
      duty_cycle: number;
    }
  | {
      /** Single-frequency scene rendered by the player's solfeggio oscillator. */
      type: "solfeggio";
      /** Oscillator frequency in hertz. */
      frequency_hz: number;
      /** Linear signal amplitude before scene crossfades. */
      amplitude: number;
    }
  | {
      /** Coloured-noise scene. */
      type: "noise";
      /** Noise spectrum selected by the scene. */
      color: NoiseScene["color"];
      /** Linear signal amplitude before scene crossfades. */
      amplitude: number;
    };

/**
 * One scene of the carrier, keyed as the backend contracts read it.
 *
 * `transition_curve` is deliberately `CrossfadeCurve` and not a second literal
 * union written out here: this field is a straight copy of `scene.transitionCurve`,
 * so restating its members would only create a copy able to drift from the
 * original. The plan-window contract carried such a copy and it did drift — it
 * named a curve nothing can schedule and dropped two a scene may be authored with.
 */
export interface WireScene {
  /** Scene duration in milliseconds, including its entry transition. */
  duration_ms: number;
  /** Overlap with the preceding scene in milliseconds. */
  transition_in_ms: number;
  /** Player curve used for the entry crossfade. */
  transition_curve: CrossfadeCurve;
  /** Signal generator parameters for this scene. */
  body: WireSceneBody;
}

/** The whole carrier schedule, as a bed's admission is decided against it. */
export interface WireCarrier {
  /** Ordered carrier scenes used by the server peak walk. */
  scenes: WireScene[];
  /** Whether the schedule repeats after its last scene. */
  loop: boolean;
}

/** Re-key one scene body into the contracts' snake-case discriminated union. */
export function wireSceneBody(body: SceneBody): WireSceneBody {
  switch (body.type) {
    case "binaural":
      return {
        type: "binaural",
        carrier_hz: body.carrierHz,
        beat_hz: body.beatHz,
        amplitude: body.amplitude,
      };
    case "isochronic":
      return {
        type: "isochronic",
        carrier_hz: body.carrierHz,
        pulse_hz: body.pulseHz,
        amplitude: body.amplitude,
        duty_cycle: body.dutyCycle,
      };
    case "solfeggio":
      return { type: "solfeggio", frequency_hz: body.frequencyHz, amplitude: body.amplitude };
    default:
      return { type: "noise", color: body.color, amplitude: body.amplitude };
  }
}

/**
 * Declare a plan's carrier for the server to decide a bed's level against.
 *
 * Only what the peak walk reads is carried: durations, entry transitions, curves
 * and amplitudes. Scene identifiers, labels, carrier frequencies beyond the body
 * itself and the plan's own name stay here — the server is being asked what fits
 * under this schedule, not being told who is listening to it.
 */
export function carrierOf(plan: SessionPlan): WireCarrier {
  return {
    scenes: plan.scenes.map((scene) => ({
      duration_ms: scene.durationMs,
      transition_in_ms: scene.transitionInMs,
      transition_curve: scene.transitionCurve,
      body: wireSceneBody(scene.body),
    })),
    loop: plan.loop,
  };
}
