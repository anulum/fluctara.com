// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the quantity and unit of a sensor channel
import { describe, expect, it } from "vitest";
import { inferWorkletSlotForMeasure, workletChannelRoute } from "./closedloop-worklet/ring";
import { parseSerialSensorLine } from "./sensor-bus";
import { buildSignalFrame, type SignalFrameV1 } from "./sensor-frame";
import { channelQuantity, channelSamples, frameSafetyInputs, serialUnit } from "./signal-quantity";

const defaults = { streamId: "serial", sourceId: "usb", epochId: "ep", sequence: 1 };

/** Build a real frame of one measure per row: measure, unit, samples. */
function frame(...rows: Array<[string, string, number[]]>): SignalFrameV1 {
  return buildSignalFrame({
    ...defaults,
    sourceKind: "serial.ndjson",
    numeratorHz: 250,
    channels: rows.map(([measure_id, unit_ucum], index) => ({
      index,
      channel_id: `c${index}`,
      measure_id,
      unit_ucum,
    })),
    channelValues: rows.map(([, , samples]) => samples),
  });
}

describe("channelQuantity", () => {
  it.each([
    ["eeg", "uV", "eeg", 1],
    ["eeg.theta", "mV", "eeg", 1e3],
    ["EEG.delta", "V", "eeg", 1e6],
    ["eeg.potential", "nV", "eeg", 1e-3],
    ["cardiac.hr", "{beats}/min", "heart_rate", 1],
    ["cardiac.hr", "/min", "heart_rate", 1],
    ["cardiac.rr", "ms", "beat_interval", 1],
    ["cardiac.ibi", "s", "beat_interval", 1e3],
    ["cardiac.interbeat", "ms", "beat_interval", 1],
    ["respiration.belt", "au", "respiration", 1],
    ["breath.flow", "L/s", "respiration", 1],
  ])("reads %s in %s as %s", (measure, unit, quantity, scale) => {
    expect(channelQuantity(measure, unit)).toEqual({ quantity, scale });
  });

  it.each([
    ["eeg.theta", "Pa"],
    ["eeg.theta", "ms"],
    ["cardiac.hr", "uV"],
    ["cardiac.rr", "uV"],
    // UCUM is case-sensitive: MS is a megasiemens and MV a megavolt.
    ["cardiac.rr", "MS"],
    ["eeg.theta", "MV"],
    ["eeg.theta", "constructor"],
    ["respiration.rate", "/min"],
    ["cardiac.ecg", "uV"],
    ["motion.acc_x", "m/s2"],
    ["emg.potential", "uV"],
    ["device.battery_level", "%"],
    ["oximetry.spo2", "%"],
    ["thermal.body_temp", "Cel"],
  ])("gives the loop nothing for %s in %s", (measure, unit) => {
    expect(channelQuantity(measure, unit)).toBeNull();
    expect(inferWorkletSlotForMeasure(measure, unit)).toBeNull();
  });
});

describe("workletChannelRoute", () => {
  it.each([
    ["eeg.delta", "uV", 0, 1],
    ["eeg.slow_wave", "mV", 0, 1e3],
    ["eeg.gamma", "uV", 1, 1],
    ["cardiac.rr", "s", 2, 1e3],
    ["respiration.phase", "rad", 3, 1],
  ])("sends %s in %s to slot %i", (measure, unit, slotIdx, scale) => {
    expect(workletChannelRoute(measure, unit)).toEqual({ slotIdx, scale });
  });

  it("keeps a heart rate out of the EEG slot", () => {
    expect(workletChannelRoute("cardiac.hr", "{beats}/min")).toBeNull();
  });
});

describe("channelSamples", () => {
  it("reads the same channel from both layouts", () => {
    const major = frame(["eeg", "uV", [1, 2, 3]], ["cardiac.rr", "s", [0.8, 0.9, 1]]);
    const interleaved: SignalFrameV1 = {
      ...major,
      layout: "sample_major",
      samples: { encoding: "float64", values: [1, 0.8, 2, 0.9, 3, 1] },
    };
    for (const each of [major, interleaved]) {
      expect([...channelSamples(each, 0, 1)]).toEqual([1, 2, 3]);
      expect([...channelSamples(each, 1, 1e3)]).toEqual([800, 900, 1000]);
    }
  });
});

describe("frameSafetyInputs", () => {
  it("never reports a beat interval as an EEG peak", () => {
    expect(frameSafetyInputs(frame(["cardiac.rr", "ms", [800, 820]]))).toEqual({
      hrBpm: 60_000 / 820,
      rmssdMs: 20,
      eegPeakUv: null,
    });
  });

  it("reports an EEG peak in microvolts whatever the declared voltage", () => {
    const expected = { hrBpm: null, rmssdMs: null, eegPeakUv: 500 };
    expect(frameSafetyInputs(frame(["eeg", "mV", [0.25, -0.5]]))).toEqual(expected);
    expect(frameSafetyInputs(frame(["eeg", "uV", [250, -500]]))).toEqual(expected);
  });

  it("separates the quantities of a mixed frame", () => {
    const mixed = frame(
      ["eeg.theta", "uV", [10, -12]],
      ["cardiac.hr", "/min", [70, 72]],
      ["respiration.belt", "au", [900, 950]],
    );
    expect(frameSafetyInputs(mixed)).toEqual({ hrBpm: 72, rmssdMs: null, eegPeakUv: 12 });
  });

  it("treats a zero rate or interval as missing and keeps a non-finite rate invalid", () => {
    expect(frameSafetyInputs(frame(["cardiac.hr", "/min", [0]])).hrBpm).toBeNull();
    expect(frameSafetyInputs(frame(["cardiac.rr", "ms", [0]])).hrBpm).toBeNull();
    const broken = frame(["cardiac.hr", "/min", [70]]);
    broken.samples.values[0] = Number.NaN;
    expect(frameSafetyInputs(broken).hrBpm).toBeNaN();
  });

  it("has no safety input for a breath belt alone", () => {
    expect(frameSafetyInputs(frame(["respiration.belt", "au", [900]]))).toEqual({
      hrBpm: null,
      rmssdMs: null,
      eegPeakUv: null,
    });
  });
});

describe("serial units", () => {
  it("implies microvolts for EEG and beats per minute for heart rate only", () => {
    expect(serialUnit("eeg.generic", undefined)).toBe("uV");
    expect(serialUnit("cardiac.hr", undefined)).toBe("{beats}/min");
    for (const measure of ["respiration.belt", "cardiac.rr", "eda.conductance"]) {
      expect(() => serialUnit(measure, undefined)).toThrow(`Serial ${measure} requires unit_ucum`);
    }
  });

  it.each([
    ["eeg.theta", "Pa"],
    ["eeg.theta", ""],
    ["eeg.theta", 42],
    ["cardiac.rr", "uV"],
    ["respiration.belt", null],
  ])("refuses %s in %s before the frame is sent on", (measure_id, unit_ucum) => {
    const compact = { measure_id, unit_ucum, channels: [[1]] };
    expect(() => parseSerialSensorLine(JSON.stringify(compact), defaults)).toThrow(measure_id);
    const full = frame(["eeg", "uV", [1]]);
    const relabelled = { ...full, channels: [{ ...full.channels[0], measure_id, unit_ucum }] };
    expect(() => parseSerialSensorLine(JSON.stringify(relabelled), defaults)).toThrow(measure_id);
  });

  it("keeps a declared unit of a measure without a rule", () => {
    const line = JSON.stringify({ measure_id: "eda.conductance", unit_ucum: "uS", channels: [[4]] });
    expect(parseSerialSensorLine(line, defaults).channels[0].unit_ucum).toBe("uS");
  });

  it("refuses a full frame with missing, miscounted or non-finite samples", () => {
    const full = frame(["eeg", "uV", [1, 2]]);
    const parse = (change: object) => () =>
      parseSerialSensorLine(JSON.stringify({ ...full, ...change }), defaults);
    expect(parse({ channels: [] })).toThrow(/requires channels and sample values/);
    expect(parse({ samples: undefined })).toThrow(/requires channels and sample values/);
    expect(parse({ sample_count: 3 })).toThrow(/sample count/);
    // JSON has no infinity, but an overflowing literal becomes one.
    const overflow = JSON.stringify(full).replace("[1,2]", "[1,1e999]");
    expect(() => parseSerialSensorLine(overflow, defaults)).toThrow(/finite/);
  });
});
