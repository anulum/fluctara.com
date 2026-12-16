// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Typed backend client (hand-typed for the MVP vertical; the full
// client is generated from the FastAPI OpenAPI schema in a follow-up step).
import { changesSession, refreshObservedSession, retryObservedSession, sameSessionLineage, sessionEpoch, withSessionLock, type PublishSessionTransition } from "./session-transition";
import { parseCapabilityProjection } from "./capability-policy";
import { parseVisualCatalogue, type VisualCatalogue } from "./visual-catalogue";
import { parseEvidenceInspection, type EvidenceInspection } from "./inspection/evidence";
import { announceWithdrawal } from "./privacy-choice";
import {
  parseEvidenceComparison,
  parseEvidenceComparisonExport,
  type EvidenceComparison,
  type EvidenceComparisonExport,
} from "./inspection/comparison";
import { parseObservationReplay, type ObservationReplay } from "./inspection/observation";
import {
  encodeScpnCompileRequest,
  isScpnAudio,
  isScpnSec,
  validateScpnAudioOrError,
  validateScpnCompiledResponse,
  validateScpnInfo,
  validateScpnLayersResponse,
  validateScpnSecOrError,
  validateScpnState,
  validateScpnStepResponse,
  validateScpnTopology,
  type ScpnAudio,
  type ScpnCompiledObjective,
  type ScpnCompiledResponse,
  type ScpnCompileParams,
  type ScpnInfo,
  type ScpnLayer,
  type ScpnSec,
  type ScpnState,
  type ScpnTopologySummary,
} from "./scpn-contracts";
import { API_BASE } from "./config";
import { withDeferredResponseDeadline, withRequestDeadline } from "./api-request-deadline";
import type {
  AuthenticationOptionsJson, CredentialJson, RegistrationOptionsJson,
} from "./webauthn";

// Auth is carried by httpOnly cookies set by the backend (not readable by JS, so
// XSS cannot steal the session). The only auth value JS touches is the readable
// CSRF token, echoed back in a header on state-changing requests.
const CSRF_COOKIE = "fl_csrf";
const CSRF_STORAGE_KEY = "fluctara_csrf";
export { API_REQUEST_TIMEOUT_MS } from "./api-request-deadline";

export function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const prefix = `${name}=`;
  const pair = document.cookie
    .split(";")
    .map((value) => value.trim())
    .find((value) => value.startsWith(prefix));
  return pair ? decodeURIComponent(pair.slice(prefix.length)) : null;
}

function readStoredCsrf(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(CSRF_STORAGE_KEY);
}

// The cookie is authoritative wherever the browser lets us read it, which is the same origin the
// app is served from. Storage is only for a build that calls another origin and therefore cannot
// read it; when the cookie is readable we keep no copy, and drop any an earlier build left behind,
// so a script running in the page has nothing to lift.
function rememberCsrf(body: unknown): void {
  if (typeof window === "undefined" || typeof body !== "object" || body === null) return;
  const csrf = (body as { csrf?: unknown }).csrf;
  if (typeof csrf !== "string" || csrf.length === 0) return;
  if (readCookie(CSRF_COOKIE) !== null) {
    window.localStorage.removeItem(CSRF_STORAGE_KEY);
    return;
  }
  window.localStorage.setItem(CSRF_STORAGE_KEY, csrf);
}

function forgetCsrf(): void {
  if (typeof window !== "undefined") window.localStorage.removeItem(CSRF_STORAGE_KEY);
}

export function csrfToken(): string | null {
  return readCookie(CSRF_COOKIE) ?? readStoredCsrf();
}

export interface User {
  id: string;
  email: string;
  display_name: string;
  created_at?: string;
  email_verified_at?: string | null;
  preferences?: Record<string, unknown>;
  /** Whether the account has a password besides its passkeys; when absent the app assumes it has one. */
  has_password?: boolean;
}
export interface AuthResponse {
  token: string;
  csrf: string;
  user: User;
}
/** Privacy-preserving acceptance of an email-change request. */
export interface EmailChangeRequestResponse {
  /** Same result regardless of whether the requested address is available. */
  status: "confirmation_if_available";
}
/** Server confirmation that an address changed and its direct authorities were held. */
export interface EmailChangeConfirmationResponse {
  /** The verified account address was replaced. */
  email_changed: true;
  /** A lifetime product grant cannot move without separate approval. */
  grant_suspended: true;
  /** An operator role cannot move without separate approval. */
  operator_suspended: true;
}
/** One registered passkey, as the account portal lists it. */
export interface PasskeySummary {
  credential_id: string;
  label: string;
  device_type: string;
  backed_up: boolean;
  transports: string[];
  created_at: string;
  last_used_at: string | null;
  /** Authenticator model identifier (AAGUID) the passkey reported at enrolment, when known. */
  aaguid?: string;
  /** Whether the server verified the authenticator's attestation against its metadata. */
  attestation_verified?: boolean;
}
/** Fresh possession proof accepted before adding a new passkey. */
export type PasskeyRegistrationProof =
  | string
  | {
      /** The account password, for an account that has one. */
      password?: string;
      /** One-shot token of the re-authentication ceremony the server issued. */
      reauth_ceremony_token?: string;
      /** The existing passkey's assertion that answers that ceremony. */
      reauth_credential?: CredentialJson;
    };

/** A server-issued ceremony: its one-shot token and the browser's options. */
export interface PasskeyCeremony<TOptions> {
  ceremony_token: string;
  options: TOptions;
}

export interface RegistrationResponse {
  verification_required: true;
  user: User;
}
export interface PasswordResetRequestResponse {
  status: "reset_if_needed";
}
export interface PasswordResetConfirmResponse {
  password_reset: true;
}
export type OptionalMailPurpose = "digest" | "research" | "marketing";
export interface OptionalMailConsents {
  digest: boolean;
  research: boolean;
  marketing: boolean;
}
export interface MailPreferences {
  user_id: string;
  security_enabled: boolean;
  account_enabled: boolean;
  billing_enabled: boolean;
  product_notice_enabled: boolean;
  digest_enabled: boolean;
  research_enabled: boolean;
  marketing_enabled: boolean;
  preferred_locale: string;
  updated_at: string | null;
  consents: OptionalMailConsents;
}
export interface MailPreferencesPatch {
  digest_enabled?: boolean;
  research_enabled?: boolean;
  marketing_enabled?: boolean;
  preferred_locale?: string;
}
export type PrivacyRegion = "unknown" | "ch" | "eea" | "uk" | "us-ca" | "other";
export type PrivacyDecisionSource = "user.explicit_choice" | "browser.gpc";
export interface PrivacyPurpose {
  id: string;
  label: string;
  grant_mode: string;
  allowed_actions: string[];
  withdrawal_effect: string;
  retention_profile: string;
  optional: boolean;
  recipients: string[];
  /** Version of this purpose's own notice. A decision is current only under this version. */
  notice_version: string;
}
export interface PrivacyRetentionProfile {
  id: string;
  trigger: string;
  action: string;
  period: string;
  approved: boolean;
}
export interface PrivacyRegistry {
  schema_version: string;
  purpose_registry_version: string;
  retention_registry_version: string;
  manifest_version: string;
  purposes: PrivacyPurpose[];
  retention_profiles: PrivacyRetentionProfile[];
}
export interface PrivacyDecision {
  purpose_id: string;
  notice_version: string;
  granted: boolean;
  decision_code: string;
  policy_region: PrivacyRegion;
  decision_source: string;
  expires_at: string | null;
  state: "missing" | "granted" | "withdrawn" | "expired";
  /** Notice version the purpose carries now; differs from notice_version after a revision. */
  current_notice_version: string;
  created_at: string;
}
export interface PrivacyConsentInput {
  purpose: string;
  granted: boolean;
  notice_version: string;
  policy_region: PrivacyRegion;
  source?: PrivacyDecisionSource;
  duration_days?: number;
}
/** Storage state for a personal field, kept distinct from its optional value. */
export type PersonalValueState = "value" | "unknown" | "prefer_not_to_say" | "cleared";
/** One owner-visible body or sensory field with provenance and minimisation rules. */
export interface SovereigntyProfileField {
  field_id: string;
  path: string;
  state: PersonalValueState;
  value: unknown | null;
  provenance: string;
  measurement_method: string | null;
  confidence: string;
  effective_at: string;
  expires_at: string | null;
  correction_of_revision: number | null;
  category: string;
  explanation: string;
  minimisation: string;
  allowed_values: unknown[];
  max_freshness_hours: number;
}
/** Immutable body or sensory profile revision in the retained digest chain. */
export interface SovereigntyProfileRevision {
  profile_id: string;
  revision: number;
  schema_version: string;
  notice_version: string;
  purpose_id: string;
  fields: SovereigntyProfileField[];
  created_at: string;
  previous_digest: string | null;
  digest: string;
}
/** One transient context field with source, freshness, quality, and uncertainty. */
export interface SovereigntyContextField {
  field_id: string;
  path: string;
  purpose_id: string;
  state: PersonalValueState | "unavailable";
  value: unknown | null;
  source: string;
  quality: string;
  observed_at: string;
  expires_at: string;
  uncertainty: number | null;
  method: string | null;
  frame_id: string | null;
  explanation: string;
  required_for_readiness: boolean;
}
/** Immutable transient-context event in the retained digest chain. */
export interface SovereigntyContextEvent {
  context_id: string;
  event_id: string;
  revision: number;
  schema_version: string;
  notice_version: string;
  fields: SovereigntyContextField[];
  created_at: string;
  expires_at: string;
  previous_digest: string | null;
  digest: string;
}
/** Value-free evidence that selected fields were redacted from retained records. */
export interface FieldDeletionTombstone {
  tombstone_id: string;
  domain: "body_profile" | "context_profile";
  field_ids: string[];
  redacted_records: number;
  previous_revision: number;
  resulting_revision: number;
  prior_digest: string;
  resulting_digest: string;
  created_at: string;
}
/** Owner-visible projection of personal stores, lineage, consent, and deletion limits. */
export interface SovereigntySnapshot {
  schema_version: string;
  body_and_sensory_profile: {
    profile_id: string;
    current_revision: number;
    revisions: SovereigntyProfileRevision[];
  } | null;
  context_profile: {
    context_id: string;
    current_revision: number;
    events: SovereigntyContextEvent[];
    snapshot: {
      context_id: string;
      revision: number;
      as_of: string;
      fields: SovereigntyContextField[];
      missing_field_ids: string[];
      expired_field_ids: string[];
    };
  } | null;
  field_deletion_tombstones: FieldDeletionTombstone[];
  consent_decisions: PrivacyDecision[];
  derived_data_lineage: Array<{
    consumer: string;
    sources: Array<{ domain: string; revision: number | null }>;
    persistence: string;
    reset_consequence: string;
    external_copy_boundary: string;
  }>;
  deletion_boundaries: Array<{ surface: string; effect: string }>;
}
/** Optimistic-concurrency input for appending a corrected profile revision. */
export interface ProfileRevisionInput {
  idempotency_key: string;
  expected_revision: number;
  schema_version: string;
  notice_version: string;
  purpose_id: string;
  fields: Array<{
    field_id: string;
    state: PersonalValueState;
    value?: unknown;
    provenance: string;
    measurement_method?: string | null;
    confidence: string;
    effective_at: string;
    expires_at?: string | null;
    correction_of_revision?: number | null;
  }>;
}
/** Owner-scoped request to redact selected profile or context fields. */
export interface FieldDeletionInput {
  domain: "body_profile" | "context_profile";
  idempotency_key: string;
  expected_revision: number;
  field_ids: string[];
}
/** Field-redaction result and the resulting compiler-reset obligation. */
export interface FieldDeletionResponse {
  deletion: {
    tombstone_id: string;
    deleted_field_ids: string[];
    redacted_revisions?: number;
    redacted_events?: number;
    previous_revision: number;
    revision: number;
    prior_digest: string;
    digest: string;
    created_at: string;
  };
  compiler_reset: {
    required: true;
    reason: string;
    consequence: string;
    external_copy_boundary: string;
  };
}
/** Value-free status for one component of a privacy-rights operation. */
export interface RightsComponentReceipt {
  component_id: string;
  component_status: "completed" | "retained" | "delayed" | "failed" | "not_applicable";
  action_code: string;
  record_count: number;
  next_review_at?: string | null;
  exception_code?: string | null;
}
/** Durable privacy-rights job result, component receipt, and bounded artefacts. */
export interface RightsOperationResponse {
  job: { job_id: string; operation: string; status: string };
  receipt: {
    status: string;
    receipt_digest: string;
    components: RightsComponentReceipt[];
  };
  artifacts: Record<string, unknown>;
}
export interface MailUnsubscribeResponse {
  unsubscribed: true;
  purpose: OptionalMailPurpose;
  preferences: MailPreferences;
}
export interface PublicMailUnsubscribeResponse {
  unsubscribed: true;
  purpose: OptionalMailPurpose;
}
/** Login returns this instead of a session when the account has TOTP enabled. */
export interface MFARequired {
  mfa_required: true;
}
/** Narrow a login response to the second-factor challenge. */
export function isMfaRequired(r: AuthResponse | MFARequired): r is MFARequired {
  return (r as MFARequired).mfa_required === true;
}
/** TOTP enrollment material (the client renders the QR from the URI). */
export interface MFAEnroll {
  secret: string;
  provisioning_uri: string;
  /** Identifier used to confirm this enrolment challenge. */
  enrollment_id?: string;
}
/** Result of enabling TOTP — the one-time recovery codes, shown once. */
export interface MFAEnableResult {
  enabled: boolean;
  recovery_codes: string[];
  /** Whether the server recovered a previously completed enrolment. */
  recovered?: boolean;
  /** Whether the security notice was queued for delivery. */
  notification_queued?: boolean;
  /** Delivery state reported for the security notice. */
  security_notice_status?: "sent" | "queued";
}
/** Per-phase synthesis parameters as defined by the backend protocol catalogue. */
export interface PhaseFrequencies {
  carrier_hz: number;
  beat_hz: number;
  modulation_depth: number;
  pan_frequency: number;
  volume: number;
}

/** One phase of a multi-phase entrainment protocol. */
export interface ProtocolPhase {
  name: string;
  phase_type: string;
  duration_minutes: number;
  description: string;
  frequencies: PhaseFrequencies;
  transition_time_seconds: number;
}

/**
 * A full protocol template from `/api/v1/protocols/templates` — the real
 * catalogue whose phases drive audio synthesis (replaces the old per-category
 * frequency guess).
 */
export interface Protocol {
  id: string;
  template_sha256?: string;
  name: string;
  category: string;
  difficulty: string;
  total_duration_minutes: number;
  phases: ProtocolPhase[];
  popularity_score: number;
}

/** Render quality the backend honours (sample rate in Hz, bit depth in bits). */
export interface AudioQuality {
  sample_rate: number;
  bit_depth: number;
}

/** A signed, short-lived URL the <audio> element can stream + seek directly. */
export interface StreamToken {
  token: string;
  url: string;
  expires_in: number;
  content_type: string;
}

/** Package-free compiler option registered under the authenticated owner. */
export interface ConstraintCandidateSummary {
  candidate_id: string;
  display_name: string;
  programme_id: string;
  programme_version: string;
  qualification_id: string;
  package_id: string;
  package_version: string;
  package_sha256: string;
  device_id: string;
  modality_ids: string[];
  playback_template_id: string | null;
  playback_template_sha256: string | null;
  created_at: string;
}

/** Runtime availability states emitted by capability discovery. */
export type CapabilityState =
  | "present"
  | "degraded"
  | "permission_lost"
  | "firmware_drift"
  | "disconnected"
  | "unavailable";

/** Runtime device facts used by the cockpit preflight. */
export interface CapabilityDescriptor {
  descriptor_id: string;
  revision: number;
  observed_at_ns: number;
  identity: {
    runtime_device_id: string;
    manufacturer: string | null;
    model_name: string | null;
    firmware_version: string | null;
    /** Catalogue adapter type the discovery layer matched, if any. */
    catalogue_type?: string | null;
    unknown_device: boolean;
  };
  state: CapabilityState;
  authority: string;
  permissions: Array<{
    permission_id: string;
    state: "granted" | "denied" | "prompt_required" | "unavailable";
    scope: string;
    observed_at_ns: number;
  }>;
  channels: Array<{
    channel_id: string;
    role: "sensor" | "actuator";
    modality_id: string;
    site_ids: string[];
    qualification_state: string;
    calibration: {
      state: "current" | "expired" | "missing" | "not_applicable" | "unknown";
      calibration_id: string | null;
      expires_at_ns: number | null;
    };
    telemetry: Array<{
      telemetry_id: string;
      quantity: string;
      available: boolean;
      authority: string;
    }>;
    degraded_mode_ids: string[];
  }>;
  degraded_modes: Array<{
    mode_id: string;
    reason: string;
    disabled_channel_ids: string[];
  }>;
}

/** One instrument-measured browser-drive point for an exact display setup. */
export interface VisualTransferPoint {
  drive: number;
  luminance_cd_m2: number;
  cie_x: number;
  cie_y: number;
}

/** Immutable optical-metrology revision accepted only for a qualified display. */
export interface VisualCalibrationProfile {
  schema: "fluctara.visual-calibration-profile.v1";
  revision: number;
  profile_sha256: string;
  input: {
    idempotency_key: string;
    profile_id: string;
    expected_revision: number;
    display_id: string;
    display_fingerprint: string;
    capability_revision: number;
    qualification_id: string;
    qualification_version: number;
    calibration_id: string;
    instrument_id: string;
    instrument_calibration_ref: string;
    measured_at: string;
    expires_at: string;
    transfer: VisualTransferPoint[];
    geometry: {
      viewing_distance_m: number;
      horizontal_field_deg: number;
      vertical_field_deg: number;
      ambient_illuminance_lx: number;
    };
    refresh: {
      minimum_hz: number;
      maximum_hz: number;
      variable_refresh: boolean;
    };
    uncertainty: {
      luminance_percent: number;
      chromaticity_xy: number;
      timing_ms: number;
      coverage_factor: number;
    };
  };
}

/** Privacy-minimised runtime facts for one current consumer-audio route. */
export interface ConsumerOutputObservation {
  observation_id: string;
  route_fingerprint: string;
  build_id: string;
  observed_at_ms: number;
  route_state: "active" | "disconnected" | "unknown";
  permission: "granted" | "denied" | "prompt_required" | "unavailable";
  route_kind: "headphones" | "speakers" | "bluetooth" | "dac" | "browser" | "other" | "unknown";
  route_kind_authority: "measured" | "platform_reported" | "user_reported" | "unavailable";
  sample_rate_hz: number | null;
  max_channel_count: number | null;
  output_latency_s: number | null;
  platform_family: string | null;
  browser_family: string | null;
}

/** Server-validated render limits for one exact consumer-output observation. */
export interface ConsumerOutputProfile {
  schema_version: "fluctara.consumer-output-profile.v1";
  profile_id: string;
  revision: number;
  observation: ConsumerOutputObservation;
  adaptation_state: "adapted" | "conservative" | "blocked";
  playback_allowed: boolean;
  binaural_eligible: boolean;
  render_sample_rate_hz: number | null;
  render_bit_depth: 16 | 24 | null;
  render_channel_count: 1 | 2 | null;
  reason_codes: string[];
  retest_after_ms: number;
  physical_output_unverified: true;
  user_amplification_uncontrolled: true;
}

/** Voluntary tester report linked to an exact build and output-profile revision. */
export interface ConsumerOutputFeedbackInput {
  schema_version: "fluctara.consumer-output-feedback.v1";
  idempotency_key: string;
  profile_id: string;
  profile_revision: number;
  build_id: string;
  tested_at_ms: number;
  outcome: "compatible" | "degraded" | "incompatible" | "adverse" | "unknown";
  stage: "discovery" | "render" | "playback" | "route_change";
  voluntary_consent: true;
  summary: string | null;
}

/** Owner-visible report with retained user corrections. */
export interface ConsumerOutputFeedback {
  feedback_id: string;
  current_revision: number;
  revisions: Array<{
    revision: number;
    corrected_at_ms: number;
    feedback: ConsumerOutputFeedbackInput;
  }>;
}

/** Latest evidence-backed qualification for one exact setup tuple. */
export interface QualificationClaim {
  qualification_id: string;
  version: number;
  status:
    | "draft"
    | "under_review"
    | "qualified"
    | "limited"
    | "suspended"
    | "rejected"
    | "revoked"
    | "expired";
  limitations: string[];
  expires_at: string | null;
  target: {
    device_id: string;
    site_ids: string[];
    protocol_id: string;
    protocol_version: string;
    measure_ids: string[];
    actuator_ids: string[];
  };
}

/** Transparent live context decision without an opaque health score. */
export interface ReadinessInputs {
  context_id: string;
  revision: number;
  state: "blocked" | "insufficient" | "caution" | "available";
  reasons: string[];
  fields: SovereigntyContextField[];
  missing_field_ids: string[];
  expired_field_ids: string[];
  user_stop_active: boolean;
  contraindication_refs: string[];
  score: null;
}

/** Identity-only compiler request; protocol package bodies stay server-side. */
export interface RegisteredConstraintCompileInput {
  programme_id: string;
  programme_version: string;
  expected_profile_revision: number;
  context_revision: number;
  device_id: string;
  compile_at: string;
  user_stop_active: boolean;
  contraindication_refs: string[];
  candidate_ids: string[];
}

/** Deterministic compiled route and IR digest returned by personalization. */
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

/** Versioned result of selecting a candidate against a personal constraint profile. */
export interface PersonalConstraintResult {
  schema: "fluctara.personal-constraint-result.v1";
  selected_candidate_id: string;
  programme_id: string;
  programme_version: string;
  profile_revision: number;
  context_revision: number;
  capability_id: string;
  capability_revision: number;
  qualification_id: string;
  qualification_version: number;
  compile_at: string;
  constraint_sha256: string;
  modalities: string[];
  routes: Array<{
    channel_id: string;
    modality_id: string;
    site_id: string;
    actuator_id: string | null;
    physical_channel_ids: string[];
  }>;
  /** Per-adaptation scalar bounds admitted by the Personal Constraint Compiler. */
  scalar_envelopes?: PersonalConstraintScalarEnvelope[];
  duration_ns: number;
  substitutions: string[];
  calibration_requirements: string[];
  warnings: string[];
  explanation: Array<{ code: string; source: string; detail: string }>;
  compilation: {
    package_sha256: string;
    inputs_sha256: string;
    ir_sha256: string;
    ir: {
      ir_id: string;
      timing: { duration_ns: number };
      channels: Array<{
        channel_id: string;
        modality_id: string;
        emitted_energy_modality_id: string | null;
        site: { site_id: string };
        delivery_mode: "live_output" | "non_actuating_artifact";
        qualification_state:
          | "qualified_output"
          | "constrained_output"
          | "unqualified_output"
          | "passive_read_only";
        route: {
          device_profile_id: string;
          setup_profile_id: string;
          actuator_id: string;
          physical_channel_ids: string[];
          calibration_ref: string;
        } | null;
        command_ttl_ns: number | null;
        stop_group_id: string;
        safety_policy_ref_ids: string[];
        limits: Array<{
          limit_id: string;
          quantity_id: string;
          unit_ucum: string;
          minimum: number | null;
          maximum: number | null;
          certainty: string;
          policy_ref_id: string;
          source_refs: string[];
        }>;
        segments: Array<{
          segment_id: string;
          offset_ns: number;
          duration_ns: number;
          quantity_id: string;
          target: { value: number; unit_ucum: string };
        }>;
      }>;
    };
  };
}

/** Browser wall-clock observation shaped for the delivery evidence contract. */
export interface DeliveryTimePoint {
  schema: "fluctara.scientific-time.v1";
  role: "utc_wall";
  origin: "wall_clock_observed";
  domain_id: "browser.wall-clock.ms";
  epoch_id: "unix";
  ticks: number;
  sequence: null;
  uncertainty_ns: number;
}

/** One compiler or local-executor checkpoint appended to a delivery receipt. */
export interface DeliveryEventInput {
  event_id: string;
  idempotency_key: string;
  channel_id: string;
  device_ref: string | null;
  checkpoint: "compiled" | "delivered" | "stopped";
  availability: "declared" | "observed";
  observation_layer: "compiler" | "executor";
  observed_at: DeliveryTimePoint;
  clock_alignment: {
    state: "unaligned";
    correction_ref: null;
    residual_uncertainty_ns: number;
  };
  reason_code: string | null;
  delivery_fraction: number | null;
  metadata: Record<string, boolean | number | string>;
}

/** Owner-scoped delivery receipt with server-side reconciliation state. */
export interface DeliveryReceipt {
  receipt_id: string;
  ir_id: string;
  ir_digest: string;
  expected_channel_ids: string[];
  event_count: number;
  /** Stored events; `received_at` is the server's acceptance time, null on events stored before it existed. */
  events: Array<DeliveryEventInput & { sequence: number; received_at: string | null }>;
  reconciliation: {
    status: "complete" | "partial";
    channels: Array<{
      channel_id: string;
      latest_observed_checkpoint: string | null;
      latest_declared_checkpoint: string | null;
      delivered_observed: boolean;
      stopped_observed: boolean;
      unavailable_checkpoints: string[];
      complete: boolean;
    }>;
  };
}

/** User-authored observation retained as an append-only session-history revision. */
export interface SessionHistoryAnnotation {
  annotation_id: string;
  kind: "outcome" | "adverse" | "note";
  summary: string;
  observed_at: string;
  outcome_value: number | null;
  outcome_unit: string | null;
  severity: "mild" | "moderate" | "severe" | null;
  correction_of: string | null;
  corrected_by: string | null;
  created_at: string;
}

/** Privacy-minimised original compiled-session record and current replay decision. */
export interface SessionHistoryEntry {
  history_id: string;
  revision: number;
  data_label: "original";
  programme_id: string;
  programme_version: string;
  profile_revision: number;
  context_revision: number;
  candidate_id: string;
  device_id: string;
  capability_revision: number;
  qualification_id: string;
  qualification_version: number;
  receipt_id: string;
  receipt_status: "complete" | "partial";
  constraint_sha256: string;
  ir_sha256: string;
  compile_at: string;
  created_at: string;
  updated_at: string;
  annotations: SessionHistoryAnnotation[];
  annotation_history: SessionHistoryAnnotation[];
  replay: { eligible: boolean; reasons: string[] };
  association_boundary: "retrospective_association_not_efficacy_proof";
}

/** Opaque-cursor page; absence of a cursor means no older retained rows. */
export interface SessionHistoryPage {
  items: SessionHistoryEntry[];
  next_cursor: string | null;
}

/** Value-free comparison between two owned original records. */
export interface SessionHistoryComparison {
  left_history_id: string;
  right_history_id: string;
  differences: Array<{ field: string; left: string | number; right: string | number }>;
  shared_annotations: number;
  conclusion: "comparison_only_no_causal_inference";
}

/** Reconstructed compiler output; the endpoint never starts physical delivery. */
export interface SessionHistoryReplay {
  source_history_id: string;
  data_label: "reconstructed";
  result: PersonalConstraintResult;
  exact_match: true;
  execution_started: false;
}

/** Validated annotation input for direct or offline-synchronised mutation. */
export interface SessionHistoryAnnotationInput {
  idempotency_key: string;
  kind: "outcome" | "adverse" | "note";
  summary: string;
  observed_at: string;
  outcome_value?: number;
  outcome_unit?: string;
  severity?: "mild" | "moderate" | "severe";
  correction_of?: string;
}

/** Ordered offline mutation and its durable server acknowledgement. */
export interface SessionHistorySyncResult {
  acknowledgements: Array<{
    operation_id: string;
    status: "applied" | "replayed" | "conflict" | "not_found";
    history_id: string;
    revision: number | null;
    detail: string;
  }>;
  page: SessionHistoryPage;
}

/** Owner export with active records and value-free deletion tombstones. */
export interface SessionHistoryExport {
  schema_id: "fluctara.session-history-export.v1";
  exported_at: string;
  entries: SessionHistoryEntry[];
  tombstones: Array<{ history_id: string; revision: number; deleted_at: string }>;
  limitations: string[];
}

/** Privacy-bounded state of one exact evidence object. */
export type EvidenceObjectState = "present" | "missing" | "withdrawn";

/** Latest owner-scoped evidence graph revision returned by the backend. */
export interface EvidenceGraphEnvelope {
  graph: {
    schema: "fluctara.evidence-graph.v1";
    graph_id: string;
    revision: number;
    subject_ref: string;
    purpose_id: string;
    recorded_at: string;
    previous_revision_digest: string | null;
    correction_reason: string | null;
    causal_conclusion: "not_inferred";
    objects: Array<{
      object_id: string;
      kind: string;
      version: string;
      state: EvidenceObjectState;
      digest: string | null;
      recorded_at: string;
      metadata: Record<string, boolean | number | string>;
    }>;
    relations: Array<{
      relation_id: string;
      source_object_id: string;
      target_object_id: string;
      relation_type: string;
    }>;
  };
  revision_digest: string;
  summary: {
    graph_id: string;
    revision: number;
    causal_conclusion: "not_inferred";
    missing_object_ids: string[];
    withdrawn_object_ids: string[];
    contradictory_claim_ids: string[];
  };
}

/** A saved single-tone sound preset as returned by the backend. */
export interface Preset {
  preset_id: string;
  name: string;
  description: string;
  category: string;
  beat_frequency: number;
  carrier_frequency: number;
  duration_min: number;
  modulation_depth: number;
  tags: string[];
  created_by: string;
}

/** The fields needed to save a new sound preset. */
export interface CreatePresetBody {
  name: string;
  beat_frequency: number;
  carrier_frequency: number;
  duration_min: number;
  category?: string;
  description?: string;
  modulation_depth?: number;
  tags?: string[];
}

/** What the first-run onboarding flow submits (the acting user comes from the token). */
export interface OnboardingSubmit {
  goals: string[];
  experience: string;
  contraindications: string[];
  uses_headphones: boolean;
  accepts_terms: boolean;
  age?: number | null;
}

/** The personalised result the backend returns from onboarding. */
export interface OnboardingResult {
  completed: boolean;
  recommended_preset: string;
  warnings: string[];
  profile: {
    user_id: string;
    goals: string[];
    experience: string;
    contraindications: string[];
    uses_headphones: boolean;
    accepts_terms: boolean;
    age: number | null;
  };
}

/** What exists for one way a device's data could reach FLUCTARA. */
export interface DevicePathEntry {
  /** Route the data would take, such as a local serial link or a provider cloud. */
  transport: string;
  /** What is implemented for this route; none is hardware-qualified. */
  status: "simulated_unqualified" | "adapter_implemented_unqualified" | "operator_access_required" | "not_integrated";
  /** What this route still needs before data can flow. */
  requirement: string;
}

/** A biosignal device the backend can talk to (real hardware or a synthetic source). */
export interface DeviceCatalogEntry {
  device_type: string;
  category: string;
  display_name: string;
  sample_rate: number;
  eeg_channels: number[];
  /** Strongest path status; no catalogue device is hardware-qualified. */
  integration?: DevicePathEntry["status"];
  /** Whether the API server has an adapter that can reach the device. */
  server_connectable?: boolean;
  /** Every route the catalogue knows for the device, with its status and requirement. */
  paths?: DevicePathEntry[];
}

/** A live connection as reported by the device manager. */
export interface DeviceConnection {
  device_type: string;
  category: string;
  display_name: string;
  samples_received: number;
  last_sample_time: number | null;
  connected_at: number;
}

/** The most recent sample frame from the active device. */
export interface DeviceData {
  timestamp: number | null;
  eeg_channels: number[] | null;
  hr_rr_ms?: number[] | null;
  sample_rate?: number;
  device_id?: string;
}

/** A modality assignment for a shared physical data row in a BrainFlow preset. */
export interface BrainFlowExgChannel {
  /** BrainFlow data preset: default, auxiliary, or ancillary. */
  preset: 0 | 1 | 2;
  /** Physical data row in the selected preset, before channel filtering. */
  row: number;
  /** Signal type advertised for this shared electrode row by the board descriptor. */
  modality: "eeg" | "emg" | "ecg" | "eog";
}

/** Parameters for opening a device connection (synthetic sources accept a frequency/BPM). */
export interface ConnectDeviceBody {
  device_type: string;
  serial_port?: string | null;
  mac_address?: string | null;
  eeg_frequency_hz?: number | null;
  hr_bpm?: number | null;
  /** Discovered capability descriptor; required for every physical device. */
  discovery_device_id?: string | null;
  /** Explicit consent to connect a device that has no hardware qualification record. */
  allow_unqualified_device?: boolean;
  /** Optional assignments that apply only to this consented BrainFlow connection. */
  brainflow_exg_montage?: BrainFlowExgChannel[];
}

/** A membership tier with its price points and per-tier limits. */
export interface MembershipTier {
  tier: string;
  level: number;
  monthly: number;
  yearly: number;
  /** ISO 4217 currency for both major-unit prices; absent on older servers. */
  currency?: string;
  limits: {
    /** Null means no commercial cap; missing data is not unlimited. */
    sessions_per_week: number | null;
    max_duration_min: number;
    device_integrations: number | null;
    /** Visible history window, not a data-retention or deletion policy. */
    history_days: number | null;
    expert_mode: boolean;
  };
}

/** The caller's current subscription. */
export interface Subscription {
  tier: string;
  status: string;
  interval?: string;
  current_period_end?: string | null;
  subscription_id?: string;
  source?: string;
  metadata?: Record<string, unknown>;
}

/** A checkout session opened for an upgrade (demo mode returns a local success URL). */
export interface CheckoutSession {
  session_id: string;
  url: string;
  amount_cents: number;
  currency?: string;
  tier: string;
  interval: string;
}

/** A past invoice. */
export interface Invoice {
  invoice_id: string;
  amount_cents: number;
  currency: string;
  status: string;
  period_end: string;
}

/** The caller's gamification standing. */
export interface GamificationProgress {
  user_id: string;
  xp: number;
  level: number;
  coins: number;
  /** Run of active local calendar days ending today or yesterday (rest-day bridged). */
  streak_days: number;
  streak_best: number;
  /** Sessions whose server-measured time reached the completion minimum. */
  sessions_completed: number;
  /** Whole minutes of server-measured session time. */
  listening_minutes: number;
  achievements: string[];
  skill_nodes_unlocked: string[];
}

/** Local IANA time zone and non-punitive weekly rest-day standing for streaks. */
export interface StreakPreferences {
  /** Effective IANA time zone for streak and reward boundaries. */
  time_zone: string;
  /** Preference source used to resolve the effective time zone. */
  time_zone_source: "rewards" | "account" | "schedule" | "default";
  /** IANA time zone stored on the account when available. */
  account_time_zone?: string | null;
  /** Current calendar day in the effective time zone. */
  current_local_day: string;
  /** Recorded rest-day dates in the effective time zone. */
  rest_days: string[];
  /** Weekly rest-day allowance already used. */
  rest_days_used_this_week: number;
  /** Maximum rest days admitted per week. */
  rest_days_per_week_limit: number;
  /** Length of the current protected streak. */
  streak_days: number;
  /** Longest recorded streak. */
  streak_best: number;
}

/** Result of recording a non-punitive rest/grace day without adding XP or active days. */
export interface RestDayOutcome {
  /** Local calendar day recorded by the request. */
  rest_day: string;
  /** Streak state after applying the rest day. */
  streak: StreakPreferences;
  /** Current rewards progress returned with the update. */
  progress: GamificationProgress;
}

/** What one session award added, measured from the server receive times on its receipt. */
export interface SessionAward {
  /** Session seconds no earlier award had covered. */
  new_seconds: number;
  /** XP added, including the rewards of achievements earned by this award. */
  xp: number;
  /** Coins added, including the rewards of achievements earned by this award. */
  coins: number;
  /** Whether this award completed the session for achievement counts. */
  session_counted: boolean;
  /** Identifiers of the achievements this award earned. */
  achievements_earned: string[];
  /** The caller's progress after the award. */
  progress: GamificationProgress;
}

/** One level's cumulative XP requirement and the span to the next (0 at the top level). */
export interface LevelThreshold {
  level: number;
  xp_required: number;
  xp_to_next: number;
}

/**
 * A leaderboard row. Only accounts that opted in appear, under the display name
 * they chose; no row carries an account identifier.
 */
export interface LeaderboardEntry {
  /** Position by XP; equal XP shares a rank. */
  rank: number;
  /** The name the account chose when it joined. */
  display_name: string;
  /** XP the server holds for the account. */
  xp: number;
  /** Level derived from that XP. */
  level: number;
  /** Whether the row is the caller's own. */
  is_you: boolean;
}

/** One page of the opt-in leaderboard with the caller's own row, if it takes part. */
export interface LeaderboardPage {
  /** Rows of the requested page, best first. */
  leaderboard: LeaderboardEntry[];
  /** Number of accounts on the leaderboard. */
  total: number;
  /** The caller's row wherever it ranks, or `null` when the caller has not joined. */
  you: LeaderboardEntry | null;
}

/** Whether the caller appears on leaderboards, and under which name. */
export interface LeaderboardParticipation {
  /** Whether the caller has joined. */
  participating: boolean;
  /** The published name, or `null` when not joined. */
  display_name: string | null;
  /** When the caller first joined (ISO-8601), or `null` when not joined. */
  joined_at: string | null;
}

/** A guided exercise drawn from a therapeutic approach (CBT, DBT, ACT and others). */
export interface TherapyExercise {
  id: string;
  name: string;
  description: string;
  framework: string;
  category: string;
  steps: string[];
  duration_minutes: number;
}

/** A standardised self-report questionnaire (e.g. PHQ-9, GAD-7). */
export interface AssessmentMeasure {
  id: string;
  name: string;
  full_name: string;
  /** What the questionnaire measures, e.g. "depression". */
  construct: string;
  min: number;
  max: number;
  /** Whether a higher total means more severe or better. */
  direction: "more_severe" | "better";
  /** Whether Fluctara may present and score it. */
  available: boolean;
  /** Why it is not offered (a licence or permission Fluctara does not hold), or `null`. */
  unavailable_reason: string | null;
}

/** A crisis helpline or emergency number, checked at its source. */
export interface CrisisContact {
  /** ISO 3166-1 alpha-2 region, or `EU` for the European emergency number. */
  region: string;
  /** Service name. */
  name: string;
  /** Number or other way to reach the service. */
  contact: string;
  /** Availability as the service states it. */
  hours: string;
  /** Price as the service states it. */
  cost: string;
  /** Page the details were checked at. */
  source: string;
}

/** The international directory of helplines. */
export interface HelplineDirectory {
  /** Directory name. */
  name: string;
  /** Directory address. */
  url: string;
  /** What the directory offers. */
  description: string;
  /** Page that recommends the directory. */
  source: string;
}

/** Crisis helplines, emergency numbers and the international helpline directory. */
export interface CrisisSupport {
  /** The region the contacts were selected for, or `null` for every listed region. */
  region: string | null;
  /** Helplines to talk to someone. */
  helplines: CrisisContact[];
  /** Emergency numbers. */
  emergency: CrisisContact[];
  /** Directory of helplines in other countries. */
  directory: HelplineDirectory;
  /** Date the contacts were last checked. */
  verified_on: string;
  /** What to do in immediate danger. */
  note: string;
}

/** A paced-breathing pattern with its four phase durations (seconds). */
export interface BreathPattern {
  id: string;
  name: string;
  description: string;
  inhale: number;
  hold_in: number;
  /** A second inhale that tops the lungs up before the exhale (cyclic sighing). */
  inhale2?: number;
  exhale: number;
  hold_out: number;
  frequency_hz: number;
  breaths_per_min: number;
  benefits: string[];
  recommended_for: string[];
  /** The published source of the pattern's timing. */
  citation?: string;
  /** `specified` when the source gives the seconds; `self_paced` when the seconds are the app's default pace. */
  timing_source?: "specified" | "self_paced";
}

/** A protocol-generator goal with its stage count. */
export interface ProtocolGoal {
  goal: string;
  stages: number;
}

/** One stage of a generated protocol blueprint. */
export interface BlueprintStage {
  stage: string;
  duration_seconds: number;
  target_hz: number;
  intensity: number;
  carrier_hz: number;
  modulation: string;
}

/** A generated multi-stage protocol blueprint. */
export interface Blueprint {
  blueprint_id: string;
  goal: string;
  status: string;
  stages: BlueprintStage[];
}

/** A supported interface language. */
export interface Language {
  code: string;
  name: string;
  native: string;
  dir: string;
}

/** The caller's saved accessibility profile (flat AccessibilityProfile fields). */
export interface PreferenceProfile {
  language?: string;
  high_contrast?: boolean;
  reduced_motion?: boolean;
  dyslexia_friendly?: boolean;
  screen_reader?: boolean;
  font_scale?: number;
  /** Account preference for the active presentation lens. */
  presentation_lens?: "contemplative" | "instrumentation";
}

/** One kind of thing the tracker records, with what a caller needs to send one. */
export interface ObservationType {
  /** Stable identifier accepted by observation routes. */
  type: string;
  /** Label shown when choosing a measurement. */
  name: string;
  /** Whether entries represent a scalar, interval or occurrence. */
  kind: "measure" | "interval" | "event";
  /** Unit displayed alongside a value; empty where no value applies. */
  unit: string;
  /** Lowest permitted value, or no lower bound. */
  minimum: number | null;
  /** Highest permitted value, or no upper bound. */
  maximum: number | null;
  /** How the trend reader interprets a change in this measurement. */
  direction: "higher_is_better" | "lower_is_better" | "neutral";
}

/** One recorded observation, with where it came from and what permits keeping it. */
export interface Observation {
  /** Identifier used for this entry's read and deletion operations. */
  id: string;
  /** Observation type from the server catalogue. */
  type: string;
  /** Shape of the recorded observation. */
  kind: "measure" | "interval" | "event";
  /** Unit associated with the recorded value. */
  unit: string;
  /** Measured or reported value, if this kind carries one. */
  value: number | null;
  /** Start instant supplied or recorded for the observation. */
  started_at: string;
  /** End instant of an interval, otherwise null. */
  ended_at: string | null;
  /** Instant at which the server retained this entry. */
  recorded_at: string;
  /** Origin class, not a claim that self-reported data was device-measured. */
  provenance: "self_report" | "device" | "connected_app" | "session";
  /** Source label supplied by the retaining service. */
  source: string;
  /** Consent authorising a source import, where applicable. */
  consent_id: string | null;
  /** Basis under which the entry is retained. */
  consent_basis: string;
  /** Account-supplied note or an empty string. */
  note: string;
  /** Present when the entry belongs to another record, such as the mood journal. */
  projected_from?: {
    /** Owning record family. */
    record: string;
    /** Identifier in that record family. */
    entry_id: string;
    /** Navigation path to the owning record. */
    route: string;
  };
}

/** The caller's observations of today, in the time zone they named. */
export interface TrackerDay {
  /** IANA zone used to determine the local-day boundaries. */
  time_zone: string;
  /** Inclusive start instant of the requested local day. */
  day_start: string;
  /** End instant bounding the requested local day. */
  day_end: string;
  /** Number of entries in this response. */
  count: number;
  /** Entries grouped by observation type. */
  by_type: Record<string, Observation[]>;
}

/** How one observation type has moved over the caller's own records. */
export interface ObservationTrend {
  /** Observation type used to produce this trend. */
  type: string;
  /** Unit used for displayed values of that type. */
  unit: string;
  /** Direction in which a change is considered favourable, if any. */
  direction: "higher_is_better" | "lower_is_better" | "neutral";
  /** Server-assigned movement category; not a causal inference. */
  trend: string;
  /** Relative change where the server has sufficient records. */
  change_pct: number | null;
  /** Number of account entries examined for this trend. */
  sample_size: number;
  /** How many of the sampled entries came from a record the tracker does not own. */
  projected_entries?: number;
  /** Server explanation of the trend calculation basis. */
  basis: string;
}

/** Local wall-time preferences for the account's optional weekly audio plan. */
export interface AudioSchedulePreferences {
  /** IANA zone used for the account's weekly plan. */
  time_zone: string;
  /** Preferred local wake time. */
  wake_time: string;
  /** Preferred local sleep time. */
  sleep_time: string;
  /** Local start of the quiet-hours interval. */
  quiet_start: string;
  /** Local end of the quiet-hours interval. */
  quiet_end: string;
  /** Listening goals the account has enabled. */
  goals: ("focus" | "wind_down")[];
  /** Optional morningness-eveningness questionnaire score. */
  meq_score: number | null;
  /** Lead time used when making calendar reminders. */
  reminder_minutes: number;
  /** Rule switches selected by the account holder. */
  rules: Record<"quiet_hours" | "focus" | "wind_down" | "hrv_caution" | "rhr_caution" | "activity_caution", boolean>;
  /** Optional observer latitude in degrees north [-90, 90] for local solar timing. */
  latitude?: number | null;
  /** Optional observer longitude in degrees east [-180, 180] for local solar timing. */
  longitude?: number | null;
}

/** Apparent local solar timing computed via Meeus/NOAA 90.833-degree zenith equations. */
export interface AudioScheduleSolarDay {
  /** Local ISO calendar date. */
  day: string;
  /** IANA time zone. */
  time_zone: string;
  /** Observer latitude in degrees north. */
  latitude_deg: number;
  /** Observer longitude in degrees east. */
  longitude_deg: number;
  /** Daylight regime ("normal", "polar_day", or "polar_night"). */
  regime: "normal" | "polar_day" | "polar_night";
  /** Apparent solar noon ISO timestamp. */
  solar_noon: string;
  /** Apparent sunrise ISO timestamp, or null during polar day/night. */
  sunrise: string | null;
  /** Apparent sunset ISO timestamp, or null during polar day/night. */
  sunset: string | null;
  /** Daylight duration in minutes. */
  daylight_minutes: number;
  /** Solar declination in degrees at solar noon. */
  declination_deg: number;
  /** Equation of time in minutes at solar noon. */
  equation_of_time_minutes: number;
  /** Ephemeris model identifier. */
  model: string;
}

/** One Kleitman 90-minute BRAC focus, recovery, or wind-down block. */
export interface AudioScheduleUltradianBlock {
  /** One-based ultradian cycle index (0 for pre-sleep wind-down). */
  cycle_index: number;
  /** Block phase ("focus", "recovery", or "wind_down"). */
  phase: "focus" | "recovery" | "wind_down";
  /** Local block start ISO timestamp. */
  start: string;
  /** Local block end ISO timestamp. */
  end: string;
  /** Elapsed duration in minutes. */
  duration_minutes: number;
  /** Daylight window classification relative to solar day. */
  solar_window: string;
}

/** One local calendar day combining optional solar timing with 90-minute BRAC blocks. */
export interface AudioScheduleUltradianDay {
  /** Local ISO calendar date. */
  day: string;
  /** Computed solar day when paired coordinates were saved, else null. */
  solar_day: AudioScheduleSolarDay | null;
  /** Ordered local-timezone 90-minute BRAC focus/recovery/wind-down blocks. */
  brac_blocks: AudioScheduleUltradianBlock[];
}

/** One optional listening slot with the rule basis and calendar reminder instant. */
export interface AudioScheduleSlot {
  /** Stable slot identifier in the weekly response. */
  id: string;
  /** Listening goal assigned to this interval. */
  goal: "focus" | "wind_down";
  /** Planned start instant. */
  start: string;
  /** Planned end instant. */
  end: string;
  /** Calendar reminder instant preceding the slot. */
  remind_at: string;
  /** Server explanation for placing this slot. */
  basis: string;
  /** Whether a rule shortened the nominal interval. */
  shortened: boolean;
}

/** Account-scoped weekly plan, including active rule explanations and signal availability. */
export interface AudioScheduleWeek {
  /** First local date of the planned week. */
  week_start: string;
  /** IANA zone used for slot placement. */
  time_zone: string;
  /** Planned listening windows, possibly empty. */
  slots: AudioScheduleSlot[];
  /** Optional 7-day solar daylight & 90-minute Kleitman BRAC ultradian rhythm blocks. */
  ultradian_days?: AudioScheduleUltradianDay[];
  /** Rule decisions with the basis reported by the service. */
  rules: {
    /** Rule identifier. */
    id: string;
    /** Whether the account enabled the rule. */
    enabled: boolean;
    /** Evidence or preference used to evaluate the rule. */
    basis: string;
    /** Whether the rule affected this week's plan. */
    applied: boolean;
  }[];
  /** Available contextual signals; null means no usable reading. */
  signals: {
    /** Whether recent heart-rate variability is declining. */
    hrv_declining: boolean | null;
    /** Whether resting heart rate is rising. */
    rhr_rising: boolean | null;
    /** Whether recent activity exceeds the service's caution threshold. */
    high_activity: boolean | null;
  };
  /** Limitations displayed alongside the proposed plan. */
  disclaimer: string;
  /** How, if at all, a reminder is delivered. */
  reminder_delivery: string;
  /** Route offered for evaluating the plan. */
  evaluation_route: string;
}

/** A consent to import observations from one source. */
export interface HealthDataConsent {
  /** Identifier used for withdrawal. */
  id: string;
  /** Source whose future imports this consent permits. */
  source: string;
  /** Observation classes covered by this consent. */
  scope: string[];
  /** Instant the account granted the consent. */
  granted_at: string;
  /** Withdrawal instant, or null while active. */
  revoked_at: string | null;
  /** Account-visible explanation attached to the consent. */
  note: string;
}

/** A single mood-journal entry. */
export interface MoodEntry {
  id: string;
  score: number;
  energy: number;
  anxiety: number;
  sleep_hours: number;
  timestamp: string;
}

/** A rolling summary of recent mood entries. */
export interface MoodSummary {
  period_days: number;
  entries: number;
  avg_score: number;
  avg_energy: number;
  avg_anxiety: number;
  avg_sleep_hours: number;
}

/** What a new mood entry records. */
export interface MoodEntryBody {
  score: number;
  energy: number;
  anxiety: number;
  sleep_hours: number;
}

/** Estimated planetary Kp measured by NOAA SWPC. */
export interface SpaceWeatherKp {
  /** Estimated Kp, 0–9. */
  value: number;
  /** UTC epoch seconds of the observation. */
  timestamp: number;
  /** NOAA geomagnetic storm level G1–G5, or `null` below Kp 5. */
  storm_level: string | null;
  /** NOAA product and field the value comes from. */
  product: string;
}

/** Solar wind from the spacecraft NOAA marks as operational. */
export interface SpaceWeatherSolarWind {
  /** Proton speed in km/s. */
  speed_km_s: number;
  /** Proton density per cm³. */
  density_cm3: number;
  /** Proton temperature in kelvin. */
  temperature_k: number;
  /** UTC epoch seconds of the observation. */
  timestamp: number;
  /** Spacecraft that measured it. */
  spacecraft: string;
}

/** Measured space weather, or the reason no measurement is available. */
export interface SpaceWeather {
  /** `noaa_swpc` for a measurement, `unavailable` otherwise. */
  data_source: "noaa_swpc" | "unavailable";
  /** The Kp measurement, or `null` without one. */
  kp: SpaceWeatherKp | null;
  /** The solar-wind measurement, or `null` without one. */
  solar_wind: SpaceWeatherSolarWind | null;
  /** `quiet`, `unsettled`, `active` or `storm`, or `null` without a measurement. */
  geomagnetic_activity: string | null;
  /** Why there is no measurement, or `null` when there is one. */
  unavailable_reason: string | null;
  /** Quantities the server does not measure, with the reason. */
  not_measured: Record<string, string>;
  /** What the values are and what they are not evidence of. */
  basis: string;
}

/** The 40 Hz GENUS gamma-entrainment protocol specification. */
export interface GenusProtocol {
  id: string;
  name: string;
  frequency_hz: number;
  duration_min: number;
  modality: string;
  description: string;
  contraindications: string[];
  research_refs: string[];
}

/** Cognitive tasks the GENUS runner scores in the browser. */
export type GenusTask = "n-back" | "stroop" | "trail-making";

/** One scored GENUS task, kept by the server only under ``PUR-COGNITIVE``. */
export interface GenusResult {
  /** Identifier of the kept result. */
  result_id: string;
  /** The task that was scored, in the server's naming. */
  test_type: string;
  /** Score in the task's own units. */
  raw_score: number;
  /** Score on the battery's common scale, to one decimal. */
  normalized_score: number;
  /** The first result of the same test; ``null`` on the first one. */
  baseline_score: number | null;
  /** Change from the baseline in percent; ``null`` without a usable baseline. */
  change_pct: number | null;
  /** The server's plain-language note on the result. */
  interpretation: string;
}

/** Relative band powers (fraction of total) across the five EEG bands. */
export interface EVSBandPowers {
  delta: number;
  theta: number;
  alpha: number;
  beta: number;
  gamma: number;
}

/**
 * One Entrainment Verification Score reading: a composite of target-band power against the
 * baseline, peak alignment, band dominance and score stability. `evs_score` is 0–100 and
 * `is_verified` means a score of at least 50 with confidence of at least 0.6; neither is
 * evidence that the brain tracks the target frequency.
 */
export interface EVSSnapshot {
  target_hz: number;
  target_band: string;
  target_band_power: number;
  baseline_band_power: number;
  relative_increase: number;
  spectral_peak_hz: number;
  peak_alignment: number;
  band_dominance: number;
  temporal_consistency: number;
  evs_score: number;
  confidence: number;
  is_verified: boolean;
  signal_quality: number;
  band_powers_relative: EVSBandPowers;
}

/** The end-of-session EVS roll-up, including the A–F verification grade. */
export interface EVSSessionSummary {
  total_duration_s: number;
  avg_evs_score: number;
  peak_evs_score: number;
  time_verified_pct: number;
  avg_confidence: number;
  total_snapshots: number;
  verified_snapshots: number;
  artifact_count: number;
  verification_grade: string;
}

/** Time- and frequency-domain HRV metrics from the buffered R-R intervals. */
export interface HRVMetrics {
  mean_rr_ms: number;
  mean_hr_bpm: number;
  sdnn_ms: number;
  rmssd_ms: number;
  pnn50: number;
  lf_power: number;
  hf_power: number;
  lf_hf_ratio: number;
  stress_index: number;
  recovery_index: number;
  coherence_score: number;
  state: string;
}

/** Generator settings for one step of the synthetic demonstration lab. */
export interface BioDemoSettings {
  /** Demonstration coherence, 0–1. */ coherence: number;
  /** Step number, from 1. */ step: number;
  /** Dominant rhythm of the synthetic EEG, in Hz. */ brain_hz: number;
  /** Empty the demonstration buffer first. */ restart: boolean;
}

/** The server's analysis of one synthetic step; nothing in it was measured. */
export interface BioDemoStep {
  /** Always `synthetic`. */ source: "synthetic";
  /** The interval the server made, in ms. */ rr_ms: number;
  /** Intervals in the demonstration buffer. */ buffer_len: number;
  /** HRV metrics, or `null` while the buffer is too short. */ hrv: HRVMetrics | null;
  /** Band powers of the step's EEG window. */ band_powers: EEGBandPowers;
  /** Dominant frequency of the window, or `null`. */ peak_hz: number | null;
  /** Whether the window was flagged as an artifact. */ has_artifact: boolean;
}

/** Absolute EEG band powers plus the dominant band label. */
export interface EEGBandPowers {
  delta: number;
  theta: number;
  alpha: number;
  beta: number;
  gamma: number;
  dominant: string;
}

/** A theta–gamma phase-amplitude-coupling measurement. */
export interface PACResult {
  modulation_index: number;
  preferred_phase: number;
  coupling_strength: number;
  theta_power: number;
  gamma_power: number;
  /** Unnormalised mean vector length when the backend supplies it. */
  raw_mvl?: number;
}

/** A named theta–gamma coupling protocol (memory encoding, attention, …). */
export interface ThetaGammaMode {
  theta_hz: number;
  gamma_hz: number;
  strength: number;
  carrier_hz: number;
  duration_min: number;
}

/** Aggregate practice metrics over a time range, from the persisted session store. */
export interface AnalyticsMetrics {
  user_id: string;
  time_range: string;
  total_sessions: number;
  completed_sessions: number;
  total_duration_min: number;
  avg_duration_min: number;
  completion_rate: number;
}

/** The half-over-half direction a metric is moving, with the sample size behind it. */
export interface AnalyticsTrend {
  metric: string;
  direction: "improving" | "declining" | "stable";
  data_points: number;
}

/** A practice goal with its progress toward a target. */
export interface AnalyticsGoal {
  goal_id: string;
  user_id: string;
  goal_type: string;
  target_value: number;
  current_value: number;
  unit: string;
  start_date: string;
  target_date: string;
  achieved: boolean;
}

/** A personalised insight generated from the caller's own session history. */
export interface AnalyticsInsight {
  insight_id: string;
  user_id: string;
  insight_type: string;
  title: string;
  description: string;
  priority: string;
  action_items: string[];
  created_at: string;
  dismissed: boolean;
}

/** One named series within a chart payload. */
export interface ChartDataset {
  label: string;
  data: number[];
}

/** Time-bucketed chart data aggregated from the persisted sessions. */
export interface AnalyticsChart {
  chart_type: string;
  title: string;
  labels: string[];
  datasets: ChartDataset[];
  options: Record<string, unknown>;
}

/** What a chart plots — matches the backend's supported metric set. */
export type ChartMetric =
  | "session_count"
  | "total_duration"
  | "avg_duration"
  | "completion_rate";
/** The window a chart covers — the backend's restricted chart range set. */
export type ChartRange = "today" | "week" | "month" | "all";

/** One past entrainment session as stored in the durable session store. */
export interface SessionSummary {
  id: string;
  created_at: string;
  updated_at: string;
  protocol_id: string | null;
  duration_s: number;
  evs_grade: string | null;
  evs_avg: number | null;
  evs_peak: number | null;
  state: Record<string, unknown>;
}

/** One telemetry frame from a recorded session (biometrics + entrainment state). */
export interface RecordingSample {
  t_s: number;
  evs_score: number | null;
  evs_verified: boolean;
  phase_name: string | null;
  target_hz: number | null;
  carrier_hz: number | null;
  intensity: number | null;
  hrv_rmssd: number | null;
  hrv_coherence: number | null;
  heart_rate: number | null;
  eeg_delta: number | null;
  eeg_theta: number | null;
  eeg_alpha: number | null;
  eeg_beta: number | null;
  eeg_gamma: number | null;
  extra: Record<string, unknown>;
}

/** A session's full recorded timeline for replay. */
export interface SessionRecording {
  session_id: string;
  sample_count: number;
  duration_s: number;
  samples: RecordingSample[];
}

export {
  isScpnAudio,
  isScpnSec,
  type ScpnAudio,
  type ScpnCompiledObjective,
  type ScpnCompiledResponse,
  type ScpnCompileParams,
  type ScpnInfo,
  type ScpnLayer,
  type ScpnSec,
  type ScpnState,
  type ScpnTopologySummary,
};

/** Equatorial (RA/dec) coordinates of a catalogued cosmic body. */
export interface CosmicEquatorial {
  ra_hours: number;
  ra_degrees: number;
  dec_degrees: number;
}

/**
 * One body from the extended cosmic catalogue. The ecliptic longitude, zodiac
 * sign and degree-in-sign are computed by the backend from the J2000 equatorial
 * coordinates (the Rust-accelerated transform), not tabulated constants.
 */
export interface CosmicBody {
  key: string;
  name: string;
  type: string;
  scale: string;
  equatorial: CosmicEquatorial;
  ecliptic_longitude: number;
  ecliptic_latitude: number;
  zodiac_sign: string;
  degree_in_sign: number;
  distance_ly: number | null;
  magnitude: number | null;
  frequency_hz: number | null;
  description: string;
  properties: Record<string, unknown>;
  provenance_record_refs?: Partial<Record<CosmicDataLayer, string>>;
  legacy_mixed_fields?: Record<string, string>;
}

/** Evidence classes that may be selected independently in the COSMIC observatory. */
export type CosmicDataLayer =
  | "measured_astronomy"
  | "space_weather_measurement"
  | "astronomical_catalogue"
  | "computed_ephemeris"
  | "user_annotation"
  | "synthetic"
  | "cultural_interpretation"
  | "speculative_hypothesis"
  | "speculative_mapping";

/** Custody metadata for a versioned COSMIC data source. */
export interface CosmicSource {
  schema_id: "fluctara.cosmic-source.v1";
  source_id: string;
  layer: CosmicDataLayer;
  kind: string;
  label: string;
  version: string;
  source_uri: string | null;
  licence: string;
  attribution: string;
  provenance_status: "verified" | "declared" | "unverified";
  retrieved_at: string | null;
  offline_snapshot: boolean;
  notes: string | null;
}

/** Frame-qualified angular value returned by a COSMIC provenance record. */
export interface CosmicCoordinate {
  frame: string;
  kind: "equatorial" | "longitude_latitude" | "ecliptic_longitude";
  epoch: string;
  right_ascension_hours: number | null;
  declination_degrees: number | null;
  longitude_degrees: number | null;
  latitude_degrees: number | null;
  observer: {
    latitude_degrees: number;
    longitude_degrees: number;
    elevation_metres: number;
  } | null;
  uncertainty_status: "known" | "unknown" | "not_applicable";
  uncertainty_arcsec: number | null;
}

/** Freshness and fallback state attached to every COSMIC record. */
export interface CosmicFreshness {
  generated_at: string;
  valid_until: string | null;
  cache_status: "immutable_snapshot" | "fresh" | "stale";
  availability: "available" | "cached_offline" | "stale" | "unavailable" | "simulated";
  offline_available: boolean;
  availability_reason: string | null;
  fallback_used: boolean;
  fallback_reason: string | null;
}

/** One versioned COSMIC record; physical and interpretive payloads are exclusive. */
export interface CosmicRecord {
  schema_id: "fluctara.cosmic-record.v1";
  record_id: string;
  subject_id: string;
  layer: CosmicDataLayer;
  source_id: string;
  time: {
    epoch: string;
    time_scale: string;
    observed_at: string | null;
    valid_from: string | null;
    valid_until: string | null;
  };
  coordinates: CosmicCoordinate[];
  transformations: Array<{
    algorithm: string;
    version: string;
    input_frame: string;
    output_frame: string;
    parameters: Record<string, unknown>;
  }>;
  astronomical_data: Record<string, unknown> | null;
  interpretive_data: Record<string, unknown> | null;
  freshness: CosmicFreshness;
  provenance_note: string;
}

/** One body as it appears binned under a zodiac sign. */
export interface ZodiacBody {
  key: string;
  name: string;
  type: string;
  degree: number;
  magnitude: number | null;
}

/** Catalogue counts by body type and structural scale. */
export interface CosmicStatistics {
  total_bodies: number;
  by_type: Record<string, number>;
  by_scale: Record<string, number>;
  pulsars: number;
  frequency_mappings: number;
  royal_stars: number;
}

/** The Sun's approximate position within the galaxy. */
export interface GalacticPosition {
  distance_from_center_ly: number;
  galactic_longitude: number;
  galactic_latitude: number;
  spiral_arm: string;
  local_environment: string;
  velocity_around_center_kms: number;
  orbital_period_my: number;
  position_in_supercluster: string;
  movement_toward: string;
}

/** Resolve a backend-relative stream URL to an absolute one for `<audio src>`. */
export function streamSrc(url: string): string {
  if (/^https?:\/\//.test(url)) return url;
  return `${API_BASE}${url}`;
}

// Epoch checks under the shared browser lock coalesce rotations across tabs.
let _signingOut = 0;

function discardBody(response: Response): void {
  void response.body?.cancel().catch(() => undefined);
}

async function rotateSession(signal: AbortSignal): Promise<boolean> {
  const response = await fetch(`${API_BASE}/api/v1/auth/refresh`, {
    method: "POST", credentials: "include", signal,
  });
  if (!response.ok) {
    discardBody(response);
    return false;
  }
  try {
    const body: unknown = await response.json();
    rememberCsrf(body);
  } catch {
    // A successful rotation may have no JSON.
  }
  signal.throwIfAborted();
  return true;
}

async function tryRefresh(
  forGlobalLogout: boolean,
  sessionLocked: boolean,
  epoch: string,
  signal: AbortSignal,
  publishLockedRefresh?: PublishSessionTransition,
): Promise<boolean> {
  if (_signingOut > 0 && !forGlobalLogout) return false;
  const rotate = () => rotateSession(signal);
  // A session-locked caller already owns the lock. Never wait on an external queued refresh here,
  // and publish a same-lineage refresh transition when the caller is not itself a session route
  // so other tabs waiting on the lock reuse the completed rotation without refreshing again.
  if (sessionLocked) {
    signal.throwIfAborted();
    publishLockedRefresh?.("session");
    const rotated = await rotate().catch(() => false);
    if (rotated) publishLockedRefresh?.("refresh");
    return rotated;
  }
  return refreshObservedSession(epoch, rotate, signal).catch(() => false);
}

// A session route publishes its transition only once the server has answered: only a
// response can carry Set-Cookie. A request that never reached an answer (offline,
// timed out) leaves the cookies as they were, so no tab re-observes the account.
async function requestResponse(
  path: string,
  init: RequestInit & { signal: AbortSignal },
  auth = false,
  sessionLocked = false,
  published?: PublishSessionTransition,
  publishLockedRefresh?: PublishSessionTransition,
): Promise<Response> {
  init.signal.throwIfAborted();
  if (changesSession(path, init.method) && !sessionLocked) {
    return withSessionLock((publish) => requestResponse(path, init, auth, true, publish));
  }
  if (init.signal?.aborted) {
    const abortErr = new Error("Request aborted");
    abortErr.name = "AbortError";
    throw abortErr;
  }
  const method = (init.method ?? "GET").toUpperCase();
  const mutating = method !== "GET" && method !== "HEAD";
  const build = (): Record<string, string> => {
    const h: Record<string, string> = {
      ...((init.headers as Record<string, string>) || {}),
    };
    if (init.body && !h["Content-Type"]) h["Content-Type"] = "application/json";
    // CSRF double-submit: echo the readable CSRF cookie on state-changing calls.
    if (mutating) {
      const csrf = csrfToken();
      if (csrf) h["X-CSRF-Token"] = csrf;
    }
    return h;
  };

  const requestEpoch = sessionEpoch();
  // `credentials: "include"` sends + receives the httpOnly session cookies.
  const send = () => {
    init.signal.throwIfAborted();
    return fetch(`${API_BASE}${path}`, { ...init, headers: build(), credentials: "include" });
  };
  let res = await send();
  published?.("session");

  // On an expired access token (not a failed step-up proof), rotate once via refresh and retry.
  const isStepUpFailure =
    res.headers?.get?.("X-Fluctara-Auth-Error") === "step_up_failed";
  if (res.status === 401 && auth && !isStepUpFailure) {
    if (
      await tryRefresh(
        path === "/api/v1/auth/logout-all",
        sessionLocked,
        requestEpoch,
        init.signal,
        publishLockedRefresh,
      ) &&
      (path !== "/api/v1/auth/me" || _signingOut === 0)
    ) {
      const retry = () => {
        init.signal.throwIfAborted();
        discardBody(res);
        return send();
      };
      res = sessionLocked ? await retry() : await retryObservedSession(requestEpoch, retry) ?? res;
    }
  }
  return res;
}

/** Queue revocation with session issuance; preserve pending UI state until it completes. */
async function endSession(everywhere: boolean): Promise<{ status: string }> {
  _signingOut += 1;
  try {
    const result = await request<{ status: string }>(
      everywhere ? "/api/v1/auth/logout-all" : "/api/v1/auth/logout",
      { method: "POST" },
      everywhere,
    );
    return result;
  } finally {
    _signingOut -= 1;
  }
}

/** Fetch a finite authenticated response with cookie rotation, CSRF and a body deadline. */
export async function authenticatedFetch(
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  return withDeferredResponseDeadline(init.signal, (signal) =>
    requestResponse(path, { ...init, signal }, true));
}

function request<T>(
  path: string,
  init: RequestInit = {},
  auth = false,
  sessionLocked = false,
  published?: PublishSessionTransition,
  publishLockedRefresh?: PublishSessionTransition,
): Promise<T> {
  return withRequestDeadline(init.signal, (signal) => {
    const consume = async (locked: boolean, transition?: PublishSessionTransition): Promise<T> => {
      const res = await requestResponse(
        path, { ...init, signal }, auth, locked, transition, publishLockedRefresh,
      );
      return readJsonResponse<T>(path, res, signal);
    };
    if (changesSession(path, init.method) && !sessionLocked) {
      return withSessionLock((publish) => consume(true, publish));
    }
    return consume(sessionLocked, published);
  });
}

async function readJsonResponse<T>(path: string, res: Response, signal: AbortSignal): Promise<T> {
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { detail?: unknown };
      if (typeof body.detail === "string") detail = body.detail;
      else if (
        typeof body.detail === "object" &&
        body.detail !== null &&
        "message" in body.detail &&
        typeof body.detail.message === "string"
      ) {
        detail = body.detail.message;
      } else if (body.detail) detail = JSON.stringify(body.detail);
    } catch {
      /* non-JSON error body */
    }
    throw new Error(detail);
  }
  const body = (await res.json()) as T;
  signal.throwIfAborted();
  rememberCsrf(body);
  if (path === "/api/v1/auth/logout" || path === "/api/v1/auth/logout-all") forgetCsrf();
  return body;
}

function requestBlob(path: string): Promise<Blob> {
  return withRequestDeadline(undefined, async (signal, restartDeadline) => {
    const res = await requestResponse(path, { signal }, true);
    if (!res.ok) {
      discardBody(res);
      throw new Error(`Export failed (${res.status})`);
    }
    restartDeadline();
    if (!res.body) return res.blob();
    const progress = new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        if (chunk.byteLength > 0) restartDeadline();
        controller.enqueue(chunk);
      },
    });
    return new Response(res.body.pipeThrough(progress), { headers: res.headers }).blob();
  });
}

/** Request authenticated JSON without adding domain methods to the shared API object. */
export async function authenticatedJson<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  return request<T>(path, init, true);
}

/** Raised when a queued authenticated write is discarded after a session transition. */
export class StaleSessionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StaleSessionError";
  }
}

/** Signed-in account observed from the cookies, with the browser session generation it was read in. */
export interface SessionSnapshot {
  /** The account, or `null` when the cookies carry no valid session. */
  user: User | null;
  /** Session generation at the time of reading; a later transition makes the snapshot stale. */
  epoch: string;
}

export const api = {
  /** Observe actual cookies after transitions without starting another rotation. */
  sessionSnapshot: () => withRequestDeadline(undefined, (signal) =>
    withSessionLock(async (): Promise<SessionSnapshot> => {
      const response = await requestResponse("/api/v1/auth/me", { signal }, false, true);
      if (!response.ok) {
        discardBody(response);
        if (response.status === 401) return { user: null, epoch: sessionEpoch() };
        throw new Error("Session could not be verified. Retry when connected.");
      }
      return { user: await response.json() as User, epoch: sessionEpoch() };
    })),

  register: (email: string, password: string, display_name: string) =>
    request<RegistrationResponse>("/api/v1/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, password, display_name }),
    }),

  login: (email: string, password: string, signal?: AbortSignal) =>
    request<AuthResponse | MFARequired>("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
      ...(signal ? { signal } : {}),
    }),

  verifyEmail: (email: string, token: string) =>
    request<{ email_verified: true }>("/api/v1/auth/email/verify", {
      method: "POST",
      body: JSON.stringify({ email, token }),
    }),

  resendVerification: (email: string) =>
    request<{ status: "verification_if_needed" }>("/api/v1/auth/email/resend-verification", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),

  /** Request a new-address proof with a fresh password and full signed-in session. */
  requestEmailChange: (newEmail: string, password: string) =>
    request<EmailChangeRequestResponse>(
      "/api/v1/auth/email/change/request",
      { method: "POST", body: JSON.stringify({ new_email: newEmail, password }) },
      true,
    ),

  /** Confirm the new inbox; the server revokes all old sessions and suspends direct authorities. */
  confirmEmailChange: (newEmail: string, token: string) =>
    request<EmailChangeConfirmationResponse>(
      "/api/v1/auth/email/change/confirm",
      { method: "POST", body: JSON.stringify({ new_email: newEmail, token }) },
      true,
    ),

  requestPasswordReset: (email: string) =>
    request<PasswordResetRequestResponse>("/api/v1/auth/password-reset/request", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),

  confirmPasswordReset: (email: string, token: string, password: string) =>
    request<PasswordResetConfirmResponse>("/api/v1/auth/password-reset/confirm", {
      method: "POST",
      body: JSON.stringify({ email, token, password }),
    }),

  getMailPreferences: () => request<MailPreferences>("/api/v1/mail/preferences", {}, true),

  updateMailPreferences: (patch: MailPreferencesPatch) =>
    request<MailPreferences>(
      "/api/v1/mail/preferences",
      { method: "PATCH", body: JSON.stringify(patch) },
      true,
    ),

  /** Merge account preferences (for example the IANA `time_zone`); a bad zone is a 422. */
  updateAccountPreferences: (
    preferences: Record<string, unknown>,
    options?: {
      setIfMissing?: boolean;
      expectedSessionEpoch?: string;
      expectedUserId?: string | null;
      isOwnerActive?: () => boolean;
    },
  ) => {
    const payload = options?.setIfMissing
      ? { preferences, set_if_missing: true }
      : { preferences };
    const send = (locked: boolean, publishLockedRefresh?: PublishSessionTransition) =>
      request<{
        /** Account preferences after merging the accepted update. */
        preferences: Record<string, unknown>;
      }>(
        "/api/v1/auth/preferences",
        { method: "PATCH", body: JSON.stringify(payload) },
        true,
        locked,
        undefined,
        publishLockedRefresh,
      );
    const expectedEpoch = options?.expectedSessionEpoch;
    if (!expectedEpoch) return send(false);
    const checkActive = (): void => {
      if (
        !sameSessionLineage(expectedEpoch, sessionEpoch()) ||
        (options?.isOwnerActive && !options.isOwnerActive())
      ) {
        throw new StaleSessionError("Account session changed before preference save dispatched");
      }
    };
    checkActive();
    const guarded = async (publishLockedRefresh?: PublishSessionTransition) => {
      checkActive();
      if (options?.expectedUserId) {
        const account = await request<User>(
          "/api/v1/auth/me", {}, true, true, undefined, publishLockedRefresh,
        );
        if (account.id !== options.expectedUserId) {
          throw new StaleSessionError("Account session changed before preference save dispatched");
        }
        checkActive();
      }
      return send(true, publishLockedRefresh);
    };
    if (typeof navigator !== "undefined" && navigator.locks) {
      return withSessionLock((publish) => guarded(publish));
    }
    return guarded();
  },

  privacyRegistry: () => request<PrivacyRegistry>("/api/v1/privacy/registry"),

  /** Check the current processing decision without transmitting any journal values. */
  checkBiometricCollection: () =>
    request<{
      /** Whether the current account may submit biometric readings now. */
      allowed: boolean;
    }>(
      "/api/v1/privacy/processing/check",
      { method: "POST", body: JSON.stringify({ purpose: "PUR-BIOMETRIC", action: "collect" }) },
      true,
    ),

  privacyConsents: () => request<PrivacyDecision[]>("/api/v1/privacy/consent", {}, true),

  recordPrivacyConsent: async (body: PrivacyConsentInput) => {
    const decision = await request<PrivacyDecision>(
      "/api/v1/privacy/consent",
      { method: "POST", body: JSON.stringify(body) },
      true,
    );
    if (body.purpose === "PUR-BIOMETRIC" && !body.granted) announceWithdrawal(body.purpose);
    return decision;
  },

  /** Withdraw a choice, then tell every open tab so none keeps what the choice allowed. */
  withdrawPrivacyConsent: async (purpose: string) => {
    const answer = await request<{ withdrawn: boolean }>(
      `/api/v1/privacy/consent/withdraw/${encodeURIComponent(purpose)}`,
      { method: "POST" },
      true,
    );
    announceWithdrawal(purpose);
    return answer;
  },

  privacySovereignty: () =>
    request<SovereigntySnapshot>("/api/v1/privacy/sovereignty", {}, true),

  deletePrivacyFields: (body: FieldDeletionInput) =>
    request<FieldDeletionResponse>(
      "/api/v1/privacy/sovereignty/field-deletions",
      { method: "POST", body: JSON.stringify(body) },
      true,
    ),

  appendBodyProfileRevision: (body: ProfileRevisionInput) =>
    request<SovereigntyProfileRevision>(
      "/api/v1/body-profile/revisions",
      { method: "POST", body: JSON.stringify(body) },
      true,
    ),

  downloadPrivacyExport: (format: "machine" | "human") =>
    requestBlob(
      `/api/v1/privacy/sovereignty/export?format=${format}&idempotency_key=web-${format}-${Date.now()}`,
    ),

  deletePrivacyAccount: (idempotencyKey: string) =>
    request<RightsOperationResponse>(
      `/api/v1/privacy/data?idempotency_key=${encodeURIComponent(idempotencyKey)}`,
      { method: "DELETE" },
      true,
    ),

  unsubscribeMail: (purpose: OptionalMailPurpose) =>
    request<MailUnsubscribeResponse>(
      "/api/v1/mail/unsubscribe",
      { method: "POST", body: JSON.stringify({ purpose }) },
      true,
    ),

  confirmPublicMailUnsubscribe: (token: string) =>
    request<PublicMailUnsubscribeResponse>("/api/v1/mail/unsubscribe/confirm", {
      method: "POST",
      body: JSON.stringify({ token }),
    }),

  /** The current user from the session cookie (used to rehydrate on load). */
  /** Observe the account after any cookie operation already queued by another tab. */
  me: () => {
    if (typeof navigator !== "undefined" && navigator.locks) {
      return withSessionLock((publish) =>
        request<User>("/api/v1/auth/me", {}, true, true, undefined, publish),
      );
    }
    return request<User>("/api/v1/auth/me", {}, true);
  },

  /** Revoke this session's refresh token and clear the cookies. */
  logout: () => endSession(false),

  /** Revoke every refresh session for the current account and clear this browser. */
  logoutAll: () => endSession(true),

  /** Whether the caller has TOTP enabled. */
  mfaStatus: () => request<{ enabled: boolean }>("/api/v1/auth/mfa/status", {}, true),

  /**
   * Begin TOTP enrollment. The password is a fresh proof of possession
   * required by the server before a new second factor may be provisioned.
   */
  mfaEnroll: (password: string) =>
    request<MFAEnroll>(
      "/api/v1/auth/mfa/enroll",
      { method: "POST", body: JSON.stringify({ password }) },
      true,
    ),

  /** Confirm enrollment with a TOTP code; returns one-time recovery codes. */
  mfaEnable: (code: string, enrollmentId?: string) =>
    request<MFAEnableResult>(
      "/api/v1/auth/mfa/enable",
      {
        method: "POST",
        body: JSON.stringify(
          enrollmentId ? { code, enrollment_id: enrollmentId } : { code },
        ),
      },
      true,
    ),

  /** Complete a second-factor login challenge with a TOTP or recovery code. */
  mfaVerify: (code: string, signal?: AbortSignal) =>
    request<AuthResponse>("/api/v1/auth/mfa/verify", {
      method: "POST",
      body: JSON.stringify({ code }),
      ...(signal ? { signal } : {}),
    }),

  /** List the caller's passkeys. No public-key material is returned. */
  passkeys: () => request<{ passkeys: PasskeySummary[] }>("/api/v1/auth/passkeys", {}, true),

  /** Begin passwordless account signup with a resident passkey. */
  passkeySignupOptions: (email: string, display_name: string) =>
    request<PasskeyCeremony<RegistrationOptionsJson>>("/api/v1/auth/passkeys/signup/options", {
      method: "POST",
      body: JSON.stringify({ email, display_name }),
    }),

  /** Complete passwordless signup and queue email verification. */
  passkeySignupVerify: (
    ceremony_token: string,
    credential: CredentialJson,
    label: string,
  ) =>
    request<{ verification_required: boolean; registered: boolean; credential_id: string; user: User }>(
      "/api/v1/auth/passkeys/signup/verify",
      { method: "POST", body: JSON.stringify({ ceremony_token, credential, label }) },
    ),

  /** Begin fresh passkey re-authentication before enrolling a backup passkey. */
  passkeyReauthenticationOptions: () =>
    request<PasskeyCeremony<AuthenticationOptionsJson>>(
      "/api/v1/auth/passkeys/reauthentication/options",
      { method: "POST", body: JSON.stringify({}) },
      true,
    ),

  /** Begin registering a passkey using a fresh password or passkey re-auth proof. */
  passkeyRegistrationOptions: (proof: PasskeyRegistrationProof) =>
    request<PasskeyCeremony<RegistrationOptionsJson>>(
      "/api/v1/auth/passkeys/registration/options",
      {
        method: "POST",
        body: JSON.stringify(typeof proof === "string" ? { password: proof } : proof),
      },
      true,
    ),

  /** Hand the authenticator's attestation back with the token that authorised it. */
  passkeyRegistrationVerify: (
    ceremony_token: string,
    credential: CredentialJson,
    label: string,
  ) =>
    request<{ registered: boolean; credential_id: string }>(
      "/api/v1/auth/passkeys/registration/verify",
      { method: "POST", body: JSON.stringify({ ceremony_token, credential, label }) },
      true,
    ),

  /** Begin discoverable, conditional-mediation, or email-hinted passkey sign-in. */
  passkeyAuthenticationOptions: (email?: string, signal?: AbortSignal) =>
    request<PasskeyCeremony<AuthenticationOptionsJson>>(
      "/api/v1/auth/passkeys/authentication/options",
      {
        method: "POST",
        body: JSON.stringify(email ? { email } : {}),
        ...(signal ? { signal } : {}),
      },
    ),

  /** Hand the assertion back; a valid one issues the ordinary session. */
  passkeyAuthenticationVerify: (
    ceremony_token: string,
    credential: CredentialJson,
    signal?: AbortSignal,
  ) =>
    request<AuthResponse>("/api/v1/auth/passkeys/authentication/verify", {
      method: "POST",
      body: JSON.stringify({ ceremony_token, credential }),
      ...(signal ? { signal } : {}),
    }),

  /** Queue a verified-email passkey recovery link (non-enumerating). */
  passkeyRecoveryRequest: (email: string) =>
    request<{ status: string }>("/api/v1/auth/passkeys/recovery/request", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),

  /** Exchange a verified-email recovery proof for replacement passkey options. */
  passkeyRecoveryOptions: (email: string, token: string) =>
    request<PasskeyCeremony<RegistrationOptionsJson>>("/api/v1/auth/passkeys/recovery/options", {
      method: "POST",
      body: JSON.stringify({ email, token }),
    }),

  /** Enrol a replacement passkey via verified-email recovery and rotate sessions. */
  passkeyRecoveryVerify: (
    email: string,
    token: string,
    ceremony_token: string,
    credential: CredentialJson,
    label: string,
  ) =>
    request<{ recovered: boolean; credential_id: string }>("/api/v1/auth/passkeys/recovery/verify", {
      method: "POST",
      body: JSON.stringify({ email, token, ceremony_token, credential, label }),
    }),

  /** Remove one of the caller's own passkeys after fresh password or passkey reauthentication proof. */
  passkeyDelete: (
    credentialId: string,
    proof: string | { reauth_ceremony_token: string; reauth_credential: CredentialJson },
  ) =>
    request<{
      deleted: boolean;
      /** Whether the passkey removal notice was queued for delivery. */
      notification_queued?: boolean;
      /** Delivery state reported for the passkey removal notice. */
      security_notice_status?: "sent" | "queued";
    }>(
      `/api/v1/auth/passkeys/${encodeURIComponent(credentialId)}`,
      {
        method: "DELETE",
        body: JSON.stringify(typeof proof === "string" ? { password: proof } : proof),
      },
      true,
    ),

  /** Turn TOTP off (requires a current code). */
  mfaDisable: (code: string) =>
    request<{
      enabled: boolean;
      /** Whether the MFA change notice was queued for delivery. */
      notification_queued?: boolean;
      /** Delivery state reported for the MFA change notice. */
      security_notice_status?: "sent" | "queued";
    }>(
      "/api/v1/auth/mfa/disable",
      { method: "POST", body: JSON.stringify({ code }) },
      true,
    ),
  /** Replace one-time MFA recovery codes after password and live TOTP verification. */
  mfaRegenerateRecoveryCodes: (password: string, code: string) =>
    request<MFAEnableResult>(
      "/api/v1/auth/mfa/recovery-codes/regenerate",
      { method: "POST", body: JSON.stringify({ password, code }) },
      true,
    ),

  protocols: () =>
    request<{ protocols: Protocol[]; total: number }>(
      "/api/v1/protocols/templates",
      {},
      true,
    ),

  constraintCandidates: () =>
    request<ConstraintCandidateSummary[]>(
      "/api/v1/personalization/constraint-candidates",
      {},
      true,
    ),

  capabilities: () =>
    request<CapabilityDescriptor[]>("/api/v1/capabilities/devices", {}, true),

  visualCalibrations: () =>
    request<VisualCalibrationProfile[]>(
      "/api/v1/capabilities/visual-calibrations",
      {},
      true,
    ),

  /** Read-only visual vocabulary; no playback or export operation is implied. */
  visualCatalogue: async (): Promise<VisualCatalogue> =>
    parseVisualCatalogue(await request<unknown>("/api/v1/visual/catalogue", {}, true)),

  qualification: (qualificationId: string) =>
    request<QualificationClaim>(
      `/api/v1/qualification/claims/${encodeURIComponent(qualificationId)}`,
      {},
      true,
    ),

  readinessInputs: (contextRevision: number, userStopActive = false) =>
    request<ReadinessInputs>(
      "/api/v1/context-profile/readiness-inputs",
      {
        method: "POST",
        body: JSON.stringify({
          context_revision: contextRevision,
          user_stop_active: userStopActive,
          contraindication_refs: [],
        }),
      },
      true,
    ),

  compileRegisteredConstraints: (body: RegisteredConstraintCompileInput) =>
    request<PersonalConstraintResult>(
      "/api/v1/personalization/constraint-compile/registered",
      { method: "POST", body: JSON.stringify(body) },
      true,
    ),

  createDeliveryReceipt: (body: {
    idempotency_key: string;
    ir_id: string;
    ir_digest: string;
    expected_channel_ids: string[];
  }) =>
    request<DeliveryReceipt>(
      "/api/v1/delivery/receipts",
      { method: "POST", body: JSON.stringify(body) },
      true,
    ),

  appendDeliveryEvent: (receiptId: string, event: DeliveryEventInput) =>
    request<DeliveryReceipt>(
      `/api/v1/delivery/receipts/${encodeURIComponent(receiptId)}/events`,
      { method: "POST", body: JSON.stringify(event) },
      true,
    ),

  deliveryReceipt: (receiptId: string) =>
    request<DeliveryReceipt>(
      `/api/v1/delivery/receipts/${encodeURIComponent(receiptId)}`,
      {},
      true,
    ),

  /** Persist one server-reconstructed original after compiler receipt checkpoints exist. */
  createSessionHistory: (body: {
    idempotency_key: string;
    receipt_id: string;
    command: RegisteredConstraintCompileInput;
    expected_constraint_sha256: string;
    expected_ir_sha256: string;
  }) =>
    request<SessionHistoryEntry>(
      "/api/v1/session-history",
      { method: "POST", body: JSON.stringify(body) },
      true,
    ),

  /** List retained original records with an owner-bound opaque cursor. */
  sessionHistory: (cursor?: string | null, limit = 20) => {
    const params = new URLSearchParams({ limit: String(limit) });
    if (cursor) params.set("cursor", cursor);
    return request<SessionHistoryPage>(
      `/api/v1/session-history?${params.toString()}`,
      {},
      true,
    );
  },

  /** Compare two owned records without deriving a causal conclusion. */
  compareSessionHistory: (left: string, right: string) => {
    const params = new URLSearchParams({ left, right });
    return request<SessionHistoryComparison>(
      `/api/v1/session-history/compare?${params.toString()}`,
      {},
      true,
    );
  },

  /** Reconstruct one exact setup; no playback or device actuation is started. */
  replaySessionHistory: (historyId: string) =>
    request<SessionHistoryReplay>(
      `/api/v1/session-history/${encodeURIComponent(historyId)}/replay`,
      { method: "POST" },
      true,
    ),

  /** Append an observation or correction under optimistic revision control. */
  annotateSessionHistory: (
    historyId: string,
    expectedRevision: number,
    body: SessionHistoryAnnotationInput,
  ) =>
    request<SessionHistoryEntry>(
      `/api/v1/session-history/${encodeURIComponent(historyId)}/annotations?expected_revision=${expectedRevision}`,
      { method: "POST", body: JSON.stringify(body) },
      true,
    ),

  /** Redact one history snapshot and its notes while retaining a value-free tombstone. */
  deleteSessionHistory: (
    historyId: string,
    expectedRevision: number,
    idempotencyKey: string,
  ) =>
    request<{
      history_id: string;
      deleted: true;
      revision: number;
      deleted_annotations: number;
      deleted_at: string;
      retained_boundaries: string[];
    }>(
      `/api/v1/session-history/${encodeURIComponent(historyId)}`,
      {
        method: "DELETE",
        body: JSON.stringify({
          idempotency_key: idempotencyKey,
          expected_revision: expectedRevision,
        }),
      },
      true,
    ),

  /** Apply queued offline mutations and return durable per-operation receipts. */
  syncSessionHistory: (body: {
    device_id: string;
    operations: Array<{
      operation_id: string;
      history_id: string;
      action: "add_annotation" | "delete_history";
      expected_revision: number;
      annotation?: SessionHistoryAnnotationInput;
    }>;
  }) =>
    request<SessionHistorySyncResult>(
      "/api/v1/session-history/sync",
      { method: "POST", body: JSON.stringify(body) },
      true,
    ),

  /** Export current records, correction chains and deletion tombstones. */
  exportSessionHistory: () =>
    request<SessionHistoryExport>("/api/v1/session-history/export", {}, true),

  /** Query latest owned evidence graphs that explicitly reference one receipt. */
  evidenceGraphsForDelivery: (receiptId: string) => {
    const params = new URLSearchParams({
      object_kind: "delivery_receipt",
      object_id: receiptId,
      limit: "20",
    });
    return request<EvidenceGraphEnvelope[]>(
      `/api/v1/evidence-graphs?${params.toString()}`,
      {},
      true,
    );
  },

  /** List only latest revisions owned by the current account. */
  evidenceGraphsForInspection: () =>
    request<EvidenceGraphEnvelope[]>("/api/v1/evidence-graphs?limit=100", {}, true),

  /** Resolve one owned graph's current revision before requesting its inspector. */
  evidenceGraphForInspection: (graphId: string) =>
    request<EvidenceGraphEnvelope>(`/api/v1/evidence-graphs/${encodeURIComponent(graphId)}`, {}, true),

  /** Read a redacted projection of the exact latest owned revision. */
  inspectEvidenceGraph: async (graphId: string, expectedRevision: number): Promise<EvidenceInspection> => {
    const path = `/api/v1/evidence-graphs/${encodeURIComponent(graphId)}/inspection?expected_revision=${expectedRevision}`;
    return parseEvidenceInspection(await request<unknown>(path, {}, true));
  },

  /** Read a current-head-bound historical diff without source-store inference. */
  compareEvidenceGraph: async (
    graphId: string, baseRevision: number, targetRevision: number, expectedCurrentRevision: number,
  ): Promise<EvidenceComparison> => {
    const params = new URLSearchParams({
      base_revision: String(baseRevision), target_revision: String(targetRevision),
      expected_current_revision: String(expectedCurrentRevision),
    });
    return parseEvidenceComparison(await request<unknown>(
      `/api/v1/evidence-graphs/${encodeURIComponent(graphId)}/comparison?${params}`, {}, true,
    ));
  },

  /** Fetch a redacted digest-bound machine-readable diff for explicit download. */
  exportEvidenceComparison: async (
    graphId: string, baseRevision: number, targetRevision: number, expectedCurrentRevision: number,
  ): Promise<EvidenceComparisonExport> => {
    const params = new URLSearchParams({
      base_revision: String(baseRevision), target_revision: String(targetRevision),
      expected_current_revision: String(expectedCurrentRevision),
    });
    return parseEvidenceComparisonExport(await request<unknown>(
      `/api/v1/evidence-graphs/${encodeURIComponent(graphId)}/comparison/export?${params}`, {}, true,
    ));
  },

  /**
   * Request a signed URL for a full multi-phase protocol session. The later
   * audio GET synthesises every phase at its own carrier/beat across
   * `duration_s`; a shorter duration is a time-compressed session, not a
   * different protocol. The optional signal cancels token preparation before
   * the URL reaches the player.
   */
  getStreamToken: (
    protocolId: string,
    duration_s: number,
    quality?: AudioQuality,
    signal?: AbortSignal,
  ) =>
    request<StreamToken>(
      "/api/v1/stream/tokens",
      {
        method: "POST",
        signal,
        body: JSON.stringify({
          protocol_id: protocolId,
          duration_s,
          ...(quality ?? {}),
        }),
      },
      true,
    ),

  /** List the caller's saved sound presets plus the built-in catalogue. */
  listPresets: () =>
    request<{ presets: Preset[] }>("/api/v1/presets/", {}, true),

  /** Persist a new sound preset for the authenticated user. */
  createPreset: (body: CreatePresetBody) =>
    request<Preset>(
      "/api/v1/presets/",
      { method: "POST", body: JSON.stringify(body) },
      true,
    ),

  /** Delete one of the caller's saved sound presets. */
  deletePreset: (presetId: string) =>
    request<{ status: string }>(
      `/api/v1/presets/${presetId}`,
      { method: "DELETE" },
      true,
    ),

  /** The goal catalogue (goal id → recommended built-in preset id). */
  onboardingGoals: () =>
    request<{ goals: Record<string, string> }>(
      "/api/v1/onboarding/goals",
      {},
      true,
    ),

  /** The accepted experience levels. */
  onboardingExperienceLevels: () =>
    request<{ levels: string[] }>(
      "/api/v1/onboarding/experience-levels",
      {},
      true,
    ),

  /** The contraindications a user may flag (each gates or swaps protocols). */
  onboardingContraindications: () =>
    request<{ contraindications: string[] }>(
      "/api/v1/onboarding/contraindications",
      {},
      true,
    ),

  /** Run the onboarding workflow for the authenticated user and persist it. */
  submitOnboarding: (body: OnboardingSubmit) =>
    request<OnboardingResult>(
      "/api/v1/onboarding/process",
      { method: "POST", body: JSON.stringify(body) },
      true,
    ),

  /** The catalogue of supported biosignal devices (real and synthetic). */
  deviceCatalog: () =>
    request<{ devices: DeviceCatalogEntry[] }>(
      "/api/v1/devices/catalog",
      {},
      true,
    ),

  /** Open a connection to a device; synthetic sources accept a frequency/BPM. */
  connectDevice: (body: ConnectDeviceBody) =>
    request<{ device_id: string; device_type: string; status: string }>(
      "/api/v1/devices/connect",
      { method: "POST", body: JSON.stringify(body) },
      true,
    ),

  /** The currently connected devices keyed by device id. */
  deviceStatus: () =>
    request<{ connections: Record<string, DeviceConnection> }>(
      "/api/v1/devices/status",
      {},
      true,
    ),

  /** The most recent sample frame from the active device. */
  deviceData: () => request<DeviceData>("/api/v1/devices/data", {}, true),

  /** Close a device connection. */
  disconnectDevice: (deviceId: string) =>
    request<{ status: string }>(
      "/api/v1/devices/disconnect",
      { method: "POST", body: JSON.stringify({ device_id: deviceId }) },
      true,
    ),

  /** Validate and version one current browser audio-output observation. */
  recordConsumerOutput: (body: ConsumerOutputObservation) =>
    request<ConsumerOutputProfile>(
      "/api/v1/capabilities/consumer-output/profiles",
      { method: "POST", body: JSON.stringify(body) },
      true,
    ),

  /** Store one explicitly voluntary compatibility or adverse report. */
  createConsumerOutputFeedback: (body: ConsumerOutputFeedbackInput) =>
    request<ConsumerOutputFeedback>(
      "/api/v1/capabilities/consumer-output/feedback",
      { method: "POST", body: JSON.stringify(body) },
      true,
    ),

  /** Correct a report under optimistic revision control without hiding history. */
  correctConsumerOutputFeedback: (
    feedbackId: string,
    expectedRevision: number,
    idempotencyKey: string,
    replacement: ConsumerOutputFeedbackInput,
  ) =>
    request<ConsumerOutputFeedback>(
      `/api/v1/capabilities/consumer-output/feedback/${encodeURIComponent(feedbackId)}/corrections`,
      {
        method: "POST",
        body: JSON.stringify({
          idempotency_key: idempotencyKey,
          expected_revision: expectedRevision,
          replacement,
        }),
      },
      true,
    ),

  /** Erase owner feedback content, leaving only a value-free server tombstone. */
  deleteConsumerOutputFeedback: (
    feedbackId: string,
    expectedRevision: number,
    idempotencyKey: string,
  ) =>
    request<{
      feedback_id: string;
      deleted: true;
      deleted_revision: number;
      deleted_at_ms: number;
    }>(
      `/api/v1/capabilities/consumer-output/feedback/${encodeURIComponent(feedbackId)}`,
      {
        method: "DELETE",
        body: JSON.stringify({
          idempotency_key: idempotencyKey,
          expected_revision: expectedRevision,
        }),
      },
      true,
    ),

  /** The membership tier catalogue with prices and limits. */
  membershipTiers: () =>
    request<{ tiers: MembershipTier[] }>("/api/v1/membership/tiers", {}, true),

  /** Whether billing is wired to a live payment provider or running in demo mode. */
  billingMode: () =>
    request<{ live: boolean; mode: string; provider?: string; granted_access_enabled?: boolean }>(
      "/api/v1/billing/mode",
      {},
      true,
    ),

  /** Resolve the authenticated caller's current membership catalogue eligibility. */
  membershipAccess: () =>
    request<unknown>("/api/v1/membership/capabilities", { cache: "no-store" }, true).then(parseCapabilityProjection),
  /** The caller's current subscription record, which may differ from effective grant rights. */
  billingSubscription: () =>
    request<Subscription>("/api/v1/billing/subscription", {}, true),

  /** Open a checkout session for an upgrade. */
  createCheckout: (tier: string, interval: string) =>
    request<CheckoutSession>(
      "/api/v1/billing/checkout/session",
      { method: "POST", body: JSON.stringify({ tier, interval }) },
      true,
    ),

  /** Complete a checkout session (demo mode activates the subscription directly). */
  completeCheckout: (sessionId: string) =>
    request<Subscription>(
      `/api/v1/billing/checkout/complete/${sessionId}`,
      { method: "POST" },
      true,
    ),

  /** Cancel the caller's active subscription. */
  cancelSubscription: () =>
    request<Subscription>(
      "/api/v1/billing/subscription/cancel",
      { method: "POST" },
      true,
    ),

  /** The caller's past invoices. */
  billingInvoices: () =>
    request<{ invoices: Invoice[] }>("/api/v1/billing/invoices", {}, true),

  /** Award the caller for the server-measured time of one of its session-history records. */
  awardSession: (historyId: string) =>
    request<SessionAward>(
      `/api/v1/gamification/sessions/${encodeURIComponent(historyId)}/award`,
      { method: "POST" },
      true,
    ),

  /** The caller's XP, level, coins and streak. */
  gamificationProgress: () =>
    request<GamificationProgress>("/api/v1/gamification/progress", {}, true),

  /** Read the caller's streak IANA time zone and non-punitive weekly rest-day allowance. */
  streakSettings: () =>
    request<StreakPreferences>("/api/v1/gamification/streak/settings", {}, true),

  /** Persist a validated IANA time zone override, or pass `null` to follow the account zone. */
  setStreakTimeZone: (timeZone: string | null) =>
    request<StreakPreferences>(
      "/api/v1/gamification/streak/settings",
      { method: "PUT", body: JSON.stringify({ time_zone: timeZone }) },
      true,
    ),

  /** Record a non-punitive rest/grace day that preserves streak continuity without adding XP. */
  recordStreakRestDay: (day?: string) =>
    request<RestDayOutcome>(
      "/api/v1/gamification/streak/rest-day",
      { method: "POST", body: JSON.stringify(day ? { day } : {}) },
      true,
    ),

  /** The level ladder with XP thresholds. */
  gamificationLevels: () =>
    request<{ levels: LevelThreshold[] }>("/api/v1/gamification/levels", {}, true),

  /** The opt-in leaderboard, most XP first, with the caller's own row. */
  gamificationLeaderboard: (limit = 10) =>
    request<LeaderboardPage>(
      `/api/v1/gamification/leaderboard/global?limit=${limit}`,
      {},
      true,
    ),

  /** Whether the caller appears on leaderboards. */
  leaderboardParticipation: () =>
    request<LeaderboardParticipation>("/api/v1/gamification/leaderboard/participation", {}, true),

  /** Appear on leaderboards under a display name, or change it. */
  joinLeaderboard: (displayName: string) =>
    request<LeaderboardParticipation>(
      "/api/v1/gamification/leaderboard/participation",
      { method: "PUT", body: JSON.stringify({ display_name: displayName }) },
      true,
    ),

  /** Stop appearing on leaderboards. */
  leaveLeaderboard: () =>
    request<LeaderboardParticipation>(
      "/api/v1/gamification/leaderboard/participation",
      { method: "DELETE" },
      true,
    ),

  /** The catalogue of guided therapeutic exercises. */
  therapyExercises: () =>
    request<{ exercises: TherapyExercise[] }>("/api/v1/therapy/exercises", {}, true),

  /** The exercise category list. */
  therapyCategories: () =>
    request<{ categories: string[] }>("/api/v1/therapy/exercises/categories", {}, true),

  /** The standardised questionnaires with their availability. */
  therapyAssessments: () =>
    request<{ measures: AssessmentMeasure[] }>("/api/v1/therapy/assessments", {}, true),

  /** Verified crisis helplines, emergency numbers and the helpline directory. */
  therapyCrisisResources: () =>
    request<CrisisSupport>("/api/v1/therapy/crisis-resources", {}, true),

  /** The paced-breathing pattern catalogue, keyed by pattern id. */
  breathPatterns: () =>
    request<{ patterns: Record<string, BreathPattern> }>(
      "/api/v2/breath-pacer/patterns",
      {},
      true,
    ),

  /** The protocol-generator goal catalogue. */
  protocolGoals: () =>
    request<{ goals: ProtocolGoal[] }>("/api/v1/protocolgen/goals", {}, true),

  /** Generate a multi-stage protocol blueprint for a goal and duration. */
  generateBlueprint: (goal: string, durationSeconds: number) =>
    request<Blueprint>(
      "/api/v1/protocolgen/blueprints",
      { method: "POST", body: JSON.stringify({ goal, duration_seconds: durationSeconds }) },
      true,
    ),

  /** The supported interface languages. */
  i18nLanguages: () =>
    request<{ languages: Language[] }>("/api/v1/i18n/languages", {}, true),

  /** The caller's saved language + accessibility profile (404 if never set). */
  getPreferenceProfile: () =>
    request<PreferenceProfile>("/api/v1/i18n/profiles", {}, true),

  /** Persist the caller's language + accessibility settings. */
  setPreferenceProfile: (settings: Record<string, unknown>) =>
    request<PreferenceProfile>(
      "/api/v1/i18n/profiles",
      { method: "POST", body: JSON.stringify({ settings }) },
      true,
    ),

  /** Read the caller's optional local-time audio schedule preferences. */
  schedulePreferences: () =>
    request<{
      /** Stored preferences, or null before the account saves them. */
      preferences: AudioSchedulePreferences | null;
    }>(
      "/api/v1/schedule/preferences", {}, true,
    ),

  /** Replace the caller's optional audio schedule preferences. */
  saveSchedulePreferences: (body: AudioSchedulePreferences) =>
    request<AudioSchedulePreferences>(
      "/api/v1/schedule/preferences",
      { method: "PUT", body: JSON.stringify(body) },
      true,
    ),

  /** Remove the caller's stored audio schedule preferences. */
  deleteSchedulePreferences: () =>
    request<{
      /** Whether the service removed the stored preference row. */
      deleted: boolean;
    }>(
      "/api/v1/schedule/preferences", { method: "DELETE" }, true,
    ),

  /** Propose one account-scoped week without sending notifications. */
  scheduleWeek: (
    weekStart?: string,
    options?: {
      /** Whether to include 90-minute BRAC ultradian days (server default: true). */
      includeBrac?: boolean;
      /** Optional observer latitude override in degrees north [-90, 90]. */
      latitude?: number;
      /** Optional observer longitude override in degrees east [-180, 180]. */
      longitude?: number;
    },
  ) => {
    const params = new URLSearchParams();
    if (weekStart) params.set("week_start", weekStart);
    if (options?.includeBrac !== undefined) {
      params.set("include_brac", options.includeBrac ? "true" : "false");
    }
    if (typeof options?.latitude === "number" && typeof options?.longitude === "number") {
      params.set("latitude", String(options.latitude));
      params.set("longitude", String(options.longitude));
    }
    const qs = params.toString();
    return request<AudioScheduleWeek>(`/api/v1/schedule/week${qs ? `?${qs}` : ""}`, {}, true);
  },

  /** Every observation type the tracker records, with its unit, bounds and direction. */
  observationTypes: () =>
    request<{
      /** Observation types available to this caller. */
      types: ObservationType[];
      /** Server limits for recording and reading observations. */
      limits: Record<string, number>;
    }>(
      "/api/v1/health-data/types",
      {},
      true,
    ),

  /** Read a fixed, non-human EDF replay through the server acquisition adapter. */
  bioObservationReplay: async (): Promise<ObservationReplay> =>
    parseObservationReplay(await request<unknown>("/api/v1/biometrics/observation/replay", {}, true)),

  /** Read only the signed-in account's retained health observations. */
  healthObservations: () =>
    request<{
      /** Retained observations returned to the account. */
      observations: Observation[];
      /** Number of observations in this response. */
      count: number;
    }>(
      "/api/v1/health-data/observations?limit=100", {}, true,
    ),

  /** Read the signed-in account's explicit import-consent records. */
  healthConsents: () =>
    request<{
      /** Import-consent records visible to the account. */
      consents: HealthDataConsent[];
      /** Number of consent records in this response. */
      count: number;
    }>(
      "/api/v1/health-data/consents", {}, true,
    ),

  /** Stop future imports under one account-owned consent. */
  withdrawHealthConsent: (id: string) =>
    request<{
      /** Consent after withdrawal. */
      consent: HealthDataConsent;
      /** Whether the service stopped future imports under this consent. */
      imports_stopped: boolean;
      /** Earlier retained observations not erased by withdrawal. */
      existing_observations_kept: number;
      /** Account route for requesting erasure of earlier observations. */
      erasure_route: string;
    }>(
      `/api/v1/health-data/consents/${encodeURIComponent(id)}`,
      { method: "DELETE" }, true,
    ),

  /** Record one observation the account holder entered themselves. */
  recordObservation: (body: {
    type: string;
    started_at: string;
    value?: number | null;
    ended_at?: string | null;
    note?: string;
  }) =>
    request<Observation>(
      "/api/v1/health-data/observations",
      { method: "POST", body: JSON.stringify(body) },
      true,
    ),

  /** The caller's observations of today, in the IANA time zone they name. */
  trackerToday: (timeZone: string) =>
    request<TrackerDay>(
      `/api/v1/health-data/today?time_zone=${encodeURIComponent(timeZone)}`,
      {},
      true,
    ),

  /** How one observation type has moved over the caller's own records. */
  observationTrend: (type: string) =>
    request<ObservationTrend>(
      `/api/v1/health-data/trends/${encodeURIComponent(type)}`,
      {},
      true,
    ),

  /** Delete one of the caller's observations. */
  deleteObservation: (id: string) =>
    request<{
      /** Whether this observation was removed. */
      deleted: boolean;
      /** Identifier of the observation targeted by this operation. */
      observation_id: string;
    }>(
      `/api/v1/health-data/observations/${encodeURIComponent(id)}`,
      { method: "DELETE" },
      true,
    ),

  /** Record a mood-journal entry for the authenticated user. */
  logMood: (body: MoodEntryBody) =>
    request<MoodEntry>(
      "/api/v1/therapy/mood/entry",
      { method: "POST", body: JSON.stringify(body) },
      true,
    ),

  /** The caller's recent mood entries, newest first. */
  moodEntries: (limit = 30) =>
    request<{ entries: MoodEntry[] }>(
      `/api/v1/therapy/mood/entries?limit=${limit}`,
      {},
      true,
    ),

  /** A rolling summary of the caller's mood over the last `days` days. */
  moodSummary: (days = 7) =>
    request<MoodSummary>(`/api/v1/therapy/mood/summary?days=${days}`, {}, true),

  /** Live space-weather conditions plus the derived entrainment recommendation. */
  spaceWeatherCurrent: () =>
    request<SpaceWeather>("/api/v1/spaceweather/current", {}, true),

  /** The 40 Hz GENUS gamma protocol specification. */
  genusProtocol: () =>
    request<GenusProtocol>("/api/v1/genus/protocol", {}, true),

  /** The cognitive test battery used to measure gamma-protocol effects. */
  genusTests: () =>
    request<{ tests: string[] }>("/api/v1/genus/tests", {}, true),

  /** Score one browser-run cognitive task; the server keeps it only under ``PUR-COGNITIVE``. */
  genusScore: (task: GenusTask, body: Record<string, number | string>) =>
    request<GenusResult>(
      `/api/v1/genus/score/${task}`,
      { method: "POST", body: JSON.stringify(body) },
      true,
    ),

  /**
   * Start an EVS demonstration session; the server makes the synthetic resting baseline.
   *
   * The demonstration has a scorer of its own, so the account's scorer and history are untouched.
   */
  evsDemoStart: (target_hz: number) =>
    request<{ source: "synthetic"; target_hz: number; baseline: EVSBandPowers | null; status: string }>(
      "/api/v1/evs/demo/start",
      { method: "POST", body: JSON.stringify({ target_hz }) },
      true,
    ),

  /** Score one synthetic second at `actual_hz`; step `n` continues the server's waveform. */
  evsDemoStep: (actual_hz: number, step: number) =>
    request<{ source: "synthetic"; snapshot: EVSSnapshot | null }>(
      "/api/v1/evs/demo/step",
      { method: "POST", body: JSON.stringify({ actual_hz, step }) },
      true,
    ),

  /** The most recent EVS snapshot (null before enough samples). */
  evsSnapshot: () =>
    request<{ snapshot: EVSSnapshot | null }>("/api/v1/evs/snapshot", {}, true),

  /** The recent snapshot history for the live trace. */
  evsHistory: (n = 60) =>
    request<{ history: EVSSnapshot[]; count: number }>(
      `/api/v1/evs/history?n=${n}`,
      {},
      true,
    ),

  /** Stop the demonstration session and return its graded summary. */
  evsDemoStop: () =>
    request<{ source: "synthetic"; summary: EVSSessionSummary }>(
      "/api/v1/evs/demo/stop",
      { method: "POST" },
      true,
    ),

  /**
   * Run one step of the synthetic demonstration lab.
   *
   * Only generator settings are sent; the server makes the R-R interval and the EEG window,
   * analyses them in a demonstration buffer apart from the account's own, and needs no choice.
   */
  bioDemoStep: (settings: BioDemoSettings) =>
    request<BioDemoStep>(
      "/api/v1/biometrics/demo/step",
      { method: "POST", body: JSON.stringify(settings) },
      true,
    ),

  /**
   * Measure theta–gamma coupling of a synthetic signal the server makes from the settings.
   *
   * Only the two frequencies and the coupling strength are sent; no reading.
   */
  measureDemoPac: (theta_hz: number, gamma_hz: number, coupling: number) =>
    request<PACResult & { source: "synthetic" }>(
      "/api/v1/protocols/theta-gamma/demo/pac",
      { method: "POST", body: JSON.stringify({ theta_hz, gamma_hz, coupling }) },
      true,
    ),

  /** The named theta–gamma coupling modes (memory encoding, attention, …). */
  thetaGammaModes: () =>
    request<{ modes: Record<string, ThetaGammaMode> }>(
      "/api/v1/protocols/theta-gamma/modes",
      {},
      true,
    ),

  /** Aggregate practice metrics over a time range (real, ORM-backed). */
  analyticsMetrics: (timeRange: string) =>
    request<AnalyticsMetrics>(
      `/api/v1/analytics/metrics?time_range=${encodeURIComponent(timeRange)}`,
      {},
      true,
    ),

  /** The half-over-half trend direction for a metric (duration | completion). */
  analyticsTrend: (metric: "duration" | "completion") =>
    request<AnalyticsTrend>(`/api/v1/analytics/trends?metric=${metric}`, {}, true),

  /** The caller's practice goals with progress toward each target. */
  analyticsGoals: () =>
    request<{ goals: AnalyticsGoal[] }>("/api/v1/analytics/goals", {}, true),

  /** The caller's personalised insights (generated from their own sessions). */
  analyticsInsights: (limit = 10) =>
    request<{ insights: AnalyticsInsight[] }>(
      `/api/v1/analytics/insights?limit=${limit}`,
      {},
      true,
    ),

  /** Dismiss an insight so it no longer surfaces. */
  dismissInsight: (insightId: string) =>
    request<{ dismissed: boolean }>(
      `/api/v1/analytics/insights/${encodeURIComponent(insightId)}/dismiss`,
      { method: "POST" },
      true,
    ),

  /** Time-bucketed chart data for the dashboard (line | bar | area). */
  analyticsChart: (
    metric: ChartMetric,
    timeRange: ChartRange,
    chartType: "line" | "bar" | "area" = "bar",
  ) =>
    request<AnalyticsChart>(
      "/api/v1/analytics/charts",
      {
        method: "POST",
        body: JSON.stringify({ chart_type: chartType, metric, time_range: timeRange }),
      },
      true,
    ),

  /** The caller's own past sessions, newest first (owner-scoped server-side). */
  listSessions: (limit = 50) =>
    request<SessionSummary[]>(`/api/v1/sessions?limit=${limit}`, {}, true),

  /** The full recorded timeline for one of the caller's sessions, for replay. */
  sessionRecording: (sessionId: string) =>
    request<SessionRecording>(
      `/api/v1/sessions/${encodeURIComponent(sessionId)}/recording`,
      {},
      true,
    ),

  /** Permanently delete one of the caller's sessions and its recording. */
  deleteSession: (sessionId: string) =>
    request<{ status: string }>(
      `/api/v1/sessions/${encodeURIComponent(sessionId)}`,
      { method: "DELETE" },
      true,
    ),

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

  /**
   * The extended cosmic catalogue, optionally filtered by body type and/or
   * scale. Ecliptic positions are computed from each body's J2000 coordinates.
   */
  cosmicBodies: (bodyType?: string, scale?: string) => {
    const params = new URLSearchParams();
    if (bodyType) params.set("body_type", bodyType);
    if (scale) params.set("scale", scale);
    const query = params.toString();
    return request<{ count: number; bodies: CosmicBody[]; disclaimer: string }>(
      `/api/v1/cosmic/catalogue/bodies${query ? `?${query}` : ""}`,
      {},
      true,
    );
  },

  /** A single catalogue body by key, with its computed ecliptic position. */
  cosmicBody: (key: string) =>
    request<CosmicBody>(
      `/api/v1/cosmic/catalogue/body/${encodeURIComponent(key)}`,
      {},
      true,
    ),

  /** Catalogue bodies binned by zodiac sign from their computed longitudes. */
  cosmicZodiac: () =>
    request<{ positions: Record<string, ZodiacBody[]>; disclaimer: string }>(
      "/api/v1/cosmic/catalogue/zodiac",
      {},
      true,
    ),

  /** Pulsar rotation frequencies and harmonics inside the 0.5–100 Hz band. */
  cosmicMetronome: () =>
    request<{ frequencies: number[] }>(
      "/api/v1/cosmic/catalogue/metronome",
      {},
      true,
    ),

  /** Catalogue counts by body type and structural scale. */
  cosmicStatistics: () =>
    request<CosmicStatistics>("/api/v1/cosmic/catalogue/statistics", {}, true),

  /** The Sun's approximate position within the galaxy. */
  cosmicGalacticPosition: () =>
    request<GalacticPosition>(
      "/api/v1/cosmic/catalogue/galactic-position",
      {},
      true,
    ),

  /** Versioned COSMIC source custody, licence, and availability declarations. */
  cosmicProvenanceSources: (layer?: CosmicDataLayer) => {
    const query = layer ? `?layer=${encodeURIComponent(layer)}` : "";
    return request<{ count: number; sources: CosmicSource[] }>(
      `/api/v1/cosmic/catalogue/provenance/sources${query}`,
      {},
      true,
    );
  },

  /** Typed COSMIC records, optionally filtered by evidence layer and subject. */
  cosmicProvenanceRecords: (layer?: CosmicDataLayer, subjectId?: string) => {
    const params = new URLSearchParams();
    if (layer) params.set("layer", layer);
    if (subjectId) params.set("subject_id", subjectId);
    const query = params.toString();
    return request<{ count: number; records: CosmicRecord[] }>(
      `/api/v1/cosmic/catalogue/provenance/records${query ? `?${query}` : ""}`,
      {},
      true,
    );
  },
};
