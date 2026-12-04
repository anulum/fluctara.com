// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Local-only WebAssembly vocal toning and Bhramari biofeedback AudioWorklet
/* global AudioWorkletProcessor, registerProcessor, sampleRate */

// Zero raw microphone PCM leaves this processor; only 12 scalar descriptors are posted.

/** No-op stub for unused main-thread WASM host imports inside AudioWorkletGlobalScope. */
const STUB = () => 0;

/**
 * Instantiate the compiled WebAssembly module inside AudioWorkletGlobalScope.
 * @param {WebAssembly.Module} mod Structured-cloned WebAssembly module.
 * @returns {Record<string, unknown>} Exported WASM functions and linear memory.
 */
function initWasm(mod) {
  const imp = {};
  let mem = null;
  const onThrow = (ptr, len) => {
    const msg = mem && len > 0 ? String.fromCharCode(...new Uint8Array(mem.buffer, ptr >>> 0, len >>> 0)) : "WASM panic";
    throw new Error(msg);
  };
  for (const e of WebAssembly.Module.imports(mod)) {
    imp[e.module] ??= {};
    imp[e.module][e.name] = e.name.includes("__wbindgen_throw") ? onThrow : STUB;
  }
  const ex = new WebAssembly.Instance(mod, imp).exports;
  if (ex.memory instanceof WebAssembly.Memory) mem = ex.memory;
  return ex;
}

/** Local-only WebAssembly vocal toning and Bhramari humming AudioWorklet processor. */
class FluctaraVocalBiofeedbackProcessor extends AudioWorkletProcessor {
  /**
   * @param {{processorOptions?: {wasmModule?: unknown, targetHz?: unknown, lockToleranceCents?: unknown}}} opts Worklet options.
   */
  constructor(opts) {
    super();
    const p = opts?.processorOptions ?? {};
    if (!(p.wasmModule instanceof WebAssembly.Module)) throw new Error("Missing WebAssembly.Module");
    const hz = Number.isFinite(Number(p.targetHz)) ? Number(p.targetHz) : 136.1;
    const tol = Number.isFinite(Number(p.lockToleranceCents)) ? Number(p.lockToleranceCents) : 35;
    /** Exported WASM ABI functions and memory. */
    this._w = initWasm(p.wasmModule);
    /** Active 1-based WASM vocal tracker handle. */
    this._h = this._w.vocal_worklet_create(sampleRate, hz, tol) >>> 0;
    if (this._h === 0) throw new Error("Invalid sample rate or target pitch");
    /** Max staging samples per process call. */
    this._max = this._w.vocal_worklet_max_staging_samples() >>> 0;
    /** Linear-memory byte offset of the `f64` input staging buffer. */
    this._ip = this._w.vocal_worklet_input_ptr(this._h) >>> 0;
    /** Linear-memory byte offset of the 12-channel telemetry slice. */
    this._tp = this._w.vocal_worklet_telemetry_ptr(this._h) >>> 0;
    /** Cached linear memory ArrayBuffer reference. */
    this._b = null;
    /** Cached `Float64Array` input staging view. */
    this._iv = null;
    /** Cached `Float64Array` telemetry view. */
    this._tv = null;
    /** Teardown flag set on main-thread `stop`. */
    this._s = false;
    this.port.onmessage = (e) => this._msg(e.data);
  }

  /** Rebind typed views whenever linear memory grows. */
  _bind() {
    const buf = this._w.memory.buffer;
    if (buf !== this._b) {
      this._b = buf;
      this._iv = new Float64Array(buf, this._ip, this._max);
      this._tv = new Float64Array(buf, this._tp, 12);
    }
  }

  /**
   * Handle main-thread commands (`target`, `reset`, `stop`).
   * @param {unknown} m Command message.
   */
  _msg(m) {
    if (!m || typeof m !== "object" || this._s) return;
    if (m.type === "target" && typeof m.targetHz === "number" && Number.isFinite(m.targetHz)) {
      this._w.vocal_worklet_set_target_hz(this._h, m.targetHz);
    } else if (m.type === "reset") {
      this._w.vocal_worklet_reset(this._h);
    } else if (m.type === "stop") {
      this._s = true;
      this._w.vocal_worklet_destroy(this._h);
      this._h = 0;
      this.port.postMessage({ type: "stopped" });
    }
  }

  /**
   * Process one audio render quantum and emit scalar telemetry on `20 ms` hops.
   * @param {Float32Array[][]} ins Microphone inputs.
   * @returns {boolean} True while capture remains active.
   */
  process(ins) {
    if (this._s) return false;
    const ch = ins?.[0]?.[0];
    if (!ch || !ch.length) return true;
    let off = 0;
    let upd = false;
    while (off < ch.length) {
      const n = Math.min(this._max, ch.length - off);
      this._bind();
      for (let i = 0; i < n; i += 1) this._iv[i] = ch[off + i];
      if ((this._w.vocal_worklet_process(this._h, n) >>> 0) === 1) upd = true;
      off += n;
    }
    if (upd) {
      this._bind();
      const t = this._tv;
      this.port.postMessage({
        type: "telemetry",
        f0Hz: t[0], voiced: t[1] >= 0.5, targetHz: t[2],
        pitchErrorHz: t[3], pitchErrorCents: t[4], pitchLocked: t[5] >= 0.5,
        hnrDb: t[6], jitterPercent: t[7], harmonicStability: t[8],
        exhaleHumContinuityS: t[9], longestExhaleHumS: t[10], resonanceCoherence: t[11],
      });
    }
    return true;
  }
}

registerProcessor("fluctara-vocal-biofeedback", FluctaraVocalBiofeedbackProcessor);
