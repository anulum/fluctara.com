// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Sample-accurate ISO vibration-dose limiter for the tactile stem.
/* global AudioWorkletProcessor, registerProcessor, sampleRate */

/** Name the processor registers under. */
const PROCESSOR_NAME = "fluctara-tactile-dose-v1";
/** Largest render quantum the WebAssembly limiter accepts per call. */
const MAX_FRAMES = 1024;
/** Render quanta between two routine dose reports (about 85 ms at 48 kHz). */
const REPORT_EVERY_QUANTA = 32;
/** Status codes the WebAssembly limiter returns, by name. */
const STATUS_NAMES = ["nominal", "tapering", "limit_reached"];

/**
 * Instantiate the compiled worklet engine; it has no JavaScript imports.
 * @param {WebAssembly.Module} wasmModule Structured-cloned WebAssembly module.
 * @returns {Record<string, Function | WebAssembly.Memory>} The module's exports.
 */
function instantiate(wasmModule) {
  return new WebAssembly.Instance(wasmModule, {}).exports;
}

/**
 * The tactile stem's last node before the transducer. Each render quantum passes through the
 * Rust ISO 2631-1 / ISO 5349-1 dose limiter in WebAssembly: the signal with the listener's level,
 * the safety scale and the ceiling applied is counted, then scaled by a dose taper that never
 * rises and reaches silence at the daily exposure limit value. Any refusal outputs silence.
 */
class FluctaraTactileDoseWorklet extends AudioWorkletProcessor {
  /**
   * @param {{processorOptions?: Record<string, unknown>}} [options] Worklet construction options.
   */
  constructor(options) {
    super();
    const settings = options?.processorOptions ?? {};
    if (!(settings.wasmModule instanceof WebAssembly.Module)) {
      throw new TypeError("tactile-dose-worklet requires a compiled WebAssembly.Module");
    }
    /** Exports of the worklet engine. */
    this.wasm = instantiate(settings.wasmModule);
    /** Limiter handle, or `0` when the configuration was refused. */
    this.handle = this.wasm.tactile_dose_create(
      sampleRate,
      Number(settings.weightingCode),
      Number(settings.calibrationMS2PerFs ?? 0),
      Number(settings.proxyEavA8Fs),
      Number(settings.proxyElvA8Fs),
    );
    /** Whether the node still renders. */
    this.alive = true;
    /** Render quanta since the last dose report. */
    this.quantaSinceReport = 0;
    /** Status code of the last report. */
    this.lastStatus = -1;
    /** Float32 view of the limiter's staging buffer. */
    this.staging = null;
    this.port.onmessage = (event) => this.receive(event.data);
    if (this.handle === 0) {
      this.port.postMessage({ type: "refused" });
    }
  }

  /**
   * Apply a message from the controller: a gain cap, or a stop.
   * @param {{type?: string, value?: number}} message Controller message.
   */
  receive(message) {
    if (message?.type === "cap" && this.handle !== 0) {
      this.wasm.tactile_dose_set_cap(this.handle, Number(message.value));
    } else if (message?.type === "stop") {
      if (this.handle !== 0) {
        this.wasm.tactile_dose_destroy(this.handle);
        this.handle = 0;
      }
      this.alive = false;
    }
  }

  /**
   * Return a view of the staging buffer, rebinding it if linear memory was replaced.
   * @returns {Float32Array} The limiter's `1024`-frame staging buffer.
   */
  stagingView() {
    if (this.staging === null || this.staging.buffer !== this.wasm.memory.buffer) {
      const ptr = this.wasm.tactile_dose_staging_ptr(this.handle);
      this.staging = new Float32Array(this.wasm.memory.buffer, ptr, MAX_FRAMES);
    }
    return this.staging;
  }

  /**
   * Post the dose when its status changed or a report is due.
   * @param {boolean} force Report even when nothing changed.
   */
  report(force) {
    const status = this.wasm.tactile_dose_status_code(this.handle);
    this.quantaSinceReport += 1;
    if (!force && status === this.lastStatus && this.quantaSinceReport < REPORT_EVERY_QUANTA) {
      return;
    }
    this.quantaSinceReport = 0;
    this.lastStatus = status;
    const estimated = this.wasm.tactile_dose_estimated_a8_m_s2(this.handle);
    this.port.postMessage({
      type: "dose",
      status: STATUS_NAMES[status],
      taper: this.wasm.tactile_dose_taper(this.handle),
      framesCounted: this.wasm.tactile_dose_frames_processed(this.handle),
      weightedA8Fs: this.wasm.tactile_dose_weighted_a8_fs(this.handle),
      estimatedA8MS2: Number.isNaN(estimated) ? null : estimated,
    });
  }

  /**
   * Limit one render quantum of the mono tactile signal into every output channel.
   * @param {Float32Array[][]} inputs Input buses; the first channel of the first is the stem.
   * @param {Float32Array[][]} outputs Output buses; every channel of the first receives the result.
   * @returns {boolean} Whether the node keeps rendering.
   */
  process(inputs, outputs) {
    const channels = outputs[0];
    if (!this.alive) return false;
    const frames = channels[0].length;
    if (this.handle === 0 || frames > MAX_FRAMES) {
      for (const channel of channels) channel.fill(0);
      return true;
    }
    const staging = this.stagingView();
    const input = inputs[0]?.[0];
    if (input) {
      staging.set(input.subarray(0, frames));
    } else {
      staging.fill(0, 0, frames);
    }
    this.wasm.tactile_dose_process(this.handle, frames);
    for (const channel of channels) channel.set(staging.subarray(0, frames));
    this.report(this.lastStatus === -1);
    return true;
  }
}

registerProcessor(PROCESSOR_NAME, FluctaraTactileDoseWorklet);
