// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Backend client: protocol templates and theta–gamma coupling

/**
 * Types and client methods for `/api/v1/protocols`: the built-in protocol templates whose
 * phases drive audio synthesis, the named theta–gamma coupling modes, and a coupling
 * measurement of a synthetic signal the server makes from three settings.
 *
 * @module
 */
import { request } from "./transport";

/** Per-phase synthesis parameters as defined by the backend protocol catalogue. */
export interface PhaseFrequencies {
  /** Carrier frequency in hertz. */
  carrier_hz: number;
  /** Beat frequency in hertz. */
  beat_hz: number;
  /** Modulation depth, 0–1. */
  modulation_depth: number;
  /** Stereo pan rate in hertz; 0.1 for every built-in phase. */
  pan_frequency: number;
  /** Output volume, 0–1. */
  volume: number;
}

/** One phase of a multi-phase entrainment protocol. */
export interface ProtocolPhase {
  /** Display name of the phase. */
  name: string;
  /** Role of the phase: `induction`, `deepening`, `main`, `transition` or `emergence`. */
  phase_type: string;
  /** Length of the phase in minutes. */
  duration_minutes: number;
  /** What the phase does. */
  description: string;
  /** The phase's synthesis parameters. */
  frequencies: PhaseFrequencies;
  /** Crossfade into the next phase in seconds; 30 for every built-in phase. */
  transition_time_seconds: number;
}

/**
 * A full protocol template from `/api/v1/protocols/templates` — the real
 * catalogue whose phases drive audio synthesis (replaces the old per-category
 * frequency guess).
 */
export interface Protocol {
  /** Template identifier. */
  id: string;
  /** Canonical digest of the template's JSON, which a protocol package can carry. */
  template_sha256?: string;
  /** Display name. */
  name: string;
  /** Template category. */
  category: string;
  /** Difficulty level. */
  difficulty: string;
  /** Total length in minutes. */
  total_duration_minutes: number;
  /** The phases in playing order. */
  phases: ProtocolPhase[];
  /** Relative popularity used for ordering. */
  popularity_score: number;
}

/** The protocol template catalogue. */
export interface ProtocolList {
  /** Every built-in template, each with its digest. */
  protocols: Protocol[];
  /** Number of templates. */
  total: number;
}

/** A theta–gamma phase-amplitude-coupling measurement. */
export interface PACResult {
  /** Tort et al. (2010) modulation index, 0–1 to six decimals; short windows carry a small positive bias. */
  modulation_index: number;
  /** Theta phase at which gamma amplitude peaks, in radians, to four decimals. */
  preferred_phase: number;
  /** The same scale-invariant modulation index, reported as the coupling strength. */
  coupling_strength: number;
  /** Mean power of the normalised theta band. */
  theta_power: number;
  /** Mean power of the gamma amplitude envelope. */
  gamma_power: number;
  /** Unnormalised mean vector length when the backend supplies it. */
  raw_mvl?: number;
}

/** A coupling measurement of a signal the server synthesised. */
export interface DemoPACResult extends PACResult {
  /** Always `synthetic`: four seconds generated at 256 Hz, no reading of the caller's. */
  source: "synthetic";
}

/** A named theta–gamma coupling protocol (memory encoding, attention, …). */
export interface ThetaGammaMode {
  /** Theta frequency in hertz. */
  theta_hz: number;
  /** Gamma frequency in hertz. */
  gamma_hz: number;
  /** Coupling strength, 0–1. */
  strength: number;
  /** Audio carrier frequency in hertz. */
  carrier_hz: number;
  /** Suggested session length in minutes. */
  duration_min: number;
}

/** The named theta–gamma coupling modes. */
export interface ThetaGammaModeMap {
  /**
   * Mode name → settings; the names include `memory_encoding`, `memory_retrieval`,
   * `working_memory`, `attention` and `creativity`.
   */
  modes: Record<string, ThetaGammaMode>;
}

/** Client methods for the protocol routes, merged into the shared `api` object. */
export const protocolsApi = {
  /** The built-in protocol templates with their digests. */
  protocols: () =>
    request<ProtocolList>(
      "/api/v1/protocols/templates",
      {},
      true,
    ),

  /**
   * Measure theta–gamma coupling of a synthetic signal the server makes from the settings.
   *
   * Only the two frequencies and the coupling strength are sent; no reading.
   */
  measureDemoPac: (theta_hz: number, gamma_hz: number, coupling: number) =>
    request<DemoPACResult>(
      "/api/v1/protocols/theta-gamma/demo/pac",
      { method: "POST", body: JSON.stringify({ theta_hz, gamma_hz, coupling }) },
      true,
    ),

  /** The named theta–gamma coupling modes (memory encoding, attention, …). */
  thetaGammaModes: () =>
    request<ThetaGammaModeMap>(
      "/api/v1/protocols/theta-gamma/modes",
      {},
      true,
    ),
};
