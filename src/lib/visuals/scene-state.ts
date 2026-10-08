// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Seek-reconstructable artistic geometry and explicit signal bindings
import type { SignalMetrics } from "./signal-metrics";

/** User-selected artistic control, with no audio modulation. */
export type VisualBinding = "rms" | "band" | "phase" | "elapsed";
/** Bounded drawing ceiling; quality adaptation only decreases this level. */
export type VisualQuality = "low" | "medium" | "high";
/** Available scientific and explicitly artistic presentations. */
export type VisualScene = "waveform" | "spectrum" | "spectrogram" | "lissajous" | "wave" | "field";
/** Accessible colour choices used consistently by canvas and labels. */
export type VisualPalette = "cyan" | "amber" | "violet";

/** One normalised artistic vertex, without persistent evolving state. */
export interface ScenePoint {
  /** Normalised horizontal coordinate on the artistic canvas. */
  readonly x: number;
  /** Normalised vertical coordinate on the artistic canvas. */
  readonly y: number;
  /** Artistic field-marker radius as a fraction of canvas height. */
  readonly radius: number;
}

/** Convert one documented measurement into a bounded artistic amplitude. */
export function bindingValue(binding: VisualBinding, metrics: SignalMetrics, frame: number, sampleRate: number): number {
  switch (binding) {
    case "rms": return Math.min(1, metrics.rms);
    case "band": return Math.min(1, Math.sqrt(metrics.bandEnergy));
    case "phase": return metrics.relativePhaseRad === null ? 0 : Math.abs(metrics.relativePhaseRad) / Math.PI;
    case "elapsed": return (1 + Math.sin(2 * Math.PI * frame / sampleRate / 8)) / 2;
  }
}

/**
 * Reconstruct artistic vertices from content time and an explicit finite seed.
 * @param seed Integer in the unsigned 32-bit range.
 * @param frame Nonnegative integer content frame, independent of render count.
 * @param sampleRate Positive finite sample rate in Hz.
 * @param quality User-selected bounded vertex count.
 * @param amplitude Finite binding value in the inclusive range 0..1.
 * @returns Repeatable normalised vertices; seeking back does not evolve a hidden RNG.
 * @throws RangeError If caller coordinates or amplitude are invalid.
 */
export function scenePoints(seed: number, frame: number, sampleRate: number,
  quality: VisualQuality, amplitude: number): readonly ScenePoint[] {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff || !Number.isInteger(frame) || frame < 0 ||
      !Number.isFinite(sampleRate) || sampleRate <= 0 || !Number.isFinite(amplitude) || amplitude < 0 || amplitude > 1) {
    throw new RangeError("Choose a finite seed, content position and signal amplitude.");
  }
  const count = quality === "low" ? 24 : quality === "medium" ? 64 : 128;
  let state = seed >>> 0;
  const points: ScenePoint[] = [];
  const elapsed = frame / sampleRate;
  for (let i = 0; i < count; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const angle = state / 0x100000000 * 2 * Math.PI;
    const orbit = 0.15 + 0.3 * ((i + 1) / count);
    const phase = angle + elapsed * (0.1 + 0.2 * amplitude);
    points.push({ x: 0.5 + Math.cos(phase) * orbit, y: 0.5 + Math.sin(phase) * orbit,
      radius: 0.002 + amplitude * 0.009 });
  }
  return points;
}
