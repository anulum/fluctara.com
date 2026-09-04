// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Bounded silent browser PCM capture sink
/* global AudioWorkletProcessor, registerProcessor, sampleRate, currentFrame */
class AmbientCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.pcm = new Float32Array(sampleRate * 10);
    this.length = 0;
    this.start = -1;
    this.port.onmessage = () => {
      this.port.postMessage({ start: this.start, pcm: this.pcm.slice(0, this.length) });
    };
  }
  process(inputs) {
    if (this.start < 0) this.start = currentFrame;
    const input = inputs[0]?.[0];
    const count = Math.min(128, this.pcm.length - this.length);
    if (input) this.pcm.set(input.subarray(0, count), this.length);
    this.length += count;
    return true;
  }
}
registerProcessor("ambient-test-capture", AmbientCapture);
