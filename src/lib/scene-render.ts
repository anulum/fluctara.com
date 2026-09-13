// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Render one plan scene to a seamlessly loopable WAV chunk.
//
// A plan scene runs for minutes; rendering its full length to a decoded
// AudioBuffer would cost hundreds of MB. Instead each scene renders a short
// chunk that the player loops for the scene's duration. The chunk length is
// chosen so every periodic component (carrier, beat, pulse) completes a whole
// number of cycles within it, so the loop point has no discontinuity — a steady
// tone is perceptually identical to a full-length render at a fraction of the
// memory. Noise has no period: this module keeps a five-second one-shot preview
// for Studio/API compatibility, while session playback uses the continuous
// procedural AudioWorklet source in noise-stream.ts and never loops this tile.

import { generateAudio } from "./generators";
import type { SceneBody } from "./session-plans";

/** Beat width used to voice a solfeggio scene as a near-pure binaural tone. */
export const SOLFEGGIO_BEAT_HZ = 0.1;
/** Standalone preview window (seconds); not used as a session playback loop. */
export const NOISE_LOOP_S = 5;
/** Upper bound on the loop-chunk length the search will return. */
export const MAX_LOOP_S = 10;
/** Edge ramp (samples) softening each isochronic pulse to avoid clicks. */
const ISOCHRONIC_EDGE_SAMPLES = 220;
const CYCLE_EPSILON = 1e-6;

/** Render quality for a loop chunk (sample rate Hz, bit depth bits). */
export interface RenderQuality {
  sample_rate: number;
  bit_depth: 16 | 24 | 32;
}

export const DEFAULT_RENDER_QUALITY: RenderQuality = {
  sample_rate: 44100,
  bit_depth: 16,
};

/** The periodic component frequencies (Hz) a seamless loop must align to. */
export function loopFrequencies(body: SceneBody): number[] {
  switch (body.type) {
    case "binaural":
      return [body.carrierHz, body.carrierHz + body.beatHz];
    case "isochronic":
      return [body.carrierHz, body.pulseHz];
    case "solfeggio":
      return [body.frequencyHz, body.frequencyHz + SOLFEGGIO_BEAT_HZ];
    case "noise":
      return [];
  }
}

/**
 * Smallest whole-second chunk length in which every periodic component of the
 * scene completes an integer number of cycles (so the loop is seam-free). Noise
 * has no period and returns {@link NOISE_LOOP_S}; if no aligning length is found
 * within {@link MAX_LOOP_S} the chunk falls back to that bound.
 */
export function loopableDurationS(body: SceneBody): number {
  const freqs = loopFrequencies(body);
  if (freqs.length === 0) return NOISE_LOOP_S;
  for (let d = 1; d <= MAX_LOOP_S; d++) {
    const aligned = freqs.every((f) => {
      const cycles = f * d;
      return Math.abs(cycles - Math.round(cycles)) < CYCLE_EPSILON;
    });
    if (aligned) return d;
  }
  return MAX_LOOP_S;
}

/** The `/api/v1/audio/*` endpoint and body that renders a scene's loop chunk. */
export function sceneRenderRequest(
  body: SceneBody,
  quality: RenderQuality = DEFAULT_RENDER_QUALITY,
): { endpoint: string; body: Record<string, unknown> } {
  const duration_s = loopableDurationS(body);
  const common = {
    duration_s,
    sample_rate: quality.sample_rate,
    bit_depth: quality.bit_depth,
  };
  switch (body.type) {
    case "binaural":
      return {
        endpoint: "binaural",
        body: {
          carrier_hz: body.carrierHz,
          beat_hz: body.beatHz,
          amplitude: body.amplitude,
          phase_offset: 0,
          ...common,
        },
      };
    case "isochronic":
      return {
        endpoint: "isochronic",
        body: {
          carrier_hz: body.carrierHz,
          pulse_hz: body.pulseHz,
          amplitude: body.amplitude,
          duty_cycle: body.dutyCycle,
          edge_samples: ISOCHRONIC_EDGE_SAMPLES,
          ...common,
        },
      };
    case "solfeggio":
      // The engine has no pure-tone route; a binaural carrier at the solfeggio
      // pitch with a 0.1 Hz beat is a tone with an imperceptibly slow shimmer.
      return {
        endpoint: "binaural",
        body: {
          carrier_hz: body.frequencyHz,
          beat_hz: SOLFEGGIO_BEAT_HZ,
          amplitude: body.amplitude,
          phase_offset: 0,
          ...common,
        },
      };
    case "noise":
      return {
        endpoint: "noise",
        body: {
          color: body.color,
          amplitude: body.amplitude,
          seed: 42,
          ...common,
        },
      };
  }
}

/** Render a scene's loop chunk to WAV bytes via the backend audio engine. */
export function renderScene(
  body: SceneBody,
  quality: RenderQuality = DEFAULT_RENDER_QUALITY,
  intent?: string,
): Promise<Blob> {
  const { endpoint, body: requestBody } = sceneRenderRequest(body, quality);
  return generateAudio(endpoint, requestBody, undefined, intent);
}
