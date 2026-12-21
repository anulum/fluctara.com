// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Gamma, HRV and tinnitus protocol renders: parameters, requests and protocol details.
//
// Each protocol is rendered by a queued server generator under
// `/api/v1/protocols/{gamma,hrv,tinnitus}/generate`. The field bounds here are the
// server request models' bounds, so a request the form allows is one the server admits.
import { authenticatedJson } from "./api";

/** Protocols with a queued audio render and a form on the protocol audio screen. */
export const PROTOCOL_AUDIO_KINDS = ["gamma", "hrv", "tinnitus"] as const;
/** One protocol with a queued audio render. */
export type ProtocolAudioKind = (typeof PROTOCOL_AUDIO_KINDS)[number];

/** Longest render in seconds admitted by the generators. */
export const MAX_PROTOCOL_RENDER_SECONDS = 3600;

/** A bounded number input. */
export interface NumberField {
  /** Discriminates the field type. */
  type: "number";
  /** Request body key. */
  key: string;
  /** Visible label. */
  label: string;
  /** Unit shown after the value. */
  unit: string;
  /** Smallest admitted value. */
  min: number;
  /** Largest admitted value. */
  max: number;
  /** Input step. */
  step: number;
  /** Value of a new form. */
  initial: number;
}

/** One admitted value of a choice. */
export interface ChoiceOption {
  /** Value sent to the server. */
  value: string;
  /** Visible label. */
  label: string;
  /** What this choice sounds like. */
  description: string;
}

/** A choice among fixed values. */
export interface ChoiceField {
  /** Discriminates the field type. */
  type: "choice";
  /** Request body key. */
  key: string;
  /** Visible label. */
  label: string;
  /** Admitted values with their labels and descriptions. */
  options: readonly ChoiceOption[];
  /** Value of a new form. */
  initial: string;
}

/** An on/off setting. */
export interface ToggleField {
  /** Discriminates the field type. */
  type: "toggle";
  /** Request body key. */
  key: string;
  /** Visible label. */
  label: string;
  /** Explanation shown beside the switch. */
  hint: string;
  /** Value of a new form. */
  initial: boolean;
}

/** One form field of a protocol render. */
export type ProtocolField = NumberField | ChoiceField | ToggleField;

/** Current values of a protocol form, keyed by request body key. */
export type ProtocolValues = Readonly<Record<string, number | string | boolean>>;

/** Everything the screen needs to present and request one protocol render. */
export interface ProtocolAudioSpec {
  /** Protocol identifier. */
  kind: ProtocolAudioKind;
  /** Section heading. */
  title: string;
  /** What the rendered sound is. */
  signal: string;
  /** Queued generator path. */
  path: string;
  /** Form fields in display order. */
  fields: readonly ProtocolField[];
}

/** Bind a queued POST endpoint to the matching protocol form. */
function queuedProtocol<K extends ProtocolAudioKind>(
  path: `/api/v1/protocols/${K}/generate`,
  spec: Omit<ProtocolAudioSpec, "path"> & { kind: NoInfer<K> },
): ProtocolAudioSpec {
  return { ...spec, path };
}

/** Presentation and request contract of every protocol render. */
export const PROTOCOL_AUDIO_SPECS: Readonly<Record<ProtocolAudioKind, ProtocolAudioSpec>> = Object.freeze({
  gamma: queuedProtocol("/api/v1/protocols/gamma/generate", {
    kind: "gamma",
    title: "40 Hz gamma",
    signal:
      "A carrier whose loudness pulses 40 times a second. With the binaural layer, the left ear also hears the carrier and the right ear a tone 40 Hz higher.",
    fields: [
      { type: "number", key: "carrier_frequency", label: "Carrier", unit: "Hz", min: 20, max: 16000, step: 1, initial: 250 },
      { type: "number", key: "modulation_depth", label: "Modulation depth", unit: "", min: 0, max: 1, step: 0.05, initial: 0.8 },
      {
        type: "toggle",
        key: "include_binaural",
        label: "Binaural layer",
        hint: "Adds a 40 Hz difference between the ears. Use stereo headphones.",
        initial: true,
      },
    ],
  }),
  hrv: queuedProtocol("/api/v1/protocols/hrv/generate", {
    kind: "hrv",
    title: "HRV breathing pacer",
    signal: "A tone gliding from 300 Hz up to 400 Hz while you breathe in and back down while you breathe out.",
    fields: [{ type: "number", key: "breathing_rate", label: "Breathing rate", unit: "breaths/min", min: 3, max: 12, step: 0.5, initial: 6 }],
  }),
  tinnitus: queuedProtocol("/api/v1/protocols/tinnitus/generate", {
    kind: "tinnitus",
    title: "Tinnitus sound",
    signal: "Coloured noise shaped around the pitch you hear.",
    fields: [
      {
        type: "choice",
        key: "protocol",
        label: "Sound",
        options: [
          { value: "notched_music", label: "Notched noise", description: "Pink noise with a band removed around your tinnitus frequency." },
          { value: "masking", label: "Masking", description: "Continuous pink noise." },
          { value: "residual_inhibition", label: "Residual inhibition", description: "Pink noise for the first 10 seconds of every 30." },
          { value: "neuromodulation", label: "Brown noise", description: "Deep noise with most energy in low frequencies." },
        ],
        initial: "notched_music",
      },
      { type: "number", key: "tinnitus_frequency", label: "Tinnitus frequency", unit: "Hz", min: 250, max: 16000, step: 10, initial: 4000 },
      { type: "number", key: "notch_width", label: "Notch width", unit: "Hz", min: 50, max: 2000, step: 10, initial: 500 },
    ],
  }),
});

/** Values of a new form for a protocol. */
export function defaultProtocolValues(kind: ProtocolAudioKind): ProtocolValues {
  return Object.fromEntries(PROTOCOL_AUDIO_SPECS[kind].fields.map((field) => [field.key, field.initial]));
}

/** Whether the render uses a difference between the ears and so needs headphones. */
export function needsHeadphones(kind: ProtocolAudioKind, values: ProtocolValues): boolean {
  return kind === "gamma" && values.include_binaural === true;
}

/** Whether a field has an effect with these values; the notch width only shapes notched noise. */
export function fieldApplies(kind: ProtocolAudioKind, key: string, values: ProtocolValues): boolean {
  return !(kind === "tinnitus" && key === "notch_width" && values.protocol !== "notched_music");
}

function checkedValue(field: ProtocolField, value: unknown): number | string | boolean {
  if (field.type === "number") {
    if (typeof value !== "number" || !Number.isFinite(value) || value < field.min || value > field.max) {
      throw new RangeError(`${field.label} must be between ${field.min} and ${field.max}${field.unit ? ` ${field.unit}` : ""}`);
    }
    return value;
  }
  if (field.type === "choice") {
    if (!field.options.some((option) => option.value === value)) throw new RangeError(`${field.label} is not one of the offered choices`);
    return value as string;
  }
  if (typeof value !== "boolean") throw new RangeError(`${field.label} must be on or off`);
  return value;
}

/**
 * Body of a protocol render request, checked against the server's bounds.
 *
 * @throws RangeError when a value, the duration or the tinnitus notch would be refused.
 */
export function protocolRenderRequest(kind: ProtocolAudioKind, values: ProtocolValues, durationS: number): Record<string, unknown> {
  if (!Number.isFinite(durationS) || durationS <= 0 || durationS > MAX_PROTOCOL_RENDER_SECONDS) {
    throw new RangeError(`Duration must be above 0 and at most ${MAX_PROTOCOL_RENDER_SECONDS / 60} minutes`);
  }
  const body: Record<string, unknown> = { duration_s: durationS };
  for (const field of PROTOCOL_AUDIO_SPECS[kind].fields) body[field.key] = checkedValue(field, values[field.key]);
  if (kind === "tinnitus" && body.protocol === "notched_music" && (body.tinnitus_frequency as number) - (body.notch_width as number) / 2 <= 0) {
    throw new RangeError("The notch must stay above 0 Hz: lower the notch width or raise the tinnitus frequency");
  }
  return body;
}

/** File name of a finished render. */
export function protocolFileName(kind: ProtocolAudioKind, values: ProtocolValues, durationS: number): string {
  const variant = kind === "tinnitus" ? `_${String(values.protocol)}` : "";
  return `protocol_${kind}${variant}_${durationS}s.wav`;
}

/** Server description of a protocol; fields are present only when the server provides them. */
export interface ProtocolInfo {
  /** Protocol name. */
  name?: string;
  /** Suggested session length in minutes. */
  durationMinutes?: number;
  /** Literature the protocol cites. */
  references: string[];
  /** Conditions under which the protocol should not be used. */
  contraindications: string[];
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

/** Read a protocol's server description, ignoring fields of unexpected types. */
export async function fetchProtocolInfo(kind: ProtocolAudioKind): Promise<ProtocolInfo> {
  const raw = await authenticatedJson<unknown>(`/api/v1/protocols/info/${kind}`);
  const record = raw !== null && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    name: typeof record.name === "string" ? record.name : undefined,
    durationMinutes: typeof record.duration_minutes === "number" ? record.duration_minutes : undefined,
    references: strings(record.references),
    contraindications: strings(record.contraindications),
  };
}
