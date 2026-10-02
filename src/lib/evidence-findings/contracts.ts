// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Evidence finding wire contracts

/** Existing descriptive finding kinds; none implies a clinical conclusion. */
export const kinds = ["null_result", "worsening_observation", "intolerance_report", "non_adherence", "device_artifact", "subgroup_difference", "protocol_deviation", "contradictory_replication", "withdrawal", "safety_signal"] as const;
/** Declared method of obtaining the observation. */
export const bases = ["participant_report", "device_observation", "protocol_audit", "prespecified_analysis", "replication_result", "operator_review"] as const;
/** Review priorities; urgent_review is not emergency adjudication. */
export const concerns = ["informational", "review", "urgent_review"] as const;
/** Declared source categories; the service verifies exact graph membership. */
export const sourceTypes = ["evidence_graph_object", "self_tracking_event", "outcome_registry_analysis", "qualification_record", "delivery_receipt", "external_replication"] as const;
/** Descriptive directions; null_result requires null. */
export const directions = ["null", "improved", "worsened", "different", "not_assessed"] as const;
/** Whether the caller reports missing observations. */
export const missingnessStates = ["complete", "partial", "missing", "not_applicable"] as const;
/** Caller-declared adherence, independent of measured delivery. */
export const adherenceStates = ["adherent", "partial", "non_adherent", "unknown", "not_applicable"] as const;
/** Immutable lifecycle states returned by the service. */
export const lifecycles = ["active", "corrected", "withdrawn", "pseudonymised_by_rights_request"] as const;

/** Refuse optional create IDs that the existing single-segment API cannot address.
 * @param id Caller-selected identity or null for the server-generated identity.
 * @throws A fixed refusal for slashes, URL dot segments or reserved report paths.
 */
export function requireAddressableCreateId(id: string | null): void {
  if (id !== null && /\/|^(?:\.{1,2}|aggregate|impact-summary)$/u.test(id)) throw new Error("This finding ID cannot be addressed by the current API");
}
/** Read-only policy proposals; no action is performed by the report. */
export const actions = ["promotion_hold", "safety_review_proposed", "analysis_qualification_review", "no_positive_evidence", "interpretation_limited"] as const;
/** Optional declared versioned links; these links are not independently verified. */
export const referenceKeys = ["programme", "protocol", "qualification", "setup", "delivery_receipt", "outcome_registry", "claim"] as const;

/** Exact versioned reference. */
export interface Reference {
  /** Existing object identifier. */
  object_id: string;
  /** Exact declared version. */
  version: string;
}
/** Source object inside the authenticated owned graph. */
export interface Source extends Reference {
  /** Caller-declared category, not a new qualification. */
  source_type: typeof sourceTypes[number];
  /** Exact graph object digest. */
  sha256: string;
}
/** Exact evidence graph identity. */
export interface GraphReference {
  /** Owned graph identifier. */
  graph_id: string;
  /** Source graph revision, not the finding revision. */
  revision: number;
  /** Exact authenticated revision digest returned by the server. */
  sha256: string;
}
/** Bounded structured caller observation. */
export interface Observation {
  /** Reported direction. */
  direction: typeof directions[number];
  /** Optional measurement unit. */
  unit: string | null;
  /** Optional expected category. */
  expected_category: string | null;
  /** Optional observed category. */
  observed_category: string | null;
  /** Declared completeness. */
  missingness: typeof missingnessStates[number];
  /** Declared adherence. */
  adherence: typeof adherenceStates[number];
  /** Short structured reason, excluding identifying or clinical narratives. */
  reason_code: string;
  /** Caller declaration about a prespecified endpoint. */
  affects_prespecified_endpoint: boolean;
}
/** Complete shared create/correction content, including all optional links. */
export interface Content {
  /** Optional declared programme reference, not independent verification. */
  programme: Reference | null;
  /** Optional declared protocol reference, not independent qualification. */
  protocol: Reference | null;
  /** Optional declared qualification record link. */
  qualification: Reference | null;
  /** Optional declared setup version. */
  setup: Reference | null;
  /** Optional declared delivery receipt link; delivery is not inferred here. */
  delivery_receipt: Reference | null;
  /** Optional declared outcome registry link. */
  outcome_registry: Reference | null;
  /** Optional declared claim link; this finding cannot promote the claim. */
  claim: Reference | null;
  /** Pseudonym derived from the selected owned graph. */
  subject_ref: string;
  /** Descriptive finding category. */
  kind: typeof kinds[number];
  /** Declared source of the observation. */
  basis: typeof bases[number];
  /** Review priority. */
  concern_level: typeof concerns[number];
  /** Occurrence time including its UTC offset. */
  occurred_at: string;
  /** Exact non-missing source object. */
  source: Source;
  /** Exact selected graph revision. */
  evidence_graph: GraphReference;
  /** Structured reported observation. */
  observation: Observation;
  /** Required only for a contradictory replication. */
  contradicts_finding_id: string | null;
}
/** Complete predecessor-linked server revision. */
export interface Finding extends Content {
  /** Admitted wire version. */
  schema: "fluctara.evidence-finding.v1";
  /** Owner-scoped finding identity. */
  finding_id: string;
  /** Immutable revision number. */
  revision: number;
  /** Recorded actor; this field does not assert the account owner. */
  operator_id: string;
  /** Server recording time. */
  recorded_at: string;
  /** Absent only for the first revision. */
  previous_revision_sha256: string | null;
  /** Server predecessor MAC; the browser does not independently verify it. */
  previous_revision_mac: string;
  /** Absent only for the first revision. */
  correction_reason: string | null;
  /** Current descriptive lifecycle. */
  lifecycle: typeof lifecycles[number];
  /** Canonical server finding digest. */
  finding_sha256: string;
  /** Server revision MAC. */
  revision_mac: string;
}
/** Idempotent create request. */
export interface Create extends Content {
  /** Optional chosen identifier; null asks the server to generate one. */
  finding_id: string | null;
  /** Retained for explicit retries of the exact same content. */
  idempotency_key: string;
}
/** Compare-and-set content correction. */
export interface Correction extends Content {
  /** Expected current revision. */
  expected_revision: number;
  /** Expected current digest. */
  expected_sha256: string;
  /** Structured correction reason. */
  correction_reason: string;
}
/** Explicit withdrawal or rights tombstone request. */
export interface LifecycleChange {
  /** Expected current revision. */
  expected_revision: number;
  /** Expected current digest. */
  expected_sha256: string;
  /** Structured reason for the explicit action. */
  reason_code: string;
}
/** Only the source-selection projection used by the form. */
export interface GraphSource extends GraphReference {
  /** Owned graph pseudonym. */
  subject_ref: string;
  /** Exact available source choices; missing objects remain visibly unavailable. */
  objects: GraphObject[];
}
/** Graph object source-selection projection. */
export interface GraphObject extends Reference {
  /** Existing graph object kind. */
  kind: string;
  /** Original availability state. */
  state: "present" | "missing" | "withdrawn";
  /** Missing objects have no digest. */
  digest: string | null;
}
/** Deterministic proposals with no mutation authority. */
export interface Impact {
  /** Exact referenced findings. */
  finding_ids: string[];
  /** Proposed reviews and interpretation limits. */
  actions: typeof actions[number][];
  /** This report cannot mutate a claim or send a notification. */
  mutation_authority: "none";
}
/** Privacy-thresholded aggregate cell. */
export interface Cell {
  /** Reported finding kind. */
  kind: typeof kinds[number];
  /** Hidden along with counts when suppressed. */
  protocol_version: string | null;
  /** Hidden along with counts when suppressed. */
  setup_version: string | null;
  /** Includes complementary suppression. */
  suppressed: boolean;
  /** Finding count, never fabricated zero when hidden. */
  finding_count: number | null;
  /** Distinct pseudonyms, never identifying subjects. */
  distinct_subjects: number | null;
  /** Fraction of findings; not person prevalence or efficacy. */
  proportion: number | null;
}
/** Complete bounded aggregate report. */
export interface Aggregate {
  /** Configured threshold, from five to one hundred. */
  minimum_distinct_subjects: number;
  /** Whether the entire report is hidden. */
  suppressed: boolean;
  /** Hidden when the report is suppressed. */
  total_findings: number | null;
  /** Hidden when the report is suppressed. */
  total_distinct_subjects: number | null;
  /** Cells preserve their own independent suppression. */
  cells: Cell[];
}
/** Server integrity-verification receipt. */
export interface Integrity {
  /** Verified owner-scoped finding. */
  finding_id: string;
  /** Literal success; a failed check is an HTTP refusal. */
  valid: true;
  /** Number of verified immutable revisions. */
  verified_revisions: number;
  /** Verified current digest. */
  head_sha256: string;
}
/** Explicit owner export; all original history remains present. */
export interface Export {
  /** Exported finding. */
  finding_id: string;
  /** Complete chronological immutable history. */
  history: Finding[];
}
