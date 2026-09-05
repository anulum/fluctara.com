// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Frame-bounded stereo player capture with silent physical output
/* global AudioWorkletProcessor, registerProcessor, sampleRate, currentFrame */
class PlanCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.capture = null;
    this.port.onmessage = ({ data }) => {
      if (this.capture || !Number.isSafeInteger(data.start) || data.start < currentFrame ||
          !Number.isSafeInteger(data.frames) || data.frames < 1 || data.frames > sampleRate * 40) {
        this.port.postMessage({ error: "Invalid or late capture window" });
        return;
      }
      this.capture = { start: data.start, frames: data.frames, count: 0,
        left: new Float32Array(data.frames), right: new Float32Array(data.frames) };
    };
  }
  process(inputs) {
    const capture = this.capture;
    if (!capture) return true;
    const start = Math.max(currentFrame, capture.start);
    const end = Math.min(currentFrame + 128, capture.start + capture.frames);
    for (let frame = start; frame < end; frame++) {
      const offset = frame - capture.start;
      capture.left[offset] = inputs[0]?.[0]?.[frame - currentFrame] ?? 0;
      capture.right[offset] = inputs[0]?.[1]?.[frame - currentFrame] ?? 0;
      capture.count++;
    }
    if (capture.count === capture.frames) {
      this.port.postMessage(capture, [capture.left.buffer, capture.right.buffer]);
      this.capture = null;
    }
    return true;
  }
}
registerProcessor("session-plan-capture", PlanCapture);
