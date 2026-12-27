// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Native geometry contract qualification

import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { decimalSeed, defaultPreferences, encodePreferences, geometryExport, initCommand, initQuery, outerCycles,
  parseAudio, parseLog, parseRun, parseState, responseRecord, validatePreferences, type Observation } from "./contracts";

const backend = resolve(process.env.FLUCTARA_E2E_BACKEND_ROOT ?? "../FLUCTARA");
const receipts = JSON.parse(execFileSync(resolve(backend, ".venv/bin/python"), ["-c", `
import json
from dataclasses import asdict
from fluctara.scpn.ssgf import SSGFBridge
engine = SSGFBridge(seed=2**64-1, n_micro=2)
initial = engine.state()
run = engine.advance(2)
print(json.dumps({"initial": initial, "state": engine.state(), "audio": engine.audio_mapping(),
                  "run": {"logs": [asdict(row) for row in run["logs"]], "audio_mapping": run["audio_mapping"]}}))
`], { cwd: backend, encoding: "utf8", timeout: HANGING_STEP_MS })) as Record<string, unknown>;
import { HANGING_STEP_MS } from "../../../config/test/limits";

function observed(scope: Observation["scope"] = "account-rest"): Observation {
  const run = parseRun(receipts.run, 2);
  return { scope, initialisation: { ...defaultPreferences(), seed_decimal: "18446744073709551615", n_micro: 2 },
    logs: run.logs, state: parseState(receipts.state), audio: run.audio_mapping };
}

describe("exact complete controls", () => {
  it("preserves every native seed digit in both actual transport encodings", () => {
    const p = observed().initialisation!;
    expect(validatePreferences(p)).toEqual(p);
    expect(JSON.parse(encodePreferences(p))).toEqual(p);
    expect(new URLSearchParams(initQuery(p)).get("seed")).toBe(p.seed_decimal);
    expect(initCommand(p)).toContain('"seed":18446744073709551615}');
    expect(decimalSeed("0")).toBe("0");
    expect(decimalSeed("9007199254740993")).toBe("9007199254740993");
    expect(outerCycles(100)).toBe(100);
  });
  it.each(["01", "-1", "1e2", "18446744073709551616", "184467440737095516150", "42\n", "42\r", "42\u2028", "", 42, null])("refuses malformed or rounded seed %s", (seed) => {
    expect(() => decimalSeed(seed)).toThrow();
  });
  it.each([null, [], 1, "controls"])('refuses non-object controls %s', (input) => {
    expect(() => validatePreferences(input)).toThrow();
  });
  it.each([
    { schema_version: "obsolete" }, { n: 15 }, { user_id: "other" }, { lr_z: -0.1 }, { lr_z: 1.1 },
    { lr_z: NaN }, { noise_amp: Infinity }, { n_micro: 0 }, { n_micro: 101 }, { n_micro: 1.5 },
    { pgbo_enabled: 1 }, { seed_decimal: 42 }, { n_outer: 0 }, { n_outer: 101 },
  ])("refuses inadmissible controls %s", (change) => {
    expect(() => validatePreferences({ ...defaultPreferences(), ...change })).toThrow();
  });
  it("requires every saved control, including its explicit version", () => {
    for (const key of Object.keys(defaultPreferences())) {
      const p: Record<string, unknown> = { ...defaultPreferences() };
      delete p[key];
      expect(() => validatePreferences(p)).toThrow();
    }
  });
});

describe("actual compiled observations", () => {
  it("admits unchanged native states, every projected log and all audio intent", () => {
    expect(parseState(receipts.initial).step_count).toBe(0);
    expect(parseState(receipts.state).step_count).toBe(2);
    const run = parseRun(receipts.run, 2);
    expect(run.logs.map((log) => log.step)).toEqual([0, 1]);
    expect(Object.keys(run.logs[0])).toHaveLength(12);
    expect(Object.keys(run.audio_mapping)).toHaveLength(17);
    expect(run.audio_mapping).toEqual(parseAudio(receipts.audio));
  });
  it.each([null, [], false])("refuses an invalid response object %s", (value) => {
    expect(() => responseRecord(value)).toThrow();
  });
  it.each([{ step_count: -1 }, { step_count: 201 }, { step_count: 0.5 }, { r_global: "0.1" }])("refuses malformed state %s", (changes) => {
    expect(() => parseState({ ...responseRecord(receipts.state), ...changes })).toThrow();
  });
  it("refuses incomplete, excessive and disordered native batches", () => {
    const run = parseRun(receipts.run, 2);
    expect(() => parseRun({ ...run, logs: null }, 2)).toThrow();
    expect(() => parseRun({ ...run, logs: run.logs.slice(0, 1) }, 2)).toThrow();
    expect(() => parseRun({ ...run, logs: [...run.logs, ...run.logs] }, 2)).toThrow();
    expect(() => parseRun({ ...run, logs: [...run.logs].reverse() }, 2)).toThrow();
    expect(() => parseRun(run, 0)).toThrow();
    expect(() => parseLog({ ...run.logs[0], step: 200 })).toThrow();
  });
  it("refuses missing or corrupted observables instead of inventing their values", () => {
    const run = parseRun(receipts.run, 2);
    for (const key of Object.keys(run.logs[0])) {
      const log: Record<string, unknown> = { ...run.logs[0] }; delete log[key];
      expect(() => parseLog(log)).toThrow();
    }
    for (const key of Object.keys(run.audio_mapping)) {
      const audio: Record<string, unknown> = { ...run.audio_mapping }; delete audio[key];
      expect(() => parseAudio(audio)).toThrow();
    }
    expect(() => parseAudio({ ...run.audio_mapping, brainwave_band: "" })).toThrow();
    expect(() => parseAudio({ ...run.audio_mapping, beat_hz: -Infinity })).toThrow();
  });
});

describe("private observed-receipt export", () => {
  it.each(["account-rest", "connection-stream"] as const)("preserves actual %s observables, scope and provenance", (scope) => {
    const view = observed(scope), exported = JSON.parse(geometryExport(view));
    expect(exported).toMatchObject({ schema_version: "fluctara.ssgf.observation.v1", basis: "synthetic_geometry_model",
      implementation: "compiled-rust", physiological_measurement: false, emitted_audio: false, geometry_persisted: false, ...view });
    expect(exported.initialisation.seed_decimal).toBe("18446744073709551615");
  });
  it("preserves unknown controls and genuinely absent native observations", () => {
    const state = parseState(receipts.initial);
    expect(JSON.parse(geometryExport({ scope: "account-rest", initialisation: null, logs: [], state, audio: null })))
      .toMatchObject({ initialisation: null, logs: [], state, audio: null });
    expect(JSON.parse(geometryExport({ ...observed(), logs: [], state: null })).state).toBeNull();
    expect(JSON.parse(geometryExport({ ...observed(), state: null, audio: null })).logs).toEqual(observed().logs);
  });
  it("refuses empty, foreign-scope and excessive exports", () => {
    expect(() => geometryExport({ scope: "account-rest", initialisation: null, logs: [], state: null, audio: null })).toThrow();
    expect(() => geometryExport({ ...observed(), scope: "other" as Observation["scope"] })).toThrow();
    expect(() => geometryExport({ ...observed(), logs: Array.from({ length: 201 }, () => observed().logs[0]) })).toThrow();
  });
});
