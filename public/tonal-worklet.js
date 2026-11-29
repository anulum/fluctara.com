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

/**
 * @typedef {object} TonalParameterRamp Mutable state of a per-sample linear transition.
 * @property {number} current Current parameter value.
 * @property {number} target Value to reach at the end of the transition.
 * @property {number} step Increment to apply on the next sample.
 * @property {number} remaining Sample count left before the transition completes.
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

class FluctaraTonalStream extends AudioWorkletProcessor {
  /** Retain the authored start frame and independent stereo/pulse phase cursor. */
  constructor(options) {
    super();
    this.config = options.processorOptions?.config ?? {};
    this.initialPhase = options.processorOptions?.initialPhase ?? {};
    this.startFrame = Math.max(
      0,
      Math.trunc(Number(options.processorOptions?.startFrame) || 0),
    );
    /** Sample count for each parameter ramp. */
    this.rampFrames = Math.max(1, Math.round(RAMP_SECONDS * sampleRate));
    /** Ramp for the left oscillator frequency. */
    this.leftHz = makeRamp(Number(this.config.leftHz) || 0);
    /** Ramp for the right oscillator frequency. */
    this.rightHz = makeRamp(Number(this.config.rightHz) || 0);
    /** Ramp for the pulse modulation frequency. */
    this.pulseHz = makeRamp(Math.max(0, Number(this.config.pulseHz) || 0));
    /** Ramp for the oscillator output gain. */
    this.amplitude = makeRamp(Math.min(1, Math.max(0, Number(this.config.amplitude) || 0)));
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

  /** Smoothly retune finite in-range rates and amplitude across the 12 ms ramp. */
  applyUpdate(data) {
    const nyquist = sampleRate * 0.5;
    const left = Number(data.leftHz);
    const right = Number(data.rightHz);
    const pulse = Number(data.pulseHz);
    const amp = Number(data.amplitude);
    if (Number.isFinite(left) && left > 0 && left <= nyquist) retargetRamp(this.leftHz, left, this.rampFrames);
    if (Number.isFinite(right) && right > 0 && right <= nyquist) retargetRamp(this.rightHz, right, this.rampFrames);
    if (Number.isFinite(pulse) && pulse >= 0 && pulse <= nyquist) retargetRamp(this.pulseHz, pulse, this.rampFrames);
    if (Number.isFinite(amp) && amp >= 0 && amp <= 1) retargetRamp(this.amplitude, amp, this.rampFrames);
  }

  /** Restore the initial phase at the authored sample-clock anchor. */
  reset() {
    this.leftPhase = Number(this.initialPhase.leftRad) || 0;
    this.rightPhase = Number(this.initialPhase.rightRad) || 0;
    this.pulsePhase = Number(this.initialPhase.pulseRad) || 0;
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

  /** Advance across emitted or missed frames without restarting the authored oscillator. */
  advance(frames = 1, leftHz = this.leftHz.current, rightHz = this.rightHz.current, pulseHz = this.pulseHz.current) {
    this.leftPhase = (this.leftPhase + (TAU * leftHz * frames) / sampleRate) % TAU;
    this.rightPhase = (this.rightPhase + (TAU * rightHz * frames) / sampleRate) % TAU;
    this.pulsePhase = (this.pulsePhase + (TAU * pulseHz * frames) / sampleRate) % TAU;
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
    if (quantumFrame > this.nextFrame) this.advance(quantumFrame - this.nextFrame);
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
