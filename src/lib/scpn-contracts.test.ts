// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Unit tests for runtime-validated SCPN and compiled Kuramoto v1 contracts

import { describe, expect, it } from "vitest";
import {
  COMPILED_KURAMOTO_MODEL_NAME,
  COMPILED_KURAMOTO_MODEL_VERSION,
  decimalScpnSeed,
  encodeScpnCompileRequest,
  isScpnAudio,
  isScpnSec,
  validateScpnAudio,
  validateScpnAudioOrError,
  validateScpnCompiledResponse,
  validateScpnInfo,
  validateScpnLayersResponse,
  validateScpnSec,
  validateScpnSecOrError,
  validateScpnState,
  validateScpnStepResponse,
  validateScpnTopology,
} from "./scpn-contracts";

const VALID_SHA = "8c503782f8d0a5d448d7d8ceeef4a70b87cd77dc11a97e8178e1f73f13b89a0f";
const PASSPORT_SHA = "a1b2c3d4e5f60718293a4b5c6d7e8f90123456789abcdef0123456789abcdef0";

const BASE_AUDIO = {
  entrainment_intensity: 0.65,
  beat_hz: 10.2,
  brainwave_band: "alpha",
  spatial_angle_deg: 180.0,
  theurgic_mode: false,
};

const BASE_COMPILED = {
  status: "compiled",
  has_rust: true,
  backend: "rust-compiled-kuramoto-v1",
  model_name: COMPILED_KURAMOTO_MODEL_NAME,
  model_version: COMPILED_KURAMOTO_MODEL_VERSION,
  program_sha256: VALID_SHA,
  seed_decimal: "18446744073709551615",
  calibrated: false,
  passport_sha256: null,
  iaf_source_record_id: null,
  breath_resonance_source_record_id: null,
  illustrative: true,
  frequency_recipe: "klimesch-1999-genus-smr-hrv.v1",
  objective: "phase_synchronisation",
  node_names: ["auditory_a1_left", "auditory_a1_right"],
  edge_count: 2,
  snapshot: {
    theta: [0.1, 1.2],
    t_s: 0.0,
    r_global: 0.72,
    step_count: 0,
    r_target: 0.72,
    r_cluster: 0.5,
    metastability: 0.003,
    mean_coupling_k: 1.25,
    active_observations: 1,
    program_sha256: VALID_SHA,
    calibrated: false,
    illustrative: true,
    model_name: COMPILED_KURAMOTO_MODEL_NAME,
    model_version: COMPILED_KURAMOTO_MODEL_VERSION,
  },
  audio_mapping: BASE_AUDIO,
};

describe("scpn-contracts", () => {
  it("validates lossless uint64 seeds up to 2^64 - 1 and rejects out-of-range values", () => {
    expect(decimalScpnSeed("0")).toBe("0");
    expect(decimalScpnSeed("0042")).toBe("42");
    expect(decimalScpnSeed("9007199254740993")).toBe("9007199254740993");
    expect(decimalScpnSeed("18446744073709551615")).toBe("18446744073709551615");

    expect(() => decimalScpnSeed(42)).toThrow("Invalid SCPN uint64 seed");
    expect(() => decimalScpnSeed("-1")).toThrow("Invalid SCPN uint64 seed");
    expect(() => decimalScpnSeed("18446744073709551616")).toThrow("Invalid SCPN uint64 seed");
  });

  it("encodes ScpnCompileParams and rejects malformed client fields", () => {
    expect(encodeScpnCompileRequest()).toBe("{}");
    const encoded = JSON.parse(
      encodeScpnCompileRequest({
        objective: "cluster_desynchronisation",
        dt_s: 0.002,
        seed_decimal: "9007199254740995",
        structural_gain: 1.8,
        noise_sigma: 0.3,
        stimulus_drive: 0.75,
        iaf_hz: 10.4,
        respiratory_resonance_hz: null,
      }),
    );
    expect(encoded).toEqual({
      objective: "cluster_desynchronisation",
      dt_s: 0.002,
      seed_decimal: "9007199254740995",
      structural_gain: 1.8,
      noise_sigma: 0.3,
      stimulus_drive: 0.75,
      iaf_hz: 10.4,
      respiratory_resonance_hz: null,
    });
    expect("calibrated_from_measurement" in encoded).toBe(false);

    const withResp = JSON.parse(
      encodeScpnCompileRequest({
        iaf_hz: null,
        respiratory_resonance_hz: 0.1,
      }),
    );
    expect(withResp).toEqual({ iaf_hz: null, respiratory_resonance_hz: 0.1 });

    expect(() =>
      encodeScpnCompileRequest({
        objective: "invalid" as "phase_synchronisation",
      }),
    ).toThrow("Invalid SCPN compiled objective");
    expect(() => encodeScpnCompileRequest({ dt_s: 2.0 })).toThrow("Invalid SCPN dt_s");
    expect(() => encodeScpnCompileRequest({ iaf_hz: 2.0 })).toThrow("Invalid SCPN iaf_hz");
  });

  it("validates ScpnInfo, ScpnAudio, ScpnSec, and unavailability markers", () => {
    expect(
      validateScpnInfo({ status: "initialized", has_rust: true, backend: "rust" }),
    ).toEqual({ status: "initialized", has_rust: true, backend: "rust" });
    expect(() => validateScpnInfo(null)).toThrow("Invalid SCPN info response");
    expect(() => validateScpnInfo({ status: "ok", has_rust: "yes", backend: "rust" })).toThrow(
      "Invalid SCPN has_rust flag",
    );
    expect(() => validateScpnInfo({ status: "  ", has_rust: false, backend: "py" })).toThrow(
      "Invalid SCPN status",
    );

    expect(validateScpnAudio(BASE_AUDIO)).toEqual(BASE_AUDIO);
    expect(() => validateScpnAudio({ ...BASE_AUDIO, theurgic_mode: 1 })).toThrow(
      "Invalid SCPN theurgic_mode flag",
    );
    const audioErr = validateScpnAudioOrError({ error: "unavailable" });
    expect(isScpnAudio(audioErr)).toBe(false);
    expect(isScpnAudio(validateScpnAudioOrError(BASE_AUDIO))).toBe(true);

    const secValid = {
      v: 1.2,
      v_normalised: 0.4,
      r_global: 0.8,
      dv_dt: -0.02,
      coherence_score: 0.6,
    };
    expect(validateScpnSec(secValid)).toEqual(secValid);
    const secErr = validateScpnSecOrError({ error: "SEC unavailable" });
    expect(isScpnSec(secErr)).toBe(false);
    expect(isScpnSec(validateScpnSecOrError(secValid))).toBe(true);
  });

  it("validates ScpnState, ScpnStepResponse, and ScpnLayersResponse boundaries", () => {
    const minimal = validateScpnState({ theta: [0.1, 0.2], r_global: 0.5, step_count: 3 });
    expect(minimal).toEqual({ theta: [0.1, 0.2], r_global: 0.5, step_count: 3 });

    expect(() => validateScpnState([])).toThrow("Invalid SCPN state");
    expect(() => validateScpnState({ theta: "bad", r_global: 0.5, step_count: 0 })).toThrow(
      "Invalid SCPN theta array",
    );
    expect(() => validateScpnState({ theta: [0.1], r_global: 1.5, step_count: 0 })).toThrow(
      "Invalid SCPN r_global",
    );
    expect(() => validateScpnState({ theta: [0.1], r_global: 0.5, step_count: 1.5 })).toThrow(
      "Invalid SCPN step_count",
    );
    expect(() =>
      validateScpnState({
        theta: [0.1],
        r_global: 0.5,
        step_count: 0,
        calibrated: "true",
      }),
    ).toThrow("Invalid SCPN calibrated flag");
    expect(() =>
      validateScpnState({
        theta: [0.1],
        r_global: 0.5,
        step_count: 0,
        illustrative: 0,
      }),
    ).toThrow("Invalid SCPN illustrative flag");

    const stepWithAudio = validateScpnStepResponse({
      snapshot: { theta: [0.3], t: 0.05, r_global: 0.6, step_count: 5 },
      audio_mapping: BASE_AUDIO,
    });
    expect(stepWithAudio.snapshot.t).toBe(0.05);
    expect(stepWithAudio.audio_mapping?.beat_hz).toBe(10.2);

    const stepWithoutAudio = validateScpnStepResponse({
      snapshot: { theta: [0.3], t_s: 0.02, r_global: 0.4, step_count: 2 },
    });
    expect(stepWithoutAudio.snapshot.t).toBe(0.02);
    expect(stepWithoutAudio.audio_mapping).toBeUndefined();

    expect(() =>
      validateScpnStepResponse({
        snapshot: { theta: [0.3], r_global: 0.4, step_count: 2 },
      }),
    ).toThrow("SCPN step snapshot requires elapsed time t");

    const layers = validateScpnLayersResponse({
      layers: [{ layer: 1, name: "L1", omega_rad_s: 62.83, frequency_hz: 10.0, band: "alpha" }],
      count: 1,
    });
    expect(layers.count).toBe(1);
    expect(() => validateScpnLayersResponse({ layers: [], count: 0 })).toThrow(
      "Invalid SCPN layers list",
    );
    expect(() =>
      validateScpnLayersResponse({
        layers: [{ layer: 1, name: "L1", omega_rad_s: 62.83, frequency_hz: 10.0, band: "alpha" }],
        count: 2,
      }),
    ).toThrow("SCPN layers count does not match layers array length");
  });

  it("enforces server passport attestation whenever calibrated is true on compiled responses", () => {
    const uncal = validateScpnCompiledResponse(BASE_COMPILED);
    expect(uncal.calibrated).toBe(false);
    expect(uncal.passport_sha256).toBeNull();
    expect(uncal.seed_decimal).toBe("18446744073709551615");

    const calValid = validateScpnCompiledResponse({
      ...BASE_COMPILED,
      calibrated: true,
      passport_sha256: PASSPORT_SHA,
      iaf_source_record_id: "iaf-eeg-001",
      breath_resonance_source_record_id: "hrv-sweep-001",
      snapshot: { ...BASE_COMPILED.snapshot, calibrated: true },
    });
    expect(calValid.calibrated).toBe(true);
    expect(calValid.passport_sha256).toBe(PASSPORT_SHA);
    expect(calValid.iaf_source_record_id).toBe("iaf-eeg-001");
    expect(calValid.breath_resonance_source_record_id).toBe("hrv-sweep-001");

    // Claiming calibrated=true without server passport digest and record IDs is refused!
    expect(() =>
      validateScpnCompiledResponse({
        ...BASE_COMPILED,
        calibrated: true,
      }),
    ).toThrow("Calibrated SCPN response requires server passport attestation");
    expect(() =>
      validateScpnCompiledResponse({
        ...BASE_COMPILED,
        calibrated: false,
        passport_sha256: PASSPORT_SHA,
      }),
    ).toThrow("Uncalibrated SCPN response must not carry passport attestation");

    expect(() => validateScpnCompiledResponse({ ...BASE_COMPILED, status: "pending" })).toThrow(
      "Unsupported SCPN compile status",
    );
    expect(() => validateScpnCompiledResponse({ ...BASE_COMPILED, has_rust: "yes" })).toThrow(
      "Invalid SCPN compiled has_rust flag",
    );
    expect(() => validateScpnCompiledResponse({ ...BASE_COMPILED, model_name: "other" })).toThrow(
      "Unsupported SCPN compiled model_name",
    );
    expect(() => validateScpnCompiledResponse({ ...BASE_COMPILED, model_version: "0.9" })).toThrow(
      "Unsupported SCPN compiled model_version",
    );
    expect(() => validateScpnCompiledResponse({ ...BASE_COMPILED, calibrated: "yes" })).toThrow(
      "Invalid SCPN compiled provenance flags",
    );
    expect(() => validateScpnCompiledResponse({ ...BASE_COMPILED, program_sha256: "ABCD" })).toThrow(
      "Invalid SCPN compiled program_sha256",
    );
    expect(() => validateScpnCompiledResponse({ ...BASE_COMPILED, node_names: ["one"] })).toThrow(
      "Invalid SCPN compiled node_names",
    );
    expect(() =>
      validateScpnCompiledResponse({
        ...BASE_COMPILED,
        snapshot: { ...BASE_COMPILED.snapshot, theta: [0.1] },
      }),
    ).toThrow("SCPN compiled snapshot phase count does not match node_names");
    expect(() =>
      validateScpnCompiledResponse({
        ...BASE_COMPILED,
        snapshot: { ...BASE_COMPILED.snapshot, program_sha256: PASSPORT_SHA },
      }),
    ).toThrow("SCPN compiled snapshot program_sha256 mismatch");
  });

  it("validates live Vietoris-Rips topology summaries and refuses malformed payloads", () => {
    const valid = {
      h0_bars: [{ birth: 0, death: 0.26, lifetime: 0.26 }],
      h1_bars: [{ birth: 0.26, death: 1.73, lifetime: 1.47 }],
      h0_count: 1,
      h1_count: 1,
      h1_max_lifetime: 1.47,
      normalised_entropy_total: 0.91,
      loop_dominance: 0.2,
      phi_e: 0.182,
      point_count: 24,
      original_point_count: 24,
      budget_ms: 5.0,
      elapsed_ms: 0.32,
      within_budget: true,
      truncated_by_budget: false,
      cloud_source: "delay_embedding",
      evidence_tier: "mathematics",
      research_status: "contested_research",
    };
    const parsed = validateScpnTopology(valid);
    expect(parsed.h1_count).toBe(1);
    expect(parsed.phi_e).toBeCloseTo(0.182);
    expect(parsed.budget_ms).toBeCloseTo(5.0);
    expect(parsed.truncated_by_budget).toBe(false);
    expect(parsed.evidence_tier).toBe("mathematics");
    expect(parsed.research_status).toBe("contested_research");

    const truncated = validateScpnTopology({
      ...valid,
      h1_bars: [],
      h1_count: null,
      h1_max_lifetime: null,
      phi_e: null,
      within_budget: false,
      truncated_by_budget: true,
    });
    expect(truncated.truncated_by_budget).toBe(true);
    expect(truncated.h1_count).toBeNull();
    expect(truncated.h1_max_lifetime).toBeNull();
    expect(truncated.phi_e).toBeNull();

    expect(() => validateScpnTopology({ ...valid, h0_bars: "bad" })).toThrow(
      "Invalid SCPN topology barcode arrays",
    );
    expect(() => validateScpnTopology({ ...valid, within_budget: "yes" })).toThrow(
      "Invalid SCPN topology budget flags",
    );
    expect(() => validateScpnTopology({ ...valid, truncated_by_budget: "no" })).toThrow(
      "Invalid SCPN topology budget flags",
    );
    expect(() =>
      validateScpnTopology({
        ...valid,
        truncated_by_budget: true,
        within_budget: false,
      }),
    ).toThrow("Truncated SCPN topology must withhold H1 metrics");
    expect(() =>
      validateScpnTopology({
        ...valid,
        h1_bars: [{ birth: 1.5, death: 1.0, lifetime: 0.1 }],
      }),
    ).toThrow("bar death");
    expect(() => validateScpnTopology({ ...valid, phi_e: 1.5 })).toThrow("SCPN phi_e");
    expect(() => validateScpnTopology({ ...valid, budget_ms: 0.01 })).toThrow("topology budget_ms");
  });
});
