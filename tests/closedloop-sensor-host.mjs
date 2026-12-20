// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Sensor transport parity through the shipped audio processor.

import assert from "node:assert/strict";
import test from "node:test";

/** Prepare the shared sensor writer and telemetry reader for one processor. */
export function createSensorHost(ringBytes, telemetryBytes) {
  const sensorRingSab = new SharedArrayBuffer(ringBytes);
  const telemetrySab = new SharedArrayBuffer(telemetryBytes);
  const ringHeader = new Int32Array(sensorRingSab, 0, 8);
  const ringSlots = new Float64Array(sensorRingSab, 32, 64 * 72);
  const telemetrySeq = new Int32Array(telemetrySab, 0, 2);
  const telemetryData = new Float64Array(telemetrySab, 8, 16);

  /** Publish a complete slot before advancing the write sequence. */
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

  return { sensorRingSab, telemetrySab, ringHeader, telemetrySeq, telemetryData, pushSabPacket };
}

/** Verify rejected theta packets and recovery with identical data over both transports. */
export function checkSensorRates(createHost, wasmModule, ringBytes, telemetryBytes) {
  const samples = Array.from({ length: 64 }, (_, n) => 35 * Math.cos((2 * Math.PI * 6 * n) / 250));
  for (const rate of [0, NaN, -1, Infinity, 0.5, 4001, undefined]) {
    for (const shared of [true, false]) {
      test(`theta rejects ${rate} Hz then recovers at 250 Hz via ${shared ? "ring" : "port"}`, () => {
        const { sensorRingSab, telemetrySab, telemetryData, pushSabPacket } =
          createSensorHost(ringBytes, telemetryBytes);
        const host = createHost(48_000, {
          wasmModule, mode: "theta_gamma_pac", outputLatencyMs: 12, latencyMeasured: true,
          sensorRingSab: shared ? sensorRingSab : null, telemetrySab,
        });

        /** Supply one theta packet at the start of a render quantum. */
        function renderPacket(sampleRateHz, frame) {
          const enqueueMs = frame / 48;
          if (shared) pushSabPacket(1, samples, sampleRateHz, 500_000, 0, enqueueMs);
          else host.send({
            type: "ingest", slotIdx: 1, samples, sampleRateHz, clockUncertaintyNs: 500_000,
            qualityFlagCode: 0, enqueueMs,
          });
          return host.render(frame).out;
        }

        try {
          const rejected = renderPacket(rate, 0);
          assert.equal(telemetryData[15], 0);
          assert.deepEqual(Array.from(telemetryData.slice(0, 4)), [1, 1, 0, 0]);
          assert.ok(rejected.every((channel) => channel.every((value) => value === 0)));
          const recovered = renderPacket(250, 128);
          assert.equal(telemetryData[15], 1);
          assert.deepEqual(Array.from(telemetryData.slice(0, 4)), [1, 0, 1, 0]);
          assert.ok(recovered[0].some((value) => Math.abs(value) > 0.001));
          // A previous valid packet must not mask acceptance of a malformed update.
          renderPacket(rate, 256);
          assert.equal(telemetryData[15], 1);
          renderPacket(250, 384);
          assert.equal(telemetryData[15], 2);
        } finally {
          host.send({ type: "stop" });
        }
      });
    }
  }
}
