// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Studio request provenance and returned audio inspection
import type { StudioParameter } from "./studio-projects";
import { API_BASE } from "./config";
import { refusalText } from "./failure-text";
import { GENERATORS, type GeneratorSpec, type Quality } from "./generators";

/** Relevant JSON Schema constraints supplied by the actual server request model. */
export interface ParameterConstraint {
  /** JSON scalar type; integer fields additionally require safe integer input. */
  type: "number" | "integer" | "string";
  /** Inclusive lower bound from the server, if present. */
  minimum?: number;
  /** Inclusive upper bound from the server, if present. */
  maximum?: number;
  /** Explicit permitted scalar values where the server defines an enum. */
  enum?: readonly (number | string)[];
}

/** Only supported Studio endpoints and their validated parameter constraints. */
export type GeneratorConstraints = Readonly<Record<string, Readonly<Record<string, ParameterConstraint>>>>;

/** Frozen render intent; changing the editor cannot relabel this result. */
export interface StudioRequest {
  /** Saved project revision or transient render attempt, fixed by its owning workspace. */
  revision: number;
  /** Human-readable generator name frozen at submission. */
  generator: string;
  /** Known relative generator route under /api/v1/audio/. */
  endpoint: string;
  /** Effective render parameters, including any exact chaos initial-state coordinates. */
  body: Readonly<Record<string, StudioParameter>>;
  /** SHA-256 of sorted effective parameters plus endpoint, excluding attempt number. */
  digest: string;
}

/** Header-derived WAV metadata, checked against the exact submitted request. */
export interface RenderedAudio {
  /** Duration computed from decoded PCM frame count, in seconds. */
  durationS: number;
  /** Samples per second per channel. */
  sampleRate: number;
  /** PCM bits per sample; the native 32-bit preset uses IEEE float. */
  bitDepth: number;
  /** Interleaved PCM channels; current Studio generators return stereo. */
  channels: number;
  /** Complete PCM frames across all channels. */
  frames: number;
}

/** Fetch request schemas; incompatible or incomplete schemas cannot enable rendering. */
export async function loadGeneratorConstraints(signal: AbortSignal): Promise<GeneratorConstraints> {
  const response = await fetch(`${API_BASE}/api/v1/audio/generators`, { credentials: "include", signal });
  if (!response.ok) throw new Error(`The generator settings could not be loaded. ${refusalText(response.status)}`);
  const value = await response.json();
  if (value?.schema_version !== "audio-generators.v1") throw new Error("Unsupported generator settings version.");
  const result: Record<string, Record<string, ParameterConstraint>> = {};
  for (const generator of GENERATORS) {
    const properties = value.generators?.[generator.endpoint]?.properties;
    const constraints: Record<string, ParameterConstraint> = {};
    for (const key of [...generator.params.map((p) => p.key), "duration_s", "sample_rate", "bit_depth"]) {
      const field = properties?.[key];
      const parameter = generator.params.find((value) => value.key === key);
      const allowedTypes = parameter?.kind === "select" ? ["string"] : ["number", "integer"];
      if (!field || !allowedTypes.includes(field.type) ||
          [field.minimum, field.maximum].some((n) => n !== undefined && (typeof n !== "number" || !Number.isFinite(n))) ||
          (field.minimum !== undefined && field.maximum !== undefined && field.minimum > field.maximum) ||
          (field.enum !== undefined && (!Array.isArray(field.enum) || !field.enum.length || field.enum.some((v: unknown) =>
            field.type === "string" ? typeof v !== "string" : typeof v !== "number" || !Number.isFinite(v))))) {
        throw new Error("Generator settings are incomplete. Retry before generating audio.");
      }
      constraints[key] = Object.freeze({ type: field.type, minimum: field.minimum, maximum: field.maximum,
        enum: field.enum === undefined ? undefined : Object.freeze([...field.enum]) });
    }
    result[generator.endpoint] = Object.freeze(constraints);
  }
  return Object.freeze(result);
}

/** Validated scalar parameter body returned when every editor field satisfies server constraints. */
export interface StudioParameterValid {
  /** Discriminator indicating validation succeeded. */
  readonly ok: true;
  /** Normalised scalar parameter body ready for hashing or submission. */
  readonly body: Record<string, number | string>;
}

/** Validation refusal returned when an editor field fails server constraints. */
export interface StudioParameterInvalid {
  /** Discriminator indicating validation failed. */
  readonly ok: false;
  /** User-facing message describing the rejected parameter. */
  readonly error: string;
}

/** Outcome of validating scalar Studio parameters without throwing. */
export type StudioParameterCheck = StudioParameterValid | StudioParameterInvalid;

/** Validate every scalar editor field against the server catalogue, returning either an error message or a normalised body. */
export function checkStudioParameters(
  generator: GeneratorSpec,
  input: Readonly<Record<string, number | string>>,
  constraints: GeneratorConstraints,
): StudioParameterCheck {
  const fields = constraints[generator.endpoint];
  if (!fields) return { ok: false, error: "Generator settings are unavailable." };
  const body: Record<string, number | string> = {};
  for (const key of Object.keys(fields).sort()) {
    const field = fields[key];
    const raw = input[key as keyof typeof input];
    const label = generator.params.find((p) => p.key === key)?.label ?? key.replaceAll("_", " ");
    if (raw === undefined || String(raw).trim() === "") return { ok: false, error: `${label} is required.` };
    const value = field.type === "string" ? String(raw) : Number(raw);
    if ((typeof value === "number" && (!Number.isFinite(value) ||
        (field.type === "integer" && !Number.isSafeInteger(value)) ||
        (field.minimum !== undefined && value < field.minimum) ||
        (field.maximum !== undefined && value > field.maximum))) ||
        (field.enum !== undefined && !field.enum.includes(value))) {
      return { ok: false, error: `${label} is outside the supported range.` };
    }
    body[key] = value;
  }
  return { ok: true, body };
}

/** Validate every scalar editor field against the server catalogue without hashing or rendering.
 * Returns a new normalised scalar body; callers retain ownership of their original draft.
 */
export function validateStudioParameters(
  generator: GeneratorSpec,
  input: Readonly<Record<string, number | string>>,
  constraints: GeneratorConstraints,
): Record<string, number | string> {
  const result = checkStudioParameters(generator, input, constraints);
  if (!result.ok) throw new Error(result.error);
  return result.body;
}

/** Validate draft strings against server bounds and hash the canonical submitted configuration. */
export async function prepareStudioRequest(
  generator: GeneratorSpec,
  values: Readonly<Record<string, number | string>>,
  duration: string,
  quality: Quality,
  constraints: GeneratorConstraints,
  revision: number,
): Promise<StudioRequest> {
  const body = validateStudioParameters(generator, { ...values, duration_s: duration, sample_rate: quality.sample_rate, bit_depth: quality.bit_depth }, constraints);
  const bytes = new TextEncoder().encode(JSON.stringify({ endpoint: generator.endpoint, body }));
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (v) => v.toString(16).padStart(2, "0")).join("");
  return Object.freeze({ revision, generator: generator.label, endpoint: generator.endpoint, body: Object.freeze(body), digest });
}

/** Reject malformed, unsupported, truncated or mismatched WAV before creating a playable URL. */
export async function inspectStudioAudio(blob: Blob, request: StudioRequest): Promise<RenderedAudio> {
  const bytes = await blob.arrayBuffer();
  const view = new DataView(bytes);
  const text = (offset: number) => String.fromCharCode(...new Uint8Array(bytes, offset, 4));
  if (bytes.byteLength < 44 || text(0) !== "RIFF" || text(8) !== "WAVE" || view.getUint32(4, true) + 8 !== bytes.byteLength) {
    throw new Error("The server did not return a complete WAV file.");
  }
  let format: { sampleRate: number; bitDepth: number; channels: number; align: number } | null = null;
  let dataSize: number | null = null;
  let offset = 12;
  for (; offset + 8 <= bytes.byteLength;) {
    const size = view.getUint32(offset + 4, true);
    const start = offset + 8;
    if (start + size > bytes.byteLength) throw new Error("The returned WAV file is truncated.");
    if (text(offset) === "fmt ") {
      if (size < 16 || format) throw new Error("Unsupported WAV encoding.");
      const encoding = view.getUint16(start, true);
      if (encoding !== 1 && !(encoding === 3 && view.getUint16(start + 14, true) === 32)) throw new Error("Unsupported WAV encoding.");
      format = { channels: view.getUint16(start + 2, true), sampleRate: view.getUint32(start + 4, true),
        align: view.getUint16(start + 12, true), bitDepth: view.getUint16(start + 14, true) };
      if (view.getUint32(start + 8, true) !== format.sampleRate * format.align) throw new Error("Invalid WAV byte rate.");
    } else if (text(offset) === "data") {
      if (dataSize !== null) throw new Error("Ambiguous WAV data chunks.");
      dataSize = size;
    }
    offset = start + size + (size % 2);
  }
  if (offset !== bytes.byteLength) throw new Error("Incomplete WAV chunk header.");
  if (!format || dataSize === null || dataSize === 0 || format.channels !== 2 ||
      format.sampleRate !== request.body.sample_rate || format.bitDepth !== request.body.bit_depth ||
      format.align !== format.channels * format.bitDepth / 8 || dataSize % format.align !== 0) {
    throw new Error("Returned audio does not match the requested format.");
  }
  const frames = dataSize / format.align;
  if (Math.abs(frames - Math.round(Number(request.body.duration_s) * format.sampleRate)) > 1) {
    throw new Error("Returned audio does not match the requested duration.");
  }
  return { sampleRate: format.sampleRate, bitDepth: format.bitDepth, channels: format.channels,
    frames, durationS: frames / format.sampleRate };
}
