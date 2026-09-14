// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Multi-carrier mixer model
//
// The engine's /api/v1/audio/mix and /audio/multichannel endpoints both take a
// MixRequest whose `carriers` are typed by `type`: every carrier has carrier_hz,
// beat_hz and amplitude, and an isochronic carrier adds duty_cycle and
// edge_samples. The mixer starts each carrier at its golden-angle phase, so a
// carrier has no phase of its own. A request holds at most 32 carriers. This
// module gives the list a typed client-side shape, builds the request body the
// backend expects, and offers a small download helper for the multichannel ZIP.

/** The two carrier kinds the mixer supports (mirrors the engine's `type`). */
export type CarrierType = "binaural" | "isochronic";

/** Most carriers one mix or multichannel request may hold (the server refuses more). */
export const MAX_CARRIERS = 32;

/**
 * One carrier in the mix. `id` is a client-only stable key for list editing and
 * is never sent to the backend; `duty_cycle` and `edge_samples` are sent only for
 * isochronic carriers.
 */
export interface MixCarrier {
  id: string;
  type: CarrierType;
  carrier_hz: number;
  beat_hz: number;
  amplitude: number;
  duty_cycle: number;
  edge_samples: number;
}

/** Mix-wide settings shared by both the stereo mix and the multichannel split. */
export interface MixSettings {
  master_amplitude: number;
  ramp_seconds: number;
  duration_s: number;
  sample_rate: number;
  bit_depth: number;
}

/** Engine defaults for the mix-wide controls (match the MixRequest model). */
export const MIX_DEFAULTS = { master_amplitude: 0.85, ramp_seconds: 2.0 } as const;

let sequence = 0;

/**
 * A fresh carrier of the given type with engine-matching defaults (binaural at
 * 400 Hz / 10 Hz beat, isochronic at 340 Hz / 40 Hz pulse). Each call yields a
 * unique `id` so the list editor can key rows stably.
 */
export function newCarrier(type: CarrierType = "binaural"): MixCarrier {
  sequence += 1;
  const isochronic = type === "isochronic";
  return {
    id: `carrier-${sequence}`,
    type,
    carrier_hz: isochronic ? 340 : 400,
    beat_hz: isochronic ? 40 : 10,
    amplitude: isochronic ? 0.6 : 0.8,
    duty_cycle: 0.5,
    edge_samples: 220,
  };
}

/**
 * The carrier dict the engine reads, carrying only the fields relevant to the
 * carrier's type (no `id`, no inapplicable per-type field).
 */
export function carrierPayload(carrier: MixCarrier): Record<string, number | string> {
  const base = {
    type: carrier.type,
    carrier_hz: carrier.carrier_hz,
    beat_hz: carrier.beat_hz,
    amplitude: carrier.amplitude,
  };
  return carrier.type === "isochronic"
    ? { ...base, duty_cycle: carrier.duty_cycle, edge_samples: carrier.edge_samples }
    : base;
}

/** Build the MixRequest body for /audio/mix or /audio/multichannel. */
export function mixBody(
  carriers: readonly MixCarrier[],
  settings: MixSettings,
): Record<string, unknown> {
  return {
    carriers: carriers.map(carrierPayload),
    master_amplitude: settings.master_amplitude,
    ramp_seconds: settings.ramp_seconds,
    duration_s: settings.duration_s,
    sample_rate: settings.sample_rate,
    bit_depth: settings.bit_depth,
  };
}

/** Save a rendered blob (the multichannel ZIP) to the user's downloads. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
