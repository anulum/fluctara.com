// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Backend client: privacy choices, data sovereignty and subject rights

/**
 * Types and client methods for the privacy surface: the purpose and retention registry,
 * per-purpose choices and their withdrawal, the owner's view of the body and sensory profile
 * and the transient context with lineage and deletion limits, field redaction, profile
 * corrections, the personal-data export, account erasure, and the context readiness
 * evaluation, which states availability and never a health score.
 *
 * @module
 */
import { announceWithdrawal } from "../privacy-choice";
import { request, requestBlob } from "./transport";

/** Jurisdiction under which a privacy choice is recorded. */
export type PrivacyRegion = "unknown" | "ch" | "eea" | "uk" | "us-ca" | "other";
/** How a choice was made: the user's explicit choice or the browser's Global Privacy Control. */
export type PrivacyDecisionSource = "user.explicit_choice" | "browser.gpc";

/** One processing purpose and the authority it rests on. */
export interface PrivacyPurpose {
  /** Purpose identifier, for example `PUR-ACCOUNT` or `PUR-BIOMETRIC`. */
  id: string;
  /** Display label. */
  label: string;
  /**
   * The authority the purpose rests on, for example `active_explicit_grant` or
   * `service_request_or_contract`.
   */
  grant_mode: string;
  /** Actions the purpose permits: `collect`, `derive`, `use`, `export`, `onward_transfer`. */
  allowed_actions: string[];
  /** What withdrawing the purpose does, for example `stop_and_delete_stored_results`. */
  withdrawal_effect: string;
  /** Retention profile that governs the purpose's data. */
  retention_profile: string;
  /** Whether the purpose is optional for the account. */
  optional: boolean;
  /** Who receives the data. */
  recipients: string[];
  /** Version of this purpose's own notice. A decision is current only under this version. */
  notice_version: string;
}

/** The lifecycle of data under one retention profile. */
export interface PrivacyRetentionProfile {
  /** Retention profile identifier. */
  id: string;
  /** What starts the retention clock. */
  trigger: string;
  /** What happens when the period ends. */
  action: string;
  /** How long the data is kept. */
  period: string;
  /** Whether the profile is approved; an unapproved one is explicitly unresolved. */
  approved: boolean;
}

/** The live, value-free purpose and retention registry. */
export interface PrivacyRegistry {
  /** Version of the registry projection. */
  schema_version: string;
  /** Version of the purpose registry. */
  purpose_registry_version: string;
  /** Version of the retention registry. */
  retention_registry_version: string;
  /** Version of the registry manifest. */
  manifest_version: string;
  /** Every declared purpose. */
  purposes: PrivacyPurpose[];
  /** Every retention profile. */
  retention_profiles: PrivacyRetentionProfile[];
}

/** The current, value-free decision for one purpose. */
export interface PrivacyDecision {
  /** The purpose decided. */
  purpose_id: string;
  /** Notice version the decision was made under. */
  notice_version: string;
  /** Whether the decision grants the purpose. */
  granted: boolean;
  /** Coded outcome of the decision. */
  decision_code: string;
  /** Jurisdiction the decision was recorded under. */
  policy_region: PrivacyRegion;
  /** How the decision was made. */
  decision_source: string;
  /** When the decision expires, or `null`. */
  expires_at: string | null;
  /** Fail-closed state: `missing`, `granted`, `withdrawn` or `expired`. */
  state: "missing" | "granted" | "withdrawn" | "expired";
  /** Notice version the purpose carries now; differs from notice_version after a revision. */
  current_notice_version: string;
  /** When the decision was recorded, as an ISO 8601 timestamp. */
  created_at: string;
}

/** A privacy choice to record. */
export interface PrivacyConsentInput {
  /** The purpose decided. */
  purpose: string;
  /** Whether the purpose is granted. */
  granted: boolean;
  /** Notice version the user saw. */
  notice_version: string;
  /** Jurisdiction to record the choice under. */
  policy_region: PrivacyRegion;
  /** How the choice was made. */
  source?: PrivacyDecisionSource;
  /** How many days the choice lasts before it expires. */
  duration_days?: number;
}

/** Storage state for a personal field, kept distinct from its optional value. */
export type PersonalValueState = "value" | "unknown" | "prefer_not_to_say" | "cleared";

/** One body or sensory field as a profile revision stores it. */
export interface ProfileFieldValue {
  /** Field identifier. */
  field_id: string;
  /** Path of the field in the profile. */
  path: string;
  /** Whether the field holds a value, is unknown, withheld or cleared. */
  state: PersonalValueState;
  /** The value, present only in the `value` state. */
  value: unknown | null;
  /** Where the value came from. */
  provenance: string;
  /** How it was measured, or `null`. */
  measurement_method: string | null;
  /** Confidence label of the value. */
  confidence: string;
  /** When the value took effect, as an ISO 8601 timestamp. */
  effective_at: string;
  /** When the value stops being fresh, or `null`. */
  expires_at: string | null;
  /** The revision this value corrects, or `null`. */
  correction_of_revision: number | null;
}

/** One owner-visible body or sensory field with its catalogue and minimisation rules. */
export interface SovereigntyProfileField extends ProfileFieldValue {
  /** Catalogue category of the field. */
  category: string;
  /** Why the field is collected. */
  explanation: string;
  /** The minimisation rule that applies. */
  minimisation: string;
  /** Values the field accepts. */
  allowed_values: unknown[];
  /** How many hours a value stays fresh. */
  max_freshness_hours: number;
}

/** Immutable body or sensory profile revision, as appending one returns it. */
export interface BodyProfileRevision {
  /** Profile identifier. */
  profile_id: string;
  /** Revision number. */
  revision: number;
  /** Version of the profile schema. */
  schema_version: string;
  /** Notice version the revision was made under. */
  notice_version: string;
  /** The purpose the profile serves. */
  purpose_id: string;
  /** The revision's fields, without catalogue explanations. */
  fields: ProfileFieldValue[];
  /** When the revision was created. */
  created_at: string;
  /** Digest of the previous revision, or `null` for the first. */
  previous_digest: string | null;
  /** Digest of this revision. */
  digest: string;
}

/** Immutable body or sensory profile revision in the owner's sovereignty view. */
export interface SovereigntyProfileRevision {
  /** Profile identifier. */
  profile_id: string;
  /** Revision number. */
  revision: number;
  /** Version of the profile schema. */
  schema_version: string;
  /** Notice version the revision was made under. */
  notice_version: string;
  /** The purpose the profile serves. */
  purpose_id: string;
  /** The revision's fields. */
  fields: SovereigntyProfileField[];
  /** When the revision was created. */
  created_at: string;
  /** Digest of the previous revision, or `null` for the first. */
  previous_digest: string | null;
  /** Digest of this revision. */
  digest: string;
}

/** One transient context observation with source, freshness, quality, and uncertainty. */
export interface ContextObservation {
  /** Field identifier. */
  field_id: string;
  /** Path of the field in the context. */
  path: string;
  /** The purpose the field serves. */
  purpose_id: string;
  /** Whether the field holds a value or is unknown, withheld, cleared or unavailable. */
  state: PersonalValueState | "unavailable";
  /** The value, present only in the `value` state. */
  value: unknown | null;
  /** Where the observation came from. */
  source: string;
  /** Quality label of the observation. */
  quality: string;
  /** When it was observed. */
  observed_at: string;
  /** When it expires; expired observations leave the live snapshot. */
  expires_at: string;
  /** Uncertainty, 0–1, or `null`. */
  uncertainty: number | null;
  /** How it was obtained, or `null`. */
  method: string | null;
  /** Coordinate or reference frame, or `null`. */
  frame_id: string | null;
}

/** One context observation in the owner's sovereignty view, with its policy explained. */
export interface SovereigntyContextField extends ContextObservation {
  /** Why the field is used and how long it stays fresh. */
  explanation: string;
  /** Whether readiness needs this field. */
  required_for_readiness: boolean;
}

/** Immutable transient-context event in the retained digest chain. */
export interface SovereigntyContextEvent {
  /** Context identifier. */
  context_id: string;
  /** Event identifier. */
  event_id: string;
  /** Revision of the context after this event. */
  revision: number;
  /** Version of the context schema. */
  schema_version: string;
  /** Notice version the event was recorded under. */
  notice_version: string;
  /** The observations in the event. */
  fields: SovereigntyContextField[];
  /** When the event was recorded. */
  created_at: string;
  /** When the event expires. */
  expires_at: string;
  /** Digest of the previous event, or `null` for the first. */
  previous_digest: string | null;
  /** Digest of this event. */
  digest: string;
}

/** Value-free evidence that selected fields were redacted from retained records. */
export interface FieldDeletionTombstone {
  /** Tombstone identifier. */
  tombstone_id: string;
  /** Which store the fields were redacted from. */
  domain: "body_profile" | "context_profile";
  /** The redacted fields. */
  field_ids: string[];
  /** Number of retained records redacted. */
  redacted_records: number;
  /** Revision before the redaction. */
  previous_revision: number;
  /** Revision after it. */
  resulting_revision: number;
  /** Digest before the redaction. */
  prior_digest: string;
  /** Digest after it. */
  resulting_digest: string;
  /** When the redaction happened. */
  created_at: string;
}

/** The owner's body and sensory profile with its full revision chain. */
export interface SovereigntyProfileHistory {
  /** Profile identifier. */
  profile_id: string;
  /** The latest revision number. */
  current_revision: number;
  /** Every retained revision. */
  revisions: SovereigntyProfileRevision[];
}

/** The live projection of the context, without expired or cleared observations. */
export interface SovereigntyContextSnapshot {
  /** Context identifier. */
  context_id: string;
  /** Revision projected. */
  revision: number;
  /** When the projection was made. */
  as_of: string;
  /** The live fields. */
  fields: SovereigntyContextField[];
  /** Fields that have no observation. */
  missing_field_ids: string[];
  /** Fields whose observation has expired. */
  expired_field_ids: string[];
}

/** The owner's context stream and its live snapshot. */
export interface SovereigntyContextHistory {
  /** Context identifier. */
  context_id: string;
  /** The latest revision number. */
  current_revision: number;
  /** Every retained event. */
  events: SovereigntyContextEvent[];
  /** The live projection. */
  snapshot: SovereigntyContextSnapshot;
}

/** One consumer of personal data and what resetting it means. */
export interface SovereigntyLineage {
  /** The consumer, for example the personal constraint compiler. */
  consumer: string;
  /** The stores and revisions it reads. */
  sources: Array<{
    /** Store read. */
    domain: string;
    /** Revision read, or `null`. */
    revision: number | null;
  }>;
  /** Whether and where the consumer keeps what it derives. */
  persistence: string;
  /** What changing the sources does to the consumer's output. */
  reset_consequence: string;
  /** What lies beyond reach once copied out. */
  external_copy_boundary: string;
}

/** Owner-visible projection of personal stores, lineage, consent, and deletion limits. */
export interface SovereigntySnapshot {
  /** Version of the projection. */
  schema_version: string;
  /** The body and sensory profile, or `null` when none exists. */
  body_and_sensory_profile: SovereigntyProfileHistory | null;
  /** The context stream, or `null` when none exists. */
  context_profile: SovereigntyContextHistory | null;
  /** Evidence of every field redaction. */
  field_deletion_tombstones: FieldDeletionTombstone[];
  /** The current decision per purpose. */
  consent_decisions: PrivacyDecision[];
  /** What derives data from the personal stores. */
  derived_data_lineage: SovereigntyLineage[];
  /** What deletion reaches and what it does not. */
  deletion_boundaries: Array<{
    /** Where the boundary lies, for example backups. */
    surface: string;
    /** What deletion does there. */
    effect: string;
  }>;
}

/** One field of a profile revision to append. */
export interface ProfileFieldInput {
  /** Field identifier from the allowlist. */
  field_id: string;
  /** Whether the field holds a value, is unknown, withheld or cleared. */
  state: PersonalValueState;
  /** The value, only in the `value` state. */
  value?: unknown;
  /** Where the value came from. */
  provenance: string;
  /** How it was measured, up to 256 characters. */
  measurement_method?: string | null;
  /** Confidence label. */
  confidence: string;
  /** When the value took effect. */
  effective_at: string;
  /** When the value stops being fresh. */
  expires_at?: string | null;
  /** The revision this value corrects. */
  correction_of_revision?: number | null;
}

/** Optimistic-concurrency input for appending a corrected profile revision. */
export interface ProfileRevisionInput {
  /** Key that makes a retried append replay the stored revision. */
  idempotency_key: string;
  /** The current revision the append expects; 0 for the first. */
  expected_revision: number;
  /** Version of the profile schema. */
  schema_version: string;
  /** Notice version the user saw. */
  notice_version: string;
  /** The purpose the profile serves. */
  purpose_id: string;
  /** The fields to record, 1 to 59. */
  fields: ProfileFieldInput[];
}

/** Owner-scoped request to redact selected profile or context fields. */
export interface FieldDeletionInput {
  /** Which store to redact from. */
  domain: "body_profile" | "context_profile";
  /** Key that makes a retried request replay the stored result. */
  idempotency_key: string;
  /** The current revision the request expects. */
  expected_revision: number;
  /** The fields to redact. */
  field_ids: string[];
}

/** Field-redaction result and the resulting compiler-reset obligation. */
export interface FieldDeletionResponse {
  /** What was redacted. */
  deletion: {
    /** Tombstone identifier. */
    tombstone_id: string;
    /** The redacted fields. */
    deleted_field_ids: string[];
    /** Number of profile revisions redacted, for the body profile. */
    redacted_revisions?: number;
    /** Number of context events redacted, for the context profile. */
    redacted_events?: number;
    /** Revision before the redaction. */
    previous_revision: number;
    /** Revision after it. */
    revision: number;
    /** Digest before the redaction. */
    prior_digest: string;
    /** Digest after it. */
    digest: string;
    /** When it happened. */
    created_at: string;
  };
  /** The consequence for compiled results that used the redacted values. */
  compiler_reset: {
    /** Always `true`. */
    required: true;
    /** Why a reset is needed. */
    reason: string;
    /** What the reset means for earlier compiler requests. */
    consequence: string;
    /** What cannot be retracted remotely. */
    external_copy_boundary: string;
  };
}

/** Value-free status for one component of a privacy-rights operation. */
export interface RightsComponentReceipt {
  /** The component, for example one store. */
  component_id: string;
  /** What happened to the component's data. */
  component_status: "completed" | "retained" | "delayed" | "failed" | "not_applicable";
  /** Coded action taken. */
  action_code: string;
  /** Number of records concerned. */
  record_count: number;
  /** When a delayed or retained component is reviewed next, or `null`. */
  next_review_at?: string | null;
  /** Coded exception, or `null`. */
  exception_code?: string | null;
}

/** Durable privacy-rights job result, component receipt, and bounded artefacts. */
export interface RightsOperationResponse {
  /** The rights job. */
  job: {
    /** Job identifier. */
    job_id: string;
    /** The operation, for example erasure. */
    operation: string;
    /** Job status. */
    status: string;
  };
  /** The value-free receipt of the job. */
  receipt: {
    /** Overall status. */
    status: string;
    /** Digest of the receipt. */
    receipt_digest: string;
    /** One receipt per component. */
    components: RightsComponentReceipt[];
  };
  /** Bounded artefacts the job produced. */
  artifacts: Record<string, unknown>;
}

/** Transparent live context decision without an opaque health score. */
export interface ReadinessInputs {
  /** Context identifier. */
  context_id: string;
  /** Context revision evaluated. */
  revision: number;
  /** `blocked` by a safety input, `insufficient`, `caution` or `available`. */
  state: "blocked" | "insufficient" | "caution" | "available";
  /** Why the state was reached. */
  reasons: string[];
  /** The context observations evaluated, without the sovereignty view's explanations. */
  fields: ContextObservation[];
  /** Required fields without an observation. */
  missing_field_ids: string[];
  /** Fields whose observation has expired. */
  expired_field_ids: string[];
  /** Whether a user stop dominated the decision. */
  user_stop_active: boolean;
  /** Contraindications considered. */
  contraindication_refs: string[];
  /** Always `null`: no health or efficacy score is computed. */
  score: null;
}

/** Whether biometric readings may be submitted now. */
export interface BiometricCollectionCheck {
  /** Whether the current account may submit biometric readings now. */
  allowed: boolean;
}

/** The outcome of withdrawing a choice. */
export interface PrivacyWithdrawal {
  /** Whether a choice was withdrawn. */
  withdrawn: boolean;
}

/** Client methods for the privacy routes, merged into the shared `api` object. */
export const privacyApi = {
  /** The live purpose and retention registry; readable without a session. */
  privacyRegistry: () => request<PrivacyRegistry>("/api/v1/privacy/registry"),

  /** Check the current processing decision without transmitting any journal values. */
  checkBiometricCollection: () =>
    request<BiometricCollectionCheck>(
      "/api/v1/privacy/processing/check",
      { method: "POST", body: JSON.stringify({ purpose: "PUR-BIOMETRIC", action: "collect" }) },
      true,
    ),

  /** The caller's current decision for every purpose. */
  privacyConsents: () => request<PrivacyDecision[]>("/api/v1/privacy/consent", {}, true),

  /** Record a choice; withdrawing the biometric purpose is announced to every open tab. */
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
    const answer = await request<PrivacyWithdrawal>(
      `/api/v1/privacy/consent/withdraw/${encodeURIComponent(purpose)}`,
      { method: "POST" },
      true,
    );
    announceWithdrawal(purpose);
    return answer;
  },

  /** The caller's personal stores, lineage, decisions and deletion limits. */
  privacySovereignty: () =>
    request<SovereigntySnapshot>("/api/v1/privacy/sovereignty", {}, true),

  /** Redact selected profile or context fields; earlier compiler requests become stale. */
  deletePrivacyFields: (body: FieldDeletionInput) =>
    request<FieldDeletionResponse>(
      "/api/v1/privacy/sovereignty/field-deletions",
      { method: "POST", body: JSON.stringify(body) },
      true,
    ),

  /** Append a corrected body or sensory profile revision under optimistic revision control. */
  appendBodyProfileRevision: (body: ProfileRevisionInput) =>
    request<BodyProfileRevision>(
      "/api/v1/body-profile/revisions",
      { method: "POST", body: JSON.stringify(body) },
      true,
    ),

  /** Download the machine-readable or human-readable export of the caller's personal data. */
  downloadPrivacyExport: (format: "machine" | "human") =>
    requestBlob(
      `/api/v1/privacy/sovereignty/export?format=${format}&idempotency_key=web-${format}-${Date.now()}`,
    ),

  /** Start erasure of the caller's account data; the receipt reports each component. */
  deletePrivacyAccount: (idempotencyKey: string) =>
    request<RightsOperationResponse>(
      `/api/v1/privacy/data?idempotency_key=${encodeURIComponent(idempotencyKey)}`,
      { method: "DELETE" },
      true,
    ),

  /** Evaluate one context revision into a transparent readiness state, never a score. */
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
};
