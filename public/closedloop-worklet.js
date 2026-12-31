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
/** Mode code of slow-wave cues, the only mode behind the sleep gate. */
const SWS_PLAS_MODE = 0;
/** Sensor slot of the slow-wave EEG that the sleep gate reads. */
const SLOW_WAVE_SLOT = 0;
/** EEG rate the closed sleep gate starts with; the first packet replaces it with its own. */
const SLEEP_GATE_START_RATE_HZ = 256;
/** SHA-256 round constants. The flight entry uses the same FIPS 180-4 hash as the native recorder. */
const SAFETY_SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/**
 * FIPS 180-4 SHA-256. The worklet cannot use the async WebCrypto digest on the render path.
 * @param {Uint8Array} message
 * @returns {Uint8Array}
 */
function safetySha256(message) {
  const bitLen = BigInt(message.length) * 8n;
  const paddedLen = ((message.length + 9 + 63) >> 6) << 6;
  const padded = new Uint8Array(paddedLen);
  padded.set(message);
  padded[message.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setBigUint64(paddedLen - 8, bitLen, false);
  const state = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const words = new Uint32Array(64);
  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let index = 0; index < 16; index += 1) {
      words[index] = view.getUint32(offset + index * 4, false);
    }
    for (let index = 16; index < 64; index += 1) {
      const older = words[index - 15];
      const recent = words[index - 2];
      const small =
        ((older >>> 7) | (older << 25)) ^ ((older >>> 18) | (older << 14)) ^ (older >>> 3);
      const large =
        ((recent >>> 17) | (recent << 15)) ^ ((recent >>> 19) | (recent << 13)) ^ (recent >>> 10);
      words[index] = (words[index - 16] + small + words[index - 7] + large) >>> 0;
    }
    let a = state[0];
    let b = state[1];
    let c = state[2];
    let d = state[3];
    let e = state[4];
    let f = state[5];
    let g = state[6];
    let h = state[7];
    for (let index = 0; index < 64; index += 1) {
      const s1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const choose = (e & f) ^ (~e & g);
      const temp1 = (h + s1 + choose + SAFETY_SHA256_K[index] + words[index]) >>> 0;
      const s0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const majority = (a & b) ^ (a & c) ^ (b & c);
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + ((s0 + majority) >>> 0)) >>> 0;
    }
    state[0] = (state[0] + a) >>> 0;
    state[1] = (state[1] + b) >>> 0;
    state[2] = (state[2] + c) >>> 0;
    state[3] = (state[3] + d) >>> 0;
    state[4] = (state[4] + e) >>> 0;
    state[5] = (state[5] + f) >>> 0;
    state[6] = (state[6] + g) >>> 0;
    state[7] = (state[7] + h) >>> 0;
  }
  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  for (let index = 0; index < 8; index += 1) outView.setUint32(index * 4, state[index], false);
  return out;
}

/**
 * Canonical flight-entry hash. Little-endian f64, state, reason, three scales, previous hash.
 * @param {number} tsMs
 * @param {number} stateCode
 * @param {number} reasonCode
 * @param {number} optical
 * @param {number} audio
 * @param {number} haptic
 * @param {Uint8Array} prev
 * @returns {Uint8Array}
 */
function canonicalFlightEntryHash(tsMs, stateCode, reasonCode, optical, audio, haptic, prev) {
  const payload = new Uint8Array(66);
  const view = new DataView(payload.buffer);
  view.setFloat64(0, tsMs, true);
  payload[8] = stateCode & 255;
  payload[9] = reasonCode & 255;
  view.setFloat64(10, optical, true);
  view.setFloat64(18, audio, true);
  view.setFloat64(26, haptic, true);
  payload.set(prev, 34);
  return safetySha256(payload);
}

/**
 * @param {Uint8Array} bytes
 * @returns {string}
 */
function safetyHex(bytes) {
  let text = "";
  for (let index = 0; index < bytes.length; index += 1) {
    text += bytes[index].toString(16).padStart(2, "0");
  }
  return text;
}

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
    /** Decisions recorded at the 40 ms cadence. Erase clears this same array. */
    this.safetyRing = [];
    /** Previous flight-entry hash. The first entry chains from 32 zero bytes. */
    this.safetyPrevHash = new Uint8Array(32);
    /** Timestamp of the last retained flight entry, or null before the first one. */
    this.safetyLastRecordMs = null;
    /** Timestamp of the safety message currently being recorded. */
    this.safetyNowMs = undefined;
    /** Absolute audio-frame clock in milliseconds. Safety messages and render share this clock. */
    this.safetyClockMs = 0;
    /** Last clock the supervisor accepted, or null before the first accepted time. */
    this.safetyAcceptedMs = null;
    /** True once a refused ramp itself was refused, so later quanta stay silent. */
    this.safetyForceSilence = false;
    /** Last time a held ramp was posted to the main thread. */
    this.safetyLastHeldPostMs = null;
    /** True after evaluate, stop, or resume has published a real decision. */
    this.safetySawDecision = false;
    /** True once a 1,1 hold has been published after a decision, so monitoring does not spam. */
    this.safetyHeldMonitoring = false;
    if (!this.handle) {
      throw new RangeError("closedloop-worklet could not allocate WASM engine");
    }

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
    /** Active actuation mode code. */
    this.modeCode = modeCodeFrom(settings.mode);
    /** EEG rate of the attached sleep gate in hertz. */
    this.sleepGateRateHz = SLEEP_GATE_START_RATE_HZ;
    this.applyRoute(settings);
    this.closeSleepGate(SLEEP_GATE_START_RATE_HZ);
  }

  /**
   * Attach a new sleep gate. It is closed until the engine has seen 60 s of steady
   * N2/N3 waves at this rate, and it closes again on waking or movement.
   * @param {number} rateHz EEG sampling rate in hertz.
   * @returns {boolean} False when the engine refuses the rate.
   */
  attachSleepGate(rateHz) {
    this.refreshViews();
    this.stagingView[0] = rateHz;
    this.sleepGateRateHz = rateHz;
    return this.wasm.closedloop_worklet_configure_sleep_gate_from_staging(this.handle, 1) === 1;
  }

  /**
   * Close the sleep gate in slow-wave mode, or end the processor when that is impossible.
   * Slow-wave cues never sound without the gate.
   * @param {number} rateHz EEG sampling rate in hertz.
   */
  closeSleepGate(rateHz) {
    if (!this.active || this.modeCode !== SWS_PLAS_MODE || this.attachSleepGate(rateHz)) return;
    this.holdHardSilence("sleep_gate");
    this.stopProcessor();
  }

  /**
   * Follow the rate of the slow-wave EEG. A new rate starts a new, closed gate.
   * @param {number} slotIdx Target sensor slot index.
   * @param {number} rateHz Stream sampling rate in hertz.
   * @returns {boolean} False when the packet has to be dropped, because no gate can read it.
   */
  sleepGateReads(slotIdx, rateHz) {
    if (this.modeCode !== SWS_PLAS_MODE || slotIdx !== SLOW_WAVE_SLOT) return true;
    if (rateHz === this.sleepGateRateHz || this.attachSleepGate(rateHz)) return true;
    this.closeSleepGate(SLEEP_GATE_START_RATE_HZ);
    return false;
  }

  /**
   * Switch the actuation mode. Slow-wave mode starts behind a closed sleep gate.
   * @param {unknown} mode Requested mode name or code.
   */
  switchMode(mode) {
    const modeCode = modeCodeFrom(mode);
    if (this.wasm.closedloop_worklet_set_mode(this.handle, modeCode) !== 1) {
      this.port.postMessage({ type: "mode_refused", mode, reason: "missing_oscillator_role" });
      return;
    }
    if (modeCode === this.modeCode) return;
    this.modeCode = modeCode;
    if (modeCode === SWS_PLAS_MODE) this.closeSleepGate(SLEEP_GATE_START_RATE_HZ);
    else this.wasm.closedloop_worklet_disable_sleep_gate(this.handle);
  }

  /** Clear the trust latch. The time without a trusted signal does not count as sleep. */
  resetTrust() {
    this.wasm.closedloop_worklet_reset_trust(this.handle);
    this.closeSleepGate(this.sleepGateRateHz);
  }

  /**
   * Unplug a sensor slot. Without its EEG the sleep gate has to start again.
   * @param {unknown} slot Sensor slot index.
   */
  unplugSlot(slot) {
    const slotIdx = Math.trunc(Number(slot) || 0);
    this.wasm.closedloop_worklet_unplug_slot(this.handle, slotIdx);
    if (slotIdx === SLOW_WAVE_SLOT) this.closeSleepGate(SLEEP_GATE_START_RATE_HZ);
  }

  /**
   * Replace rejected latency evidence with an unmeasured route. The engine
   * retains its previous profile when a setter fails, so ignoring failure
   * could keep a newly connected output eligible for stimulation.
   * @param {object} profile Initial settings or a route update.
   */
  applyRoute(profile) {
    const delay = profile.outputLatencyMs;
    const bluetooth = Boolean(profile.isBluetoothA2dp);
    try {
      if (
        Number.isFinite(delay) &&
        delay > 0 &&
        this.wasm.closedloop_worklet_set_route_profile(
          this.handle,
          delay,
          bluetooth,
          profile.latencyMeasured === true,
        ) === 1
      ) return;
      if (this.wasm.closedloop_worklet_set_route_profile(this.handle, 0, bluetooth, false) === 1) {
        return;
      }
    } catch {
      // A trapped engine cannot guarantee that the previous route was cleared.
    }
    if (this.telemetrySeq) Atomics.store(this.telemetrySeq, 0, 0);
    else this.port.postMessage({ type: "telemetry", values: null });
    this.holdHardSilence("route");
    this.stopProcessor();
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
    if (!this.sleepGateReads(slotIdx, rateHz)) return;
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
      this.resetTrust();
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
      if (count > 0 && this.sleepGateReads(slotIdx, rateHz)) {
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
   * A missing sample stays missing. NaN is a present invalid sample, not a missing one.
   * @param {unknown} value Heart rate, RMSSD, EEG peak, or quality.
   * @returns {number} `0` when the field was absent.
   */
  safetyPresent(value) {
    return value === null || value === undefined ? 0 : 1;
  }

  /**
   * Numeric value for a present sample. Absent fields contribute 0 and are ignored.
   * @param {unknown} value Heart rate, RMSSD, EEG peak, or quality.
   * @returns {number} The present number, which may be NaN.
   */
  safetyNumber(value) {
    return value === null || value === undefined ? 0 : Number(value);
  }

  /**
   * Publish the supervisor scales. Optical is already 0 on the trip frame.
   * A fault names the refused call and does not use the pre-fault scales.
   * @param {boolean} resumed Whether confirmation was accepted after the ramp.
   * @param {string} [faultCall] Refused supervisor call. Empty for a normal decision.
   */
  postSafetyDecision(resumed, faultCall) {
    const optical = this.wasm.closedloop_worklet_safety_scale(this.handle, 0);
    const audio = this.wasm.closedloop_worklet_safety_scale(this.handle, 1);
    const packed = Math.trunc(this.wasm.closedloop_worklet_safety_scale(this.handle, 2));
    const stateCode = packed & 255;
    const reasonCode = (packed >>> 8) & 255;
    this.safetySawDecision = true;
    this.safetyHeldMonitoring = optical === 1 && audio === 1;
    // The supervisor state, not the scales. After resume, optical is still rising while audio is 1.
    const state =
      stateCode === 0 ? "monitoring" : stateCode === 2 ? "latched_idle" : "grounding_ramp";
    const nowMs = Number(this.safetyNowMs);
    let flightEntry = null;
    if (
      this.safetyLastRecordMs === null ||
      nowMs - this.safetyLastRecordMs >= 40
    ) {
      const cutoff = nowMs - 60_000;
      this.safetyRing = this.safetyRing.filter((entry) => entry.tsMs >= cutoff);
      if (this.safetyRing.length === 1500) this.safetyRing.shift();
      const prev = this.safetyRing.length === 0 ? new Uint8Array(32) : this.safetyPrevHash;
      const entryHash = canonicalFlightEntryHash(
        nowMs,
        stateCode,
        reasonCode,
        optical,
        audio,
        audio,
        prev,
      );
      this.safetyRing.push({
        tsMs: nowMs,
        state: stateCode,
        reason: reasonCode,
        optical,
        audio,
        haptic: audio,
        prevHash: safetyHex(prev),
        entryHash: safetyHex(entryHash),
      });
      this.safetyPrevHash = entryHash;
      this.safetyLastRecordMs = nowMs;
      flightEntry = this.safetyRing[this.safetyRing.length - 1];
    }
    const flightSpanMs =
      this.safetyRing.length === 0
        ? 0
        : this.safetyRing[this.safetyRing.length - 1].tsMs - this.safetyRing[0].tsMs;
    if (faultCall) {
      this.port.postMessage({
        type: "safety_fault",
        call: faultCall,
        optical,
        audio,
        haptic: audio,
        state,
        resumed,
        flightEntry,
        flightSpanMs,
      });
      return;
    }
    this.port.postMessage({
      type: "safety_decision",
      optical,
      audio,
      haptic: audio,
      state,
      resumed,
      flightEntry,
      flightSpanMs,
    });
  }

  /**
   * Remember a clock the supervisor has accepted. A later refusal ramps from here.
   * @param {number} ms Absolute milliseconds.
   */
  noteSafetyClock(ms) {
    if (!Number.isFinite(ms)) return;
    if (this.safetyAcceptedMs === null || ms >= this.safetyAcceptedMs) {
      this.safetyAcceptedMs = ms;
    }
  }

  /**
   * A refused or throwing supervisor call. The ramp uses the last accepted clock.
   * When that ramp call is refused too, output is silence and the scales are 0.
   * @param {string} call Evaluate, manual stop, confirm, or a later supervisor call.
   */
  faultSafety(call) {
    const rampClock = this.safetyAcceptedMs;
    let ramped = false;
    if (rampClock !== null) {
      try {
        ramped =
          this.wasm.closedloop_worklet_manual_safety_stop(this.handle, rampClock) === 1;
      } catch {
        ramped = false;
      }
    }
    if (ramped) {
      this.safetyNowMs = rampClock;
      this.safetyClockMs = rampClock;
      this.postSafetyDecision(false, call);
      return;
    }
    this.safetyForceSilence = true;
    this.safetySawDecision = true;
    this.safetyHeldMonitoring = true;
    const flightSpanMs =
      this.safetyRing.length === 0
        ? 0
        : this.safetyRing[this.safetyRing.length - 1].tsMs - this.safetyRing[0].tsMs;
    this.port.postMessage({
      type: "safety_fault",
      call,
      optical: 0,
      audio: 0,
      haptic: 0,
      state: "latched_idle",
      resumed: false,
      flightEntry: null,
      flightSpanMs,
    });
  }

  /**
   * Keep the hard-silence latch. A later tick, stop, or confirm does not reopen
   * optical, audio, or haptic output, and it is not an implicit resume.
   * @param {string} call The call that arrived after the latch.
   */
  holdHardSilence(call) {
    const flightSpanMs =
      this.safetyRing.length === 0
        ? 0
        : this.safetyRing[this.safetyRing.length - 1].tsMs - this.safetyRing[0].tsMs;
    this.port.postMessage({
      type: "safety_fault",
      call,
      optical: 0,
      audio: 0,
      haptic: 0,
      state: "latched_idle",
      resumed: false,
      flightEntry: null,
      flightSpanMs,
    });
  }

  /**
   * End this processor. The next render is not kept alive, and the port says stopped.
   */
  stopProcessor() {
    if (this.handle) {
      this.wasm.closedloop_worklet_destroy(this.handle);
    }
    this.handle = 0;
    this.active = false;
    this.port.postMessage({ type: "stopped", frame: this.expectedFrame });
  }

  /**
   * Run one supervisor call. Evaluate and manual stop return 1 when accepted.
   * Confirm returns 1 when resumed, 0 when accepted without resume, and any other
   * code when refused. A throw is a refusal. A refusal is a fault.
   * Hard silence stays latched for every later call.
   * @param {string} call Supervisor call name.
   * @param {() => number} invoke Wasm call.
   * @param {boolean} confirmCall Whether 0 means accepted and not resumed.
   */
  runSupervisor(call, invoke, confirmCall) {
    if (this.safetyForceSilence) {
      if (call === "manual_safety_stop") {
        this.stopProcessor();
        return;
      }
      this.holdHardSilence(call);
      return;
    }
    let code = 0;
    try {
      code = Number(invoke());
    } catch {
      this.faultSafety(call);
      return;
    }
    const refused = confirmCall ? code !== 0 && code !== 1 : code !== 1;
    if (refused) {
      this.faultSafety(call);
      return;
    }
    this.noteSafetyClock(this.safetyNowMs);
    this.postSafetyDecision(confirmCall && code === 1);
  }

  /**
   * The audio-frame clock. Caller timestamps are not a second clock.
   * @returns {number} Milliseconds on the render clock.
   */
  trustedSafetyMs() {
    const clock = Number(this.safetyClockMs);
    return Number.isFinite(clock) ? clock : 0;
  }

  /**
   * The ring in the sealed export schema, plus the raw `safetyRing` the worklet recorded.
   * @returns {Record<string, unknown>}
   */
  flightBundle() {
    const safetyRing = this.safetyRing.map((entry) => ({
      tsMs: entry.tsMs,
      state: entry.state,
      reason: entry.reason,
      optical: entry.optical,
      audio: entry.audio,
      haptic: entry.haptic,
      prevHash: entry.prevHash,
      entryHash: entry.entryHash,
    }));
    const entries = safetyRing.map((entry) => ({
      ts_ms: entry.tsMs,
      state: entry.state,
      reason: entry.reason,
      optical_scale: entry.optical,
      audio_scale: entry.audio,
      haptic_scale: entry.haptic,
      prev_hash: entry.prevHash,
      entry_hash: entry.entryHash,
    }));
    const first = entries[0];
    const last = entries[entries.length - 1];
    return {
      schema: "fluctara.safety-flight-record.v1",
      entries,
      safetyRing,
      window_anchor_hash: first ? first.entry_hash : "",
      head_hash: last ? last.entry_hash : "",
      chain_anchor_hash: safetyRing[0] ? safetyRing[0].prevHash : "00".repeat(32),
    };
  }

  /**
   * Post the ramp while it is held, so audio time reaches the page without another sensor tick.
   * A 1,1 scale before any decision is the idle supervisor, not a dose. Posting it would clear
   * "waiting for sensor signal" on the first quantum. After a decision, the first return to 1,1
   * is posted once so a ramp cannot stay stuck below the supervisor.
   */
  publishHeldSafety() {
    if (this.safetyForceSilence) return;
    const optical = this.wasm.closedloop_worklet_safety_scale(this.handle, 0);
    const audio = this.wasm.closedloop_worklet_safety_scale(this.handle, 1);
    if (optical === 1 && audio === 1) {
      if (!this.safetySawDecision || this.safetyHeldMonitoring) return;
    }
    const nowMs = this.trustedSafetyMs();
    if (
      this.safetyLastHeldPostMs !== null &&
      nowMs - this.safetyLastHeldPostMs < 40 &&
      audio !== 0
    ) {
      return;
    }
    this.safetyLastHeldPostMs = nowMs;
    this.safetyNowMs = nowMs;
    this.postSafetyDecision(false);
  }

  /**
   * Evaluate one sensor tick. User heart-rate bounds are applied first.
   * @param {Record<string, unknown>} message Observation from the main thread.
   */
  evaluateSafety(message) {
    this.safetyNowMs = this.trustedSafetyMs();
    const nowMs = this.safetyNowMs;
    this.runSupervisor(
      "evaluate_safety",
      () => {
        this.refreshViews();
        const presentMask =
          this.safetyPresent(message.hrBpm) |
          (this.safetyPresent(message.rmssdMs) << 1) |
          (this.safetyPresent(message.eegPeakUv) << 2) |
          (this.safetyPresent(message.signalQuality) << 3) |
          (this.safetyPresent(message.rmssdBaselineMs) << 4);
        this.stagingView[0] = this.safetyNumber(message.hrBpm);
        this.stagingView[1] = this.safetyNumber(message.rmssdMs);
        this.stagingView[2] = this.safetyNumber(message.eegPeakUv);
        this.stagingView[3] = this.safetyNumber(message.signalQuality);
        this.stagingView[4] = Number(message.hrMinBpm);
        this.stagingView[5] = Number(message.hrMaxBpm);
        this.stagingView[6] = this.safetyNumber(message.rmssdBaselineMs);
        return this.wasm.closedloop_worklet_evaluate_safety(this.handle, nowMs, presentMask);
      },
      false,
    );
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
            // Preserve invalid rates for the same WASM validation as shared ring slots.
            Number(message.sampleRateHz),
            Number(message.clockUncertaintyNs) || 0,
            Math.trunc(Number(message.qualityFlagCode) || 0),
            Number(message.enqueueMs) || 0,
          );
        }
        break;
      case "mode":
        this.switchMode(message.mode);
        break;
      case "sleep_motion":
        this.wasm.closedloop_worklet_observe_sleep_imu(this.handle, Number(message.deltaG));
        break;
      case "route":
        this.applyRoute(message);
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
        this.unplugSlot(message.slotIdx);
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
        this.resetTrust();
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
        this.stopProcessor();
        break;
      case "evaluate_safety":
        this.evaluateSafety(message);
        break;
      case "manual_safety_stop":
        this.safetyNowMs = this.trustedSafetyMs();
        this.runSupervisor(
          "manual_safety_stop",
          () => this.wasm.closedloop_worklet_manual_safety_stop(this.handle, this.safetyNowMs),
          false,
        );
        break;
      case "confirm_safety_resume":
        this.safetyNowMs = this.trustedSafetyMs();
        this.runSupervisor(
          "confirm_safety_resume",
          () =>
            this.wasm.closedloop_worklet_confirm_safety_resume(
              this.handle,
              message.confirmed ? 1 : 0,
              this.safetyNowMs,
            ),
          true,
        );
        break;
      case "erase_safety_flight":
        this.safetyRing = [];
        this.safetyPrevHash = new Uint8Array(32);
        this.safetyLastRecordMs = null;
        this.port.postMessage({ type: "safety_flight_erased" });
        break;
      case "export_safety_flight":
        this.port.postMessage({ type: "safety_flight_export", ...this.flightBundle() });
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

    if (this.safetyForceSilence) {
      for (const channel of channels) {
        if (channel) channel.fill(0);
      }
      this.expectedFrame = sessionFrame + frames;
      this.safetyClockMs = ((audioFrame + frames) / sampleRate) * 1000;
      this.noteSafetyClock(this.safetyClockMs);
      this.publishHeldSafety();
      this.publishTelemetry();
      return true;
    }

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
    // Absolute end of this quantum. sessionFrame alone is relative to frameOrigin
    // and makes a late AudioContext look like a clock that moved backwards.
    this.safetyClockMs = ((audioFrame + frames) / sampleRate) * 1000;
    this.noteSafetyClock(this.safetyClockMs);
    if (typeof this.wasm.closedloop_worklet_safety_scale === "function") {
      this.publishHeldSafety();
    }
    this.publishTelemetry();
    return true;
  }
}

registerProcessor("fluctara-closedloop-worklet-v1", FluctaraClosedLoopWorklet);
