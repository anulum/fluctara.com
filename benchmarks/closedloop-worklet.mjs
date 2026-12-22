// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Sub-5 ms WebAssembly AudioWorklet closed-loop quantum latency and PCM digest benchmark

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { loadavg } from "node:os";
import { isAbsolute, resolve } from "node:path";
import { createContext, runInContext } from "node:vm";
import { meanUncertainty } from "./uncertainty.mjs";

const output = process.argv[2];
if (!output || !isAbsolute(output)) {
  throw new Error("Supply an explicit absolute benchmark output path");
}

const workletPath = resolve("public/closedloop-worklet.js");
const wasmPath = resolve("public/fluctara_worklet_wasm_bg.wasm");
const workletSource = readFileSync(workletPath, "utf8");
const wasmBytes = readFileSync(wasmPath);
const wasmModule = new WebAssembly.Module(wasmBytes);

const SAMPLE_RATE = 48_000;
const TOTAL_FRAMES = 48_000;
const QUANTUM_FRAMES = 128;
const QUANTA_COUNT = TOTAL_FRAMES / QUANTUM_FRAMES;
const REPEATS = 5;

const SCENARIOS = [
  { name: "sws_plas_48k", mode: "sws_plas", slotIdx: 0, freqHz: 0.85, amp: 60, isA2dp: false, latencyMeasured: true },
  { name: "theta_gamma_pac_48k", mode: "theta_gamma_pac", slotIdx: 1, freqHz: 6.0, amp: 35, isA2dp: false, latencyMeasured: true },
  { name: "rsa_baroreflex_48k", mode: "rsa_baroreflex", slotIdx: 2, freqHz: 0.10, amp: 1000, isA2dp: false, latencyMeasured: true },
  { name: "theta_gamma_pac_a2dp_refused", mode: "theta_gamma_pac", slotIdx: 1, freqHz: 6.0, amp: 35, isA2dp: true, latencyMeasured: true },
  { name: "theta_gamma_pac_unmeasured_refused", mode: "theta_gamma_pac", slotIdx: 1, freqHz: 6.0, amp: 35, isA2dp: false, latencyMeasured: false },
];

const results = [];

for (const scenario of SCENARIOS) {
  let ProcessorCtor;
  const ctx = createContext({
    WebAssembly,
    Float32Array,
    Float64Array,
    Int32Array,
    Uint8Array,
    SharedArrayBuffer,
    Atomics,
    Math,
    Number,
    Boolean,
    Array,
    TypeError,
    RangeError,
    sampleRate: SAMPLE_RATE,
    currentFrame: 0,
    AudioWorkletProcessor: class {
      port = { onmessage: null, postMessage() {} };
    },
    registerProcessor(_name, ctor) {
      ProcessorCtor = ctor;
    },
  });
  runInContext(workletSource, ctx, { filename: workletPath });

  const runOnce = () => {
    const sensorRingSab = new SharedArrayBuffer(32 + 64 * 72 * 8);
    const telemetrySab = new SharedArrayBuffer(8 + 16 * 8);
    const ringHeader = new Int32Array(sensorRingSab, 0, 8);
    const ringSlots = new Float64Array(sensorRingSab, 32, 64 * 72);
    const telemetryView = new Float64Array(telemetrySab, 8, 16);

    const processor = new ProcessorCtor({
      processorOptions: {
        wasmModule,
        mode: scenario.mode,
        outputLatencyMs: scenario.isA2dp ? 140 : scenario.latencyMeasured ? 6 : 0,
        isBluetoothA2dp: scenario.isA2dp,
        latencyMeasured: scenario.latencyMeasured,
        sensorRingSab,
        telemetrySab,
        postPortTelemetry: false,
      },
    });

    const interleaved = new Float32Array(TOTAL_FRAMES * 2);
    const left = new Float32Array(QUANTUM_FRAMES);
    const right = new Float32Array(QUANTUM_FRAMES);
    const quantumTimesNs = [];

    for (let q = 0; q < QUANTA_COUNT; q++) {
      const frame = q * QUANTUM_FRAMES;
      ctx.currentFrame = frame;
      if (q % 15 === 0) {
        const w = Atomics.load(ringHeader, 0);
        const base = (w & 63) * 72;
        if (scenario.slotIdx === 2) {
          ringSlots[base] = 2;
          ringSlots[base + 1] = 1;
          ringSlots[base + 2] = 1;
          ringSlots[base + 3] = 500_000;
          ringSlots[base + 4] = 0;
          ringSlots[base + 5] = (frame / SAMPLE_RATE) * 1000;
          ringSlots[base + 8] = 1000 + 80 * Math.sin((2 * Math.PI * 0.1 * frame) / SAMPLE_RATE);
        } else {
          ringSlots[base] = scenario.slotIdx;
          ringSlots[base + 1] = 250;
          ringSlots[base + 2] = 10;
          ringSlots[base + 3] = 500_000;
          ringSlots[base + 4] = 0;
          ringSlots[base + 5] = (frame / SAMPLE_RATE) * 1000;
          for (let i = 0; i < 10; i++) {
            const t = (q * 10 + i) / 250;
            ringSlots[base + 8 + i] = scenario.amp * Math.cos(2 * Math.PI * scenario.freqHz * t);
          }
        }
        Atomics.store(ringHeader, 0, (w + 1) | 0);
      }

      const qStart = process.hrtime.bigint();
      processor.process([], [[left, right]]);
      quantumTimesNs.push(Number(process.hrtime.bigint() - qStart));

      for (let i = 0; i < QUANTUM_FRAMES; i++) {
        interleaved[(frame + i) * 2] = left[i];
        interleaved[(frame + i) * 2 + 1] = right[i];
      }
    }
    processor.port.onmessage({ data: { type: "stop" } });
    const sortedQuanta = [...quantumTimesNs].sort((a, b) => a - b);
    return {
      interleaved,
      medianQuantumUs: sortedQuanta[Math.floor(sortedQuanta.length / 2)] / 1000,
      p99QuantumUs: sortedQuanta[Math.floor(sortedQuanta.length * 0.99)] / 1000,
      actuationLatencyMs: telemetryView[10],
      routeRefusalCode: telemetryView[3],
    };
  };

  runOnce(); // warmup
  const totalNs = [];
  let lastRun;
  for (let r = 0; r < REPEATS; r++) {
    const t0 = process.hrtime.bigint();
    lastRun = runOnce();
    totalNs.push(Number(process.hrtime.bigint() - t0));
  }
  const sortedTotal = [...totalNs].sort((a, b) => a - b);
  results.push({
    case: scenario.name,
    frames: TOTAL_FRAMES,
    quantum_frames: QUANTUM_FRAMES,
    quantum_budget_us: (QUANTUM_FRAMES / SAMPLE_RATE) * 1_000_000,
    median_quantum_us: Number(lastRun.medianQuantumUs.toFixed(3)),
    p99_quantum_us: Number(lastRun.p99QuantumUs.toFixed(3)),
    actuation_latency_ms: Number(lastRun.actuationLatencyMs.toFixed(3)),
    route_refusal_code: lastRun.routeRefusalCode,
    median_1s_render_ns: sortedTotal[2],
    render_1s_ns_uncertainty: meanUncertainty(totalNs),
    pcm_sha256: createHash("sha256").update(new Uint8Array(lastRun.interleaved.buffer)).digest("hex"),
  });
}

writeFileSync(
  output,
  JSON.stringify(
    {
      schema_version: "fluctara.closedloop-worklet-cost.v1",
      measured_at: new Date().toISOString(),
      node: process.version,
      host_load_average: loadavg(),
      host_context:
        "Non-isolated host V8 WebAssembly + AudioWorkletGlobalScope SPSC SharedArrayBuffer measurement [PROVISIONAL]",
      source_sha256: {
        "public/closedloop-worklet.js": createHash("sha256").update(workletSource).digest("hex"),
        "public/fluctara_worklet_wasm_bg.wasm": createHash("sha256").update(wasmBytes).digest("hex"),
      },
      results,
    },
    null,
    2,
  ) + "\n",
  { flag: "wx", mode: 0o600 },
);
