// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Frame-addressed ambient PCM processor

/* global AudioWorkletProcessor, registerProcessor, currentFrame, sampleRate */

/** Consume transferred native PCM without generating or looping environmental sound. */
class AmbientProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    /** Fixed four-slot circular buffer holding queued native PCM chunks. */
    this.blocks = [null, null, null, null];
    /** Ring index of the oldest queued chunk. */
    this.head = 0;
    /** Number of chunks currently retained in the circular buffer. */
    this.count = 0;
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
    /** Earliest context frame not yet rendered in this generation. */
    this.expectedFrame = 0;
    this.reportAt = 0;
    this.stopped = false;
    this.starved = false;
    this.port.onmessage = ({ data }) => this.receive(data);
  }

  receive(data) {
    if (data.type === "stop") {
      this.stopped = true;
      this.blocks.fill(null);
      this.head = 0;
      this.count = 0;
    } else if (data.type === "reset" && Number.isSafeInteger(data.generation) && data.generation > this.generation &&
        Number.isSafeInteger(data.startFrame) && data.startFrame >= 0 &&
        Number.isSafeInteger(data.endFrame) && data.endFrame >= data.startFrame) {
      this.generation = data.generation;
      this.blocks.fill(null);
      this.head = 0;
      this.count = 0;
      this.anchor = Infinity;
      this.expectedFrame = 0;
      this.reportAt = 0;
      this.origin = data.startFrame;
      this.next = data.startFrame;
      this.end = data.endFrame;
      this.gain = 0;
      this.lastConsumed = -1;
      this.underruns = 0;
      this.starved = false;
    } else if (data.type === "chunk" && data.generation === this.generation &&
        data.startFrame === this.next && this.count < 4 &&
        data.pcm instanceof Float32Array && data.pcm.length > 0 && data.pcm.length <= sampleRate * 2 &&
        data.startFrame + data.pcm.length <= this.end) {
      this.blocks[(this.head + this.count) & 3] = data;
      this.count++;
      this.next += data.pcm.length;
    } else if (data.type === "arm" && data.generation === this.generation &&
        Number.isSafeInteger(data.contextFrame) && data.contextFrame >= 0 &&
        Number.isSafeInteger(data.contentFrame) && data.contentFrame >= this.origin &&
        this.next - data.contentFrame >= Math.min(sampleRate * 4, this.end - data.contentFrame) &&
        data.contentFrame < this.end) {
      if (data.contextFrame < Math.max(currentFrame, this.expectedFrame) ||
          data.contentFrame <= this.lastConsumed) {
        this.port.postMessage({ type: "late", generation: this.generation });
      } else {
        this.anchor = data.contextFrame;
        this.origin = data.contentFrame;
        this.port.postMessage({ type: "armed", generation: this.generation });
      }
    }
  }

  process(_inputs, outputs) {
    const channels = outputs[0];
    const frames = channels[0].length;
    // Preserve real forward gaps but never replay samples on a stale context clock.
    const start = Math.max(currentFrame, this.expectedFrame);
    this.expectedFrame = start + frames;
    for (let i = 0; i < frames; i++) {
      const frame = this.origin + start + i - this.anchor;
      let value = 0;
      let supplied = false;
      if (!this.stopped && this.starved && start + i >= this.anchor && frame < this.end) {
        this.underruns++;
      }
      if (!this.stopped && !this.starved && start + i >= this.anchor && frame < this.end) {
        while (this.count > 0 && frame >= this.blocks[this.head].startFrame + this.blocks[this.head].pcm.length) {
          this.blocks[this.head] = null;
          this.head = (this.head + 1) & 3;
          this.count--;
        }
        const block = this.count > 0 ? this.blocks[this.head] : null;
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
      for (let c = 0; c < channels.length; c++) {
        channels[c][i] = value;
      }
    }
    if (start >= this.reportAt) {
      const frame = this.anchor === Infinity ? this.origin : Math.min(this.end, Math.max(this.origin, this.origin + this.expectedFrame - this.anchor));
      this.port.postMessage({ type: "progress", generation: this.generation, contentFrame: frame,
        lastConsumedFrame: this.lastConsumed, underrunFrames: this.underruns, ended: frame >= this.end });
      this.reportAt = start + Math.round(sampleRate / 10);
    }
    return !this.stopped || this.fade > 0;
  }
}

registerProcessor("fluctara-ambient-stream-v1", AmbientProcessor);
