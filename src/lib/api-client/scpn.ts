// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Backend client: the live SCPN UPDE and compiled Kuramoto engine

/**
 * Client methods for `/api/v1/scpn`: initialising the live SCPN UPDE engine, compiling an
 * attested Kuramoto-Sakaguchi-PRC program, stepping and reading the phase state, its audio
 * mapping, the SEC Lyapunov reading, the persistence barcode and the node layers. Every
 * response is validated by the parsers in `../scpn-contracts`, which own the types.
 *
 * @module
 */
import {
  encodeScpnCompileRequest,
  validateScpnAudioOrError,
  validateScpnCompiledResponse,
  validateScpnInfo,
  validateScpnLayersResponse,
  validateScpnSecOrError,
  validateScpnState,
  validateScpnStepResponse,
  validateScpnTopology,
  type ScpnCompileParams,
} from "../scpn-contracts";
import { request } from "./transport";

/** Client methods for the SCPN routes, merged into the shared `api` object. */
export const scpnApi = {
  /** (Re)initialise the live SCPN UPDE engine; reports the active backend. */
  scpnInit: (dt: number, fieldPressure: number, noiseAmplitude: number) =>
    request<unknown>(
      `/api/v1/scpn/init?dt=${dt}&field_pressure=${fieldPressure}&noise_amplitude=${noiseAmplitude}`,
      { method: "POST" },
      true,
    ).then(validateScpnInfo),

  /** Compile and activate a SHA-256-attested Kuramoto-Sakaguchi-PRC program. */
  scpnCompile: (params: ScpnCompileParams = {}) =>
    request<unknown>(
      "/api/v1/scpn/compile",
      { method: "POST", body: encodeScpnCompileRequest(params) },
      true,
    ).then(validateScpnCompiledResponse),

  /** Advance the UPDE or compiled Kuramoto solver by n steps. */
  scpnStep: (nSteps: number) =>
    request<unknown>(
      `/api/v1/scpn/step?n_steps=${nSteps}`,
      { method: "POST" },
      true,
    ).then(validateScpnStepResponse),

  /** Read the current UPDE or compiled phase state without advancing it. */
  scpnState: () =>
    request<unknown>("/api/v1/scpn/state", {}, true).then(validateScpnState),

  /** The audio mapping of the current coherence (or an unavailability marker). */
  scpnAudio: () =>
    request<unknown>("/api/v1/scpn/audio", {}, true).then(validateScpnAudioOrError),

  /** The SEC Lyapunov reading (Rust engine only; 501 on the Python fallback). */
  scpnSec: (dt = 0.01) =>
    request<unknown>(`/api/v1/scpn/sec?dt=${dt}`, {}, true).then(validateScpnSecOrError),

  /** Time-budgeted Vietoris-Rips H0/H1 persistence barcode and `phi_e` summary. */
  scpnTopology: () =>
    request<unknown>("/api/v1/scpn/topology", {}, true).then(validateScpnTopology),

  /** The 16 SCPN or compiled-prior nodes with their intrinsic frequency and brainwave band. */
  scpnLayers: (mode: "upde" | "compiled" = "upde") =>
    request<unknown>(
      mode === "compiled"
        ? "/api/v1/scpn/layers/frequency-band?mode=compiled"
        : "/api/v1/scpn/layers/frequency-band",
      {},
      true,
    ).then(validateScpnLayersResponse),
};
