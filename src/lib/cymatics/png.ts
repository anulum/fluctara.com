// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Exact cymatics PNG custody
import { controls, fields, record, sameControls } from "./admission";
import { MODEL_VERSION, type ImageControls, type ImageOutput, type Implementation } from "./contracts";

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});

function crc(bytes: Uint8Array, start: number, end: number): number {
  let value = 0xffffffff;
  for (let index = start; index < end; index++) value = CRC_TABLE[(value ^ bytes[index]) & 255] ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
}

/** Require actual provenance, keeping the Python FFT path distinct from Rust generation. */
export function implementation(value: unknown): Implementation {
  if (value !== "rust" && value !== "python-reference" && value !== "python-numpy") throw new Error("Invalid cymatics implementation");
  return value;
}

function custody(value: unknown, expected: ImageControls, source: Implementation): void {
  const row = record(value);
  fields(row, ["request", "model_version", "implementation", "basis", "qualified_visual_output"]);
  if (row.model_version !== MODEL_VERSION || row.implementation !== source || row.basis !== "mathematical_study" || row.qualified_visual_output !== false || !sameControls(controls(row.request), expected)) throw new Error("PNG study metadata does not match");
}

/** Validate the canonical RGB PNG structure, chunk CRCs, dimensions and embedded study metadata. */
export function pngBytes(value: unknown, expected: ImageControls, source: Implementation): Uint8Array {
  // The maximum admitted signal metadata plus an uncompressed 1024² RGB image fits this bound.
  if (typeof value !== "string" || value.length === 0 || value.length > 16 * 1024 * 1024 || value.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) throw new Error("Invalid cymatics PNG encoding");
  const raw = atob(value);
  const bytes = Uint8Array.from(raw, (char) => char.charCodeAt(0));
  if (bytes.length < 57 || SIGNATURE.some((byte, index) => bytes[index] !== byte)) throw new Error("Invalid cymatics PNG signature");
  const view = new DataView(bytes.buffer);
  const decoder = new TextDecoder("ascii", { fatal: true });
  let offset = 8;
  const names: string[] = [];
  while (offset < bytes.length) {
    if (offset + 12 > bytes.length) throw new Error("Truncated cymatics PNG chunk");
    const length = view.getUint32(offset);
    const end = offset + 8 + length;
    if (end + 4 > bytes.length || crc(bytes, offset + 4, end) !== view.getUint32(end)) throw new Error("Invalid cymatics PNG chunk");
    const name = decoder.decode(bytes.subarray(offset + 4, offset + 8));
    names.push(name);
    const data = offset + 8;
    if (name === "IHDR") {
      if (length !== 13 || view.getUint32(data) !== expected.width || view.getUint32(data + 4) !== expected.height || bytes[data + 8] !== 8 || bytes[data + 9] !== 2 || bytes[data + 10] !== 0 || bytes[data + 11] !== 0 || bytes[data + 12] !== 0) throw new Error("PNG dimensions or format do not match");
    } else if (name === "tEXt") {
      const text = decoder.decode(bytes.subarray(data, end));
      if (!text.startsWith("Fluctara study\0")) throw new Error("Missing PNG study metadata");
      custody(JSON.parse(text.slice(15)) as unknown, expected, source);
    } else if (name === "IDAT") {
      if (length === 0) throw new Error("Empty cymatics PNG pixels");
    } else if (name !== "IEND" || length !== 0 || end + 4 !== bytes.length) throw new Error("Unexpected cymatics PNG chunk");
    offset = end + 4;
  }
  if (names.join(",") !== "IHDR,tEXt,IDAT,IEND") throw new Error("Incomplete cymatics PNG");
  return bytes;
}

/** Admit an image response only when returned controls and PNG custody match the requested study. */
export function imageOutput(value: unknown, requested: ImageControls): ImageOutput {
  const row = record(value);
  fields(row, ["schema_version", "model_version", "basis", "qualified_visual_output", "implementation", "study", "width", "height", "colour_scheme", "image_format", "image_base64"]);
  const accepted = controls({ schema_version: row.schema_version, study: row.study, width: row.width, height: row.height, colour_scheme: row.colour_scheme });
  if (row.model_version !== MODEL_VERSION || row.basis !== "mathematical_study" || row.qualified_visual_output !== false || row.image_format !== "png" || !sameControls(accepted, requested)) throw new Error("Cymatics result does not match the requested study");
  const source = implementation(row.implementation);
  return { controls: accepted, implementation: source, bytes: pngBytes(row.image_base64, accepted, source) };
}
