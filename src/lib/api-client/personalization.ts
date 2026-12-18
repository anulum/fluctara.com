// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Backend client: personal constraint candidates and compilation

/**
 * Types and client methods for `/api/v1/personalization`: the package-free compiler options
 * registered under the caller, and compiling registered candidates against the caller's
 * personal constraint profile into a deterministic intervention IR. The request carries only
 * identities; protocol package bodies and decrypted personal data stay on the server.
 *
 * @module
 */
import { request } from "./transport";

/** Package-free compiler option registered under the authenticated owner. */
export interface ConstraintCandidateSummary {
  /** Candidate identifier. */
  candidate_id: string;
  /** Display name. */
  display_name: string;
  /** The programme the candidate belongs to. */
  programme_id: string;
  /** Version of that programme. */
  programme_version: string;
  /** Qualification the candidate relies on. */
  qualification_id: string;
  /** The protocol package the candidate compiles. */
  package_id: string;
  /** Version of that package. */
  package_version: string;
  /** Digest of the package. */
  package_sha256: string;
  /** The device the candidate targets. */
  device_id: string;
  /** Modalities the candidate drives. */
  modality_ids: string[];
  /** Playback template the browser may use for this candidate, or `null`. */
  playback_template_id: string | null;
  /** Digest of that playback template, or `null`. */
  playback_template_sha256: string | null;
  /** When the candidate was registered, as an ISO 8601 UTC timestamp. */
  created_at: string;
}

/** Identity-only compiler request; protocol package bodies stay server-side. */
export interface RegisteredConstraintCompileInput {
  /** The programme to compile. */
  programme_id: string;
  /** Version of that programme. */
  programme_version: string;
  /** Profile revision the caller expects; the server refuses the request when the stored revision differs. */
  expected_profile_revision: number;
  /** Context revision to compile with. */
  context_revision: number;
  /** The device to compile for. */
  device_id: string;
  /** Instant the compilation applies to, as an ISO 8601 timestamp with offset. */
  compile_at: string;
  /** Whether the user has asked to stop. */
  user_stop_active: boolean;
  /** Contraindications to respect, by reference. */
  contraindication_refs: string[];
  /** Registered candidates to choose from, at least one. */
  candidate_ids: string[];
}

/** Canonical adaptation envelope emitted by the Personal Constraint Compiler. */
export interface PersonalConstraintScalarEnvelope {
  /** Stable identifier of the admitted adaptation rule. */
  adaptation_id: string;
  /** Controlled physical or normalised quantity identifier (e.g. `master_gain`, `carrier_hz`). */
  quantity_id: string;
  /** UCUM unit identifier (e.g. `1`, `Hz`). */
  unit_ucum: string;
  /** Inclusive lower bound admitted by the compiler. */
  minimum: number;
  /** Applied nominal value chosen by the compiler. */
  applied: number;
  /** Inclusive upper bound admitted by the compiler. */
  maximum: number;
}

/** A selected route, without device marketing inference. */
export interface PersonalConstraintRoute {
  /** The output channel. */
  channel_id: string;
  /** The modality it carries. */
  modality_id: string;
  /** Where it acts. */
  site_id: string;
  /** The actuator, or `null` for a route-free channel. */
  actuator_id: string | null;
  /** Physical channels on the device. */
  physical_channel_ids: string[];
}

/** One coded explanation of the compiler's decision. */
export interface PersonalConstraintExplanation {
  /** Stable machine code. */
  code: string;
  /** What the explanation comes from: profile, context, programme, capability, qualification or user. */
  source: string;
  /** Owner-facing explanation, up to 512 characters. */
  detail: string;
}

/** One source-backed physical limit applied to a channel quantity. */
export interface CompiledChannelLimit {
  /** Limit identifier. */
  limit_id: string;
  /** The limited quantity. */
  quantity_id: string;
  /** UCUM unit of the bounds. */
  unit_ucum: string;
  /** Lower bound, or `null`. */
  minimum: number | null;
  /** Upper bound, or `null`. */
  maximum: number | null;
  /**
   * Where the limit comes from: `normative_limit`, `external_reference_not_product_limit`,
   * `qualified_device_profile`, `empirical_local_bound` or `unknown`.
   */
  certainty: string;
  /** The safety policy reference the limit belongs to. */
  policy_ref_id: string;
  /** Sources of the limit. */
  source_refs: string[];
}

/** One exact, non-overlapping command segment for one physical quantity. */
export interface CompiledCommandSegment {
  /** Segment identifier. */
  segment_id: string;
  /** Start offset from the intervention start, in nanoseconds. */
  offset_ns: number;
  /** Length in nanoseconds; the segment ends within the intervention. */
  duration_ns: number;
  /** The commanded quantity. */
  quantity_id: string;
  /** The target value and its UCUM unit. */
  target: {
    /** Target value. */
    value: number;
    /** UCUM unit of the value. */
    unit_ucum: string;
  };
}

/** The qualified physical route of a live channel. */
export interface CompiledChannelRoute {
  /** Device profile used. */
  device_profile_id: string;
  /** Setup profile used. */
  setup_profile_id: string;
  /** The actuator. */
  actuator_id: string;
  /** Physical channels on the device. */
  physical_channel_ids: string[];
  /** Calibration the route depends on. */
  calibration_ref: string;
}

/** One deterministic output channel, or a route-free artifact channel, of the compiled IR. */
export interface CompiledChannel {
  /** Channel identifier. */
  channel_id: string;
  /** The modality it carries. */
  modality_id: string;
  /** The modality of the energy it emits, when that differs, or `null`. */
  emitted_energy_modality_id: string | null;
  /** Where it acts. */
  site: {
    /** Site identifier. */
    site_id: string;
  };
  /** `live_output` may command a device; `non_actuating_artifact` never does. */
  delivery_mode: "live_output" | "non_actuating_artifact";
  /** Qualification of the channel; live output needs a qualified or constrained route. */
  qualification_state:
    | "qualified_output"
    | "constrained_output"
    | "unqualified_output"
    | "passive_read_only";
  /** The physical route, present for live output and `null` for an artifact. */
  route: CompiledChannelRoute | null;
  /** Lifetime of a command in nanoseconds, or `null`. */
  command_ttl_ns: number | null;
  /** Channels that must stop together share this group. */
  stop_group_id: string;
  /** Safety policy references that apply. */
  safety_policy_ref_ids: string[];
  /** Physical limits applied; every live target has a same-unit limit. */
  limits: CompiledChannelLimit[];
  /** Command segments in time order, at least one. */
  segments: CompiledCommandSegment[];
}

/** The deterministic compiled IR and the digests of its inputs and output. */
export interface ConstraintCompilation {
  /** Digest of the protocol package compiled. */
  package_sha256: string;
  /** Digest of the compiler inputs. */
  inputs_sha256: string;
  /** Digest of the IR. */
  ir_sha256: string;
  /** The intervention IR. */
  ir: {
    /** IR identifier. */
    ir_id: string;
    /** Timing of the whole intervention. */
    timing: {
      /** Length of the whole intervention in nanoseconds. */
      duration_ns: number;
    };
    /** The output channels, at least one. */
    channels: CompiledChannel[];
  };
}

/** Versioned result of selecting a candidate against a personal constraint profile. */
export interface PersonalConstraintResult {
  /** Version of the result contract. */
  schema: "fluctara.personal-constraint-result.v1";
  /** The candidate the compiler selected. */
  selected_candidate_id: string;
  /** The programme compiled. */
  programme_id: string;
  /** Version of that programme. */
  programme_version: string;
  /** Profile revision used. */
  profile_revision: number;
  /** Context revision used. */
  context_revision: number;
  /** The capability descriptor used. */
  capability_id: string;
  /** Revision of that descriptor. */
  capability_revision: number;
  /** The qualification used. */
  qualification_id: string;
  /** Version of that qualification. */
  qualification_version: number;
  /** Instant the compilation applies to, as an ISO 8601 UTC timestamp. */
  compile_at: string;
  /** Digest of the constraint decision. */
  constraint_sha256: string;
  /** Modalities in the result. */
  modalities: string[];
  /** The selected routes. */
  routes: PersonalConstraintRoute[];
  /** Per-adaptation scalar bounds admitted by the Personal Constraint Compiler. */
  scalar_envelopes?: PersonalConstraintScalarEnvelope[];
  /** Length of the intervention in nanoseconds. */
  duration_ns: number;
  /** Accessibility substitutions applied. */
  substitutions: string[];
  /** Calibrations the result requires. */
  calibration_requirements: string[];
  /** Coded warnings. */
  warnings: string[];
  /** Why the compiler decided as it did. */
  explanation: PersonalConstraintExplanation[];
  /** The compiled IR and its digests. */
  compilation: ConstraintCompilation;
}

/** Client methods for the personalization routes, merged into the shared `api` object. */
export const personalizationApi = {
  /** The package-free compiler options registered under the caller. */
  constraintCandidates: () =>
    request<ConstraintCandidateSummary[]>(
      "/api/v1/personalization/constraint-candidates",
      {},
      true,
    ),

  /** Compile registered candidates against the caller's profile and context. */
  compileRegisteredConstraints: (body: RegisteredConstraintCompileInput) =>
    request<PersonalConstraintResult>(
      "/api/v1/personalization/constraint-compile/registered",
      { method: "POST", body: JSON.stringify(body) },
      true,
    ),
};
