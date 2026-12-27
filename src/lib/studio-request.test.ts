// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Studio schema, immutable intent and native WAV validation
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { studioAudio, studioSchemas, studioTransport } from "@/components/studio/test-fixtures";
import { GENERATORS, QUALITY_PRESETS, defaultParams } from "./generators";
import { inspectStudioAudio, loadGeneratorConstraints, prepareStudioRequest } from "./studio-request";

let transport: ReturnType<typeof studioTransport>;
beforeEach(() => { transport = studioTransport(); });
afterEach(() => vi.unstubAllGlobals());

/** Prepare a validated request matching the short native waveform fixture. */
async function request(duration = "0.1") {
  return prepareStudioRequest(GENERATORS[0], defaultParams(GENERATORS[0]), duration, QUALITY_PRESETS[0],
    await loadGeneratorConstraints(new AbortController().signal), 1);
}

describe("Studio server constraints", () => {
  it("forwards credentials and cancellation while refusing failed schema loads", async () => {
    const signal = new AbortController().signal;
    await loadGeneratorConstraints(signal);
    expect(transport.mock.calls[0][1]).toMatchObject({ signal, credentials: "include" });
    transport.mockResolvedValueOnce(new Response("", { status: 503 }));
    await expect(loadGeneratorConstraints(signal)).rejects.toThrow("The generator settings could not be loaded. The server cannot answer at the moment.");
  });

  it.each([null, {}, { schema_version: "audio-generators.v2" }])("refuses incompatible schema %j", async (schema) => {
    transport.mockResolvedValueOnce(new Response(JSON.stringify(schema)));
    await expect(loadGeneratorConstraints(new AbortController().signal)).rejects.toThrow("version");
  });

  it.each([
    null, { type: "array" }, { type: "string" }, { type: "number", minimum: "20" },
    { type: "number", minimum: 20, maximum: 1 }, { type: "number", enum: [] },
    { type: "number", enum: ["20"] }, { type: "number", enum: "20" },
  ])("refuses invalid numeric schema %j", async (field) => {
    const schema = studioSchemas();
    const properties = schema.generators.binaural.properties as Record<string, unknown>;
    properties.carrier_hz = field;
    transport.mockResolvedValueOnce(new Response(JSON.stringify(schema)));
    await expect(loadGeneratorConstraints(new AbortController().signal)).rejects.toThrow("incomplete");
  });
});

describe("Studio request identity", () => {
  it("hashes effective values independently of input order and freezes the request", async () => {
    const constraints = await loadGeneratorConstraints(new AbortController().signal);
    const values = defaultParams(GENERATORS[0]);
    const first = await prepareStudioRequest(GENERATORS[0], values, "0.1", QUALITY_PRESETS[0], constraints, 1);
    values.carrier_hz = 500;
    const second = await prepareStudioRequest(GENERATORS[0], { phase_offset: "0", amplitude: "0.8", beat_hz: "10", carrier_hz: "400" }, "0.10", QUALITY_PRESETS[0], constraints, 2);
    expect(first.digest).toMatch(/^[a-f0-9]{64}$/);
    expect(first.digest).toBe(second.digest);
    expect(first.body.carrier_hz).toBe(400);
    expect(Object.isFrozen(first)).toBe(true); expect(Object.isFrozen(first.body)).toBe(true);
    const changed = await prepareStudioRequest(GENERATORS[0], values, "0.1", QUALITY_PRESETS[0], constraints, 3);
    expect(changed.digest).not.toBe(first.digest);
  });

  it.each(["", " ", "Infinity", "NaN", "0.01", "3601"])("refuses invalid duration %s", async (duration) => {
    await expect(request(duration)).rejects.toThrow();
  });

  it("accepts zero amplitude, refuses fractional seeds and unknown selections", async () => {
    const constraints = await loadGeneratorConstraints(new AbortController().signal);
    const noise = GENERATORS[2];
    const values = { ...defaultParams(noise), amplitude: "0" };
    const accepted = await prepareStudioRequest(noise, values, "0.1", QUALITY_PRESETS[0], constraints, 1);
    expect(accepted.body.amplitude).toBe(0);
    const invalid: Record<string, string>[] = [{ seed: "0.5" }, { seed: "9007199254740992" }, { color: "unknown" }];
    for (const override of invalid) {
      await expect(prepareStudioRequest(noise, { ...values, ...override }, "0.1", QUALITY_PRESETS[0], constraints, 2)).rejects.toThrow("range");
    }
    await expect(prepareStudioRequest(noise, values, "0.1", QUALITY_PRESETS[0], {}, 1)).rejects.toThrow("unavailable");
    await expect(prepareStudioRequest(noise, {}, "0.1", QUALITY_PRESETS[0], constraints, 1)).rejects.toThrow("required");
  });
});

describe("Returned native WAV inspection", () => {
  it("accepts the actual native Max float32 WAV and refuses a false float bit depth", async () => {
    const intent = await prepareStudioRequest(GENERATORS[0], defaultParams(GENERATORS[0]), "0.1", QUALITY_PRESETS[3],
      await loadGeneratorConstraints(new AbortController().signal), 1);
    const bytes = new Uint8Array(readFileSync("tests/fixtures/studio-binaural-float32.wav"));
    expect(await inspectStudioAudio(await new Response(bytes).blob(), intent)).toEqual({
      sampleRate: 192000, bitDepth: 32, channels: 2, frames: 19200, durationS: 0.1,
    });
    new DataView(bytes.buffer).setUint16(34, 24, true);
    await expect(inspectStudioAudio(await new Response(bytes).blob(), intent)).rejects.toThrow("encoding");
  });

  it("reads actual native PCM frames, stereo channels, bit depth and duration", async () => {
    expect(await inspectStudioAudio(studioAudio(), await request())).toEqual({
      sampleRate: 44100, bitDepth: 16, channels: 2, frames: 4410, durationS: 0.1,
    });
    await expect(inspectStudioAudio(studioAudio(), await request("0.2"))).rejects.toThrow("duration");
  });

  it.each([
    [0, 0], [4, 10], [8, 0], [16, 0], [20, 3], [22, 1], [24, 48000],
    [28, 1], [32, 1], [34, 24], [40, 999999],
  ])("rejects malformed or mismatched header at offset %i", async (offset, value) => {
    const buffer = await studioAudio().arrayBuffer();
    const view = new DataView(buffer);
    if ([20, 22, 32, 34].includes(offset)) view.setUint16(offset, value, true);
    else view.setUint32(offset, value, true);
    await expect(inspectStudioAudio(await new Response(buffer).blob(), await request())).rejects.toThrow();
  });

  it("refuses an empty response and a non-WAV success body", async () => {
    for (const body of ["", "<html>provider error</html>"]) {
      await expect(inspectStudioAudio(await new Response(body).blob(), await request())).rejects.toThrow("WAV");
    }
  });

  it("accepts padded ancillary chunks but refuses duplicate chunks and trailing fragments", async () => {
    const original = new Uint8Array(await studioAudio().arrayBuffer());
    const intent = await request();
    const append = async (chunk: Uint8Array) => {
      const bytes = new Uint8Array(original.length + chunk.length);
      bytes.set(original); bytes.set(chunk, original.length);
      new DataView(bytes.buffer).setUint32(4, bytes.length - 8, true);
      return new Response(bytes).blob();
    };
    const ancillary = new Uint8Array([74, 85, 78, 75, 1, 0, 0, 0, 42, 0]);
    expect((await inspectStudioAudio(await append(ancillary), intent)).frames).toBe(4410);
    await expect(inspectStudioAudio(await append(original.slice(12, 36)), intent)).rejects.toThrow("encoding");
    await expect(inspectStudioAudio(await append(new Uint8Array([100, 97, 116, 97, 0, 0, 0, 0])), intent)).rejects.toThrow("Ambiguous");
    await expect(inspectStudioAudio(await append(new Uint8Array([1, 2])), intent)).rejects.toThrow("header");
    const empty = original.slice(0, 44);
    new DataView(empty.buffer).setUint32(4, 36, true);
    new DataView(empty.buffer).setUint32(40, 0, true);
    await expect(inspectStudioAudio(await new Response(empty).blob(), intent)).rejects.toThrow("format");
  });
});
