// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Phase-custodied stereo tonal source.
/* global AudioWorkletProcessor, currentFrame, registerProcessor, sampleRate */

const TAU = Math.PI * 2;
const RAMP_SECONDS = 0.012;
/** Lowest tone the stream plays, in hertz. */
const MIN_TONE_HZ = 20;
/** Highest tone the stream plays, in hertz: the upper edge of hearing. */
const MAX_AUDIBLE_HZ = 20000;
/** Highest tone as a fraction of the sample rate, below Nyquist with filter room. */
const MAX_TONE_FRACTION_OF_RATE = 0.45;
/** Peak output ceiling, -1 dBFS: the amplitude is never set above it. */
const OUTPUT_CEILING = 10 ** (-1 / 20);

/**
 * Return a tone that lies in the audible band below 0.45 fs, or null for any other value.
 * @param {number} hz Requested tone in hertz.
 * @param {number} ceiling Highest playable tone at this sample rate.
 * @returns {number | null} The tone, or null when it is outside [20 Hz, ceiling].
 */
function audibleTone(hz, ceiling) {
  return Number.isFinite(hz) && hz >= MIN_TONE_HZ && hz <= ceiling ? hz : null;
}

/**
 * @typedef {object} TonalParameterRamp Mutable state of a per-sample linear transition.
 * @property {number} current Current parameter value.
 * @property {number} target Value to reach at the end of the transition.
 * @property {number} step Increment to apply on the next sample.
 * @property {number} remaining Sample count left before the transition completes.
 */

/**
 * @typedef {object} TonalInitialPhase Oscillator phases checked once, in radians within [0, 2π).
 * @property {number} leftRad Starting phase of the left carrier.
 * @property {number} rightRad Starting phase of the right carrier.
 * @property {number} pulseRad Starting phase of the pulse envelope.
 */

/**
 * Deterministic per-sample linear parameter smoother mirroring Rust LinearParameterRamp.
 * @returns {TonalParameterRamp} Ramp initialised at rest.
 */
function makeRamp(initial) {
  return { current: initial, target: initial, step: 0, remaining: 0 };
}

/** Retarget a linear ramp across `frames` samples without resetting an identical target. */
function retargetRamp(ramp, target, frames) {
  if (target === ramp.target) return;
  const n = Math.max(1, frames);
  ramp.target = target;
  ramp.remaining = n;
  ramp.step = (target - ramp.current) / n;
}

/** Advance one sample and land on the exact target when complete. */
function stepRamp(ramp) {
  if (ramp.remaining > 0) {
    ramp.remaining -= 1;
    ramp.current = ramp.remaining === 0 ? ramp.target : ramp.current + ramp.step;
  }
  return ramp.current;
}

/**
 * Consume a gap in constant time and sum the values stepRamp would emit.
 * Step one is current + step. After the glide, every frame uses the target.
 * @param {TonalParameterRamp} ramp Frequency or gain transition.
 * @param {number} frames Missed sample count.
 * @returns {number} Sum of parameter values over the missed samples.
 */
function skipRamp(ramp, frames) {
  if (ramp.remaining === 0) return ramp.current * frames;
  const steps = Math.min(frames, ramp.remaining);
  const sum = steps * ramp.current + ramp.step * steps * (steps + 1) / 2;
  ramp.remaining -= steps;
  ramp.current = ramp.remaining === 0 ? ramp.target : ramp.current + ramp.step * steps;
  return sum + (frames - steps) * ramp.target;
}

class FluctaraTonalStream extends AudioWorkletProcessor {
  /** Retain the authored start frame and independent stereo/pulse phase cursor. */
  constructor(options) {
    super();
    this.config = options.processorOptions?.config ?? {};
    const { leftRad = 0, rightRad = 0, pulseRad = 0 } = options.processorOptions?.initialPhase ?? {};
    for (const angle of [leftRad, rightRad, pulseRad]) {
      if (!Number.isFinite(angle) || angle < 0 || angle >= TAU) {
        throw new RangeError("Invalid tonal initial phase: expected radians in [0, 2π)");
      }
    }
    /** @type {TonalInitialPhase} Validated phases that every start restores. */
    this.initialPhase = { leftRad, rightRad, pulseRad };
    this.startFrame = Math.max(
      0,
      Math.trunc(Number(options.processorOptions?.startFrame) || 0),
    );
    /** Sample count for each parameter ramp. */
    this.rampFrames = Math.max(1, Math.round(RAMP_SECONDS * sampleRate));
    /** Highest playable tone at this sample rate: min(20 kHz, 0.45 fs). */
    this.toneCeiling = Math.min(MAX_AUDIBLE_HZ, MAX_TONE_FRACTION_OF_RATE * sampleRate);
    const left = audibleTone(Number(this.config.leftHz), this.toneCeiling);
    const right = audibleTone(Number(this.config.rightHz), this.toneCeiling);
    /**
     * True while either oscillator lacks an in-band tone: the voice is silent until updates
     * have given both oscillators a tone inside the band.
     */
    this.outOfBand = left === null || right === null;
    /** Ramp for the left oscillator frequency. */
    this.leftHz = makeRamp(left ?? 0);
    /** Ramp for the right oscillator frequency. */
    this.rightHz = makeRamp(right ?? 0);
    /** Ramp for the pulse modulation frequency. */
    this.pulseHz = makeRamp(Math.max(0, Number(this.config.pulseHz) || 0));
    /** The level asked for, held at -1 dBFS; it applies once the voice is in band. */
    this.requestedAmplitude = Math.min(
      OUTPUT_CEILING,
      Math.max(0, Number(this.config.amplitude) || 0),
    );
    /** Ramp for the oscillator output gain: the requested level in band, otherwise 0. */
    this.amplitude = makeRamp(this.outOfBand ? 0 : this.requestedAmplitude);
    this.active = true;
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
      if (event.data?.type === "update") this.applyUpdate(event.data);
    };
  }

  /**
   * Smoothly retune across the 12 ms ramp.
   *
   * A tone outside [20 Hz, min(20 kHz, 0.45 fs)] is ignored and the oscillator keeps its
   * tone: clamping a stray value would play a loud tone at the band edge instead. An
   * amplitude outside 0-1 is ignored, and the level is held at -1 dBFS. A voice that
   * started out of band becomes audible once updates have given both oscillators an
   * in-band tone. This limits the oscillator tones; an isochronic pulse still adds
   * sidebands around its carrier.
   */
  applyUpdate(data) {
    const nyquist = sampleRate * 0.5;
    const left = audibleTone(Number(data.leftHz), this.toneCeiling);
    const right = audibleTone(Number(data.rightHz), this.toneCeiling);
    const pulse = Number(data.pulseHz);
    const amp = Number(data.amplitude);
    // An oscillator that had no in-band tone starts directly on its first legal tone: it is
    // muted then, so the jump is silent, and gliding up from 0 Hz would pass through
    // excluded frequencies while the gain rises. In-band retuning keeps its glide.
    if (left !== null) this.leftHz = this.retune(this.leftHz, left);
    if (right !== null) this.rightHz = this.retune(this.rightHz, right);
    if (Number.isFinite(pulse) && pulse >= 0 && pulse <= nyquist) retargetRamp(this.pulseHz, pulse, this.rampFrames);
    if (Number.isFinite(amp) && amp >= 0 && amp <= 1) {
      this.requestedAmplitude = Math.min(OUTPUT_CEILING, amp);
    }
    this.outOfBand =
      audibleTone(this.leftHz.target, this.toneCeiling) === null ||
      audibleTone(this.rightHz.target, this.toneCeiling) === null;
    retargetRamp(this.amplitude, this.outOfBand ? 0 : this.requestedAmplitude, this.rampFrames);
  }

  /**
   * Retune one oscillator: glide when it is already in band, otherwise start on the tone.
   * @param {TonalParameterRamp} ramp The oscillator's frequency ramp.
   * @param {number} tone A tone inside the band.
   * @returns {TonalParameterRamp} The ramp to use from the next sample.
   */
  retune(ramp, tone) {
    if (audibleTone(ramp.current, this.toneCeiling) === null) return makeRamp(tone);
    retargetRamp(ramp, tone, this.rampFrames);
    return ramp;
  }

  /** Restore the initial phase at the authored sample-clock anchor. */
  reset() {
    this.leftPhase = this.initialPhase.leftRad;
    this.rightPhase = this.initialPhase.rightRad;
    this.pulsePhase = this.initialPhase.pulseRad;
    this.leftHz = makeRamp(this.leftHz.target);
    this.rightHz = makeRamp(this.rightHz.target);
    this.pulseHz = makeRamp(this.pulseHz.target);
    this.amplitude = makeRamp(this.amplitude.target);
    this.nextFrame = this.startFrame;
    this.expectedFrame = 0;
  }

  /** Evaluate the existing duty-cycle envelope, with bounded cosine edge smoothing. */
  pulseEnvelope(pulseHz) {
    const duty = Math.min(1, Math.max(0, Number(this.config.dutyCycle) || 0));
    const cycle = ((this.pulsePhase / TAU) % 1 + 1) % 1;
    const edgeFraction = Math.min(
      (Math.max(0, Number(this.config.edgeSamples) || 0) / sampleRate) * pulseHz,
      duty * 0.5,
    );
    if (cycle >= duty) return 0;
    if (edgeFraction > 0 && cycle < edgeFraction) {
      return 0.5 * (1 - Math.cos((Math.PI * cycle) / edgeFraction));
    }
    if (edgeFraction > 0 && cycle > duty - edgeFraction) {
      return 0.5 * (1 - Math.cos((Math.PI * (duty - cycle)) / edgeFraction));
    }
    return 1;
  }

  /** Integrate the summed frequencies for one emitted sample or a skipped interval. */
  advance(frames, leftSum, rightSum, pulseSum) {
    this.leftPhase = (this.leftPhase + (TAU * leftSum) / sampleRate) % TAU;
    this.rightPhase = (this.rightPhase + (TAU * rightSum) / sampleRate) % TAU;
    this.pulsePhase = (this.pulsePhase + (TAU * pulseSum) / sampleRate) % TAU;
    this.nextFrame += frames;
  }

  /** Emit stereo PCM aligned to the actual clock, including stale worklet-scope frames. */
  process(_inputs, outputs) {
    if (!this.active) return false;
    // When a main-thread graph lock skips the pre-render worklet scope update,
    // currentFrame repeats the prior block while native nodes advance one block.
    const quantumFrame = Math.max(currentFrame, this.expectedFrame);
    const channels = outputs[0] ?? [];
    const frames = channels[0]?.length ?? 0;
    if (quantumFrame > this.nextFrame) {
      const gap = quantumFrame - this.nextFrame;
      skipRamp(this.amplitude, gap);
      this.advance(gap, skipRamp(this.leftHz, gap), skipRamp(this.rightHz, gap), skipRamp(this.pulseHz, gap));
    }
    for (let frame = 0; frame < frames; frame++) {
      if (quantumFrame + frame < this.startFrame) {
        for (const channel of channels) channel[frame] = 0;
        continue;
      }
      const leftHz = stepRamp(this.leftHz);
      const rightHz = stepRamp(this.rightHz);
      const pulseHz = stepRamp(this.pulseHz);
      const amplitude = stepRamp(this.amplitude);
      const kind = this.config.kind;
      const envelope = kind === "isochronic" ? this.pulseEnvelope(pulseHz) : 1;
      const rawLeft = Math.sin(this.leftPhase) * amplitude * envelope;
      const rawRight = Math.sin(this.rightPhase) * amplitude * envelope;
      let left = rawLeft;
      let right = rawRight;
      if (kind === "monaural") {
        left = (rawLeft + rawRight) * 0.5;
        right = left;
      } else if (kind === "spatial_am") {
        const depth = Math.min(1, Math.max(0, Number(this.config.modulationDepth) || 0));
        const offset = Number(this.config.interauralPhaseOffsetRad) || 0;
        left = rawLeft * (1 - depth + depth * 0.5 * (1 + Math.cos(this.pulsePhase)));
        right = rawRight * (1 - depth + depth * 0.5 * (1 + Math.cos(this.pulsePhase + offset)));
      }
      if (channels[0]) channels[0][frame] = left;
      if (channels[1]) channels[1][frame] = right;
      for (let channel = 2; channel < channels.length; channel++) {
        channels[channel][frame] = (left + right) * 0.5;
      }
      this.advance(1, leftHz, rightHz, pulseHz);
    }
    this.expectedFrame = quantumFrame + frames;
    return true;
  }
}

registerProcessor("fluctara-tonal-stream-v1", FluctaraTonalStream);
