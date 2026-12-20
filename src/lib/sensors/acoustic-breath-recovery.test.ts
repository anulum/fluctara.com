// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Microphone recovery through the shipped worklet and frame parser
// @vitest-environment node
import { readFileSync } from "node:fs";
import { host } from "../../../tests/audio-worklet-host.mjs";
import { expect, it } from "vitest";
import { parseBreathWorkletMessage } from "./acoustic-breath-frame";

const source = readFileSync("public/breath-mic-worklet.js", "utf8");

/** Deliver blocks across envelope boundaries, checking the processor's silent output. */
function capture(rate: number, samples: Float32Array) {
  const processor = host(source, rate, {});
  expect(processor.registration).toBe("fluctara-breath-mic");
  const { output, running } = processor.render(samples.length, samples, 1);
  expect(running.every(Boolean)).toBe(true);
  for (const channel of output) expect(channel.every(value => value === 0)).toBe(true);
  const reports = processor.reports;
  return reports.map(message => {
    const telemetry = parseBreathWorkletMessage(message);
    if (!telemetry) throw new Error("Unusable microphone telemetry");
    return telemetry;
  });
}

/** Synthetic 500 Hz carrier with a 12 cycles/minute amplitude envelope. */
function carrier(rate: number, seconds: number) {
  return Float32Array.from({ length: seconds * rate }, (_, frame) => {
    const t = frame / rate;
    return (0.2 + 0.15 * Math.sin(2 * Math.PI * 0.2 * t)) * Math.sin(2 * Math.PI * 500 * t);
  });
}

it.each([44100, 48000])("recovers each damaged hop on the original clock at %i Hz", rate => {
  const hop = rate / 20;
  const samples = carrier(rate, 2);
  samples[0] = NaN;
  samples[2 * hop - 1] = Infinity;
  samples[2 * hop + 129] = -Infinity;
  const reports = capture(rate, samples);
  expect(reports).toHaveLength(40);
  for (const [index, report] of reports.entries()) {
    expect(report.frame).toBe((index + 1) * hop);
    expect(report.timestampSec).toBe(report.frame / rate);
    expect(report.valid).toBe(false);
    expect(report.trustClass).toBe("tier3_observational");
    if (index < 3) expect(report).toMatchObject({ reason: "warming_up", envelopeRms: 0 });
    else expect(report.envelopeRms).toBeGreaterThan(0);
  }
});

it("discards a prior lock and requires fresh evidence after a bad microphone sample", () => {
  const rate = 48000;
  const samples = carrier(rate, 32);
  samples[16 * rate + 47] = NaN;
  const reports = capture(rate, samples);
  expect(reports).toHaveLength(640);
  expect(reports[319].valid).toBe(true);
  expect(reports[320]).toMatchObject({ valid: false, quality: 0, reason: "warming_up" });
  expect(reports.slice(320, 480).every(report => !report.valid)).toBe(true);
  expect(reports[639]).toMatchObject({ valid: true, reason: "locked", trustClass: "tier2_macro_control" });
  expect(reports[639].breathRateBpm).toBeCloseTo(12, 0);
});
