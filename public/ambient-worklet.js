// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Frame-addressed mono ambient PCM processor

/* global AudioWorkletProcessor, registerProcessor, currentFrame, sampleRate */

/** Consume transferred native PCM without generating or looping environmental sound. */
class AmbientProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.blocks = [];
    this.generation = -1;
    this.anchor = Infinity;
    this.origin = 0;
    this.end = 0;
    this.next = 0;
    this.last = 0;
    this.fade = 0;
    this.ramp = Math.round(sampleRate * 0.02);
    this.gain = 0;
    this.underruns = 0;
    this.lastConsumed = -1;
    this.reportAt = 0;
    this.stopped = false;
    this.starved = false;
    this.port.onmessage = ({ data }) => this.receive(data);
  }

  receive(data) {
    if (data.type === "stop") {
      this.stopped = true;
      this.blocks.length = 0;
    } else if (data.type === "reset" && Number.isSafeInteger(data.generation) && data.generation > this.generation &&
        Number.isSafeInteger(data.startFrame) && data.startFrame >= 0 &&
        Number.isSafeInteger(data.endFrame) && data.endFrame >= data.startFrame) {
      this.generation = data.generation;
      this.blocks.length = 0;
      this.anchor = Infinity;
      this.origin = data.startFrame;
      this.next = data.startFrame;
      this.end = data.endFrame;
      this.gain = 0;
      this.lastConsumed = -1;
      this.underruns = 0;
      this.starved = false;
    } else if (data.type === "chunk" && data.generation === this.generation &&
        data.startFrame === this.next && this.blocks.length < 4 &&
        data.pcm instanceof Float32Array && data.pcm.length > 0 && data.pcm.length <= sampleRate * 2 &&
        data.startFrame + data.pcm.length <= this.end) {
      this.blocks.push(data);
      this.next += data.pcm.length;
    } else if (data.type === "arm" && data.generation === this.generation &&
        Number.isSafeInteger(data.contextFrame) && data.contextFrame >= 0 &&
        Number.isSafeInteger(data.contentFrame) && data.contentFrame >= this.origin &&
        this.next - data.contentFrame >= Math.min(sampleRate * 4, this.end - data.contentFrame) &&
        data.contentFrame < this.end) {
      if (data.contextFrame < currentFrame) {
        this.port.postMessage({ type: "late", generation: this.generation });
      } else {
        this.anchor = data.contextFrame;
        this.origin = data.contentFrame;
        this.port.postMessage({ type: "armed", generation: this.generation });
      }
    }
  }

  process(_inputs, outputs) {
    const output = outputs[0][0];
    for (let i = 0; i < output.length; i++) {
      const frame = this.origin + currentFrame + i - this.anchor;
      let value = 0;
      let supplied = false;
      if (!this.stopped && this.starved && currentFrame + i >= this.anchor && frame < this.end) {
        this.underruns++;
      }
      if (!this.stopped && !this.starved && currentFrame + i >= this.anchor && frame < this.end) {
        while (this.blocks.length && frame >= this.blocks[0].startFrame + this.blocks[0].pcm.length) this.blocks.shift();
        const block = this.blocks[0];
        if (block && frame >= block.startFrame) {
          const sample = block.pcm[frame - block.startFrame];
          if (Number.isFinite(sample)) {
            this.gain = Math.min(1, this.gain + 1 / this.ramp);
            const endGain = Math.min(1, (this.end - frame - 1) / this.ramp);
            value = sample * this.gain * endGain;
            this.last = value;
            this.fade = this.ramp;
            this.lastConsumed = frame;
            supplied = true;
          }
        }
        if (!supplied) {
          this.underruns++;
          this.gain = 0;
          this.starved = true;
        }
      }
      if (!supplied && this.fade > 0) {
        value = this.last * (--this.fade / this.ramp);
      }
      output[i] = value;
    }
    if (currentFrame >= this.reportAt) {
      const frame = this.anchor === Infinity ? this.origin : Math.min(this.end, Math.max(this.origin, this.origin + currentFrame + output.length - this.anchor));
      this.port.postMessage({ type: "progress", generation: this.generation, contentFrame: frame,
        lastConsumedFrame: this.lastConsumed, underrunFrames: this.underruns, ended: frame >= this.end });
      this.reportAt = currentFrame + Math.round(sampleRate / 10);
    }
    return !this.stopped || this.fade > 0;
  }
}

registerProcessor("fluctara-ambient-stream-v1", AmbientProcessor);
