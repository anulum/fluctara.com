// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Phase-custodied stereo tonal source.
/* global AudioWorkletProcessor, currentFrame, registerProcessor, sampleRate */

const TAU = Math.PI * 2;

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
    };
  }

  /** Restore the initial phase at the authored sample-clock anchor. */
  reset() {
    this.leftPhase = Number(this.initialPhase.leftRad) || 0;
    this.rightPhase = Number(this.initialPhase.rightRad) || 0;
    this.pulsePhase = Number(this.initialPhase.pulseRad) || 0;
    this.nextFrame = this.startFrame;
    this.lastQuantumFrame = -1;
    this.cachedOutput = [];
  }

  /** Evaluate the existing duty-cycle envelope, with bounded cosine edge smoothing. */
  pulseEnvelope() {
    const duty = Math.min(1, Math.max(0, Number(this.config.dutyCycle) || 0));
    const pulseHz = Math.max(0, Number(this.config.pulseHz) || 0);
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
  advance(frames = 1) {
    this.leftPhase = (this.leftPhase + (TAU * this.config.leftHz * frames) / sampleRate) % TAU;
    this.rightPhase = (this.rightPhase + (TAU * this.config.rightHz * frames) / sampleRate) % TAU;
    this.pulsePhase = (this.pulsePhase + (TAU * this.config.pulseHz * frames) / sampleRate) % TAU;
    this.nextFrame += frames;
  }

  /** Emit stereo PCM aligned to the actual clock, including late native graph construction. */
  process(_inputs, outputs) {
    if (!this.active) return false;
    const quantumFrame = currentFrame;
    const channels = outputs[0] ?? [];
    const frames = channels[0]?.length ?? 0;
    // A graph update can request the same quantum twice. It owns one phase
    // advance, so replay the original PCM instead of consuming another block.
    if (this.lastQuantumFrame === quantumFrame) {
      if (this.cachedOutput.length !== channels.length ||
          this.cachedOutput.some((channel, index) => channel.length !== channels[index].length)) return false;
      for (let channel = 0; channel < channels.length; channel++) channels[channel].set(this.cachedOutput[channel]);
      return true;
    }
    const amplitude = Math.min(1, Math.max(0, Number(this.config.amplitude) || 0));
    if (quantumFrame > this.nextFrame) this.advance(quantumFrame - this.nextFrame);
    for (let frame = 0; frame < frames; frame++) {
      if (quantumFrame + frame < this.startFrame) {
        for (const channel of channels) channel[frame] = 0;
        continue;
      }
      const envelope = this.config.kind === "isochronic" ? this.pulseEnvelope() : 1;
      const left = Math.sin(this.leftPhase) * amplitude * envelope;
      const right = Math.sin(this.rightPhase) * amplitude * envelope;
      if (channels[0]) channels[0][frame] = left;
      if (channels[1]) channels[1][frame] = right;
      for (let channel = 2; channel < channels.length; channel++) {
        channels[channel][frame] = (left + right) * 0.5;
      }
      this.advance();
    }
    this.lastQuantumFrame = quantumFrame;
    if (this.cachedOutput.length !== channels.length ||
        this.cachedOutput.some((channel, index) => channel.length !== channels[index].length)) {
      this.cachedOutput = channels.map(channel => channel.slice());
    } else {
      for (let channel = 0; channel < channels.length; channel++) this.cachedOutput[channel].set(channels[channel]);
    }
    return true;
  }
}

registerProcessor("fluctara-tonal-stream-v1", FluctaraTonalStream);
