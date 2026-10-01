// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Cymatics replay and output contracts

/** The existing numerical model, independent of image and workspace wire versions. */
export const MODEL_VERSION = "fluctara.cymatics.v2";
/** Exact accepted image controls version. */
export const IMAGE_VERSION = "fluctara.cymatics-image.v1";
/** Exact account-owned preference version; playback consent is never saved. */
export const WORKSPACE_VERSION = "fluctara.cymatics-workspace.v1";
/** All implemented mathematical image studies. */
export const KINDS = ["chladni", "faraday", "lissajous", "oscilloscope", "spectrum", "scpn"] as const;
/** Display styling choices without physiological meaning. */
export const PALETTES = ["classic", "water", "golden", "thermal", "chakra", "scpn"] as const;
/** Discriminator for an actual study. */
export type Kind = typeof KINDS[number];
/** Retained palette identifier. */
export type Palette = typeof PALETTES[number];
/** Actual server execution provenance; no inferred native implementation. */
export type Implementation = "rust" | "python-reference" | "python-numpy";
/** Complete replay controls with the model's actual source and coordinate semantics. */
export type Study =
  | {
    /** Signed unit-square modal grid discriminator. */ kind: "chladni";
    /** Grid width, from 8 to 256 samples per axis. */ resolution: number;
    /** First integer modal index, from 1 to 20. */ m: number;
    /** Second integer modal index, from 1 to 20. */ n: number;
    /** Retained Hz annotation; it does not select physical plate modes. */ frequency: number;
  }
  | {
    /** Artistic polar J0 field discriminator. */ kind: "faraday";
    /** Polar grid width, from 8 to 256 samples per axis. */ resolution: number;
    /** Artistically mapped frequency driver in Hz, from 0 to 20000. */ frequency: number;
    /** Field multiplier from 0 to 1. */ amplitude: number;
    /** Dimensionless damping from 0 to 100; not a liquid material constant. */ viscosity: number;
  }
  | {
    /** Inclusive one-turn curve discriminator. */ kind: "lissajous";
    /** Positive X cycles per parameter turn, at most 20000; not Hz. */ freq_x: number;
    /** Positive Y cycles per parameter turn, at most 20000; not Hz. */ freq_y: number;
    /** X phase in radians, bounded by ±1e6. */ phase: number;
    /** Inclusive point count, from 2 to 4096. */ n_points: number;
  }
  | {
    /** Generated declared-tone trace discriminator. */ kind: "oscilloscope";
    /** One to 32 nonnegative Hz tones, below Nyquist and at most 20000 Hz. */ frequencies: number[];
    /** Matching signed weights from -1 to 1, or null for equal weights. */ amplitudes: number[] | null;
    /** Positive milliseconds, at most 1000, containing at least two samples. */ duration_ms: number;
    /** Integer samples per second, from 2 to 192000. */ sample_rate: number;
  }
  | {
    /** Exactly-one-source spectral study discriminator. */ kind: "spectrum";
    /** Two to 192000 finite PCM samples in [-32, 32], or null for declared tones. */ signal: number[] | null;
    /** One to 32 below-Nyquist Hz tones, or null when PCM is supplied. */ frequencies: number[] | null;
    /** Integer samples per second, from 2 to 192000. */ sample_rate: number;
  }
  | {
    /** Static layer-to-mode field discriminator. */ kind: "scpn";
    /** Grid width, from 8 to 256 samples per axis. */ resolution: number;
    /** Integer SCPN layer, from 1 to 16. */ layer: number;
    /** Retained, unapplied phase annotation in radians, bounded by ±1e6. */ phase: number;
  };
/** A still image request, including every default so replay is unambiguous. */
export interface ImageControls {
  /** Exact version required on both wire and replay boundaries. */
  schema_version: typeof IMAGE_VERSION;
  /** Complete finite controls for the selected mathematical generator. */
  study: Study;
  /** Opaque RGB output width, from 8 to 1024 pixels. */
  width: number;
  /** Opaque RGB output height, from 8 to 1024 pixels. */
  height: number;
  /** Display palette; independent of numerical generation and qualification. */
  colour_scheme: Palette;
}
/** Account-owned image controls; a supplied signal is an explicitly saved numeric snapshot. */
export interface Preferences {
  /** Workspace version that refuses unknown saved/imported shapes. */
  schema_version: typeof WORKSPACE_VERSION;
  /** Explicitly retained complete still controls, without a file or motion permission. */
  image: ImageControls;
}
/** A validated server response and the lossless PNG bytes belonging to its frozen controls. */
export interface ImageOutput {
  /** Frozen accepted controls whose metadata is embedded in the PNG. */
  controls: ImageControls;
  /** Actual execution path reported by the numerical generator. */
  implementation: Implementation;
  /** Original lossless PNG with verified structure, dimensions, CRCs and metadata. */
  bytes: Uint8Array;
}
/** Safe starting controls for each actual generator, without starting playback or motion. */
export function defaultStudy(kind: Kind): Study {
  switch (kind) {
    case "chladni": return { kind, resolution: 128, m: 3, n: 5, frequency: 440 };
    case "faraday": return { kind, resolution: 128, frequency: 80, amplitude: 0.8, viscosity: 0.1 };
    case "lissajous": return { kind, freq_x: 3, freq_y: 4, phase: 0, n_points: 1000 };
    case "oscilloscope": return { kind, frequencies: [440], amplitudes: null, duration_ms: 50, sample_rate: 44100 };
    case "spectrum": return { kind, signal: null, frequencies: [440], sample_rate: 44100 };
    case "scpn": return { kind, resolution: 128, layer: 1, phase: 0 };
  }
}
/** Create a complete, independent initial image control object. */
export function defaultControls(): ImageControls {
  return { schema_version: IMAGE_VERSION, study: defaultStudy("chladni"), width: 512, height: 512, colour_scheme: "classic" };
}
