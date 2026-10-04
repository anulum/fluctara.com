// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real rendered PNG custody fault tests
import { afterAll, beforeAll, expect, it } from "vitest";
import { crc32 } from "node:zlib";
import { actualJson, startRuntime, stopRuntime } from "../../../tests/neuron-model-runtime";
import { defaultControls } from "./contracts";
import { imageOutput } from "./png";

beforeAll(() => startRuntime(), 120_000); afterAll(stopRuntime, 120_000);

it("refuses altered dimensions, source, metadata, base64, pixels and truncated chunks from a real rendered PNG", async () => {
  const requested = { ...defaultControls(), width: 32, height: 16 };
  const result = await actualJson("/api/v1/cymatics/images", JSON.stringify(requested)) as Record<string, unknown>;
  const accepted = imageOutput(result, requested);
  expect(accepted.bytes.length).toBeGreaterThan(100);
  for (const fault of [
    { ...result, width: 31 }, { ...result, implementation: "unknown" }, { ...result, model_version: "obsolete" },
    { ...result, qualified_visual_output: true }, { ...result, image_format: "jpeg" },
    { ...result, image_base64: "?" }, { ...result, image_base64: "AAAA" }, { ...result, image_base64: "" },
  ]) expect(() => imageOutput(fault, requested)).toThrow();
  const encode = (bytes: Uint8Array) => btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
  for (const index of [0, 16, 37, accepted.bytes.length - 5]) {
    const fault = accepted.bytes.slice(); fault[index] ^= 1;
    expect(() => imageOutput({ ...result, image_base64: encode(fault) }, requested)).toThrow();
  }
  expect(() => imageOutput({ ...result, image_base64: encode(accepted.bytes.slice(0, -12)) }, requested)).toThrow();
  expect(() => imageOutput({ ...result, image_base64: encode(accepted.bytes.slice(0, -1)) }, requested)).toThrow();
  expect(() => imageOutput({ ...result, image_base64: encode(new Uint8Array([...accepted.bytes, 0])) }, requested)).toThrow();
  expect(() => imageOutput(result, { ...requested, width: 33 })).toThrow("does not match");
});

it("refuses structurally rewritten chunks even when their CRCs are valid", async () => {
  const requested = { ...defaultControls(), width: 32, height: 16 };
  const result = await actualJson("/api/v1/cymatics/images", JSON.stringify(requested)) as Record<string, unknown>;
  const bytes = imageOutput(result, requested).bytes;
  const chunks: { name: string; data: Uint8Array }[] = [];
  for (let offset = 8; offset < bytes.length;) {
    const length = new DataView(bytes.buffer).getUint32(offset);
    chunks.push({ name: new TextDecoder().decode(bytes.slice(offset + 4, offset + 8)), data: bytes.slice(offset + 8, offset + 8 + length) });
    offset += length + 12;
  }
  const encode = (parts: typeof chunks) => {
    const encoded = parts.map(({ name, data }) => {
      const chunk = new Uint8Array(data.length + 12);
      const view = new DataView(chunk.buffer);
      view.setUint32(0, data.length); chunk.set(new TextEncoder().encode(name), 4); chunk.set(data, 8);
      view.setUint32(chunk.length - 4, crc32(chunk.slice(4, -4)));
      return chunk;
    });
    const rebuilt = Buffer.concat([bytes.slice(0, 8), ...encoded]);
    return { ...result, image_base64: rebuilt.toString("base64") };
  };
  expect(imageOutput(encode(chunks), requested).bytes).toEqual(bytes);
  for (const index of [0, 4, 8, 9, 10, 11, 12]) {
    const fault = structuredClone(chunks); fault[0].data[index] ^= 1;
    expect(() => imageOutput(encode(fault), requested)).toThrow("dimensions or format");
  }
  const wrongHeader = structuredClone(chunks); wrongHeader[0].data = wrongHeader[0].data.slice(0, 12);
  expect(() => imageOutput(encode(wrongHeader), requested)).toThrow("dimensions or format");
  const wrongText = structuredClone(chunks); wrongText[1].data[0] = 65;
  expect(() => imageOutput(encode(wrongText), requested)).toThrow("Missing PNG");
  const metadata = JSON.parse(new TextDecoder().decode(chunks[1].data).slice(15)) as Record<string, unknown>;
  for (const drift of [
    { model_version: "obsolete" }, { implementation: "unknown" }, { basis: "physical_measurement" }, { qualified_visual_output: true },
    { request: { ...requested, width: 33 } },
  ]) {
    const fault = structuredClone(chunks);
    fault[1].data = new TextEncoder().encode(`Fluctara study\0${JSON.stringify({ ...metadata, ...drift })}`);
    expect(() => imageOutput(encode(fault), requested)).toThrow("metadata does not match");
  }
  const emptyPixels = structuredClone(chunks); emptyPixels[2].data = new Uint8Array();
  expect(() => imageOutput(encode(emptyPixels), requested)).toThrow("Empty cymatics");
  const unknown = structuredClone(chunks); unknown[2].name = "JUNK";
  expect(() => imageOutput(encode(unknown), requested)).toThrow("Unexpected");
  const terminalData = structuredClone(chunks); terminalData[3].data = Uint8Array.of(0);
  expect(() => imageOutput(encode(terminalData), requested)).toThrow("Unexpected");
  expect(() => imageOutput(encode([...chunks, chunks[2]]), requested)).toThrow("Unexpected");
  expect(() => imageOutput(encode(chunks.slice(1)), requested)).toThrow("Incomplete");
  for (const value of [null, "AAA", "====", "A".repeat(16 * 1024 * 1024 + 4)]) {
    expect(() => imageOutput({ ...result, image_base64: value }, requested)).toThrow("encoding");
  }
});
