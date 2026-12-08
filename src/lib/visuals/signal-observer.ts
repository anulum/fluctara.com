// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Owned stereo analyser branch and host-clock observation
import { connectSignalNodes, describeSignalNode, disconnectSignalNode } from "../signal-graph";

/** Offered analyser window lengths in sample frames. */
export const SIGNAL_FFT_SIZES = [512, 2048, 4096] as const;

/** One supported native-browser Blackman-window length. */
export type SignalFftSize = typeof SIGNAL_FFT_SIZES[number];

/** A fixed caller-facing observation refusal, without native exception text. */
export class SignalObservationError extends Error {
  /** Create a refusal for absent, closed or retired observation resources. */
  constructor() {
    super("The audio signal cannot be observed. Keep audio controls available and retry the visual view.");
    this.name = "SignalObservationError";
  }
}

/** Native stereo samples, spectrum and the clocks observed during their readout. */
export interface StereoSignalSnapshot {
  /** Actual audio-context sample rate in Hz. */
  readonly sampleRateHz: number;
  /** Window length in sample frames; spectra have fftSize / 2 bins. */
  readonly fftSize: SignalFftSize;
  /** Left time-domain samples as digital full-scale fractions. */
  readonly left: Float32Array<ArrayBuffer>;
  /** Right time-domain samples; never a copy of the mono analyser downmix. */
  readonly right: Float32Array<ArrayBuffer>;
  /** Left native Blackman spectrum in analyser dB; silence can be negative infinity. */
  readonly leftDb: Float32Array<ArrayBuffer>;
  /** Right native Blackman spectrum in analyser dB. */
  readonly rightDb: Float32Array<ArrayBuffer>;
  /** Audio-context clock immediately before reading, in seconds. */
  readonly contextTimeS: number;
  /** Host monotonic timestamp immediately after reading, in milliseconds. */
  readonly readTimeMs: number;
  /** Estimated host time of contextTimeS, or null when output is unavailable or suspended. */
  readonly mappedHostTimeMs: number | null;
  /** True when the context clock did not advance across the stereo readout. */
  readonly coherentRead: boolean;
}

/** One optional branch; disposal never controls the source or its physical output. */
export interface StereoSignalObserver {
  /** Read native analyser windows; exact analyser sample timestamps are unavailable. */
  read(): StereoSignalSnapshot;
  /** Idempotently disconnect only the observer's own splitter and analyser nodes. */
  dispose(): void;
}

function hasOutputTimestamp(context: BaseAudioContext): context is AudioContext {
  return "getOutputTimestamp" in context && typeof context.getOutputTimestamp === "function";
}

/** Map an advancing native output clock; a suspended context offers no live output mapping. */
function mappedHostTime(context: BaseAudioContext, timeS: number): number | null {
  if (!hasOutputTimestamp(context) || context.state !== "running") return null;
  const stamp = context.getOutputTimestamp();
  if (typeof stamp.contextTime !== "number" || typeof stamp.performanceTime !== "number" ||
      !Number.isFinite(stamp.contextTime) || !Number.isFinite(stamp.performanceTime) ||
      stamp.contextTime < 0 || stamp.performanceTime <= 0) return null;
  return stamp.performanceTime + (timeS - stamp.contextTime) * 1000;
}

/**
 * Attach separate native L/R analysers to an existing post-route node.
 * @param source Player-owned output node, with its original destination still connected.
 * @param fftSize Supported window length; native Blackman FFT uses no temporal smoothing.
 * @returns An owned observation branch with bounded windows and explicit disposal.
 * @throws SignalObservationError If the window is unsupported or the context is closed.
 */
export function createStereoSignalObserver(source: AudioNode, fftSize: SignalFftSize): StereoSignalObserver {
  const context = source.context;
  if (!SIGNAL_FFT_SIZES.includes(fftSize) || context.state === "closed") throw new SignalObservationError();
  const splitter = context.createChannelSplitter(2);
  const left = context.createAnalyser();
  const right = context.createAnalyser();
  for (const analyser of [left, right]) {
    analyser.fftSize = fftSize;
    analyser.smoothingTimeConstant = 0;
  }
  describeSignalNode(context, splitter, { role: "observation-splitter", source: null, declaredOutputChannels: 1, configuration: {} });
  describeSignalNode(context, left, { role: "observation-left", source: null, declaredOutputChannels: null, configuration: { fftSize } });
  describeSignalNode(context, right, { role: "observation-right", source: null, declaredOutputChannels: null, configuration: { fftSize } });
  connectSignalNodes(context, splitter, left, 0);
  connectSignalNodes(context, splitter, right, 1);
  connectSignalNodes(context, source, splitter);
  let retired = false;

  return {
    read() {
      if (retired || context.state === "closed") throw new SignalObservationError();
      const leftSamples = new Float32Array(fftSize);
      const rightSamples = new Float32Array(fftSize);
      const leftDb = new Float32Array(fftSize / 2);
      const rightDb = new Float32Array(fftSize / 2);
      const contextTimeS = context.currentTime;
      left.getFloatTimeDomainData(leftSamples);
      right.getFloatTimeDomainData(rightSamples);
      left.getFloatFrequencyData(leftDb);
      right.getFloatFrequencyData(rightDb);
      return {
        sampleRateHz: context.sampleRate, fftSize,
        left: leftSamples, right: rightSamples, leftDb, rightDb,
        contextTimeS, readTimeMs: performance.now(),
        mappedHostTimeMs: mappedHostTime(context, contextTimeS),
        coherentRead: contextTimeS === context.currentTime,
      };
    },
    dispose() {
      if (retired) return;
      retired = true;
      try { disconnectSignalNode(source, splitter); }
      catch {
        // The player may have retired its branch; optional cleanup must not crash its controls.
      } finally {
        disconnectSignalNode(splitter);
        disconnectSignalNode(left);
        disconnectSignalNode(right);
      }
    },
  };
}
