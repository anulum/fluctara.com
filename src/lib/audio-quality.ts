// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Browser PCM quality oracle (diagnostic, not audibility proof).

/** Summary measurements for one decoded PCM channel. */
export interface ChannelObservation {
  /** Channel label from the caller's channel order; by default left and right for stereo, otherwise channel_0, channel_1 and so on. */
  label: string;
  /** Mean sample value (DC offset), in full-scale units. */
  dcOffset: number;
  /** Root-mean-square level over the whole channel, in full-scale units. */
  rms: number;
  /** Largest absolute sample value; a sample peak, not a true (inter-sample) peak. */
  samplePeak: number;
  /** Number of samples at or beyond full scale (absolute value 1 or more). */
  fullScaleSamples: number;
}

/** Discontinuity measurements around one authored audio seam. */
export interface SeamObservation {
  /** Frame index of the first sample after the seam. */
  boundaryFrame: number;
  /** Step between the last sample before and the first sample after the seam. */
  sampleJump: number;
  /** Change of the first difference across the seam (a slope discontinuity). */
  slopeJump: number;
  /** Absolute step divided by the RMS of the first differences within ±20 ms of the seam. */
  jumpOverDerivativeRms: number;
  /** Share of Hann-windowed spectral power at or above 2 kHz within ±20 ms of the seam. */
  highBandFraction: number;
  /** RMS level within ±5 ms of the seam. */
  edgeRms: number;
  /** RMS level of the shoulders 10 to 15 ms either side of the seam. */
  shoulderRms: number;
  /** Edge RMS divided by shoulder RMS; well above 1 marks energy concentrated at the seam. */
  edgeToShoulderRms: number;
}

/** Versioned diagnostic report for a decoded WAVE asset. */
export interface WavQualityReport {
  /** Report format identifier. */
  schemaVersion: "fluctara.audio-quality-report.v1";
  /** What the report may be used for: an objective sample-domain diagnostic, not an audibility or efficacy claim. */
  authority: string;
  /** WAVE format tag from the fmt chunk: 1 for integer PCM (16 or 24 bit), 3 for 32-bit IEEE float. */
  audioFormat: number;
  /** Sample rate in hertz. */
  sampleRate: number;
  /** Bits per sample. */
  bitDepth: number;
  /** Number of interleaved channels. */
  channelCount: number;
  /** One unique label per channel, in file order. */
  channelOrder: string[];
  /** Number of sample frames per channel. */
  frames: number;
  /** Duration in seconds (frames divided by the sample rate). */
  durationS: number;
  /** Whole-channel measurements, in file order. */
  channels: ChannelObservation[];
  /** Measurements at each requested seam, one entry per channel. */
  seams: Array<{
    /** Frame index of the first sample after the seam. */
    boundaryFrame: number;
    /** The seam's measurements, one per channel in file order. */
    channels: SeamObservation[];
  }>;
  /** True-peak level; always null because the oversampled measurement is not implemented. */
  truePeakDbtp: null;
  /** Why the true peak is absent: it needs ITU-R BS.1770-5 oversampling. */
  truePeakStatus: "not_implemented_requires_itu_r_bs_1770_5_oversampling";
}

function text(bytes: Uint8Array, offset: number, length: number): string {
  return String.fromCharCode(...bytes.slice(offset, offset + length));
}

function decodeWav(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  if (bytes.length < 44 || text(bytes, 0, 4) !== "RIFF" || text(bytes, 8, 4) !== "WAVE") {
    throw new Error("not a RIFF/WAVE file");
  }
  let offset = 12;
  let format: { audioFormat: number; channels: number; sampleRate: number; bitDepth: number } | undefined;
  let dataOffset = -1;
  let dataSize = 0;
  while (offset + 8 <= bytes.length) {
    const id = text(bytes, offset, 4);
    const size = view.getUint32(offset + 4, true);
    const payload = offset + 8;
    if (payload + size > bytes.length) throw new Error("truncated WAVE chunk");
    if (id === "fmt " && size >= 16) {
      format = {
        audioFormat: view.getUint16(payload, true),
        channels: view.getUint16(payload + 2, true),
        sampleRate: view.getUint32(payload + 4, true),
        bitDepth: view.getUint16(payload + 14, true),
      };
    } else if (id === "data") {
      dataOffset = payload;
      dataSize = size;
    }
    offset = payload + size + (size & 1);
  }
  if (!format || dataOffset < 0 || format.channels < 1) throw new Error("WAVE requires fmt and data chunks");
  const bytesPerSample = format.bitDepth / 8;
  if (!Number.isInteger(bytesPerSample) || dataSize % (bytesPerSample * format.channels) !== 0) {
    throw new Error("sample payload is not frame-aligned");
  }
  const flat = new Float64Array(dataSize / bytesPerSample);
  for (let index = 0; index < flat.length; index++) {
    const sampleOffset = dataOffset + index * bytesPerSample;
    if (format.audioFormat === 1 && format.bitDepth === 16) {
      flat[index] = view.getInt16(sampleOffset, true) / 32768;
    } else if (format.audioFormat === 1 && format.bitDepth === 24) {
      let value = bytes[sampleOffset] | (bytes[sampleOffset + 1] << 8) | (bytes[sampleOffset + 2] << 16);
      if (value & 0x800000) value -= 0x1000000;
      flat[index] = value / 8388608;
    } else if (format.audioFormat === 3 && format.bitDepth === 32) {
      flat[index] = view.getFloat32(sampleOffset, true);
    } else {
      throw new Error(`unsupported WAVE format=${format.audioFormat} bitDepth=${format.bitDepth}`);
    }
  }
  const frames = flat.length / format.channels;
  const channelSamples = Array.from({ length: format.channels }, (_, channel) => {
    const samples = new Float64Array(frames);
    for (let frame = 0; frame < frames; frame++) samples[frame] = flat[frame * format.channels + channel];
    return samples;
  });
  return { ...format, frames, channelSamples };
}

function rms(samples: ArrayLike<number>): number {
  if (samples.length === 0) return 0;
  let squares = 0;
  for (let index = 0; index < samples.length; index++) squares += samples[index] ** 2;
  return Math.sqrt(squares / samples.length);
}

function observeChannel(samples: Float64Array, label: string): ChannelObservation {
  let sum = 0;
  let peak = 0;
  let fullScale = 0;
  for (const sample of samples) {
    sum += sample;
    peak = Math.max(peak, Math.abs(sample));
    if (Math.abs(sample) >= 1) fullScale++;
  }
  return {
    label,
    dcOffset: samples.length ? sum / samples.length : 0,
    rms: rms(samples),
    samplePeak: peak,
    fullScaleSamples: fullScale,
  };
}

function highBandFraction(samples: Float64Array, sampleRate: number, highBandHz: number): number {
  if (samples.length < 4) return 0;
  const mean = Array.from(samples).reduce((sum, sample) => sum + sample, 0) / samples.length;
  let total = 0;
  let high = 0;
  for (let bin = 0; bin <= Math.floor(samples.length / 2); bin++) {
    const frequency = (bin * sampleRate) / samples.length;
    let real = 0;
    let imaginary = 0;
    for (let index = 0; index < samples.length; index++) {
      const hann = 0.5 - 0.5 * Math.cos((2 * Math.PI * index) / (samples.length - 1));
      const angle = (2 * Math.PI * bin * index) / samples.length;
      const value = (samples[index] - mean) * hann;
      real += value * Math.cos(angle);
      imaginary -= value * Math.sin(angle);
    }
    const power = real ** 2 + imaginary ** 2;
    total += power;
    if (frequency >= highBandHz) high += power;
  }
  return total > 0 ? high / total : 0;
}

function observeSeam(samples: Float64Array, boundary: number, sampleRate: number): SeamObservation {
  if (boundary < 2 || boundary >= samples.length - 1) throw new Error("invalid seam boundary");
  const sampleJump = samples[boundary] - samples[boundary - 1];
  const slopeJump = (samples[boundary + 1] - samples[boundary]) - (samples[boundary - 1] - samples[boundary - 2]);
  const radius = Math.max(4, Math.round(0.02 * sampleRate));
  const local = samples.slice(Math.max(0, boundary - radius), Math.min(samples.length, boundary + radius));
  const derivatives = new Float64Array(Math.max(0, local.length - 1));
  for (let index = 1; index < local.length; index++) derivatives[index - 1] = local[index] - local[index - 1];
  const edgeRadius = Math.max(2, Math.round(0.005 * sampleRate));
  const edge = samples.slice(Math.max(0, boundary - edgeRadius), Math.min(samples.length, boundary + edgeRadius));
  const shoulder = [
    ...samples.slice(Math.max(0, boundary - 3 * edgeRadius), Math.max(0, boundary - 2 * edgeRadius)),
    ...samples.slice(Math.min(samples.length, boundary + 2 * edgeRadius), Math.min(samples.length, boundary + 3 * edgeRadius)),
  ];
  const edgeRms = rms(edge);
  const shoulderRms = rms(shoulder);
  return {
    boundaryFrame: boundary,
    sampleJump,
    slopeJump,
    jumpOverDerivativeRms: Math.abs(sampleJump) / Math.max(rms(derivatives), 1e-15),
    highBandFraction: highBandFraction(local, sampleRate, 2_000),
    edgeRms,
    shoulderRms,
    edgeToShoulderRms: edgeRms / Math.max(shoulderRms, 1e-15),
  };
}

/** Inspect a production WAVE Blob before scheduling it for browser playback. */
export async function inspectWavBlob(
  blob: Blob,
  boundaries: readonly number[] = [],
  channelOrder?: readonly string[],
): Promise<WavQualityReport> {
  const decoded = decodeWav(await blob.arrayBuffer());
  const labels = channelOrder ? [...channelOrder] : decoded.channels === 2 ? ["left", "right"] : Array.from({ length: decoded.channels }, (_, index) => `channel_${index}`);
  if (labels.length !== decoded.channels || new Set(labels).size !== labels.length) {
    throw new Error("channelOrder must contain one unique label per channel");
  }
  return {
    schemaVersion: "fluctara.audio-quality-report.v1",
    authority: "objective sample-domain diagnostic; not an audibility or efficacy claim",
    audioFormat: decoded.audioFormat,
    sampleRate: decoded.sampleRate,
    bitDepth: decoded.bitDepth,
    channelCount: decoded.channels,
    channelOrder: labels,
    frames: decoded.frames,
    durationS: decoded.frames / decoded.sampleRate,
    channels: decoded.channelSamples.map((samples, index) => observeChannel(samples, labels[index])),
    seams: boundaries.map((boundary) => ({
      boundaryFrame: boundary,
      channels: decoded.channelSamples.map((samples) => observeSeam(samples, boundary, decoded.sampleRate)),
    })),
    truePeakDbtp: null,
    truePeakStatus: "not_implemented_requires_itu_r_bs_1770_5_oversampling",
  };
}

/** Largest fractional-cycle loop error for declared periodic components. */
export function cycleAlignmentError(frequenciesHz: readonly number[], frames: number, sampleRate: number): number {
  if (frames < 0 || sampleRate <= 0) throw new Error("frames must be non-negative and sampleRate positive");
  const durationS = frames / sampleRate;
  return frequenciesHz.reduce((largest, frequency) => {
    const cycles = frequency * durationS;
    return Math.max(largest, Math.abs(cycles - Math.round(cycles)));
  }, 0);
}
