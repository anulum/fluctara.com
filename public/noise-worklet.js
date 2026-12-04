// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Bounded continuous environmental-noise worklet.
/* global AudioWorkletProcessor, currentFrame, registerProcessor, sampleRate */

/** Duration of an amplitude transition in seconds. */
const RAMP_SECONDS = 0.012;

/**
 * Longest gap, in sample frames, that is caught up sample by sample.
 *
 * Ordinary missed render quanta stay bit-exact. A longer gap (a late start, a long stall)
 * would otherwise make one callback generate every missing sample, so past this bound
 * the stream re-anchors instead.
 */
const MAX_EXACT_CATCH_UP_FRAMES = 4096;

/** Reference clock (Hz) for Paul Kellet's 3-pole pink filter and 16 Hz brown step calibration. */
const KELLET_REF_SR = 44100;
/** Reference 44.1 kHz exponential poles for Paul Kellet's 3-pole pink-noise filter. */
const KELLET_POLES_44K1 = [0.99765, 0.963, 0.57];
/** Reference 44.1 kHz input gains for Paul Kellet's 3-pole pink-noise filter. */
const KELLET_GAINS_44K1 = [0.099046, 0.2965164, 1.0526913];
/** Leaky integrator high-pass corner frequency (Hz) for brown-noise shaping. */
const BROWN_HPF_CUTOFF_HZ = 16;
/** Reference 44.1 kHz white-noise step gain for brown-noise integration. */
const BROWN_STEP_44K1 = 0.02;

/**
 * Map Paul Kellet's 44.1 kHz 3-pole pink filter to `rate` Hz preserving corner frequencies and variance.
 *
 * @param rate Host audio sample rate in hertz.
 * @returns Adapted pole and gain triples for the three pink filter stages.
 */
function kelletCoefficientsForRate(rate) {
  const fs = Number.isFinite(rate) && rate > 0 ? rate : KELLET_REF_SR;
  let poles = KELLET_POLES_44K1;
  let gains = KELLET_GAINS_44K1;
  if (fs !== KELLET_REF_SR) {
    const ratio = KELLET_REF_SR / fs;
    poles = [0, 0, 0];
    gains = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
      const pRef = KELLET_POLES_44K1[i];
      const pFs = Math.pow(pRef, ratio);
      poles[i] = pFs;
      gains[i] = KELLET_GAINS_44K1[i] * Math.sqrt((1 - pFs * pFs) / (1 - pRef * pRef));
    }
  }
  return {
    /** Three exponential poles mapped to the host sample rate. */
    poles,
    /** Three variance-preserving stage gains mapped to the host sample rate. */
    gains,
  };
}

/**
 * Map the 16 Hz leaky high-pass brown integrator to `rate` Hz preserving corner frequency and variance.
 *
 * @param rate Host audio sample rate in hertz.
 * @returns Adapted decay pole and input step gain for the leaky brown integrator.
 */
function brownCoefficientsForRate(rate) {
  const fs = Number.isFinite(rate) && rate > 0 ? rate : KELLET_REF_SR;
  const rRef = Math.exp((-2 * Math.PI * BROWN_HPF_CUTOFF_HZ) / KELLET_REF_SR);
  const pole = fs === KELLET_REF_SR ? rRef : Math.exp((-2 * Math.PI * BROWN_HPF_CUTOFF_HZ) / fs);
  const gain =
    fs === KELLET_REF_SR
      ? BROWN_STEP_44K1
      : BROWN_STEP_44K1 * Math.sqrt((1 - pole * pole) / (1 - rRef * rRef));
  return {
    /** Exponential decay pole of the leaky brown integrator at the host sample rate. */
    pole,
    /** Variance-preserving input step gain of the brown integrator at the host sample rate. */
    gain,
  };
}

/** Mix a seed with an absolute sample frame into a non-zero 32-bit generator state. */
function reanchorState(seed, frame) {
  const high = Math.floor(frame / 4294967296) >>> 0;
  let x = (seed ^ Math.imul(frame >>> 0, 0x9e3779b1) ^ Math.imul(high, 0x85ebca6b)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  x = (x ^ (x >>> 16)) >>> 0;
  return x || 0x6d2b79f5;
}

/** Emit seeded environmental noise at the host audio clock, sharing each sample across output channels. */
class FluctaraNoiseStream extends AudioWorkletProcessor {
  /** Bind the supplied seed, colour and amplitude and accept stop, reset, update and frame-arming messages. */
  constructor(options) {
    super();
    const config = options.processorOptions ?? {};
    /** Non-zero initial 32-bit xorshift seed for deterministic playback and re-anchoring. */
    this.initialSeed = (Number(config.seed) >>> 0) || 0x6d2b79f5;
    /** Active noise colour identifier (`white`, `pink`, `brown`, `blue`, or `violet`). */
    this.color = config.color ?? "pink";
    const initialAmp = Math.min(1, Math.max(0, Number(config.amplitude) || 0));
    /** Current linear output amplitude applied to shaped samples. */
    this.amplitude = initialAmp;
    /** Requested amplitude after the current ramp completes. */
    this.targetAmplitude = initialAmp;
    /** Number of samples in a complete amplitude ramp. */
    this.rampFrames = Math.max(1, Math.round(RAMP_SECONDS * sampleRate));
    /** Samples left in the current amplitude ramp. */
    this.rampRemaining = 0;
    /** Amplitude increment applied at each ramp sample. */
    this.rampStep = 0;
    const kellet = kelletCoefficientsForRate(sampleRate);
    /** First pink-noise pole mapped to the active host sample rate. */
    this.pinkP0 = kellet.poles[0];
    /** Second pink-noise pole mapped to the active host sample rate. */
    this.pinkP1 = kellet.poles[1];
    /** Third pink-noise pole mapped to the active host sample rate. */
    this.pinkP2 = kellet.poles[2];
    /** First pink-noise input gain mapped to the active host sample rate. */
    this.pinkG0 = kellet.gains[0];
    /** Second pink-noise input gain mapped to the active host sample rate. */
    this.pinkG1 = kellet.gains[1];
    /** Third pink-noise input gain mapped to the active host sample rate. */
    this.pinkG2 = kellet.gains[2];
    const brown = brownCoefficientsForRate(sampleRate);
    /** Leaky brown-noise integrator decay pole at the active host sample rate. */
    this.brownPole = brown.pole;
    /** Leaky brown-noise integrator input step gain at the active host sample rate. */
    this.brownGain = brown.gain;
    /** Whether the processor remains active and emits output blocks. */
    this.active = true;
    /** First absolute host sample frame at which non-silent noise begins. */
    this.startFrame = Math.max(0, Math.trunc(Number(config.startFrame) || 0));
    /** Current 32-bit unsigned xorshift state. */
    this.state = this.initialSeed;
    /** First pink-noise filter state register. */
    this.pinkB0 = 0;
    /** Second pink-noise filter state register. */
    this.pinkB1 = 0;
    /** Third pink-noise filter state register. */
    this.pinkB2 = 0;
    /** Brown-noise leaky integrator accumulator clamped to `[-1, 1]`. */
    this.brownAcc = 0;
    /** Previous white-noise sample retained for blue and violet differentiation. */
    this.previousWhite = 0;
    /** Previous first-difference blue sample retained for violet differentiation. */
    this.previousBlue = 0;
    /** Next absolute host sample frame expected by the seeded generator. */
    this.nextFrame = this.startFrame;
    /** Lower bound on the next host render quantum frame to guard against stale `currentFrame`. */
    this.expectedFrame = 0;
    this.reset();
    this.port.onmessage = (event) => {
      if (event.data?.type === "stop") this.active = false;
      if (event.data?.type === "reset") {
        this.reset();
        this.nextFrame = Math.max(this.startFrame, currentFrame);
      }
      if (event.data?.type === "arm") {
        this.startFrame = Math.max(0, Math.trunc(Number(event.data.startFrame) || 0));
        this.reset();
      }
      if (event.data?.type === "update") {
        const next = Number(event.data.amplitude);
        if (Number.isFinite(next) && next >= 0 && next <= 1 && next !== this.targetAmplitude) {
          this.targetAmplitude = next;
          this.rampRemaining = this.rampFrames;
          this.rampStep = (next - this.amplitude) / this.rampFrames;
        }
      }
    };
  }

  /** Restore the initial random/filter state at the authored sample-clock anchor. */
  reset() {
    this.state = this.initialSeed;
    this.amplitude = this.targetAmplitude;
    this.rampRemaining = 0;
    this.rampStep = 0;
    this.pinkB0 = 0;
    this.pinkB1 = 0;
    this.pinkB2 = 0;
    this.brownAcc = 0;
    this.previousWhite = 0;
    this.previousBlue = 0;
    this.nextFrame = this.startFrame;
    this.expectedFrame = 0;
  }

  /** Advance the unsigned xorshift state and return one white-noise sample in [-1, 1). */
  white() {
    let x = this.state;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.state = x >>> 0;
    return this.state / 0x80000000 - 1;
  }

  /** Shape one seeded sample with the selected colour filter and smoothed amplitude. */
  sample() {
    if (this.rampRemaining > 0) {
      this.rampRemaining -= 1;
      this.amplitude = this.rampRemaining === 0 ? this.targetAmplitude : this.amplitude + this.rampStep;
    }
    const white = this.white();
    let shaped;
    switch (this.color) {
      case "white":
        shaped = white;
        break;
      case "pink":
        this.pinkB0 = this.pinkP0 * this.pinkB0 + white * this.pinkG0;
        this.pinkB1 = this.pinkP1 * this.pinkB1 + white * this.pinkG1;
        this.pinkB2 = this.pinkP2 * this.pinkB2 + white * this.pinkG2;
        shaped = (this.pinkB0 + this.pinkB1 + this.pinkB2 + white * 0.1848) * 0.11;
        break;
      case "brown":
        this.brownAcc = Math.min(
          1,
          Math.max(-1, this.brownAcc * this.brownPole + white * this.brownGain),
        );
        shaped = this.brownAcc;
        break;
      case "blue":
        shaped = (white - this.previousWhite) * 0.5;
        this.previousWhite = white;
        break;
      case "violet": {
        const blue = white - this.previousWhite;
        shaped = (blue - this.previousBlue) * 0.25;
        this.previousWhite = white;
        this.previousBlue = blue;
        break;
      }
      default:
        shaped = 0;
    }
    return shaped * this.amplitude;
  }

  /** Advance the seeded generator and colour filter across missed sample frames. */
  advance(frames) {
    for (let index = 0; index < frames; index++) this.sample();
    this.nextFrame += frames;
  }

  /**
   * Restart the stream at `frame` after a gap too long to catch up exactly.
   *
   * The generator state is a pure function of the seed and the frame, so the same jump
   * gives the same samples. The colour filters restart from rest, and the amplitude rises
   * from silence over one ramp, so the re-anchor makes no click.
   */
  reanchor(frame) {
    this.state = reanchorState(this.initialSeed, frame);
    this.pinkB0 = 0;
    this.pinkB1 = 0;
    this.pinkB2 = 0;
    this.brownAcc = 0;
    this.previousWhite = 0;
    this.previousBlue = 0;
    this.amplitude = 0;
    this.rampRemaining = this.rampFrames;
    this.rampStep = this.targetAmplitude / this.rampFrames;
    this.nextFrame = frame;
  }

  /** Render seeded noise aligned to the host clock across stale worklet frames, and retire on stop. */
  process(_inputs, outputs) {
    if (!this.active) return false;
    // When a main-thread graph lock skips the pre-render worklet scope update,
    // currentFrame repeats the prior block while native nodes advance one block.
    const quantumFrame = Math.max(currentFrame, this.expectedFrame);
    const channels = outputs[0] ?? [];
    const frames = channels[0]?.length ?? 0;
    const gap = quantumFrame - this.nextFrame;
    if (gap > MAX_EXACT_CATCH_UP_FRAMES) this.reanchor(quantumFrame);
    else if (gap > 0) this.advance(gap);
    for (let frame = 0; frame < frames; frame++) {
      if (quantumFrame + frame < this.startFrame) {
        for (const channel of channels) channel[frame] = 0;
        continue;
      }
      const sample = this.sample();
      this.nextFrame += 1;
      for (const channel of channels) channel[frame] = sample;
    }
    this.expectedFrame = quantumFrame + frames;
    return true;
  }
}

registerProcessor("fluctara-noise-stream-v1", FluctaraNoiseStream);
