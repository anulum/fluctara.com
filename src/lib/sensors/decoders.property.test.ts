// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Sensor decoders on arbitrary bytes and lines
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { parseBleHeartRateMeasurement, parseSerialSensorLine } from "../sensor-bus";
import { parseBreathWorkletMessage } from "./acoustic-breath-frame";
import {
  parseBleBatteryLevel,
  parseBleDisText,
  parseBlePlxMeasurement,
  parseBleTemperatureMeasurement,
} from "./ble-sig-profiles";
import {
  parseCosinussHeartRate2a37,
  parseCosinussPerfusionSfloat,
  parseCosinussSpo2Sfloat,
  parseCosinussTemperature2a1c,
  parseGreentegCoreGatt,
} from "./core-temp-ble";
import { parseMuseEegPacket, parseMuseImuPacket, parseMusePpgPacket } from "./muse-ble";
import { parseMovellaDotPayload, parseMyowareSerialLine } from "./myoware-serial";
import { parseGazepointEye3dPupilMm, parseGazepointRecLine } from "./ocular-lsl";
import { OpenBciCytonParser, parseOpenBciAux } from "./openbci-cyton";
import { parsePolarPmdControlResponse, parsePolarPmdFrame } from "./polar-pmd";
import { parseLocalBcgPayload } from "./vernier-ble";
import { parseVocalTelemetry } from "./vocal-biofeedback";

/** A device or a page in the middle can send anything, so each decoder gets anything. */
const RUNS = { numRuns: 2_000 };

/** Bytes placed inside a larger buffer, as Web Bluetooth and Web Serial deliver them. */
function placed(bytes: Uint8Array): Uint8Array {
  const buffer = new Uint8Array(bytes.length + 7).fill(0xff);
  buffer.set(bytes, 3);
  return buffer.subarray(3, 3 + bytes.length);
}

const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** Collect every number of a decoded value, however deep. */
function numbersIn(value: unknown): number[] {
  if (typeof value === "number") return [value];
  if (ArrayBuffer.isView(value)) return Array.from(value as Uint8Array);
  if (typeof value !== "object" || value === null) return [];
  return Object.values(value).flatMap(numbersIn);
}

/**
 * Accept a decoded value of finite numbers, or a deliberate refusal. A RangeError or TypeError is
 * a missing check: the decoder read past the packet or used a value it had not looked at.
 */
function decodesOrRefuses(decode: () => unknown): void {
  let value: unknown;
  try {
    value = decode();
  } catch (error) {
    expect(error).toBeInstanceOf(Error);
    expect(error, String(error)).not.toBeInstanceOf(RangeError);
    expect(error, String(error)).not.toBeInstanceOf(TypeError);
    expect((error as Error).message).not.toBe("");
    return;
  }
  expect(numbersIn(value).filter((number) => !Number.isFinite(number))).toEqual([]);
}

/** Any bytes, with a preference for the lengths and first bytes the decoder looks for. */
function packets(lengths: { min: number; max: number }, first?: readonly number[]) {
  const body = fc.uint8Array({ minLength: lengths.min, maxLength: lengths.max });
  const near = first
    ? fc.tuple(fc.constantFrom(...first), body).map(([head, rest]) => {
        const bytes = Uint8Array.from(rest);
        if (bytes.length > 0) bytes[0] = head;
        return bytes;
      })
    : body;
  return fc.oneof({ arbitrary: near, weight: 4 }, { arbitrary: fc.uint8Array({ maxLength: 40 }), weight: 1 });
}

describe("binary sensor decoders", () => {
  it.each<[string, fc.Arbitrary<Uint8Array>, (bytes: Uint8Array) => unknown]>([
    ["BLE heart rate", packets({ min: 1, max: 20 }), (b) => parseBleHeartRateMeasurement(viewOf(b))],
    ["BLE pulse oximeter", packets({ min: 5, max: 20 }), (b) => parseBlePlxMeasurement(b)],
    ["BLE spot oximeter", packets({ min: 5, max: 20 }), (b) => parseBlePlxMeasurement(b, "spot_check")],
    ["BLE thermometer", packets({ min: 5, max: 13 }), (b) => parseBleTemperatureMeasurement(b)],
    ["BLE battery", packets({ min: 1, max: 1 }), (b) => parseBleBatteryLevel(b)],
    ["BLE device text", packets({ min: 1, max: 30 }), (b) => parseBleDisText(b)],
    ["CORE temperature", packets({ min: 3, max: 12 }), (b) => parseGreentegCoreGatt(b)],
    ["ear thermometer", packets({ min: 5, max: 13 }), (b) => parseCosinussTemperature2a1c(b)],
    ["ear heart rate", packets({ min: 2, max: 20 }), (b) => parseCosinussHeartRate2a37(b)],
    ["ear oximeter", packets({ min: 2, max: 2 }), (b) => parseCosinussSpo2Sfloat(b)],
    ["ear perfusion", packets({ min: 2, max: 2 }), (b) => parseCosinussPerfusionSfloat(b)],
    ["Muse EEG", packets({ min: 20, max: 20 }), (b) => parseMuseEegPacket(viewOf(b), "tp9")],
    ["Muse PPG", packets({ min: 20, max: 20 }), (b) => parseMusePpgPacket(viewOf(b), "ppg1")],
    ["Muse motion", packets({ min: 20, max: 20 }), (b) => parseMuseImuPacket(viewOf(b), "gyro")],
    ["Movella motion", packets({ min: 32, max: 40 }), (b) => parseMovellaDotPayload(b)],
    ["Polar control", packets({ min: 4, max: 20 }, [0xf0]), (b) => parsePolarPmdControlResponse(viewOf(b))],
    ["Polar stream", packets({ min: 10, max: 60 }, [0, 1, 2]), (b) => parsePolarPmdFrame(viewOf(b))],
    ["Cyton auxiliary", packets({ min: 7, max: 7 }, [0xc0, 0xc3, 0xc4]), (b) =>
      parseOpenBciAux(b[0] ?? 0, b.subarray(1))],
  ])("%s: finite numbers or a refusal", (_name, bytes, decode) => {
    return fc.assert(
      fc.property(bytes, (packet) => decodesOrRefuses(() => decode(placed(packet)))),
      RUNS,
    );
  });

  it("the Cyton stream parser survives any split of any bytes", () => {
    const chunk = fc.uint8Array({ maxLength: 80 });
    return fc.assert(
      fc.property(fc.array(chunk, { maxLength: 6 }), (chunks) => {
        const parser = new OpenBciCytonParser();
        for (const part of chunks) decodesOrRefuses(() => parser.push(placed(part)));
      }),
      RUNS,
    );
  });
});

describe("text and message decoders", () => {
  const line = fc.oneof(fc.string({ maxLength: 200 }), fc.json({ maxDepth: 3 }));
  const attribute = fc.constantFrom("LPUPILD", "RPUPILD", "LPUPILV", "FPOGX", "FPOGY", "FPOGV", "TIME", "BPOGV");
  const number = fc.oneof(fc.double().map(String), fc.string({ maxLength: 8 }).map((s) => s.replaceAll('"', "")));
  const record = fc
    .array(fc.tuple(attribute, number), { maxLength: 8 })
    .map((pairs) => `<REC ${pairs.map(([key, value]) => `${key}="${value}"`).join(" ")} />`);

  it.each<[string, fc.Arbitrary<string>, (text: string) => unknown]>([
    ["eye tracker record", fc.oneof(record, line), (text) => parseGazepointRecLine(text)],
    ["eye tracker pupils", fc.oneof(record, line), (text) => parseGazepointEye3dPupilMm(text)],
    ["muscle sensor line", fc.oneof(fc.array(number, { maxLength: 4 }).map((v) => v.join(",")), line), (text) =>
      parseMyowareSerialLine(text, 2)],
    ["bed sensor reply", line, (text) => parseLocalBcgPayload(text)],
  ])("%s: finite numbers or a refusal", (_name, text, decode) => {
    return fc.assert(
      fc.property(text, (value) => decodesOrRefuses(() => decode(value))),
      RUNS,
    );
  });

  it("the serial frame parser returns finite samples or refuses the line", () => {
    const defaults = { streamId: "serial", sourceId: "usb", epochId: "ep", sequence: 1 };
    const samples = fc.array(fc.array(fc.oneof(fc.double(), fc.string({ maxLength: 4 })), { maxLength: 4 }), {
      maxLength: 3,
    });
    const compact = fc.record(
      {
        channels: samples,
        measure_id: fc.constantFrom("eeg", "cardiac.hr", "respiration.belt"),
        sample_rate_hz: fc.oneof(fc.double(), fc.integer({ min: 1, max: 4_000 })),
        unit_ucum: fc.constantFrom("uV", "/min", "au"),
      },
      { requiredKeys: ["channels"] },
    );
    return fc.assert(
      fc.property(fc.oneof(compact.map((value) => JSON.stringify(value)), line), (text) => {
        let parsed: unknown;
        try {
          parsed = JSON.parse(text);
        } catch {
          expect(() => parseSerialSensorLine(text, defaults)).toThrow(SyntaxError);
          return;
        }
        // A line of plain JSON such as `null` has no frame in it.
        if (typeof parsed !== "object" || parsed === null) return;
        let accepted: number[] = [];
        decodesOrRefuses(() => {
          const frame = parseSerialSensorLine(text, defaults);
          accepted = frame.samples.values;
          return frame;
        });
        // An accepted frame contains the device's own numbers, never a converted gap.
        const sent = (parsed as { channels?: unknown[] }).channels;
        for (const value of accepted) expect((sent ?? []).flat()).toContain(value);
      }),
      RUNS,
    );
  });

  it("the audio thread's messages decode to finite numbers or to nothing", () => {
    return fc.assert(
      fc.property(fc.anything(), (message) => {
        decodesOrRefuses(() => parseBreathWorkletMessage(message));
        decodesOrRefuses(() => parseVocalTelemetry(message));
      }),
      RUNS,
    );
  });
});
