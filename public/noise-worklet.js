// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Bounded continuous environmental-noise worklet.
/* global AudioWorkletProcessor, currentFrame, registerProcessor */

/** Emit seeded environmental noise at the host audio clock, sharing each sample across output channels. */
class FluctaraNoiseStream extends AudioWorkletProcessor {
  /** Bind the supplied seed, colour and amplitude and accept stop, reset and frame-arming messages. */
  constructor(options) {
    super();
    const config = options.processorOptions ?? {};
    this.initialSeed = (Number(config.seed) >>> 0) || 0x6d2b79f5;
    this.color = config.color ?? "pink";
    this.amplitude = Math.min(1, Math.max(0, Number(config.amplitude) || 0));
    this.active = true;
    this.startFrame = 0;
    this.reset();
    this.port.onmessage = (event) => {
      if (event.data?.type === "stop") this.active = false;
      if (event.data?.type === "reset") this.reset();
      if (event.data?.type === "arm") {
        this.startFrame = Math.max(0, Math.trunc(Number(event.data.startFrame) || 0));
        this.reset();
      }
    };
  }

  /** Restore the initial random/filter state and invalidate the previously rendered clock quantum. */
  reset() {
    this.state = this.initialSeed;
    this.pinkB0 = 0;
    this.pinkB1 = 0;
    this.pinkB2 = 0;
    this.brownAcc = 0;
    this.previousWhite = 0;
    this.previousBlue = 0;
    this.lastQuantumFrame = -1;
    this.cachedOutput = [];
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

  /** Shape one seeded sample with the selected colour filter and configured amplitude. */
  sample() {
    const white = this.white();
    let shaped;
    switch (this.color) {
      case "white":
        shaped = white;
        break;
      case "pink":
        this.pinkB0 = 0.99765 * this.pinkB0 + white * 0.099046;
        this.pinkB1 = 0.963 * this.pinkB1 + white * 0.2965164;
        this.pinkB2 = 0.57 * this.pinkB2 + white * 1.0526913;
        shaped = (this.pinkB0 + this.pinkB1 + this.pinkB2 + white * 0.1848) * 0.11;
        break;
      case "brown":
        this.brownAcc = Math.min(1, Math.max(-1, this.brownAcc + white * 0.02));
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

  /** Render a clock quantum once, replay its cached channels on repeated pulls, and retire on stop. */
  process(_inputs, outputs) {
    if (!this.active) return false;
    const quantumFrame = currentFrame;
    const channels = outputs[0] ?? [];
    const frames = channels[0]?.length ?? 0;
    // Repeated rendering of one clock quantum must not consume new random state.
    if (this.lastQuantumFrame === quantumFrame) {
      if (this.cachedOutput.length !== channels.length ||
          this.cachedOutput.some((channel, index) => channel.length !== channels[index].length)) return false;
      for (let channel = 0; channel < channels.length; channel++) channels[channel].set(this.cachedOutput[channel]);
      return true;
    }
    for (let frame = 0; frame < frames; frame++) {
      if (quantumFrame + frame < this.startFrame) {
        for (const channel of channels) channel[frame] = 0;
        continue;
      }
      const sample = this.sample();
      for (const channel of channels) channel[frame] = sample;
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

registerProcessor("fluctara-noise-stream-v1", FluctaraNoiseStream);
