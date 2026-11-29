// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Zero-drop real-time AudioWorklet capture for guided acoustic loopback

/**
 * Zero-drop real-time AudioWorklet capture processor for guided acoustic round-trip loopback.
 *
 * Captures channel 0 (microphone) and channel 1 (silent probe reference tap) on the dedicated
 * audio render thread with zero per-quantum heap allocation, verifies exact `currentFrame`
 * continuity after probe onset, and transfers both buffers once the capture window finishes.
 */
class FluctaraLoopbackCaptureWorklet extends AudioWorkletProcessor {
  /**
   * Allocate capture buffers once outside `process()` and arm stop control messaging.
   * @param {{ processorOptions?: { maxSamples?: number, firstActiveIdx?: number, onsetThreshold?: number, totalCaptureSamples?: number } }} [options]
   */
  constructor(options) {
    super();
    const opts = options?.processorOptions ?? {};
    const maxSamples = Math.max(128, Math.trunc(Number(opts.maxSamples) || 240000));
    /** Sample offset of the first active reference sample. */
    this.firstActiveIdx = Math.max(0, Math.trunc(Number(opts.firstActiveIdx) || 0));
    /** Absolute sample amplitude used to detect reference onset. */
    this.onsetThreshold = Number(opts.onsetThreshold) > 0 ? Number(opts.onsetThreshold) : 0.025;
    /** Number of samples captured after reference onset. */
    this.totalCaptureSamples = Math.max(128, Math.trunc(Number(opts.totalCaptureSamples) || 144000));
    /** Preallocated recording of the microphone input. */
    this.mic = new Float32Array(maxSamples);
    /** Preallocated recording of the reference stream. */
    this.ref = new Float32Array(maxSamples);
    /** Next offset in the capture arrays. */
    this.off = 0;
    /** Absolute audio frame at the start of this capture. */
    this.startIdx = null;
    /** Most recent frame boundary used to check continuity. */
    this.lastFrame = null;
    /** Count of render discontinuities observed during capture. */
    this.frameGaps = 0;
    /** Whether processing has stopped for this capture. */
    this.stopped = false;
    this.port.onmessage = (event) => {
      if (event?.data?.type === "stop") {
        this.stopped = true;
      }
    };
  }

  /**
   * Capture one 128-sample dual-channel render quantum on the real-time audio thread.
   * @param {Float32Array[][]} inputs Channel 0 = microphone, channel 1 = probe reference tap.
   * @returns {boolean} True while capturing; false once complete, failed, or stopped.
   */
  process(inputs) {
    if (this.stopped) return false;
    const input = inputs[0];
    const mic = input && input[0];
    const ref = input && input[1];
    const frames = (ref && ref.length) || (mic && mic.length) || 128;
    if (this.startIdx !== null) {
      if (this.lastFrame !== null && currentFrame !== this.lastFrame + frames) {
        this.frameGaps += 1;
      }
      this.lastFrame = currentFrame;
    }

    const take = Math.min(this.mic.length - this.off, frames);
    if (take <= 0) {
      this.stopped = true;
      this.port.postMessage({
        type: "error",
        message: "Loopback reference probe was not observed within the capture window",
      });
      return false;
    }
    if (mic) {
      this.mic.set(mic.subarray(0, take), this.off);
    }
    if (ref) {
      this.ref.set(ref.subarray(0, take), this.off);
      if (this.startIdx === null) {
        for (let i = 0; i < take; i += 1) {
          if (Math.abs(ref[i]) >= this.onsetThreshold) {
            const computed = this.off + i - this.firstActiveIdx;
            if (computed < 0) {
              this.stopped = true;
              this.port.postMessage({
                type: "error",
                message: "Render-timeline alignment lost: probe playback started before capture began",
              });
              return false;
            }
            this.startIdx = computed;
            this.lastFrame = currentFrame;
            break;
          }
        }
      }
    }

    this.off += take;

    if (this.startIdx !== null && this.off >= this.startIdx + this.totalCaptureSamples) {
      this.stopped = true;
      this.port.postMessage(
        {
          type: "complete",
          startIdx: this.startIdx,
          frameGaps: this.frameGaps,
          mic: this.mic,
          ref: this.ref,
        },
        [this.mic.buffer, this.ref.buffer],
      );
      return false;
    }
    if (this.off >= this.mic.length) {
      this.stopped = true;
      this.port.postMessage({
        type: "error",
        message: "Loopback reference probe was not observed within the capture window",
      });
      return false;
    }
    return true;
  }
}

registerProcessor("fluctara-loopback-capture-v1", FluctaraLoopbackCaptureWorklet);
