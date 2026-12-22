// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the closed-loop demonstration signal generator
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { simulateRrInterval } from "./closedloop";
import { closedLoopDemoStep } from "./closedloop-demo-signals";
import { CLOSEDLOOP_PARADIGM_OPTIONS, closedLoopParadigmLabel } from "./closedloop-session-types";
import { parseSerialSensorLine } from "./sensor-bus";
import { frameSafetyInputs } from "./signal-quantity";

describe("closedLoopDemoStep", () => {
  it("feeds SWS PLAS a 0.85 Hz slow wave on slot 0, ten samples at 250 Hz, scaled by coherence", () => {
    const step = closedLoopDemoStep("sws_plas", 0, 0.5);
    expect(step.cursor).toBe(10);
    expect(step.rrMs).toBeNull();
    expect(step.ingest).toMatchObject({ slotIdx: 0, sampleRateHz: 250, clockUncertaintyNs: 500_000 });
    const samples = Array.from(step.ingest?.samples ?? []);
    expect(samples).toHaveLength(10);
    expect(samples[0]).toBeCloseTo(30, 12);
    expect(samples[3]).toBeCloseTo(30 * Math.cos((2 * Math.PI * 0.85 * 3) / 250), 12);
  });

  it("feeds θ–γ PAC a 6 Hz theta wave on slot 1 that continues from the cursor", () => {
    const step = closedLoopDemoStep("theta_gamma_pac", 40, 1);
    expect(step.cursor).toBe(50);
    expect(step.ingest?.slotIdx).toBe(1);
    expect(step.ingest?.samples[0]).toBeCloseTo(35 * Math.cos((2 * Math.PI * 6 * 40) / 250), 12);
  });

  it("floors coherence at 0.1 so the demonstration never falls silent", () => {
    expect(closedLoopDemoStep("sws_plas", 0, 0).ingest?.samples[0]).toBeCloseTo(6, 12);
  });

  it("gives the RSA paradigm one simulated R-R interval on slot 2 every 25 ticks", () => {
    const quiet = closedLoopDemoStep("rsa_baroreflex", 1, 0.6);
    expect(quiet).toEqual({
      ingest: null,
      rrMs: null,
      safety: { hrBpm: null, eegPeakUv: null },
      cursor: 2,
    });
    const beat = closedLoopDemoStep("rsa_baroreflex", 25, 0.6);
    const rr = simulateRrInterval(0.6, 26 / 25);
    expect(beat).toEqual({
      ingest: { slotIdx: 2, samples: [rr], sampleRateHz: 1, clockUncertaintyNs: 1_000_000 },
      rrMs: rr,
      safety: { hrBpm: 60_000 / rr, eegPeakUv: null },
      cursor: 26,
    });
  });
});

describe("the shipped safety supervisor", () => {
  type Supervisor = Record<string, (...args: number[]) => number> & { memory: WebAssembly.Memory };
  const compiled = new WebAssembly.Module(readFileSync("public/fluctara_worklet_wasm_bg.wasm"));
  const imports: Record<string, Record<string, () => number>> = {};
  for (const entry of WebAssembly.Module.imports(compiled)) {
    (imports[entry.module] ??= {})[entry.name] = () => 0;
  }

  /** Feed 20 seconds of 40 ms ticks, and return when the supervisor lowers the light, or null. */
  function stopsAt(observe: (tick: number) => { hrBpm: number | null; eegPeakUv: number | null }) {
    const wasm = new WebAssembly.Instance(compiled, imports).exports as unknown as Supervisor;
    const handle = wasm.closedloop_worklet_create(48_000, 2);
    const staging = wasm.closedloop_worklet_ingest_staging_ptr(handle);
    for (let tick = 0; tick <= 500; tick += 1) {
      const { hrBpm, eegPeakUv } = observe(tick);
      const values = [hrBpm ?? 0, 0, eegPeakUv ?? 0, 0, 42, 115, 0];
      new Float64Array(wasm.memory.buffer, staging, 7).set(values);
      const present = (hrBpm === null ? 0 : 1) | (eegPeakUv === null ? 0 : 4);
      expect(wasm.closedloop_worklet_evaluate_safety(handle, tick * 40, present)).toBe(1);
      if (wasm.closedloop_worklet_safety_scale(handle, 0) !== 1) return tick * 40;
    }
    return null;
  }

  it.each(["sws_plas", "theta_gamma_pac", "rsa_baroreflex"] as const)(
    "keeps the %s demonstration running",
    (mode) => {
      let cursor = 0;
      expect(
        stopsAt(() => {
          const step = closedLoopDemoStep(mode, cursor, 0.6);
          cursor = step.cursor;
          return step.safety;
        }),
      ).toBeNull();
    },
  );

  it("stops on an EEG at the rail that the sensor declares in millivolts", () => {
    const line = JSON.stringify({ measure_id: "eeg", unit_ucum: "mV", channels: [[0.5, -0.5]] });
    const defaults = { streamId: "serial", sourceId: "usb", epochId: "ep", sequence: 1 };
    const inputs = frameSafetyInputs(parseSerialSensorLine(line, defaults));
    expect(inputs.eegPeakUv).toBe(500);
    expect(stopsAt(() => inputs)).toBe(3_000);
  });
});

describe("closed-loop paradigm labels", () => {
  it("lists every engine once, in display order, with the label the audio bar shows", () => {
    expect(CLOSEDLOOP_PARADIGM_OPTIONS.map((o) => o.id)).toEqual([
      "server_macro",
      "sws_plas",
      "theta_gamma_pac",
      "rsa_baroreflex",
    ]);
    for (const option of CLOSEDLOOP_PARADIGM_OPTIONS) {
      expect(closedLoopParadigmLabel(option.id)).toBe(option.label);
    }
    expect(closedLoopParadigmLabel("rsa_baroreflex")).toBe("0.1 Hz RSA");
  });
});
