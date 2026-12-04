// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Sub-5 ms WebAssembly closed-loop AudioWorklet processor.
/* global AudioWorkletProcessor, currentFrame, registerProcessor, sampleRate */

/** Number of slots in the SharedArrayBuffer SPSC sensor ring. */
const RING_CAPACITY = 64;
/** Bitmask wrapping a monotonic slot index onto RING_CAPACITY. */
const RING_MASK = 63;
/** Stride in Float64 elements of one SPSC ring slot (8 header fields + 64 samples). */
const RING_SLOT_STRIDE = 72;
/** Float64 offset within a ring slot where sample values begin. */
const RING_SAMPLE_OFFSET = 8;
/** Maximum Float64 samples staged per WASM ingestion call. */
const MAX_STAGED_SAMPLES = 1024;
/** Maximum stereo frames rendered per WASM quantum call. */
const MAX_QUANTUM_FRAMES = 4096;
/** Number of Float64 elements in the WASM telemetry vector. */
const TELEMETRY_LEN = 16;

/**
 * Map a mode identifier or numeric wire code to its WASM discriminator (0..2).
 * @param {unknown} mode Mode string or numeric discriminator.
 * @returns {number} Integer WASM mode code.
 */
function modeCodeFrom(mode) {
  if (mode === "theta_gamma_pac" || mode === 1) return 1;
  if (mode === "rsa_baroreflex" || mode === 2) return 2;
  return 0;
}

/**
 * Placeholder import satisfying unused wasm-bindgen host bindings inside AudioWorkletGlobalScope.
 * @returns {number} Zero sentinel.
 */
function stubWasmImport() {
  return 0;
}

/**
 * Instantiate a compiled WebAssembly.Module with zero-allocation numeric exports.
 * Any `__wbindgen_throw` import decodes the Rust panic text from WASM linear memory
 * and throws an Error instead of silently returning zero.
 * @param {WebAssembly.Module} wasmModule Structured-cloned WebAssembly module.
 * @returns {Record<string, unknown>} Exported WASM functions and linear memory.
 */
function instantiateWorkletWasm(wasmModule) {
  const imports = {};
  let memory = null;
  const throwWasmError = (ptr, len) => {
    let text = "WASM panic";
    if (memory && len > 0) {
      const bytes = new Uint8Array(memory.buffer, ptr >>> 0, len >>> 0);
      text = String.fromCharCode(...bytes);
    }
    throw new Error(text);
  };
  for (const entry of WebAssembly.Module.imports(wasmModule)) {
    imports[entry.module] ??= {};
    imports[entry.module][entry.name] = entry.name.includes("__wbindgen_throw")
      ? throwWasmError
      : stubWasmImport;
  }
  const exports = new WebAssembly.Instance(wasmModule, imports).exports;
  if (exports.memory instanceof WebAssembly.Memory) {
    memory = exports.memory;
  }
  return exports;
}

/**
 * Real-time WebAssembly closed-loop AudioWorklet processor executing SWS PLAS,
 * EEG Theta-Gamma PAC, and 0.1 Hz RSA baroreflex coupling inside AudioWorkletGlobalScope.
 */
class FluctaraClosedLoopWorklet extends AudioWorkletProcessor {
  /**
   * Construct a real-time WASM closed-loop processor bound to AudioWorkletGlobalScope.
   * @param {{processorOptions?: Record<string, unknown>}} [options] Worklet construction options.
   */
  constructor(options) {
    super();
    const settings = options?.processorOptions ?? {};
    if (!(settings.wasmModule instanceof WebAssembly.Module)) {
      throw new TypeError("closedloop-worklet requires a compiled WebAssembly.Module");
    }
    /** Active WASM instance exports. */
    this.wasm = instantiateWorkletWasm(settings.wasmModule);
    /** 1-based arena handle of the preallocated ClosedLoopAudioEngine. */
    this.handle = this.wasm.closedloop_worklet_create(
      Math.trunc(sampleRate),
      modeCodeFrom(settings.mode),
    );
    if (!this.handle) {
      throw new RangeError("closedloop-worklet could not allocate WASM engine");
    }

    this.wasm.closedloop_worklet_set_route_profile(
      this.handle,
      Math.max(0, Number(settings.outputLatencyMs) || 0),
      Boolean(settings.isBluetoothA2dp),
      Boolean(settings.latencyMeasured),
    );

    /** Last observed WASM ArrayBuffer backing cached TypedArray views. */
    this.memBuffer = null;
    /** Cached Float64Array view over the WASM sample-ingestion staging slice. */
    this.stagingView = null;
    /** Cached Float32Array view over the WASM left-channel output buffer. */
    this.leftView = null;
    /** Cached Float32Array view over the WASM right-channel output buffer. */
    this.rightView = null;
    /** Cached Float64Array view over the 16-element WASM telemetry vector. */
    this.telemetryView = null;
    this.refreshViews();

    if (settings.programUtf8 instanceof Uint8Array && settings.programUtf8.byteLength > 0) {
      this.loadProgramBytes(settings.programUtf8);
    }

    const hasSharedRing =
      typeof SharedArrayBuffer !== "undefined" &&
      settings.sensorRingSab instanceof SharedArrayBuffer;
    /** Int32Array header view over the SPSC SharedArrayBuffer sensor ring, if active. */
    this.ringHeader = hasSharedRing ? new Int32Array(settings.sensorRingSab, 0, 8) : null;
    /** Float64Array slot view over the SPSC SharedArrayBuffer sensor ring, if active. */
    this.ringSlots = hasSharedRing
      ? new Float64Array(settings.sensorRingSab, 32, RING_CAPACITY * RING_SLOT_STRIDE)
      : null;

    const hasTelemetrySab =
      typeof SharedArrayBuffer !== "undefined" &&
      settings.telemetrySab instanceof SharedArrayBuffer;
    /** Int32Array seqlock header view over the SharedArrayBuffer telemetry segment. */
    this.telemetrySeq = hasTelemetrySab ? new Int32Array(settings.telemetrySab, 0, 2) : null;
    /** Float64Array data view over the SharedArrayBuffer telemetry segment. */
    this.telemetryShared = hasTelemetrySab
      ? new Float64Array(settings.telemetrySab, 8, TELEMETRY_LEN)
      : null;

    /** Quantum interval between MessagePort telemetry snapshots. */
    this.reportEveryQuanta = Math.max(1, Math.trunc(Number(settings.reportEveryQuanta) || 18));
    /** Whether periodic telemetry snapshots are posted over MessagePort. */
    this.postPortTelemetry = settings.postPortTelemetry !== false;
    /** Last processed atomic trust-reset sequence number. */
    this.lastTrustResetSeq = this.ringHeader ? Atomics.load(this.ringHeader, 3) : 0;
    /** Last observed SPSC ring overflow counter (header[2]); starts at 0 so pre-start overflows still latch. */
    this.lastOverflowCount = 0;
    /** AudioContext frame origin anchored on first render after start or reset. */
    this.frameOrigin = null;
    /** Expected next session-relative rendered frame counter matching Rust rendered_frames. */
    this.expectedFrame = 0;
    /** Count of rendered audio quanta. */
    this.quantaCount = 0;
    /** True until an explicit stop message destroys the WASM engine handle. */
    this.active = true;
    this.port.onmessage = (event) => this.receive(event.data);
  }

  /** Rebind typed-array views whenever WASM linear memory initializes or grows. */
  refreshViews() {
    if (this.memBuffer === this.wasm.memory.buffer) return;
    this.memBuffer = this.wasm.memory.buffer;
    this.stagingView = new Float64Array(
      this.memBuffer,
      this.wasm.closedloop_worklet_ingest_staging_ptr(this.handle),
      MAX_STAGED_SAMPLES,
    );
    this.leftView = new Float32Array(
      this.memBuffer,
      this.wasm.closedloop_worklet_left_out_ptr(this.handle),
      MAX_QUANTUM_FRAMES,
    );
    this.rightView = new Float32Array(
      this.memBuffer,
      this.wasm.closedloop_worklet_right_out_ptr(this.handle),
      MAX_QUANTUM_FRAMES,
    );
    this.telemetryView = new Float64Array(
      this.memBuffer,
      this.wasm.closedloop_worklet_telemetry_ptr(this.handle),
      TELEMETRY_LEN,
    );
  }

  /**
   * Load UTF-8 bytes of a CompiledKuramotoProgramV1 JSON without TextDecoder.
   * @param {Uint8Array} bytes UTF-8 encoded JSON bytes.
   * @returns {boolean} True when validated and installed by the WASM engine.
   */
  loadProgramBytes(bytes) {
    const ptr = this.wasm.closedloop_worklet_program_scratch_ptr(this.handle);
    if (!ptr || bytes.byteLength === 0 || bytes.byteLength > 262144) return false;
    new Uint8Array(this.wasm.memory.buffer, ptr, bytes.byteLength).set(bytes);
    const ok = this.wasm.closedloop_worklet_load_program_utf8(this.handle, bytes.byteLength) === 1;
    this.refreshViews();
    return ok;
  }

  /**
   * Stage and ingest an array-like chunk of sensor samples into the WASM engine.
   * @param {number} slotIdx Target real-time sensor slot index (0..7).
   * @param {ArrayLike<number>} samples Contiguous finite sample values.
   * @param {number} rateHz Stream sampling rate in hertz.
   * @param {number} uncertaintyNs Clock uncertainty in nanoseconds.
   * @param {number} qualityCode Packet quality code (0 = normal, 1 = warning, 2 = invalid).
   * @param {number} enqueueMs Enqueue timestamp on the AudioContext clock in milliseconds.
   */
  ingestSamplesChunk(slotIdx, samples, rateHz, uncertaintyNs, qualityCode, enqueueMs) {
    this.refreshViews();
    const total = samples.length;
    for (let offset = 0; offset < total; offset += MAX_STAGED_SAMPLES) {
      const count = Math.min(MAX_STAGED_SAMPLES, total - offset);
      for (let i = 0; i < count; i++) {
        this.stagingView[i] = samples[offset + i];
      }
      this.wasm.closedloop_worklet_ingest_staged_samples(
        this.handle,
        slotIdx,
        count,
        rateHz,
        uncertaintyNs,
        qualityCode,
        enqueueMs,
      );
      // An ingest may grow linear memory, which detaches every view; rebind before the next chunk.
      this.refreshViews();
    }
  }

  /**
   * Drain queued SPSC SharedArrayBuffer packets without allocating on the audio thread.
   * @param {number} nowMs Current AudioContext clock timestamp in milliseconds.
   */
  drainSharedRing(nowMs) {
    if (!this.ringHeader || !this.ringSlots) return;
    const resetSeq = Atomics.load(this.ringHeader, 3);
    if (resetSeq !== this.lastTrustResetSeq) {
      this.lastTrustResetSeq = resetSeq;
      this.lastOverflowCount = Atomics.load(this.ringHeader, 2);
      this.wasm.closedloop_worklet_reset_trust(this.handle);
    }
    const overflowCount = Atomics.load(this.ringHeader, 2);
    const overflowDelta = (overflowCount - this.lastOverflowCount) >>> 0;
    if (overflowDelta > 0) {
      this.lastOverflowCount = overflowCount;
      this.wasm.closedloop_worklet_report_ring_overflow(this.handle, overflowDelta, nowMs);
      this.port.postMessage({
        type: "trust_fault",
        reason: "ring_overflow",
        droppedSlots: overflowDelta,
        totalDroppedSlots: overflowCount >>> 0,
      });
    }
    const writeSeq = Atomics.load(this.ringHeader, 0);
    let readSeq = Atomics.load(this.ringHeader, 1);
    let processed = 0;
    while (readSeq !== writeSeq && processed < RING_CAPACITY) {
      const base = (readSeq & RING_MASK) * RING_SLOT_STRIDE;
      const slotIdx = Math.trunc(this.ringSlots[base]);
      const rateHz = this.ringSlots[base + 1];
      const count = Math.min(64, Math.max(0, Math.trunc(this.ringSlots[base + 2])));
      const uncertaintyNs = this.ringSlots[base + 3];
      const qualityCode = Math.trunc(this.ringSlots[base + 4]);
      const enqueueMs = this.ringSlots[base + 5];
      if (count > 0) {
        for (let i = 0; i < count; i++) {
          this.stagingView[i] = this.ringSlots[base + RING_SAMPLE_OFFSET + i];
        }
        this.wasm.closedloop_worklet_ingest_staged_samples(
          this.handle,
          slotIdx,
          count,
          rateHz,
          uncertaintyNs,
          qualityCode,
          enqueueMs,
        );
        // An ingest may grow linear memory, which detaches every view; rebind before the next slot.
        this.refreshViews();
      }
      readSeq = (readSeq + 1) | 0;
      Atomics.store(this.ringHeader, 1, readSeq);
      processed += 1;
    }
  }

  /**
   * Handle control and fallback sample messages sent over the AudioWorklet MessagePort.
   * @param {unknown} message Structured-cloned command message from the main thread.
   */
  receive(message) {
    if (!this.active || !this.handle || !message || typeof message !== "object") return;
    switch (message.type) {
      case "ingest":
        if (message.samples && message.samples.length > 0) {
          this.ingestSamplesChunk(
            Math.trunc(Number(message.slotIdx) || 0),
            message.samples,
            Number(message.sampleRateHz) || 250,
            Number(message.clockUncertaintyNs) || 0,
            Math.trunc(Number(message.qualityFlagCode) || 0),
            Number(message.enqueueMs) || 0,
          );
        }
        break;
      case "mode": {
        const modeCode = modeCodeFrom(message.mode);
        const switched = this.wasm.closedloop_worklet_set_mode(this.handle, modeCode) === 1;
        if (!switched) {
          this.port.postMessage({
            type: "mode_refused",
            mode: message.mode,
            reason: "missing_oscillator_role",
          });
        }
        break;
      }
      case "route":
        this.wasm.closedloop_worklet_set_route_profile(
          this.handle,
          Math.max(0, Number(message.outputLatencyMs) || 0),
          Boolean(message.isBluetoothA2dp),
          Boolean(message.latencyMeasured),
        );
        break;
      case "plas":
        this.wasm.closedloop_worklet_set_plas_thresholds(
          this.handle,
          Number(message.targetPhaseRad) || 0,
          Math.max(0, Number(message.minAmplitudeUv) || 0),
        );
        break;
      case "pac":
        this.wasm.closedloop_worklet_set_pac_parameters(
          this.handle,
          Number(message.targetThetaPhaseRad) || 0,
          Math.min(1, Math.max(0, Number(message.modulationDepth) || 0)),
        );
        break;
      case "configure_slot": {
        const flags =
          (Math.trunc(Number(message.estimatorModeCode) || 0) & 0xff) |
          (message.unitIsSeconds ? 0x100 : 0);
        this.wasm.closedloop_worklet_configure_slot(
          this.handle,
          Math.trunc(Number(message.slotIdx) || 0),
          flags,
          Number(message.centerHz) || 10,
          Math.max(0, Number(message.transportLatencyS) || 0),
          Math.max(0, Number(message.transportJitterS) || 0),
          typeof message.kuramotoObsIdx === "number" ? Math.trunc(message.kuramotoObsIdx) : -1,
        );
        break;
      }
      case "unplug_slot":
        this.wasm.closedloop_worklet_unplug_slot(
          this.handle,
          Math.trunc(Number(message.slotIdx) || 0),
        );
        break;
      case "configure_sspe_slot": {
        this.refreshViews();
        this.stagingView[0] = Number(message.sampleRateHz) || 256;
        this.stagingView[1] = Number(message.centerHz) || 6;
        this.stagingView[2] = Number(message.dampingA ?? 0.996);
        this.stagingView[3] = Number(message.processNoiseVar ?? 1e-3);
        this.stagingView[4] = Number(message.observationNoiseVar ?? 2);
        this.stagingView[5] = Number(message.initialCov ?? 1);
        this.stagingView[6] = message.adaptiveRms === false ? 0 : 1;
        this.wasm.closedloop_worklet_configure_sspe_from_staging(
          this.handle,
          Math.trunc(Number(message.slotIdx) || 0),
          7,
        );
        break;
      }
      case "query_sspe_variance": {
        const slotIdx = Math.trunc(Number(message.slotIdx) || 0);
        const varianceRad2 = this.wasm.closedloop_worklet_sspe_last_variance_rad2(
          this.handle,
          slotIdx,
        );
        this.port.postMessage({
          type: "sspe_variance",
          slotIdx,
          varianceRad2: Number.isFinite(varianceRad2) ? varianceRad2 : null,
        });
        break;
      }
      case "disable_sspe_slot":
        this.wasm.closedloop_worklet_disable_sspe_slot(
          this.handle,
          Math.trunc(Number(message.slotIdx) || 0),
        );
        break;
      case "max_phase_variance":
        this.wasm.closedloop_worklet_set_max_phase_variance(
          this.handle,
          Number(message.limitRad2),
        );
        break;
      case "program":
        if (message.utf8Bytes instanceof Uint8Array) {
          const loaded = this.loadProgramBytes(message.utf8Bytes);
          this.port.postMessage({ type: "program_loaded", ok: loaded });
        }
        break;
      case "reset_trust":
        if (this.ringHeader) {
          this.lastOverflowCount = Atomics.load(this.ringHeader, 2);
        }
        this.wasm.closedloop_worklet_reset_trust(this.handle);
        break;
      case "reset":
        if (this.ringHeader) {
          this.lastOverflowCount = Atomics.load(this.ringHeader, 2);
        }
        this.wasm.closedloop_worklet_reset(this.handle);
        this.frameOrigin = null;
        this.expectedFrame = 0;
        break;
      case "stop":
        this.wasm.closedloop_worklet_destroy(this.handle);
        this.handle = 0;
        this.active = false;
        this.port.postMessage({ type: "stopped", frame: this.expectedFrame });
        break;
      default:
        break;
    }
  }

  /** Publish the 16-slot f64 telemetry slice through the SharedArrayBuffer seqlock and port. */
  publishTelemetry() {
    if (this.telemetrySeq && this.telemetryShared) {
      const nextOdd = (Atomics.load(this.telemetrySeq, 0) + 1) | 1;
      Atomics.store(this.telemetrySeq, 0, nextOdd);
      for (let i = 0; i < TELEMETRY_LEN; i++) {
        this.telemetryShared[i] = this.telemetryView[i];
      }
      Atomics.store(this.telemetrySeq, 0, (nextOdd + 1) | 0);
    }
    this.quantaCount += 1;
    if (this.postPortTelemetry && this.quantaCount % this.reportEveryQuanta === 0) {
      this.port.postMessage({
        type: "telemetry",
        values: Array.from(this.telemetryView),
      });
    }
  }

  /**
   * Render one stereo PCM quantum in-place through the WASM closed-loop engine.
   *
   * The engine renders at most `MAX_QUANTUM_FRAMES` per call, so a longer quantum is rendered
   * in chunks, each at its own clock time. A chunk the engine refuses (it returns 0) is
   * written as silence, never as the previous quantum's samples or as unset values.
   * @param {Float32Array[][]} _inputs Unused; the source node takes no audio inputs.
   * @param {Float32Array[][]} outputs Stereo output channel buffers to populate.
   * @returns {boolean} True while active; false once stopped and destroyed.
   */
  process(_inputs, outputs) {
    if (!this.active || !this.handle) return false;
    if (this.frameOrigin === null) {
      this.frameOrigin = currentFrame;
    }
    const relativeFrame = Math.max(0, currentFrame - this.frameOrigin);
    const sessionFrame = Math.max(relativeFrame, this.expectedFrame);
    const audioFrame = this.frameOrigin + sessionFrame;
    const channels = outputs[0] ?? [];
    const frames = channels[0]?.length ?? 0;
    if (frames === 0) return true;

    const nowMs = (audioFrame / sampleRate) * 1000;
    this.refreshViews();
    this.drainSharedRing(nowMs);

    const leftOut = channels[0];
    const rightOut = channels[1];
    for (let offset = 0; offset < frames; offset += MAX_QUANTUM_FRAMES) {
      const count = Math.min(MAX_QUANTUM_FRAMES, frames - offset);
      const chunkMs = ((audioFrame + offset) / sampleRate) * 1000;
      const rendered = this.wasm.closedloop_worklet_render_quantum(this.handle, count, chunkMs) === 1;
      this.refreshViews();
      for (let i = 0; i < count; i++) {
        const l = rendered ? this.leftView[i] : 0;
        const r = rendered ? this.rightView[i] : 0;
        const at = offset + i;
        leftOut[at] = l;
        if (rightOut) rightOut[at] = r;
        for (let ch = 2; ch < channels.length; ch++) {
          channels[ch][at] = (l + r) * 0.5;
        }
      }
    }
    this.expectedFrame = sessionFrame + frames;
    this.publishTelemetry();
    return true;
  }
}

registerProcessor("fluctara-closedloop-worklet-v1", FluctaraClosedLoopWorklet);
