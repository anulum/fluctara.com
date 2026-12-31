// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Slow-wave cues of the shipped processor wait for proof of deep sleep

import assert from "node:assert/strict";
import test from "node:test";
import { createWorkletHost, wasmModule, TELEMETRY_SAB_BYTES } from "./closedloop-processor-host.mjs";

const AUDIO_HZ = 48_000;
const BLOCK = 4_000;
const REFUSAL = 3;
const BURSTS = 11;
const SLEEP_GATE_VETOED = 6;

/** Start the shipped engine on a measured wired route and count its time. */
function startSession(mode = "sws_plas") {
  const telemetrySab = new SharedArrayBuffer(TELEMETRY_SAB_BYTES);
  const host = createWorkletHost(AUDIO_HZ, {
    wasmModule, mode, outputLatencyMs: 6, latencyMeasured: true, telemetrySab, postPortTelemetry: false,
  });
  return { host, telemetry: new Float64Array(telemetrySab, 8, 16), frame: 0, sample: 0 };
}

/** Feed whole seconds of one EEG wave and return the loudest sample heard after the fade of 0.25 s. */
function hear(session, seconds, { rateHz = 250, hz = 0.85, uv = 60, slotIdx = 0 } = {}) {
  let peak = 0;
  for (let step = 0; step < seconds * 2; step += 1) {
    const samples = Array.from({ length: rateHz / 2 }, (_, n) =>
      uv * Math.cos((2 * Math.PI * hz * (session.sample + n)) / rateHz));
    session.sample += samples.length;
    session.host.send({
      type: "ingest", slotIdx, samples, sampleRateHz: rateHz, clockUncertaintyNs: 500_000,
      qualityFlagCode: 0, enqueueMs: (session.frame / AUDIO_HZ) * 1000,
    });
    for (let block = 0; block < AUDIO_HZ / 2 / BLOCK; block += 1) {
      const { out } = session.host.render(session.frame, BLOCK);
      session.frame += BLOCK;
      if (step > 0 || block > 2) peak = Math.max(peak, ...out[0].map(Math.abs), ...out[1].map(Math.abs));
    }
  }
  return peak;
}

/** A session whose gate has opened after its first minute. */
function asleep() {
  const session = startSession();
  hear(session, 63);
  assert.ok(hear(session, 4) > 0.02, "cues sound in steady deep sleep");
  return session;
}

test("slow-wave cues stay silent for the first minute of deep-sleep waves and sound after it", () => {
  const session = startSession();
  assert.equal(hear(session, 58), 0);
  assert.equal(session.telemetry[REFUSAL], SLEEP_GATE_VETOED);
  assert.equal(session.telemetry[BURSTS], 0);
  assert.ok(hear(session, 8) > 0.02);
  assert.equal(session.telemetry[REFUSAL], 0);
  assert.ok(session.telemetry[BURSTS] >= 1);
});

test("waves that are no deep sleep never open the gate", () => {
  assert.equal(hear(startSession(), 70, { uv: 10 }), 0, "too shallow");
  assert.equal(hear(startSession(), 70, { hz: 10 }), 0, "alpha waves of a waking person");
});

for (const [cause, disturb] of Object.entries({
  "movement of 0.2 g": ({ host }) => host.send({ type: "sleep_motion", deltaG: 0.2 }),
  "an accelerometer that cannot be trusted": ({ host }) => host.send({ type: "sleep_motion", deltaG: NaN }),
  "two seconds of waking alpha waves": (session) => hear(session, 2, { hz: 10 }),
  "a trust reset after a gap": ({ host }) => host.send({ type: "reset_trust" }),
  "an unplugged and replugged sensor": ({ host }) => host.send({ type: "unplug_slot", slotIdx: 0 }),
  "another sampling rate": (session) => hear(session, 1, { rateHz: 256 }),
  "a rate that no gate can read": (session) => hear(session, 1, { rateHz: 32 }),
})) {
  test(`${cause} silences the cues until a new minute has passed`, () => {
    const session = asleep();
    disturb(session);
    assert.equal(hear(session, 50), 0);
    assert.equal(session.telemetry[REFUSAL], SLEEP_GATE_VETOED);
    hear(session, 45);
    assert.ok(hear(session, 4) > 0.02, "the gate opens again");
  });
}

test("lying still and unplugging another sensor leave the cues alone", () => {
  const session = asleep();
  session.host.send({ type: "sleep_motion", deltaG: 0.05 });
  session.host.send({ type: "unplug_slot", slotIdx: 2 });
  assert.ok(hear(session, 4) > 0.02);
});

test("a switch into slow-wave mode starts closed, and the other modes have no sleep gate", () => {
  const session = startSession("theta_gamma_pac");
  hear(session, 63);
  assert.ok(hear(session, 2, { slotIdx: 1, hz: 6, uv: 35 }) > 0.001, "theta mode sounds at once");
  session.host.send({ type: "mode", mode: "sws_plas" });
  assert.equal(hear(session, 50), 0);
  hear(session, 12);
  assert.ok(hear(session, 4) > 0.02);
  session.host.send({ type: "mode", mode: "sws_plas" });
  assert.ok(hear(session, 4) > 0.02, "the same mode again does not start the minute again");
  session.host.send({ type: "mode", mode: "theta_gamma_pac" });
  assert.ok(hear(session, 2, { slotIdx: 1, hz: 6, uv: 35 }) > 0.001);
});

test("a processor that cannot attach the gate falls silent and ends", () => {
  const { host } = startSession();
  host.instance.wasm.closedloop_worklet_destroy(host.instance.handle);
  host.send({ type: "reset_trust" });
  assert.deepEqual(
    host.posted.filter(({ type }) => type === "safety_fault" || type === "stopped")
      .map(({ type, call, audio }) => [type, call, audio]),
    [["safety_fault", "sleep_gate", 0], ["stopped", undefined, undefined]],
  );
  assert.equal(host.render(0).keepAlive, false);
});
