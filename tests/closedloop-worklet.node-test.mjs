// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Sub-5 ms WebAssembly AudioWorklet processor behavioural and 100% coverage suite.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createContext, runInContext } from "node:vm";
import test from "node:test";

const workletPath = fileURLToPath(new URL("../public/closedloop-worklet.js", import.meta.url));
const wasmPath = fileURLToPath(new URL("../public/fluctara_worklet_wasm_bg.wasm", import.meta.url));
const workletSource = readFileSync(workletPath, "utf8");
const wasmBytes = readFileSync(wasmPath);
const wasmModule = new WebAssembly.Module(wasmBytes);

const RING_SAB_BYTES = 32 + 64 * 72 * 8;
const TELEMETRY_SAB_BYTES = 8 + 16 * 8;

/**
 * Instantiate the shipped worklet inside an isolated AudioWorkletGlobalScope VM
 * without TextDecoder, TextEncoder, fetch, or URL globals.
 */
function createWorkletHost(rate, processorOptions, includeSharedArrayBuffer = true) {
  let ProcessorCtor;
  const posted = [];
  const globals = {
    WebAssembly,
    Float32Array,
    Float64Array,
    Int32Array,
    Uint8Array,
    Atomics,
    Math,
    Number,
    Boolean,
    Array,
    TypeError,
    RangeError,
    sampleRate: rate,
    currentFrame: 0,
    AudioWorkletProcessor: class {
      port = {
        onmessage: null,
        postMessage: (msg) => posted.push(structuredClone(msg)),
      };
    },
    registerProcessor(name, ctor) {
      assert.equal(name, "fluctara-closedloop-worklet-v1");
      ProcessorCtor = ctor;
    },
  };
  if (includeSharedArrayBuffer) {
    globals.SharedArrayBuffer = SharedArrayBuffer;
  }
  const ctx = createContext(globals);
  runInContext(workletSource, ctx, { filename: workletPath });
  const instance = new ProcessorCtor(processorOptions ? { processorOptions } : undefined);
  return {
    ctx,
    instance,
    posted,
    send(msg) {
      instance.port.onmessage({ data: msg });
    },
    render(frame, length = 128, channelCount = 2) {
      ctx.currentFrame = frame;
      const out = Array.from({ length: channelCount }, () => new Float32Array(length));
      const keepAlive = instance.process([], [out]);
      return { out, keepAlive };
    },
  };
}

test("refuses missing WebAssembly.Module and out-of-range sample rates", () => {
  assert.ok(wasmBytes.byteLength <= 120_000, `worklet WASM ${wasmBytes.byteLength} B exceeds 120 KB budget`);
  assert.equal(WebAssembly.Module.imports(wasmModule).length, 0);
  assert.throws(() => createWorkletHost(48000, undefined), /WebAssembly\.Module/);
  assert.throws(() => createWorkletHost(48000, {}), /WebAssembly\.Module/);
  assert.throws(() => createWorkletHost(2000, { wasmModule }), /allocate WASM engine/);

  // Minimal valid WASM binary importing env.f ()->i32 and exporting closedloop_worklet_create (i32,i32)->i32 calling env.f (returns 0).
  const stubCallerWasm = new WebAssembly.Module(
    new Uint8Array([
      0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
      0x01, 0x0b, 0x02, 0x60, 0x00, 0x01, 0x7f, 0x60, 0x02, 0x7f, 0x7f, 0x01, 0x7f,
      0x02, 0x09, 0x01, 0x03, 0x65, 0x6e, 0x76, 0x01, 0x66, 0x00, 0x00,
      0x03, 0x02, 0x01, 0x01,
      0x07, 0x1d, 0x01, 0x19, 0x63, 0x6c, 0x6f, 0x73, 0x65, 0x64, 0x6c, 0x6f,
      0x6f, 0x70, 0x5f, 0x77, 0x6f, 0x72, 0x6b, 0x6c, 0x65, 0x74, 0x5f, 0x63,
      0x72, 0x65, 0x61, 0x74, 0x65, 0x00, 0x01,
      0x0a, 0x06, 0x01, 0x04, 0x00, 0x10, 0x00, 0x0b,
    ]),
  );
  assert.throws(() => createWorkletHost(48000, { wasmModule: stubCallerWasm }), /allocate WASM engine/);

  // Minimal valid WASM binary importing wbg.__wbindgen_throw (i32,i32)->() with exported memory
  // containing "panic msg" at offset 0: verifies panic text is decoded and thrown instead of returning 0.
  const throwWithMsgWasm = new WebAssembly.Module(
    new Uint8Array([
      0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
      0x01, 0x0c, 0x02, 0x60, 0x02, 0x7f, 0x7f, 0x00, 0x60, 0x02, 0x7f, 0x7f, 0x01, 0x7f,
      0x02, 0x18, 0x01, 0x03, 0x77, 0x62, 0x67, 0x10, 0x5f, 0x5f, 0x77, 0x62, 0x69, 0x6e,
      0x64, 0x67, 0x65, 0x6e, 0x5f, 0x74, 0x68, 0x72, 0x6f, 0x77, 0x00, 0x00,
      0x03, 0x02, 0x01, 0x01,
      0x05, 0x03, 0x01, 0x00, 0x01,
      0x07, 0x26, 0x02,
      0x06, 0x6d, 0x65, 0x6d, 0x6f, 0x72, 0x79, 0x02, 0x00,
      0x19, 0x63, 0x6c, 0x6f, 0x73, 0x65, 0x64, 0x6c, 0x6f, 0x6f, 0x70, 0x5f, 0x77, 0x6f,
      0x72, 0x6b, 0x6c, 0x65, 0x74, 0x5f, 0x63, 0x72, 0x65, 0x61, 0x74, 0x65, 0x00, 0x01,
      0x0a, 0x0c, 0x01, 0x0a, 0x00, 0x41, 0x00, 0x41, 0x09, 0x10, 0x00, 0x41, 0x00, 0x0b,
      0x0b, 0x0f, 0x01, 0x00, 0x41, 0x00, 0x0b, 0x09,
      0x70, 0x61, 0x6e, 0x69, 0x63, 0x20, 0x6d, 0x73, 0x67,
    ]),
  );
  assert.throws(() => createWorkletHost(48000, { wasmModule: throwWithMsgWasm }), /panic msg/);

  // Minimal valid WASM binary invoking wbg.__wbindgen_throw(0, 0) without exported memory -> fallback "WASM panic".
  const throwNoMemWasm = new WebAssembly.Module(
    new Uint8Array([
      0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
      0x01, 0x0c, 0x02, 0x60, 0x02, 0x7f, 0x7f, 0x00, 0x60, 0x02, 0x7f, 0x7f, 0x01, 0x7f,
      0x02, 0x18, 0x01, 0x03, 0x77, 0x62, 0x67, 0x10, 0x5f, 0x5f, 0x77, 0x62, 0x69, 0x6e,
      0x64, 0x67, 0x65, 0x6e, 0x5f, 0x74, 0x68, 0x72, 0x6f, 0x77, 0x00, 0x00,
      0x03, 0x02, 0x01, 0x01,
      0x07, 0x1d, 0x01,
      0x19, 0x63, 0x6c, 0x6f, 0x73, 0x65, 0x64, 0x6c, 0x6f, 0x6f, 0x70, 0x5f, 0x77, 0x6f,
      0x72, 0x6b, 0x6c, 0x65, 0x74, 0x5f, 0x63, 0x72, 0x65, 0x61, 0x74, 0x65, 0x00, 0x01,
      0x0a, 0x0c, 0x01, 0x0a, 0x00, 0x41, 0x00, 0x41, 0x00, 0x10, 0x00, 0x41, 0x00, 0x0b,
    ]),
  );
  assert.throws(() => createWorkletHost(48000, { wasmModule: throwNoMemWasm }), /WASM panic/);
});

test("executes SWS PLAS, Theta-Gamma PAC, and RSA over lock-free SharedArrayBuffer ring under 5 ms", () => {
  const sensorRingSab = new SharedArrayBuffer(RING_SAB_BYTES);
  const telemetrySab = new SharedArrayBuffer(TELEMETRY_SAB_BYTES);
  const ringHeader = new Int32Array(sensorRingSab, 0, 8);
  const ringSlots = new Float64Array(sensorRingSab, 32, 64 * 72);
  const telemetrySeq = new Int32Array(telemetrySab, 0, 2);
  const telemetryData = new Float64Array(telemetrySab, 8, 16);

  function pushSabPacket(slotIdx, samples, rateHz, uncertaintyNs, qualityCode, enqueueMs) {
    const writeSeq = Atomics.load(ringHeader, 0);
    const base = (writeSeq & 63) * 72;
    ringSlots[base] = slotIdx;
    ringSlots[base + 1] = rateHz;
    ringSlots[base + 2] = samples.length;
    ringSlots[base + 3] = uncertaintyNs;
    ringSlots[base + 4] = qualityCode;
    ringSlots[base + 5] = enqueueMs;
    for (let i = 0; i < samples.length; i++) {
      ringSlots[base + 8 + i] = samples[i];
    }
    Atomics.store(ringHeader, 0, (writeSeq + 1) | 0);
  }

  const host = createWorkletHost(48000, {
    wasmModule,
    mode: "sws_plas",
    outputLatencyMs: 6,
    isBluetoothA2dp: false,
    latencyMeasured: true,
    sensorRingSab,
    telemetrySab,
    reportEveryQuanta: 4,
  });

  // Empty-frame and zero-sample ring slot edge cases
  assert.equal(host.instance.process([], [[]]), true);
  assert.equal(host.instance.process([], []), true);
  pushSabPacket(0, [], 250, 0, 0, 0);

  // Stream 4 seconds of 0.85 Hz slow-oscillation EEG via SharedArrayBuffer SPSC ring
  let eegCursor = 0;
  let audioFrame = 0;
  let maxAbs = 0;
  for (let step = 0; step < 40; step++) {
    const chunk = new Float64Array(25);
    for (let i = 0; i < 25; i++) {
      chunk[i] = 60 * Math.cos((2 * Math.PI * 0.85 * (eegCursor + i)) / 250);
    }
    eegCursor += 25;
    const enqueueMs = (audioFrame / 48000) * 1000;
    pushSabPacket(0, chunk, 250, 500_000, 0, enqueueMs);

    for (let q = 0; q < 37; q++) {
      const { out, keepAlive } = host.render(audioFrame, 128, 3);
      assert.equal(keepAlive, true);
      for (let i = 0; i < 128; i++) {
        maxAbs = Math.max(maxAbs, Math.abs(out[0][i]));
        assert.ok(Math.abs(out[2][i] - (out[0][i] + out[1][i]) * 0.5) < 1e-7);
      }
      audioFrame += 128;
    }
  }

  assert.equal(Atomics.load(telemetrySeq, 0) % 2, 0);
  assert.ok(telemetryData[11] >= 1, "expected at least one SWS PLAS burst");
  assert.ok(maxAbs > 0.02, "expected audible pink-noise burst");
  assert.ok(telemetryData[10] > 0 && telemetryData[10] < 5, "actuation latency must be < 5 ms");
  assert.ok(host.posted.some((m) => m.type === "telemetry"));

  // Trigger latched OFF via 4 invalid packets, then recover via atomic ring trust reset
  for (let k = 0; k < 4; k++) {
    pushSabPacket(0, [10], 250, 0, 2, (audioFrame / 48000) * 1000 + k);
  }
  host.render(audioFrame, 128);
  audioFrame += 128;
  assert.equal(telemetryData[1], 2); // Off

  Atomics.add(ringHeader, 3, 1);
  pushSabPacket(0, [50, 52, 54], 250, 0, 0, (audioFrame / 48000) * 1000);
  host.render(audioFrame, 128);
  audioFrame += 128;
  assert.equal(telemetryData[1], 0); // Admit

  // SPSC ring overflow counter (header[2]) drives Rust trust gate to latched Off and emits trust_fault message.
  Atomics.add(ringHeader, 2, 2);
  pushSabPacket(0, [55, 57, 59], 250, 0, 0, (audioFrame / 48000) * 1000);
  host.render(audioFrame, 128);
  audioFrame += 128;
  assert.equal(telemetryData[1], 2); // Off (latched by ring overflow)
  const faultMessages = host.posted.filter((m) => m.type === "trust_fault");
  assert.deepEqual(faultMessages, [
    { type: "trust_fault", reason: "ring_overflow", droppedSlots: 2, totalDroppedSlots: 2 },
  ]);

  // Subsequent normal packets stay latched Off until explicit trust reset (also syncing overflow baseline).
  pushSabPacket(0, [60, 62, 64], 250, 0, 0, (audioFrame / 48000) * 1000);
  host.render(audioFrame, 128);
  audioFrame += 128;
  assert.equal(telemetryData[1], 2); // still Off
  assert.equal(host.posted.filter((m) => m.type === "trust_fault").length, 1);

  // Explicit MessagePort reset_trust & reset while ringHeader is attached syncs overflow counter and recovers cleanly.
  host.send({ type: "reset_trust" });
  pushSabPacket(0, [60, 62, 64], 250, 0, 0, (audioFrame / 48000) * 1000);
  host.render(audioFrame, 128);
  audioFrame += 128;
  assert.equal(telemetryData[1], 0); // Admit
  host.send({ type: "reset" });
});

test("refuses unmeasured audio route on Tier-1 modes with RouteLatencyUnmeasured (4) and silence", () => {
  const telemetrySab = new SharedArrayBuffer(TELEMETRY_SAB_BYTES);
  const telemetryData = new Float64Array(telemetrySab, 8, 16);
  const host = createWorkletHost(48000, {
    wasmModule,
    mode: "theta_gamma_pac",
    outputLatencyMs: 0,
    isBluetoothA2dp: false,
    latencyMeasured: false,
    telemetrySab,
    postPortTelemetry: false,
  });
  const theta = Array.from({ length: 125 }, (_, n) => 35 * Math.cos((2 * Math.PI * 6 * n) / 250));
  host.send({
    type: "ingest",
    slotIdx: 1,
    samples: theta,
    sampleRateHz: 250,
    clockUncertaintyNs: 500_000,
    qualityFlagCode: 0,
    enqueueMs: 0,
  });
  const { out } = host.render(0, 128, 2);
  assert.equal(telemetryData[3], 4); // RouteLatencyUnmeasured
  assert.ok(out[0].every((v) => v === 0));
  assert.ok(out[1].every((v) => v === 0));

  // Upgrading to a measured wired route (12 ms) immediately admits Tier-1 PAC audio.
  host.send({ type: "route", outputLatencyMs: 12, isBluetoothA2dp: false, latencyMeasured: true });
  const admitted = host.render(128, 128, 2);
  assert.equal(telemetryData[3], 0); // None
  assert.ok(admitted.out[0].some((v) => Math.abs(v) > 0.001));
  host.send({ type: "stop" });
});

test("covers MessagePort fallback, A2DP refusal, custom program loading, and clean stop", () => {
  const validProgramJson = JSON.stringify({
    schema: "fluctara.compiled-kuramoto-program.v1",
    model_name: "fluctara.compiled-kuramoto-sakaguchi-prc",
    model_version: "1.0.0",
    program_sha256: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    calibrated: false,
    illustrative: true,
    frequency_recipe: "worklet_test_2node",
    seed: 42,
    dt_s: 0.001,
    objective: "phase_synchronisation",
    node_names: ["theta", "respiratory"],
    node_roles: ["theta", "respiratory"],
    omega_rad_s: [37.69911184307752, 0.6283185307179586],
    sigma: [0.01, 0.01],
    prc_kinds: ["type_ii", "type_ii"],
    initial_phases_rad: [0, 0],
    edges: [{ src: 0, dst: 1, coupling_rad_s: 1.5, delay_s: 0.005, phase_offset_rad: 0, plastic: false }],
    stimulus_channels: [{ channel_id: "ch0", initial_phase_rad: 0, omega_rad_s: 37.7, drive: 0 }],
    stimulus_links: [{ osc_idx: 0, stim_idx: 0, gain_rad_s: 1.0, phase_offset_rad: 0 }],
    observation_channel_count: 4,
    observation_links: [{ osc_idx: 0, obs_idx: 1, weight_rad_s: 2.0 }],
    target_indices: [0, 1],
    cluster_indices: [],
    metastability_window: 16,
  });
  const validUtf8 = new TextEncoder().encode(validProgramJson);

  const host = createWorkletHost(
    48000,
    {
      wasmModule,
      mode: 1,
      programUtf8: validUtf8,
      postPortTelemetry: false,
    },
    false,
  );

  // Ignore non-object / unknown messages
  host.send(null);
  host.send("invalid");
  host.send({ type: "unknown_command" });
  host.send({ type: "ingest", samples: [] });
  host.send({ type: "program", utf8Bytes: "not-bytes" });

  // Multi-block (> 1024 samples) MessagePort ingestion + mono output channel handling
  const bigTheta = Array.from({ length: 1200 }, (_, i) =>
    30 * Math.cos((2 * Math.PI * 6 * i) / 250),
  );
  host.send({
    type: "ingest",
    slotIdx: 1,
    samples: bigTheta,
    sampleRateHz: 250,
    clockUncertaintyNs: 500_000,
    qualityFlagCode: 0,
    enqueueMs: 0,
  });
  host.send({}); // default fallbacks on missing type
  host.send({ type: "ingest", samples: [25, 28] }); // default fallbacks on ingest fields

  // Configure slot with and without kuramotoObsIdx & unitIsSeconds
  host.send({
    type: "configure_slot",
    slotIdx: 2,
    estimatorModeCode: 2,
    centerHz: 0.1,
    transportLatencyS: 0.01,
    transportJitterS: 0.002,
    kuramotoObsIdx: 2,
    unitIsSeconds: true,
  });
  host.send({ type: "configure_slot" });

  // PAC, PLAS, and route messages (A2DP refusal vs wired)
  host.send({ type: "pac", targetThetaPhaseRad: 0.5, modulationDepth: 0.9 });
  host.send({ type: "pac" });
  host.send({ type: "plas", targetPhaseRad: 0.2, minAmplitudeUv: 12 });
  host.send({ type: "plas" });
  host.send({ type: "route", outputLatencyMs: 140, isBluetoothA2dp: true });
  const refusedMono = host.render(0, 128, 1);
  assert.ok(refusedMono.out[0].every((v) => v === 0));

  // Switch to RSA mode (mode code 2 and string) and render with repeated currentFrame (monotonic guard)
  host.send({ type: "mode", mode: 2 });
  host.send({ type: "mode", mode: "theta_gamma_pac" });
  host.send({ type: "mode", mode: "rsa_baroreflex" });
  host.send({
    type: "ingest",
    slotIdx: 2,
    samples: [0.98, 1.01],
    sampleRateHz: 1,
    clockUncertaintyNs: 1000,
    qualityFlagCode: 0,
    enqueueMs: 3,
  });
  host.render(0, 128, 2); // repeated frame 0 exercises Math.max(currentFrame, expectedFrame)

  // Program reload (valid, empty, oversized)
  host.send({ type: "program", utf8Bytes: validUtf8 });
  host.send({ type: "program", utf8Bytes: new Uint8Array(0) });
  host.send({ type: "program", utf8Bytes: new Uint8Array(300_000) });
  assert.deepEqual(
    host.posted.filter((m) => m.type === "program_loaded").map((m) => m.ok),
    [true, false, false],
  );

  host.send({ type: "unplug_slot", slotIdx: 2 });
  host.send({ type: "unplug_slot" });
  host.send({ type: "route" });
  host.send({ type: "reset_trust" });
  host.send({ type: "reset" });

  // Stop destroys handle and returns false on subsequent process()
  host.send({ type: "stop" });
  host.send({ type: "mode", mode: "sws_plas" }); // ignored after stop
  assert.equal(host.render(512, 128).keepAlive, false);
  assert.ok(host.posted.some((m) => m.type === "stopped"));
});

test("16-node connectome binds PAC/RSA by declared node_roles, refuses missing roles, and centres 70 bpm RR", () => {
  const build16NodeJson = (thetaIdx, respIdx, initPhases) => {
    const roles = new Array(16).fill(null);
    roles[2] = "gamma";
    if (thetaIdx !== null) roles[thetaIdx] = "theta";
    if (respIdx !== null) roles[respIdx] = "respiratory";
    const omegas = new Array(16).fill(2 * Math.PI * 10);
    omegas[2] = 2 * Math.PI * 40;
    omegas[3] = 2 * Math.PI * 40;
    omegas[6] = 2 * Math.PI * 6;
    omegas[15] = 2 * Math.PI * 0.1;
    return JSON.stringify({
      schema: "fluctara.compiled-kuramoto-program.v1",
      model_name: "fluctara.compiled-kuramoto-sakaguchi-prc",
      model_version: "1.0.0",
      program_sha256: "f".repeat(64),
      calibrated: false,
      illustrative: true,
      frequency_recipe: "connectome_16_wasm_role_test",
      seed: 42,
      dt_s: 0.001,
      objective: "phase_synchronisation",
      node_names: [
        "auditory_a1_left",
        "auditory_a1_right",
        "auditory_belt_assoc",
        "visual_v1_calcarine",
        "visual_extrastriate",
        "thalamocortical_relay",
        "hippocampal_theta",
        "prefrontal_dlpf",
        "parietal_precuneus",
        "sensorimotor_c3c4",
        "anterior_insula_salience",
        "posterior_cingulate_dmn",
        "locus_coeruleus_arousal",
        "vagal_nts_nucleus",
        "cardiac_sa_pacemaker",
        "respiratory_pacer",
      ],
      node_roles: roles,
      omega_rad_s: omegas,
      sigma: new Array(16).fill(0),
      prc_kinds: new Array(16).fill("type_ii"),
      initial_phases_rad: initPhases,
      edges: [],
      stimulus_channels: [],
      stimulus_links: [],
      observation_channel_count: 6,
      observation_links: [],
      target_indices: [0, 1, 2, 3, 4, 5, 6, 7, 8],
      cluster_indices: [],
      metastability_window: 16,
    });
  };

  const initPhases = new Array(16).fill(0);
  initPhases[6] = 2.4;
  initPhases[15] = 4.1;
  const full16Utf8 = new TextEncoder().encode(build16NodeJson(6, 15, initPhases));

  // 1. PAC follows node 6 (2.40 rad), not decoy index 1 (0.0 rad).
  const pacTelemetrySab = new SharedArrayBuffer(TELEMETRY_SAB_BYTES);
  const pacHost = createWorkletHost(48000, {
    wasmModule,
    mode: "sws_plas",
    outputLatencyMs: 8,
    latencyMeasured: true,
    programUtf8: full16Utf8,
    telemetrySab: pacTelemetrySab,
    reportEveryQuanta: 1,
  });
  pacHost.send({ type: "mode", mode: "theta_gamma_pac" });
  const shortTheta = Array.from({ length: 12 }, (_, n) => 35 * Math.cos((2 * Math.PI * 6 * n) / 250));
  pacHost.send({
    type: "ingest",
    slotIdx: 1,
    samples: shortTheta,
    sampleRateHz: 250,
    clockUncertaintyNs: 500_000,
    qualityFlagCode: 0,
    enqueueMs: 0,
  });
  pacHost.render(0, 128);
  const pacTel = new Float64Array(pacTelemetrySab, 8, 16);
  assert.equal(pacTel[3], 0);
  assert.ok(
    pacTel[5] > 1.2 && pacTel[5] < 3.0,
    `expected WASM PAC ear phase to follow theta node 6 (2.40 rad), got ${pacTel[5]}`,
  );
  pacHost.send({ type: "stop" });

  // 2. RSA follows node 15 (4.10 rad) and centres steady 70 bpm RR around 0 rad deviation.
  const rsaTelemetrySab = new SharedArrayBuffer(TELEMETRY_SAB_BYTES);
  const rsaHost = createWorkletHost(48000, {
    wasmModule,
    mode: "sws_plas",
    programUtf8: full16Utf8,
    telemetrySab: rsaTelemetrySab,
    reportEveryQuanta: 1,
  });
  rsaHost.send({ type: "mode", mode: "rsa_baroreflex" });
  const rr70 = 60_000 / 70;
  rsaHost.send({
    type: "ingest",
    slotIdx: 2,
    samples: [rr70, rr70, rr70],
    sampleRateHz: 1,
    clockUncertaintyNs: 0,
    qualityFlagCode: 0,
    enqueueMs: 0,
  });
  rsaHost.render(0, 128);
  const rsaTel = new Float64Array(rsaTelemetrySab, 8, 16);
  assert.equal(rsaTel[3], 0);
  const expectedRsaEnd = (4.1 + (127 / 48000) * 2 * Math.PI * 0.1) % (2 * Math.PI);
  const wrapSignedPi = (a) => ((((a + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
  assert.ok(
    Math.abs(wrapSignedPi(rsaTel[5] - expectedRsaEnd)) < 1e-3,
    `expected WASM RSA ear phase near node 15 (${expectedRsaEnd}), got ${rsaTel[5]}`,
  );

  // 3. Missing role refuses render_quantum (refusal code 5 -> slews smoothly to strict silence
  // over the 12 ms de-click ramp) and refuses mode switch (mode_refused).
  const noRespUtf8 = new TextEncoder().encode(build16NodeJson(6, null, initPhases));
  rsaHost.send({ type: "program", utf8Bytes: noRespUtf8 });
  let refusedRender = rsaHost.render(128, 128);
  assert.equal(rsaTel[3], 5);
  for (let step = 1; step <= 6; step += 1) {
    refusedRender = rsaHost.render(128 + step * 128, 128);
  }
  assert.equal(rsaTel[3], 5);
  assert.ok(refusedRender.out[0].every((v) => v === 0));
  rsaHost.send({ type: "mode", mode: "sws_plas" });
  rsaHost.send({ type: "mode", mode: "rsa_baroreflex" });
  const modeRefusals = rsaHost.posted.filter((m) => m.type === "mode_refused");
  assert.equal(modeRefusals.length, 1);
  assert.equal(modeRefusals[0].mode, "rsa_baroreflex");
  assert.equal(modeRefusals[0].reason, "missing_oscillator_role");
  rsaHost.send({ type: "stop" });
});

test("SSPE worklet slot holds pure Gaussian noise and admits clean slow waves with one fixed unit-independent config across uV and V scales", () => {
  for (const scenario of [
    { label: "microvolt", noiseSd: 40, waveAmp: 50, minAmp: 1 },
    { label: "volt", noiseSd: 40e-6, waveAmp: 50e-6, minAmp: 1e-6 },
  ]) {
    const telemetrySab = new SharedArrayBuffer(TELEMETRY_SAB_BYTES);
    const telemetryData = new Float64Array(telemetrySab, 8, 16);
    const host = createWorkletHost(48000, {
      wasmModule,
      mode: "sws_plas",
      outputLatencyMs: 8,
      isBluetoothA2dp: false,
      latencyMeasured: true,
      telemetrySab,
      postPortTelemetry: false,
    });

    host.send({ type: "plas", targetPhaseRad: 0, minAmplitudeUv: scenario.minAmp });
    // ONE fixed default narrowband (adaptiveRms=true) configuration — NO per-scenario noise tuning!
    host.send({
      type: "configure_sspe_slot",
      slotIdx: 0,
      sampleRateHz: 256,
      centerHz: 0.85,
    });
    host.send({ type: "max_phase_variance", limitRad2: 0.25 });

    let state = 0x12345678n;
    const nextU = () => {
      state = (state * 6364136223846793005n + 1442695040888963407n) & ((1n << 64n) - 1n);
      return (Number(state >> 11n) + 0.5) / 2 ** 53;
    };
    const nextGauss = (sd) => sd * Math.sqrt(-2 * Math.log(nextU())) * Math.cos(2 * Math.PI * nextU());

    let frame = 0;
    let holdQuanta = 0;
    let evalQuanta = 0;
    for (let pkt = 0; pkt < 96; pkt += 1) {
      const samples = Array.from({ length: 16 }, () => nextGauss(scenario.noiseSd));
      host.send({
        type: "ingest",
        slotIdx: 0,
        samples,
        sampleRateHz: 256,
        clockUncertaintyNs: 200_000,
        qualityFlagCode: 0,
        enqueueMs: (frame / 48000) * 1000,
      });
      for (let q = 0; q < 8; q += 1) {
        host.render(frame, 375);
        frame += 375;
        if (pkt >= 16) {
          evalQuanta += 1;
          if (telemetryData[1] === 1) holdQuanta += 1;
        }
      }
    }
    assert.equal(
      telemetryData[11],
      0,
      `${scenario.label}: pure Gaussian noise must trigger zero SWS PLAS bursts`,
    );
    assert.ok(
      holdQuanta / evalQuanta > 0.95,
      `${scenario.label}: expected >95% Hold quanta, got ${holdQuanta}/${evalQuanta}`,
    );

    // Query exposed sspe_last_variance_rad2 through worklet port: must breach 0.25 on noise.
    host.send({ type: "query_sspe_variance", slotIdx: 0 });
    const noiseVarMsgs = host.posted.filter((m) => m.type === "sspe_variance");
    assert.ok(noiseVarMsgs.length >= 1);
    const noiseVar = noiseVarMsgs[noiseVarMsgs.length - 1].varianceRad2;
    assert.ok(
      typeof noiseVar === "number" && noiseVar > 0.25,
      `${scenario.label}: expected noise variance > 0.25, got ${noiseVar}`,
    );

    // Feed clean 0.85 Hz slow wave on the EXACT SAME config (no reconfiguration!).
    let sampleIdx = 0;
    let admitQuanta = 0;
    for (let pkt = 0; pkt < 128; pkt += 1) {
      const samples = Array.from({ length: 16 }, () => {
        const v =
          scenario.waveAmp * Math.cos((2 * Math.PI * 0.85 * sampleIdx) / 256) +
          nextGauss(scenario.waveAmp * 0.1);
        sampleIdx += 1;
        return v;
      });
      host.send({
        type: "ingest",
        slotIdx: 0,
        samples,
        sampleRateHz: 256,
        clockUncertaintyNs: 200_000,
        qualityFlagCode: 0,
        enqueueMs: (frame / 48000) * 1000,
      });
      for (let q = 0; q < 8; q += 1) {
        host.render(frame, 375);
        frame += 375;
        if (pkt >= 32 && telemetryData[1] === 0) admitQuanta += 1;
      }
    }
    assert.ok(
      admitQuanta > 500,
      `${scenario.label}: expected >500 Admit quanta on clean slow wave, got ${admitQuanta}`,
    );
    assert.ok(
      telemetryData[11] >= 2,
      `${scenario.label}: expected >= 2 SWS PLAS bursts, got ${telemetryData[11]}`,
    );

    host.send({ type: "query_sspe_variance", slotIdx: 0 });
    const cleanVarMsgs = host.posted.filter((m) => m.type === "sspe_variance");
    const cleanVar = cleanVarMsgs[cleanVarMsgs.length - 1].varianceRad2;
    assert.ok(
      typeof cleanVar === "number" && cleanVar < 0.25,
      `${scenario.label}: expected clean variance < 0.25, got ${cleanVar}`,
    );

    // Cover default fallbacks, fixed-units flag, disable_sspe_slot, and null variance after disable.
    host.send({ type: "configure_sspe_slot", adaptiveRms: false });
    host.send({ type: "disable_sspe_slot", slotIdx: 0 });
    host.send({ type: "query_sspe_variance", slotIdx: 0 });
    const disabledMsgs = host.posted.filter((m) => m.type === "sspe_variance");
    assert.equal(disabledMsgs[disabledMsgs.length - 1].varianceRad2, null);
    host.send({ type: "disable_sspe_slot" });
    host.send({ type: "stop" });
  }
});

/** Options of a measured, wired route, so the engine renders sound. */
const MEASURED_ROUTE = {
  wasmModule,
  mode: "sws_plas",
  outputLatencyMs: 6,
  isBluetoothA2dp: false,
  latencyMeasured: true,
};

/**
 * Wrap the WASM exports so that every staged ingest grows linear memory after it runs, which
 * detaches every typed-array view, and record what WASM actually found staged for each call.
 */
function growMemoryAfterEachIngest(instance) {
  const real = instance.wasm;
  const staged = [];
  instance.wasm = {
    ...real,
    closedloop_worklet_ingest_staged_samples(handle, slotIdx, count, ...rest) {
      const ptr = real.closedloop_worklet_ingest_staging_ptr(handle);
      staged.push(Array.from(new Float64Array(real.memory.buffer, ptr, count)));
      const result = real.closedloop_worklet_ingest_staged_samples(handle, slotIdx, count, ...rest);
      real.memory.grow(1);
      return result;
    },
  };
  return staged;
}

test("a MessagePort ingest longer than one staging chunk survives linear-memory growth between chunks", () => {
  const host = createWorkletHost(48000, MEASURED_ROUTE);
  const staged = growMemoryAfterEachIngest(host.instance);
  const samples = Array.from({ length: 1500 }, (_, i) => i + 0.5);
  host.send({ type: "ingest", slotIdx: 0, samples, sampleRateHz: 250 });
  assert.deepEqual(staged, [samples.slice(0, 1024), samples.slice(1024)]);
});

test("draining the shared ring rebinds the staging view after a slot grows linear memory", () => {
  const sensorRingSab = new SharedArrayBuffer(RING_SAB_BYTES);
  const ringHeader = new Int32Array(sensorRingSab, 0, 8);
  const ringSlots = new Float64Array(sensorRingSab, 32, 64 * 72);
  const packets = [
    [1, 2, 3],
    [10, 20, 30, 40],
  ];
  for (const samples of packets) {
    const writeSeq = Atomics.load(ringHeader, 0);
    const base = (writeSeq & 63) * 72;
    ringSlots.set([0, 250, samples.length, 0, 0, 0], base);
    ringSlots.set(samples, base + 8);
    Atomics.store(ringHeader, 0, (writeSeq + 1) | 0);
  }
  const host = createWorkletHost(48000, { ...MEASURED_ROUTE, sensorRingSab });
  const staged = growMemoryAfterEachIngest(host.instance);
  host.render(0);
  assert.deepEqual(staged, packets);
});

test("a quantum longer than 4096 frames renders in chunks and never emits unset samples", () => {
  const host = createWorkletHost(48000, MEASURED_ROUTE);
  const real = host.instance.wasm;
  const calls = [];
  host.instance.wasm = {
    ...real,
    closedloop_worklet_render_quantum(handle, frames, nowMs) {
      calls.push([frames, nowMs]);
      return real.closedloop_worklet_render_quantum(handle, frames, nowMs);
    },
  };
  const { out, keepAlive } = host.render(0, 5000, 3);
  assert.equal(keepAlive, true);
  assert.deepEqual(calls, [
    [4096, 0],
    [904, (4096 / 48000) * 1000],
  ]);
  for (const channel of out) {
    assert.ok(channel.every(Number.isFinite));
  }
});

test("offset clocks still ramp a stop to silence when no sensor tick follows", () => {
  const workletWasmPath = fileURLToPath(
    new URL("../public/fluctara_worklet_wasm_bg.wasm", import.meta.url),
  );
  const workletWasm = new WebAssembly.Module(readFileSync(workletWasmPath));
  const host = createWorkletHost(48_000, {
    wasmModule: workletWasm,
    mode: "theta_gamma_pac",
    outputLatencyMs: 8,
    latencyMeasured: true,
  });
  const theta = Array.from({ length: 250 }, (_, n) => 35 * Math.cos((2 * Math.PI * 6 * n) / 250));
  const feed = (enqueueMs) => {
    host.send({
      type: "ingest",
      slotIdx: 1,
      samples: theta,
      sampleRateHz: 250,
      clockUncertaintyNs: 500_000,
      qualityFlagCode: 0,
      enqueueMs,
    });
  };
  const quantum = 128;
  let frame = 0;
  const renderSeconds = (seconds) => {
    const framesNeeded = Math.round(seconds * 48_000);
    let peak = 0;
    let rendered = 0;
    while (rendered < framesNeeded) {
      const { out } = host.render(frame, quantum);
      for (const sample of out[0]) peak = Math.max(peak, Math.abs(sample));
      frame += quantum;
      rendered += quantum;
    }
    return peak;
  };
  feed(0);
  renderSeconds(0.5);
  feed(500);
  const baseline = renderSeconds(0.5);
  assert.ok(baseline > 0.01, `live audio before the stop peaked at ${baseline}`);
  host.posted.length = 0;
  host.send({
    type: "manual_safety_stop",
    nowMs: 120_000,
    hrBpm: 70,
    hrMinBpm: 42,
    hrMaxBpm: 115,
  });
  const stopped = host.posted.find((message) => message.type === "safety_decision");
  assert.equal(stopped.optical, 0);
  assert.ok(stopped.flightEntry.tsMs < 2_000, `stop used ${stopped.flightEntry.tsMs}`);
  assert.notEqual(stopped.flightEntry.tsMs, 120_000);
  const bins = [];
  for (let index = 0; index < 7; index += 1) {
    if (index % 2 === 0) feed((frame / 48_000) * 1000);
    bins.push(renderSeconds(0.5) / baseline);
  }
  assert.ok(bins[0] > 0.7, bins.join(","));
  assert.ok(bins[3] < 0.75 && bins[3] > 0.25, bins.join(","));
  assert.ok(bins[6] < 0.05, bins.join(","));
  host.send({ type: "export_safety_flight" });
  const exported = host.posted.find((message) => message.type === "safety_flight_export");
  assert.ok(exported.safetyRing.length > 1);
  assert.equal(exported.schema, "fluctara.safety-flight-record.v1");
  assert.equal(exported.entries[0].prev_hash, exported.chain_anchor_hash);

  const held = createWorkletHost(48_000, {
    wasmModule: workletWasm,
    mode: "sws_plas",
    outputLatencyMs: 8,
    latencyMeasured: true,
  });
  held.render(0, 128);
  assert.equal(
    held.posted.some((message) => message.type === "safety_decision"),
    false,
    "a 1,1 hold before any decision must leave the page pending",
  );
  held.instance.safetySawDecision = true;
  held.instance.safetyHeldMonitoring = false;
  held.render(128, 128);
  const decisions = () => held.posted.filter((message) => message.type === "safety_decision");
  assert.equal(
    decisions().length,
    1,
    "the first return to monitoring after a decision must reach the page",
  );
  held.render(256, 128);
  assert.equal(decisions().length, 1);

  const edges = createWorkletHost(48_000, {
    wasmModule: workletWasm,
    mode: "sws_plas",
    outputLatencyMs: 8,
    latencyMeasured: true,
  });
  edges.send({ type: "export_safety_flight" });
  const empty = edges.posted.find((message) => message.type === "safety_flight_export");
  assert.deepEqual(empty.safetyRing, []);
  assert.equal(empty.chain_anchor_hash, "00".repeat(32));
  edges.send({
    type: "evaluate_safety",
    nowMs: 50_000,
    hrBpm: 70,
    rmssdMs: null,
    eegPeakUv: undefined,
    signalQuality: 1,
    hrMinBpm: 42,
    hrMaxBpm: 115,
    rmssdBaselineMs: 40,
  });
  const monitoring = edges.posted.find((message) => message.state === "monitoring");
  assert.ok(monitoring);
  edges.posted.length = 0;
  edges.send({ type: "manual_safety_stop", nowMs: 80_000 });
  edges.send({ type: "confirm_safety_resume", confirmed: false, nowMs: 80_100 });
  const early = edges.posted.find((message) => message.type === "safety_decision" && message.resumed === false);
  assert.equal(early.state, "grounding_ramp");
  let edgeFrame = 0;
  const edgeFrames = Math.round(3.1 * 48_000);
  let edgeRendered = 0;
  while (edgeRendered < edgeFrames) {
    edges.render(edgeFrame, quantum);
    edgeFrame += quantum;
    edgeRendered += quantum;
  }
  edges.posted.length = 0;
  edges.send({ type: "confirm_safety_resume", confirmed: true, nowMs: 1 });
  const resumed = edges.posted.find((message) => message.type === "safety_decision");
  assert.equal(resumed.resumed, true);
  assert.equal(resumed.state, "monitoring");
  assert.equal(resumed.optical, 0);
  assert.equal(resumed.audio, 1);
  edges.posted.length = 0;
  let riseFrame = edgeFrame;
  let riseRendered = 0;
  const riseFrames = Math.round(1.5 * 48_000);
  while (riseRendered < riseFrames) {
    edges.render(riseFrame, quantum);
    riseFrame += quantum;
    riseRendered += quantum;
  }
  const rising = edges.posted.filter((message) => message.type === "safety_decision");
  const mid = rising[rising.length - 1];
  assert.equal(mid.state, "monitoring");
  assert.ok(Math.abs(mid.optical - 0.5) < 0.08, `optical rise was ${mid.optical}`);
  const ring = createWorkletHost(48_000, {
    wasmModule: workletWasm,
    mode: "sws_plas",
    outputLatencyMs: 8,
    latencyMeasured: true,
  });
  const tick = (at) => {
    ring.instance.safetyClockMs = at;
    ring.send({
      type: "evaluate_safety",
      nowMs: 1_000_000,
      hrBpm: 70,
      hrMinBpm: 42,
      hrMaxBpm: 115,
    });
  };
  tick(0);
  tick(10);
  for (let step = 1; step <= 1501; step += 1) tick(step * 40);
  const full = ring.posted.filter((message) => message.type === "safety_flight_export");
  assert.equal(full.length, 0);
  ring.send({ type: "export_safety_flight" });
  const windowed = ring.posted.find((message) => message.type === "safety_flight_export");
  assert.equal(windowed.safetyRing.length, 1500);
  assert.notEqual(windowed.entries[0].prev_hash, "00".repeat(32));
  tick(200_000);
  edges.instance.safetyRing = [];
  edges.instance.safetyLastRecordMs = edges.instance.safetyClockMs;
  edges.send({ type: "manual_safety_stop", nowMs: 1 });
  const emptySpan = edges.posted.find((message) => message.flightSpanMs === 0 && message.type === "safety_decision");
  assert.ok(emptySpan);
  edges.instance.safetyClockMs = Number.NaN;
  edges.send({
    type: "evaluate_safety",
    nowMs: 9,
    hrBpm: Number.NaN,
    hrMinBpm: 42,
    hrMaxBpm: 115,
  });
  edges.send({ type: "erase_safety_flight" });
  assert.ok(edges.posted.some((message) => message.type === "safety_flight_erased"));
});

test("a chunk the engine refuses is written as silence, not as stale engine output", () => {
  const host = createWorkletHost(48000, MEASURED_ROUTE);
  host.render(0);
  const real = host.instance.wasm;
  const handle = host.instance.handle;
  // Leave stale non-zero samples in the engine's output buffers, then invalidate the handle
  // behind the processor so that every render call returns 0.
  new Float32Array(real.memory.buffer, real.closedloop_worklet_left_out_ptr(handle), 4096).fill(0.5);
  new Float32Array(real.memory.buffer, real.closedloop_worklet_right_out_ptr(handle), 4096).fill(-0.5);
  real.closedloop_worklet_destroy(handle);
  const { out } = host.render(128, 128, 3);
  for (const channel of out) {
    assert.ok(channel.every((value) => value === 0));
  }
});

test("reset re-anchors frameOrigin so JS and Rust rendered frame counters stay locked on a running AudioContext", () => {
  const telemetrySab = new SharedArrayBuffer(TELEMETRY_SAB_BYTES);
  const telemetryData = new Float64Array(telemetrySab, 8, 16);
  const host = createWorkletHost(48000, {
    ...MEASURED_ROUTE,
    mode: "sws_plas",
    telemetrySab,
    postPortTelemetry: false,
  });

  // Render on an AudioContext that has already been running for 1.0 s (frame 48000).
  host.render(48000, 128, 2);
  host.render(48128, 128, 2);
  assert.equal(telemetryData[14], 256);

  // Reset while AudioContext clock continues advancing past 1.0 s.
  host.send({ type: "reset" });

  // First quantum after reset arrives at currentFrame = 48256, then 48384, then a repeated stale 48384.
  const firstNowMs = (48256 / 48000) * 1000;
  host.send({
    type: "ingest",
    slotIdx: 0,
    samples: Array.from({ length: 64 }, (_, n) => 55 * Math.sin((2 * Math.PI * 0.85 * n) / 250)),
    sampleRateHz: 250,
    clockUncertaintyNs: 200_000,
    qualityFlagCode: 0,
    enqueueMs: firstNowMs,
  });
  host.render(48256, 128, 2);
  assert.equal(telemetryData[14], 128);
  assert.equal(telemetryData[1], 0); // Admit: AudioContext clock alignment preserved for trust staleness

  host.render(48384, 128, 2);
  assert.equal(telemetryData[14], 256);
  host.render(48384, 128, 2); // Stale currentFrame after reset stays monotonic
  assert.equal(telemetryData[14], 384);

  host.send({ type: "stop" });
  const stopped = host.posted.find((m) => m.type === "stopped");
  assert.equal(stopped?.frame, 384);
  assert.equal(stopped?.frame, telemetryData[14]);
});

const LATE_ORIGIN = 240_000;

/**
 * Absolute end of a quantum that started at `frame`.
 * @param {number} frame AudioContext frame of the quantum.
 * @param {number} frames Quantum length.
 * @param {number} [rate] Sample rate.
 * @returns {number} Milliseconds.
 */
function absoluteEndMs(frame, frames, rate = 48_000) {
  return ((frame + frames) / rate) * 1000;
}

/** Worklet host on the measured SWS route, with the shipped safety wasm. */
function safetyHost() {
  return createWorkletHost(48_000, {
    wasmModule,
    mode: "sws_plas",
    outputLatencyMs: 8,
    latencyMeasured: true,
  });
}

const HR_BOUNDS = {
  hrMinBpm: 42,
  hrMaxBpm: 115,
  rmssdMs: null,
  eegPeakUv: null,
  signalQuality: 1,
  rmssdBaselineMs: 40,
};

test("a non-zero audio origin stops, trips, and confirms on the absolute clock", () => {
  const frames = 128;
  const host = safetyHost();
  host.render(LATE_ORIGIN, frames);
  const clock = host.instance.safetyClockMs;
  assert.equal(clock, absoluteEndMs(LATE_ORIGIN, frames));
  assert.notEqual(clock, absoluteEndMs(0, frames));
  host.posted.length = 0;
  host.send({ type: "manual_safety_stop", nowMs: 1 });
  const stopped = host.posted.find((message) => message.type === "safety_decision");
  assert.equal(stopped.optical, 0);
  assert.equal(stopped.audio, 1);
  assert.equal(stopped.state, "grounding_ramp");
  assert.equal(stopped.flightEntry.tsMs, clock);
  assert.equal(host.posted.some((message) => message.type === "safety_fault"), false);

  const hr = safetyHost();
  hr.render(LATE_ORIGIN, frames);
  const hrClock = hr.instance.safetyClockMs;
  hr.send({ type: "evaluate_safety", hrBpm: 200, ...HR_BOUNDS });
  const holding = hr.posted.find((message) => message.type === "safety_decision");
  assert.equal(holding.state, "monitoring");
  assert.equal(holding.optical, 1);
  hr.posted.length = 0;
  hr.instance.safetyClockMs = hrClock + 5_000;
  hr.send({ type: "evaluate_safety", hrBpm: 200, ...HR_BOUNDS });
  const tripped = hr.posted.find((message) => message.type === "safety_decision");
  assert.equal(tripped.state, "grounding_ramp");
  assert.equal(tripped.optical, 0);
  assert.equal(tripped.audio, 1);
  assert.equal(hr.posted.some((message) => message.type === "safety_fault"), false);

  const resume = safetyHost();
  resume.render(LATE_ORIGIN, frames);
  resume.send({ type: "manual_safety_stop" });
  resume.instance.safetyClockMs = resume.instance.safetyClockMs + 3_000;
  resume.posted.length = 0;
  resume.send({ type: "confirm_safety_resume", confirmed: true, nowMs: 0 });
  const confirmed = resume.posted.find((message) => message.type === "safety_decision");
  assert.equal(confirmed.resumed, true);
  assert.equal(confirmed.state, "monitoring");
  assert.equal(confirmed.optical, 0);
  assert.equal(confirmed.audio, 1);
  assert.equal(resume.posted.some((message) => message.type === "safety_fault"), false);
});

test("frame 0 still stops, and a healthy rate at a late origin does not trip or fault", () => {
  const host = safetyHost();
  host.render(0, 128);
  assert.equal(host.instance.safetyClockMs, absoluteEndMs(0, 128));
  host.send({ type: "manual_safety_stop", nowMs: 90_000 });
  const stopped = host.posted.find((message) => message.type === "safety_decision");
  assert.equal(stopped.optical, 0);
  assert.equal(stopped.flightEntry.tsMs, absoluteEndMs(0, 128));
  host.send({ type: "confirm_safety_resume", confirmed: false, nowMs: 90_100 });
  const early = host.posted.find(
    (message) => message.type === "safety_decision" && message.resumed === false,
  );
  assert.equal(early.state, "grounding_ramp");
  assert.equal(host.posted.some((message) => message.type === "safety_fault"), false);

  const calm = safetyHost();
  calm.render(LATE_ORIGIN, 128);
  calm.instance.safetyClockMs = calm.instance.safetyClockMs + 20_000;
  calm.send({ type: "evaluate_safety", hrBpm: 70, ...HR_BOUNDS });
  const decision = calm.posted.find((message) => message.type === "safety_decision");
  assert.equal(decision.state, "monitoring");
  assert.equal(decision.optical, 1);
  assert.equal(decision.audio, 1);
  assert.equal(calm.posted.some((message) => message.type === "safety_fault"), false);

  calm.instance.safetyClockMs += 1;
  calm.posted.length = 0;
  calm.send({
    type: "evaluate_safety",
    hrBpm: Number.NaN,
    hrMinBpm: 42,
    hrMaxBpm: 115,
  });
  const tripped = calm.posted.find((message) => message.type === "safety_decision");
  assert.equal(tripped.optical, 0);
  assert.equal(tripped.state, "grounding_ramp");
  assert.equal(calm.posted.some((message) => message.type === "safety_fault"), false);
});

test("a refused supervisor call ramps to the stop and does not publish the old scales", () => {
  const host = safetyHost();
  host.render(LATE_ORIGIN, 128);
  assert.ok(host.instance.safetyAcceptedMs > 4_000);
  host.instance.safetyClockMs = 0;
  host.posted.length = 0;
  host.send({ type: "evaluate_safety", hrBpm: 70, ...HR_BOUNDS });
  assert.equal(host.posted.some((message) => message.type === "safety_decision"), false);
  const fault = host.posted.find((message) => message.type === "safety_fault");
  assert.equal(fault.call, "evaluate_safety");
  assert.equal(fault.optical, 0);
  assert.equal(fault.audio, 1);
  assert.equal(fault.state, "grounding_ramp");
  assert.equal(host.instance.wasm.closedloop_worklet_safety_scale(host.instance.handle, 0), 0);

  const stopped = safetyHost();
  stopped.render(LATE_ORIGIN, 128);
  stopped.instance.safetyClockMs = 0;
  stopped.posted.length = 0;
  stopped.send({ type: "manual_safety_stop" });
  const stopFault = stopped.posted.find((message) => message.type === "safety_fault");
  assert.equal(stopFault.call, "manual_safety_stop");
  assert.equal(stopFault.optical, 0);
  assert.equal(stopFault.audio, 1);
  assert.equal(stopped.posted.some((message) => message.type === "safety_decision"), false);

  const confirm = safetyHost();
  confirm.render(LATE_ORIGIN, 128);
  confirm.instance.safetyClockMs = 0;
  confirm.posted.length = 0;
  confirm.send({ type: "confirm_safety_resume", confirmed: true });
  const confirmFault = confirm.posted.find((message) => message.type === "safety_fault");
  assert.equal(confirmFault.call, "confirm_safety_resume");
  assert.equal(confirmFault.optical, 0);
  assert.equal(confirm.posted.some((message) => message.type === "safety_decision"), false);
});

test("a refused ramp silences output instead of publishing the supervisor scales", () => {
  const host = safetyHost();
  host.render(LATE_ORIGIN, 128);
  host.instance.safetyAcceptedMs = 0;
  host.instance.safetyClockMs = 0;
  host.posted.length = 0;
  host.send({ type: "evaluate_safety", hrBpm: 70, ...HR_BOUNDS });
  const fault = host.posted.find((message) => message.type === "safety_fault");
  assert.equal(fault.call, "evaluate_safety");
  assert.equal(fault.optical, 0);
  assert.equal(fault.audio, 0);
  assert.equal(fault.haptic, 0);
  assert.equal(fault.state, "latched_idle");
  assert.equal(host.posted.some((message) => message.type === "safety_decision"), false);
  assert.equal(host.instance.wasm.closedloop_worklet_safety_scale(host.instance.handle, 0), 1);
  const { out } = host.render(LATE_ORIGIN + 128, 128, 2);
  assert.ok(out[0].every((sample) => sample === 0));
  assert.ok(out[1].every((sample) => sample === 0));
  assert.equal(host.posted.some((message) => message.type === "safety_decision"), false);

  const thrown = safetyHost();
  thrown.render(0, 128);
  const real = thrown.instance.wasm;
  thrown.instance.wasm = {
    ...real,
    closedloop_worklet_evaluate_safety() {
      throw new Error("supervisor unavailable");
    },
    closedloop_worklet_manual_safety_stop() {
      return 0;
    },
  };
  thrown.posted.length = 0;
  thrown.send({ type: "evaluate_safety", hrBpm: 70, ...HR_BOUNDS });
  const thrownFault = thrown.posted.find((message) => message.type === "safety_fault");
  assert.equal(thrownFault.call, "evaluate_safety");
  assert.equal(thrownFault.audio, 0);
  assert.equal(thrownFault.optical, 0);
  assert.equal(thrown.posted.some((message) => message.type === "safety_decision"), false);
});

/**
 * Latch hard silence, restore the real exports, and require later calls to stay at 0.
 * @param {"return" | "throw"} ramp How the fallback ramp is refused.
 */
function assertHardSilenceStaysLatched(ramp) {
  const host = safetyHost();
  host.render(LATE_ORIGIN, 128);
  const real = host.instance.wasm;
  host.instance.wasm = {
    ...real,
    closedloop_worklet_evaluate_safety() {
      return 0;
    },
    closedloop_worklet_manual_safety_stop() {
      if (ramp === "throw") throw new Error("ramp refused");
      return 0;
    },
  };
  host.posted.length = 0;
  host.send({ type: "evaluate_safety", hrBpm: 200, ...HR_BOUNDS });
  const fault = host.posted.find((message) => message.type === "safety_fault");
  assert.equal(fault.call, "evaluate_safety");
  assert.equal(fault.optical, 0);
  assert.equal(fault.audio, 0);
  assert.equal(fault.haptic, 0);
  assert.equal(host.instance.safetyForceSilence, true);
  host.instance.wasm = real;

  host.posted.length = 0;
  const silenced = host.render(LATE_ORIGIN + 128, 128, 2);
  assert.ok(silenced.out[0].every((sample) => sample === 0));
  assert.ok(silenced.out[1].every((sample) => sample === 0));
  assert.equal(host.posted.some((message) => message.type === "safety_decision"), false);

  host.instance.safetyClockMs += 1_000;
  host.posted.length = 0;
  host.send({ type: "evaluate_safety", hrBpm: 70, ...HR_BOUNDS });
  host.send({ type: "confirm_safety_resume", confirmed: true });
  assert.equal(host.instance.active, true);
  assert.equal(host.posted.some((message) => message.type === "safety_decision"), false);
  assert.equal(host.posted.some((message) => message.type === "stopped"), false);
  const held = host.posted.filter((message) => message.type === "safety_fault");
  assert.deepEqual(
    held.map((message) => message.call),
    ["evaluate_safety", "confirm_safety_resume"],
  );
  for (const message of held) {
    assert.equal(message.optical, 0);
    assert.equal(message.audio, 0);
    assert.equal(message.haptic, 0);
    assert.equal(message.resumed, false);
    assert.equal(message.state, "latched_idle");
  }
  const still = host.render(LATE_ORIGIN + 256, 128, 2);
  assert.ok(still.out[0].every((sample) => sample === 0));
  assert.ok(still.out[1].every((sample) => sample === 0));
}

test("hard silence stays latched across a later healthy tick, stop, and confirm", () => {
  assertHardSilenceStaysLatched("return");
  assertHardSilenceStaysLatched("throw");

  const open = safetyHost();
  open.render(LATE_ORIGIN, 128);
  open.posted.length = 0;
  open.send({ type: "evaluate_safety", hrBpm: 70, ...HR_BOUNDS });
  const decision = open.posted.find((message) => message.type === "safety_decision");
  assert.equal(decision.state, "monitoring");
  assert.equal(decision.optical, 1);
  assert.equal(decision.audio, 1);
  assert.equal(decision.haptic, 1);
  assert.equal(decision.resumed, false);
  assert.equal(open.posted.some((message) => message.type === "safety_fault"), false);
  assert.equal(open.instance.safetyForceSilence, false);

  const accepted = open.instance.safetyAcceptedMs;
  open.instance.noteSafetyClock(Number.NaN);
  open.instance.noteSafetyClock(Number.POSITIVE_INFINITY);
  assert.equal(open.instance.safetyAcceptedMs, accepted);

  const recorded = safetyHost();
  recorded.render(0, 128);
  recorded.send({ type: "evaluate_safety", hrBpm: 70, ...HR_BOUNDS });
  const recordedReal = recorded.instance.wasm;
  recorded.instance.wasm = {
    ...recordedReal,
    closedloop_worklet_evaluate_safety() {
      return 0;
    },
    closedloop_worklet_manual_safety_stop() {
      return 0;
    },
  };
  recorded.posted.length = 0;
  recorded.send({ type: "evaluate_safety", hrBpm: 70, ...HR_BOUNDS });
  const recordedFault = recorded.posted.find((message) => message.type === "safety_fault");
  assert.ok(recordedFault.flightSpanMs >= 0);
  recorded.instance.wasm = recordedReal;
  recorded.posted.length = 0;
  recorded.send({ type: "confirm_safety_resume", confirmed: true });
  const stillLatched = recorded.posted.find((message) => message.type === "safety_fault");
  assert.equal(stillLatched.call, "confirm_safety_resume");
  assert.equal(stillLatched.optical, 0);
  assert.equal(stillLatched.audio, 0);
  assert.equal(stillLatched.flightSpanMs, recordedFault.flightSpanMs);
  assert.equal(recorded.posted.some((message) => message.type === "safety_decision"), false);
});

test("a latched manual stop ends the processor, and only a new session clears the latch", () => {
  const healthy = { type: "evaluate_safety", hrBpm: 70, ...HR_BOUNDS };
  for (const primary of ["refused", "throwing"]) {
    for (const fallback of ["refused", "throwing"]) {
      const host = safetyHost();
      host.render(LATE_ORIGIN, 128);
      const real = host.instance.wasm;
      host.instance.wasm = {
        ...real,
        closedloop_worklet_evaluate_safety() {
          if (primary === "throwing") throw new Error("injected primary refusal");
          return 0;
        },
        closedloop_worklet_manual_safety_stop() {
          if (fallback === "throwing") throw new Error("injected fallback refusal");
          return 0;
        },
      };
      host.send(healthy);
      host.instance.wasm = real;
      host.posted.length = 0;
      host.send(healthy);
      host.send({ type: "confirm_safety_resume", confirmed: true });
      const held = host.posted.filter(
        (message) => message.type === "safety_decision" || message.type === "safety_fault",
      );
      assert.equal(held.length, 2);
      for (const message of held) {
        assert.equal(message.type, "safety_fault");
        assert.deepEqual([message.optical, message.audio, message.haptic], [0, 0, 0]);
      }
      host.posted.length = 0;
      host.send({ type: "manual_safety_stop" });
      const after = host.render(LATE_ORIGIN + 128, 128, 2);
      assert.equal(after.keepAlive, false);
      assert.ok(after.out[0].every((sample) => sample === 0));
      assert.ok(after.out[1].every((sample) => sample === 0));
      assert.equal(host.instance.active, false);
      assert.equal(host.instance.handle, 0);
      assert.ok(host.posted.some((message) => message.type === "stopped"));
      const replacement = safetyHost();
      replacement.render(LATE_ORIGIN + 256, 128);
      replacement.posted.length = 0;
      replacement.send(healthy);
      assert.equal(replacement.instance.safetyForceSilence, false);
      const restarted = replacement.posted.find((message) => message.type === "safety_decision");
      assert.deepEqual(
        [restarted.optical, restarted.audio, restarted.haptic],
        [1, 1, 1],
      );
    }
  }

  const open = safetyHost();
  open.render(0, 128);
  open.posted.length = 0;
  open.send({ type: "manual_safety_stop" });
  const kept = open.render(128, 128);
  assert.equal(kept.keepAlive, true);
  assert.equal(open.instance.active, true);
  assert.equal(open.posted.some((message) => message.type === "stopped"), false);
  const ramp = open.posted.find((message) => message.type === "safety_decision");
  assert.equal(ramp.state, "grounding_ramp");
  assert.equal(ramp.optical, 0);
});
