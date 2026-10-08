// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Bounded scientific and artistic signal drawing
import type { StereoSignalSnapshot } from "./signal-observer";
import type { SignalChannel, SignalMetrics } from "./signal-metrics";
import { bindingValue, scenePoints, type VisualBinding, type VisualPalette, type VisualQuality, type VisualScene } from "./scene-state";

/** One measured spectrum row; history belongs to one current transport generation. */
export interface SpectrogramRow {
  /** Native audio-clock time when this spectrum window was observed, in seconds. */
  readonly contextTimeS: number;
  /** Native analyser magnitudes in decibels for the selected channel's frequency bins. */
  readonly db: Float32Array;
}
/** Explicit drawing choices, without a reference to audio controls. */
export interface SignalDrawOptions {
  /** Selected scientific view or explicitly artistic presentation. */
  readonly scene: VisualScene;
  /** Native stereo channel whose waveform, spectrum and metrics drive the view. */
  readonly channel: SignalChannel;
  /** User's upper bound on drawing detail and history capacity. */
  readonly quality: VisualQuality;
  /** Colour palette shared by the canvas and accessible labels. */
  readonly palette: VisualPalette;
  /** Digital measurement or elapsed-time control used by artistic scenes. */
  readonly binding: VisualBinding;
  /** Unsigned 32-bit seed for repeatable artistic geometry. */
  readonly seed: number;
  /** Nonnegative content frame used to reconstruct geometry after seeking. */
  readonly frame: number;
}
/** Visible limits and scales used by the scientific drawing surfaces. */
export const SIGNAL_DB_RANGE = {
  /** Lower displayed analyser magnitude, in digital decibels. */
  minimum: -100,
  /** Upper displayed analyser magnitude, in digital decibels. */
  maximum: 0,
} as const;

/** Draw extrema per pixel column, preserving narrow peaks when samples outnumber pixels. */
function waveform(context: CanvasRenderingContext2D, samples: Float32Array, width: number, height: number): void {
  const columns = Math.min(width, samples.length);
  context.beginPath();
  for (let x = 0; x < columns; x++) {
    const start = Math.floor(x * samples.length / columns), end = Math.floor((x + 1) * samples.length / columns);
    let minimum = Infinity, maximum = -Infinity;
    for (let i = start; i < end; i++) { minimum = Math.min(minimum, samples[i]); maximum = Math.max(maximum, samples[i]); }
    const position = x * width / columns;
    context.moveTo(position, height * (0.5 - maximum * 0.45));
    context.lineTo(position, height * (0.5 - minimum * 0.45));
  }
  context.stroke();
}

/** Convert the documented native analyser dB display range into a bounded pixel fraction. */
function fraction(db: number): number {
  return Number.isFinite(db) ? Math.max(0, Math.min(1, (db - SIGNAL_DB_RANGE.minimum) / 100)) : 0;
}

/** Draw native frequency bins through Nyquist, retaining maxima when decimated. */
function spectrum(context: CanvasRenderingContext2D, db: Float32Array, width: number, height: number): void {
  const columns = Math.min(width, db.length);
  for (let x = 0; x < columns; x++) {
    const start = Math.floor(x * db.length / columns), end = Math.floor((x + 1) * db.length / columns);
    let maximum = -Infinity;
    for (let i = start; i < end; i++) maximum = Math.max(maximum, db[i]);
    const bar = fraction(maximum) * height;
    context.fillRect(x * width / columns, height - bar, Math.max(1, width / columns), bar);
  }
}

/**
 * Draw one native signal observation or deterministic artistic scene onto an owned canvas.
 * @param canvas Existing visual canvas; the caller owns lifecycle and context loss.
 * @param snapshot Current actual stereo samples and native spectrum.
 * @param metrics Declared digital measurements of this snapshot.
 * @param options User-selected scene, channel, seed, binding and quality ceiling.
 * @param history Bounded spectrum rows of the same source/epoch/FFT/channel.
 * @throws Error If the 2D context is absent or lost; audio ownership is never accessed.
 */
export function drawSignal(canvas: HTMLCanvasElement, snapshot: StereoSignalSnapshot, metrics: SignalMetrics,
  options: SignalDrawOptions, history: readonly SpectrogramRow[]): void {
  const context = canvas.getContext("2d");
  if (!context || context.isContextLost()) throw new Error("The visual canvas is unavailable.");
  const width = canvas.width, height = canvas.height;
  context.fillStyle = "#07111d"; context.fillRect(0, 0, width, height);
  const color = options.palette === "cyan" ? "#67e8f9" : options.palette === "amber" ? "#fcd34d" : "#c4b5fd";
  context.fillStyle = color; context.strokeStyle = color; context.lineWidth = 1.5;
  const samples = options.channel === "left" ? snapshot.left : snapshot.right;
  const db = options.channel === "left" ? snapshot.leftDb : snapshot.rightDb;
  switch (options.scene) {
    case "waveform": waveform(context, samples, width, height); break;
    case "spectrum": spectrum(context, db, width, height); break;
    case "spectrogram": {
      const columns = Math.min(width, db.length), rows = history.length;
      for (let row = 0; row < rows; row++) for (let x = 0; x < columns; x++) {
        const values = history[row].db;
        const start = Math.floor(x * values.length / columns), end = Math.floor((x + 1) * values.length / columns);
        let maximum = -Infinity;
        for (let bin = start; bin < end; bin++) maximum = Math.max(maximum, values[bin]);
        context.globalAlpha = fraction(maximum);
        context.fillRect(x * width / columns, row * height / rows, Math.max(1, width / columns), Math.max(1, height / rows));
      }
      context.globalAlpha = 1; break;
    }
    case "lissajous": {
      // Every paired sample is bounded by the selected FFT window; fixed strides alias known tones.
      context.beginPath();
      for (let i = 0; i < snapshot.left.length; i++) {
        const x = width * (0.5 + snapshot.left[i] * 0.45), y = height * (0.5 - snapshot.right[i] * 0.45);
        if (i === 0) context.moveTo(x, y); else context.lineTo(x, y);
      }
      context.stroke(); break;
    }
    case "wave": case "field": {
      const value = bindingValue(options.binding, metrics, options.frame, snapshot.sampleRateHz);
      const points = scenePoints(options.seed, options.frame, snapshot.sampleRateHz, options.quality, value);
      context.beginPath();
      points.forEach((point, i) => {
        if (options.scene === "field") {
          context.moveTo(point.x * width + point.radius * height, point.y * height);
          context.arc(point.x * width, point.y * height, point.radius * height, 0, 2 * Math.PI);
        } else {
          const x = i / (points.length - 1) * width, y = point.y * height;
          if (i === 0) context.moveTo(x, y); else context.lineTo(x, y);
        }
      });
      if (options.scene === "field") context.fill(); else context.stroke();
      break;
    }
  }
}
