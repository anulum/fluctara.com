// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Route refusals at the public worklet and WASM boundary.

import assert from "node:assert/strict";
import test from "node:test";
import { createWorkletHost, wasmModule, TELEMETRY_SAB_BYTES } from "./closedloop-processor-host.mjs";

const wired = { outputLatencyMs: 12, isBluetoothA2dp: false, latencyMeasured: true };

/** Feed a real theta packet so route refusals cannot pass merely because the sensor is idle. */
function pac(initial = wired, shared = true) {
  const telemetrySab = shared ? new SharedArrayBuffer(TELEMETRY_SAB_BYTES) : undefined;
  const host = createWorkletHost(48_000, {
    wasmModule, mode: "theta_gamma_pac", telemetrySab, reportEveryQuanta: 1, ...initial,
  });
  host.send({
    type: "ingest", slotIdx: 1, sampleRateHz: 250, clockUncertaintyNs: 500_000,
    samples: Array.from({ length: 125 }, (_, n) => 35 * Math.cos((2 * Math.PI * 6 * n) / 250)),
    qualityFlagCode: 0, enqueueMs: 0,
  });
  let frame = 0;
  return {
    host,
    route: (profile) => host.send({ type: "route", ...profile }),
    block() {
      const { out } = host.render(frame);
      frame += 128;
      const values = shared ? new Float64Array(telemetrySab, 8) : host.posted.at(-1).values;
      return { refusal: values[3], peak: Math.max(...out.flatMap((ch) => Array.from(ch, Math.abs))) };
    },
  };
}

test("PAC accepts 40 ms sensor-to-ear, fades out above it and resumes at the limit", () => {
  // The worklet adds the PAC sensor's 4 ms transport delay to the measured output.
  const { host, route, block } = pac({ ...wired, outputLatencyMs: 35.999 }, false);
  try {
    for (const outputLatencyMs of [35.999, 36, 36.001, 36]) {
      if (outputLatencyMs !== 35.999) route({ ...wired, outputLatencyMs });
      const { refusal, peak } = block();
      const totalMs = host.posted.at(-1).values[9];
      assert.ok(Math.abs(totalMs - (outputLatencyMs + 4)) < 1e-9);
      if (outputLatencyMs > 36) {
        assert.equal(refusal, 2);
        for (let i = 0; i < 12; i++) block();
        assert.deepEqual(block(), { refusal: 2, peak: 0 });
      } else {
        assert.equal(refusal, 0);
        assert.ok(peak > 0.001);
      }
    }
  } finally {
    host.send({ type: "stop" });
  }
});

for (const [name, profile, code] of [
  ["over-range Bluetooth", { outputLatencyMs: 5001, isBluetoothA2dp: true, latencyMeasured: false }, 1],
  ["over-range wired", { ...wired, outputLatencyMs: 5001 }, 4],
  ["exact upper bound", { ...wired, outputLatencyMs: 5000 }, 2],
  ["negative", { ...wired, outputLatencyMs: -1 }, 4],
  ["zero measured", { ...wired, outputLatencyMs: 0 }, 4],
  ["non-finite", { ...wired, outputLatencyMs: NaN }, 4],
  ["infinite", { ...wired, outputLatencyMs: Infinity }, 4],
  ["numeric string", { ...wired, outputLatencyMs: "12" }, 4],
  ["string flag", { ...wired, latencyMeasured: "false" }, 4],
]) {
  for (const start of [false, true]) {
    test(`PAC refuses ${name} at ${start ? "construction" : "route replacement"} until recovery`, () => {
      const { host, route, block } = pac(start ? profile : wired);
      try {
        if (!start) {
          assert.ok(block().peak > 0.001);
          route(profile);
        }
        assert.equal(block().refusal, code);
        // Let any previously audible route finish its de-click ramp.
        for (let i = 0; i < 12; i++) block();
        assert.deepEqual(block(), { refusal: code, peak: 0 });
        route(wired);
        const recovered = block();
        assert.equal(recovered.refusal, 0);
        assert.ok(recovered.peak > 0.001);
      } finally {
        host.send({ type: "stop" });
      }
    });
  }
}

for (const shared of [false, true]) {
  test(`loss of the refusal path retires the processor and invalidates telemetry (shared=${shared})`, () => {
    const { host, route, block } = pac(wired, shared);
    assert.ok(block().peak > 0.001);
    const real = host.instance.wasm;
    host.instance.wasm = {
      ...real,
      closedloop_worklet_set_route_profile() {
        if (shared) throw new Error("unavailable engine");
        return 0;
      },
    };
    route(wired);
    assert.equal(host.render(128).keepAlive, false);
    assert.equal(host.posted.at(-1).type, "stopped");
    assert.ok(host.posted.some((m) => m.type === "safety_fault" && m.audio === 0));
    if (shared) assert.equal(Atomics.load(host.instance.telemetrySeq, 0), 0);
    else assert.equal(host.posted.findLast((m) => m.type === "telemetry").values, null);
  });
}
