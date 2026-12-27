// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Audio generator catalogue + client
//
// Editor labels and defaults for the six supported Studio generators. Studio
// loads authoritative parameter bounds from the authenticated server catalogue.
// Other API surfaces are not implied to be exposed here. The "generative" endpoint is omitted
// deliberately: a configured, qualified ONNX model is required.
import { API_BASE } from "./config";
import { csrfToken } from "./api";
import { AudioGenerationError, acceptedProgress, followAudioOperation, type AudioRenderProgress } from "./audio-render-queue";
import { statedReason } from "./failure-text";
import { renderedAudio, type RenderedAudio } from "./audio-resources";

/** A single tunable parameter of a generator. */
export type ParamSpec =
  | {
      key: string;
      label: string;
      kind: "number";
      default: number;
      min?: number;
      max?: number;
      step?: number;
      unit?: string;
    }
  | {
      key: string;
      label: string;
      kind: "select";
      default: string;
      options: readonly string[];
    };

export interface GeneratorSpec {
  id: string;
  label: string;
  endpoint: string;
  /** WAV plays inline; ZIP (multichannel) is offered as a download. */
  output: "wav" | "zip";
  description: string;
  params: readonly ParamSpec[];
}

/** Render-quality presets shared by the session and studio screens. */
export const QUALITY_PRESETS = [
  { label: "Standard", sample_rate: 44100, bit_depth: 16 },
  { label: "High", sample_rate: 48000, bit_depth: 24 },
  { label: "Studio", sample_rate: 96000, bit_depth: 24 },
  { label: "Max", sample_rate: 192000, bit_depth: 32 },
] as const;

export type Quality = (typeof QUALITY_PRESETS)[number];

const CHAOS_TYPES = ["lorenz", "rossler", "chua", "thomas", "aizawa"] as const;
const NOISE_COLOURS = ["white", "pink", "brown", "blue", "violet"] as const;

const CARRIER: ParamSpec = {
  key: "carrier_hz",
  label: "Carrier",
  kind: "number",
  default: 400,
  min: 20,
  max: 20000,
  step: 1,
  unit: "Hz",
};
const AMPLITUDE: ParamSpec = {
  key: "amplitude",
  label: "Amplitude",
  kind: "number",
  default: 0.8,
  min: 0,
  max: 1,
  step: 0.05,
};
const CHAOS_INTENSITY: ParamSpec = {
  key: "chaos_intensity",
  label: "Chaos intensity",
  kind: "number",
  default: 0.5,
  min: 0,
  max: 1,
  step: 0.05,
};
const CHAOS_TYPE: ParamSpec = {
  key: "chaos_type",
  label: "Attractor",
  kind: "select",
  default: "lorenz",
  options: CHAOS_TYPES,
};

export const GENERATORS: readonly GeneratorSpec[] = [
  {
    id: "binaural",
    label: "Binaural",
    endpoint: "binaural",
    output: "wav",
    description: "Two carriers offset by the beat frequency, one per ear.",
    params: [
      CARRIER,
      { key: "beat_hz", label: "Beat", kind: "number", default: 10, min: 0.1, max: 100, step: 0.1, unit: "Hz" },
      AMPLITUDE,
      { key: "phase_offset", label: "Phase offset", kind: "number", default: 0, min: -3.14159, max: 3.14159, step: 0.01, unit: "rad" },
    ],
  },
  {
    id: "isochronic",
    label: "Isochronic",
    endpoint: "isochronic",
    output: "wav",
    description: "A single carrier pulsed on and off at the beat rate.",
    params: [
      { ...CARRIER, default: 340 },
      { key: "pulse_hz", label: "Pulse", kind: "number", default: 40, min: 0.1, max: 100, step: 0.1, unit: "Hz" },
      { ...AMPLITUDE, default: 0.6 },
      { key: "duty_cycle", label: "Duty cycle", kind: "number", default: 0.5, min: 0, max: 1, step: 0.05 },
      { key: "edge_samples", label: "Edge samples", kind: "number", default: 220, min: 0, max: 4410, step: 1 },
    ],
  },
  {
    id: "noise",
    label: "Noise",
    endpoint: "noise",
    output: "wav",
    description: "Coloured noise bed (white through violet spectral tilt).",
    params: [
      { key: "color", label: "Colour", kind: "select", default: "pink", options: NOISE_COLOURS },
      { ...AMPLITUDE, default: 0.3 },
      { key: "seed", label: "Seed", kind: "number", default: 42, min: 0, step: 1 },
    ],
  },
  {
    id: "chaos",
    label: "Chaos",
    endpoint: "chaos",
    output: "wav",
    description: "Audio driven by a strange-attractor trajectory.",
    params: [
      { key: "attractor_type", label: "Attractor", kind: "select", default: "lorenz", options: CHAOS_TYPES },
      { key: "dt", label: "Step (dt)", kind: "number", default: 0.01, min: 0.0001, max: 1, step: 0.001 },
    ],
  },
  {
    id: "binaural-chaos",
    label: "Binaural · chaos",
    endpoint: "binaural/chaos",
    output: "wav",
    description: "Binaural beat modulated by a strange attractor.",
    params: [
      CARRIER,
      { key: "beat_hz", label: "Beat", kind: "number", default: 10, min: 0.1, max: 100, step: 0.1, unit: "Hz" },
      AMPLITUDE,
      { key: "phase_offset", label: "Phase offset", kind: "number", default: 0, min: -3.14159, max: 3.14159, step: 0.01, unit: "rad" },
      CHAOS_TYPE,
      CHAOS_INTENSITY,
    ],
  },
  {
    id: "isochronic-chaos",
    label: "Isochronic · chaos",
    endpoint: "isochronic/chaos",
    output: "wav",
    description: "Isochronic pulse modulated by a strange attractor.",
    params: [
      { ...CARRIER, default: 340 },
      { key: "pulse_hz", label: "Pulse", kind: "number", default: 40, min: 0.1, max: 100, step: 0.1, unit: "Hz" },
      { ...AMPLITUDE, default: 0.6 },
      { key: "duty_cycle", label: "Duty cycle", kind: "number", default: 0.5, min: 0, max: 1, step: 0.05 },
      { key: "edge_samples", label: "Edge samples", kind: "number", default: 220, min: 0, max: 4410, step: 1 },
      CHAOS_TYPE,
      CHAOS_INTENSITY,
    ],
  },
] as const;

/** Default value object for a generator, keyed by parameter. */
export function defaultParams(spec: GeneratorSpec): Record<string, number | string> {
  const out: Record<string, number | string> = {};
  for (const p of spec.params) out[p.key] = p.default;
  return out;
}

export { AudioGenerationError } from "./audio-render-queue";
export type { AudioRenderProgress } from "./audio-render-queue";

/**
 * Send one identified generation request; reuse its intent after uncertain failure.
 *
 * A render that finishes within the server's wait returns its bytes directly. An
 * accepted (202) render is followed until its retained result is ready; `onProgress`
 * reports queued and running states. Aborting stops local waiting only.
 */
export async function generateAudio(
  endpoint: string,
  body: Record<string, unknown>,
  signal?: AbortSignal,
  intent: string = crypto.randomUUID(),
  owner?: string,
  onProgress?: (progress: AudioRenderProgress) => void,
): Promise<RenderedAudio> {
  return generateQueuedAudio(`/api/v1/audio/${endpoint}`, body, signal, intent, owner, onProgress);
}

/**
 * Send one identified request to any queued audio generator path, such as
 * `/api/v1/protocols/vagus/generate`, under the same contract as {@link generateAudio}.
 *
 * @param path Absolute API path of a generator that answers 200, 202 or a refusal.
 */
export async function generateQueuedAudio(
  path: string,
  body: Record<string, unknown>,
  signal?: AbortSignal,
  intent: string = crypto.randomUUID(),
  owner?: string,
  onProgress?: (progress: AudioRenderProgress) => void,
): Promise<RenderedAudio> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Idempotency-Key": intent,
  };
  const csrf = csrfToken();
  if (owner) headers["X-Fluctara-Account-ID"] = owner;
  if (csrf) headers["X-CSRF-Token"] = csrf;
  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    credentials: "include",
    signal,
  });
  if (res.status === 202) {
    const progress = acceptedProgress(await res.json());
    onProgress?.(progress);
    return followAudioOperation(progress.operation, { owner, signal, onProgress });
  }
  if (!res.ok) {
    const released = res.headers.get("X-Fluctara-Operation-State") === "released";
    // A released render's detail is a user-facing reason only when the server recorded one.
    const reason = !released || res.headers.get("X-Fluctara-Failure-Recorded") === "true" ? await statedReason(res) : undefined;
    throw new AudioGenerationError(res.status, released, reason);
  }
  return renderedAudio(await res.blob(), res.headers);
}
