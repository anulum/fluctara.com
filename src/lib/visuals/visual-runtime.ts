// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Optional visual lifecycle, bounded history and host timing
import type { AudioObservationReader, AudioObservationSource } from "../audio-observation";
import { createStereoSignalObserver, type SignalFftSize, type StereoSignalObserver } from "./signal-observer";
import { measureSignal, type SignalMetrics } from "./signal-metrics";
import { drawSignal, type SignalDrawOptions, type SpectrogramRow } from "./canvas-render";
import type { VisualQuality } from "./scene-state";

/** Current choices; updating them never starts or changes audio. */
export interface VisualRuntimeOptions extends Omit<SignalDrawOptions, "frame"> {
  /** Native analyser window length, in sample frames. */
  readonly fftSize: SignalFftSize;
  /** Lower frequency bound of the selected digital energy band, in hertz. */
  readonly lowerHz: number;
  /** Requested upper energy-band bound, clamped to the native Nyquist frequency. */
  readonly upperHz: number;
}
/** In-memory host observation; this does not measure display photons or acoustic latency. */
export interface VisualReceipt {
  /** Digital measurements computed from the current native stereo observation. */
  readonly metrics: SignalMetrics;
  /** Player's content cursor in sample frames at the observed transport epoch. */
  readonly frame: number;
  /** Transport generation that owns the observation and bounded history. */
  readonly epoch: number;
  /** False for an explicit snapshot of a paused transport and its held native window. */
  readonly transportAdvancing: boolean;
  /** Actual native sample rate, in hertz. */
  readonly sampleRateHz: number;
  /** Observed AudioContext clock time, in seconds. */
  readonly contextTimeS: number;
  /** Host performance-clock timestamp captured for the native read, in milliseconds. */
  readonly readTimeMs: number;
  /** Host performance-clock timestamp after drawing, in milliseconds; not a render duration. */
  readonly drawTimeMs: number;
  /** Browser output-clock mapping into host milliseconds, or null when unavailable. */
  readonly mappedHostTimeMs: number | null;
  /** Draw timestamp minus the browser's output-clock mapping; unavailable for paused snapshots. */
  readonly hostOffsetMs: number | null;
  /** Whether the stereo read remained inside one native audio-clock quantum. */
  readonly coherentRead: boolean;
  /** Milliseconds between drawing starts, or null for the first frame of this history. */
  readonly frameGapMs: number | null;
  /** Estimated missed visual cadence intervals in this source/epoch history. */
  readonly droppedFrames: number;
  /** Effective drawing detail after any bounded downward adaptation. */
  readonly quality: VisualQuality;
  /** Earliest retained spectrum-row native clock time, in seconds, or null without history. */
  readonly historyStartS: number | null;
  /** Latest retained spectrum-row native clock time, in seconds, or null without history. */
  readonly historyEndS: number | null;
}
/** Caller-facing lifecycle observations; failure messages never contain native exception text. */
export type VisualRuntimeEvent =
  | {
    /** No advancing transport is currently available for automatic observation. */
    readonly status: "waiting";
  }
  | {
    /** The document is hidden and its owned visual observer has been retired. */
    readonly status: "hidden";
  }
  | {
    /** Visual animation is explicitly paused while audio remains under its existing owner. */
    readonly status: "paused";
  }
  | {
    /** One real native observation has been drawn. */
    readonly status: "drawing";
    /** Measurements and host timing of that drawing, scoped to the current transport. */
    readonly receipt: VisualReceipt;
  }
  | {
    /** Visual processing stopped after a canvas or observation failure. */
    readonly status: "failed";
    /** Public recovery guidance without native exception or private account details. */
    readonly message: string;
  };
/** Owned renderer handle; stop/disposal cannot access transport controls. */
export interface VisualRuntime {
  /** Replace drawing choices and clear history, keeping the current pause state. */
  update(options: VisualRuntimeOptions): void;
  /** Freeze the canvas or explicitly resume observation. */
  pause(paused: boolean): void;
  /** Read one static frame without starting an animation loop or audio. */
  snapshot(): void;
  /** Retire the RAF, listeners and observer; preserve the player and output graph. */
  dispose(): void;
}

/** Decrease drawing quality one bounded level; never increase a user's ceiling. */
function degraded(quality: VisualQuality): VisualQuality {
  return quality === "high" ? "medium" : "low";
}

/**
 * Observe and draw an existing transport, with bounded history and visual-only adaptation.
 * @param canvas Owned optional renderer canvas.
 * @param source Resolve the current player node and content position without starting it.
 * @param initial Explicit scientific and artistic choices.
 * @param notify Receive bounded in-memory status and timing observations.
 * @param initiallyPaused Reduced-motion/static initial state.
 * @returns Lifecycle handle that never controls audio.
 */
export function createVisualRuntime(canvas: HTMLCanvasElement, source: AudioObservationReader,
  initial: VisualRuntimeOptions, notify: (event: VisualRuntimeEvent) => void, initiallyPaused: boolean): VisualRuntime {
  let options = initial, paused = initiallyPaused, disposed = false, failed = false;
  let observer: StereoSignalObserver | null = null, attached: AudioObservationSource | null = null;
  let raf: number | null = null, previousDraw: number | null = null, droppedFrames = 0, slowFrames = 0;
  let quality = initial.quality;
  const history: SpectrogramRow[] = [];

  function detach(): void {
    const old = observer; observer = null; attached = null; history.length = 0; previousDraw = null;
    old?.dispose();
  }
  function cancel(): void { if (raf !== null) { cancelAnimationFrame(raf); raf = null; } }
  function fail(): void {
    failed = true; cancel();
    try { detach(); } finally {
      notify({ status: "failed", message: "Visuals stopped. Audio controls remain available. Close and reopen visuals to retry." });
    }
  }
  function clearCanvas(): void {
    const context = canvas.getContext("2d");
    if (context && !context.isContextLost()) context.clearRect(0, 0, canvas.width, canvas.height);
  }
  function draw(allowPaused = false): void {
    const current = source();
    if (!current || (!current.playing && !allowPaused)) { detach(); clearCanvas(); notify({ status: "waiting" }); return; }
    if (!attached || attached.node !== current.node || attached.epoch !== current.epoch) {
      detach(); clearCanvas(); observer = createStereoSignalObserver(current.node, options.fftSize); attached = current;
    }
    const observation = observer!.read();
    const upper = Math.min(options.upperHz, observation.sampleRateHz / 2);
    const metrics = measureSignal(observation, options.channel, options.lowerHz, upper);
    const now = performance.now(), gap = previousDraw === null ? null : now - previousDraw;
    const cadence = quality === "low" ? 100 : quality === "medium" ? 50 : 1000 / 30;
    if (gap !== null && gap > cadence * 1.5) droppedFrames += Math.max(1, Math.floor(gap / cadence) - 1);
    if (gap !== null && gap > cadence * 2) slowFrames++; else slowFrames = 0;
    if (slowFrames >= 3) { quality = degraded(quality); slowFrames = 0; }
    const db = options.channel === "left" ? observation.leftDb : observation.rightDb;
    history.push({ contextTimeS: observation.contextTimeS, db });
    const capacity = quality === "low" ? 32 : quality === "medium" ? 64 : 128;
    if (history.length > capacity) history.splice(0, history.length - capacity);
    drawSignal(canvas, observation, metrics, { ...options, quality, frame: current.frame }, history);
    const drawTimeMs = performance.now(); previousDraw = now;
    notify({ status: "drawing", receipt: { metrics, frame: current.frame, epoch: current.epoch, transportAdvancing: current.playing,
      sampleRateHz: observation.sampleRateHz, contextTimeS: observation.contextTimeS,
      readTimeMs: observation.readTimeMs, drawTimeMs, mappedHostTimeMs: observation.mappedHostTimeMs,
      hostOffsetMs: !current.playing || observation.mappedHostTimeMs === null ? null : drawTimeMs - observation.mappedHostTimeMs,
      coherentRead: observation.coherentRead, frameGapMs: gap, droppedFrames, quality,
      historyStartS: history[0].contextTimeS, historyEndS: history.at(-1)!.contextTimeS } });
  }
  function tick(now: number): void {
    raf = null;
    if (disposed || failed || paused || document.hidden) return;
    try {
      const interval = quality === "low" ? 100 : quality === "medium" ? 50 : 1000 / 30;
      if (previousDraw === null || now - previousDraw >= interval) draw();
      schedule();
    } catch { fail(); }
  }
  function schedule(): void {
    if (!disposed && !failed && !paused && !document.hidden && raf === null) raf = requestAnimationFrame(tick);
  }
  function visibility(): void {
    if (document.hidden) {
      cancel();
      try { detach(); clearCanvas(); notify({ status: "hidden" }); } catch { fail(); }
    } else schedule();
  }
  function contextLost(event: Event): void { event.preventDefault(); fail(); }
  canvas.addEventListener("contextlost", contextLost);
  document.addEventListener("visibilitychange", visibility);
  if (paused) notify({ status: "paused" }); else schedule();
  return {
    update(next) {
      if (disposed || failed) return;
      options = next; quality = next.quality; slowFrames = 0; droppedFrames = 0;
      try { detach(); clearCanvas(); schedule(); } catch { fail(); }
    },
    pause(next) {
      if (disposed || failed) return;
      paused = next;
      if (paused) { cancel(); notify({ status: "paused" }); } else { previousDraw = null; schedule(); }
    },
    snapshot() {
      if (disposed || failed || document.hidden) return;
      try { draw(true); } catch { fail(); }
    },
    dispose() {
      if (disposed) return;
      disposed = true; cancel();
      canvas.removeEventListener("contextlost", contextLost);
      document.removeEventListener("visibilitychange", visibility);
      try { detach(); clearCanvas(); }
      catch { /* An unavailable canvas must not throw into the player's unmount or account cleanup. */ }
    },
  };
}
