// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Typed client for personal N-of-1 Experiment Studio

import { authenticatedJson } from "@/lib/api";

const STUDIES = "/api/v1/self-tracking-studies";

/** Lifecycle state of a frozen personal study. */
export type StudyStatus = "active" | "completed" | "stopped";
/** Opaque condition labels used by the prespecified analysis. */
export type ConditionCode = "baseline" | "A" | "B";
/** Phase represented by one row of the frozen schedule. */
export type PeriodPhase = "baseline" | "washout" | "intervention";

/** Exact programme version available from the programme registry. */
export interface ProgrammeVersion {
  programme_id: string;
  version: string;
  name: string;
  content_sha256: string;
  lifecycle: "draft" | "active" | "withdrawn" | "superseded";
}

/** Programme identity used to discover its exact versions. */
export interface Programme {
  programme_id: string;
  title: string;
}

/** Qualification claim used to establish current programme eligibility. */
export interface QualificationClaim {
  qualification_id: string;
  status: string;
  target: { protocol_id: string; protocol_version: string };
}

/** Human-readable outcome definition in a frozen registry revision. */
export interface OutcomeDefinition {
  outcome_id: string;
  label: string;
  unit: string;
}

/** Outcome registry revision and its prespecified analyses. */
export interface OutcomeRegistry {
  registry_id: string;
  revision: number;
  outcomes: OutcomeDefinition[];
  analyses: Array<{
    endpoints: Array<{ outcome_id: string; purpose: string }>;
  }>;
}

/** Active programme version paired with its current qualification. */
export interface ProgrammeOption extends ProgrammeVersion {
  qualification_id: string;
}

/** Eligible programme versions and outcome registries for study creation. */
export interface ExperimentPrerequisites {
  programmes: ProgrammeOption[];
  registries: OutcomeRegistry[];
}

/** Programme and qualification evidence frozen into a study protocol. */
export interface FrozenProgramme {
  programme_id: string;
  version: string;
  name: string;
  content_sha256: string;
  qualification_id: string;
  qualification_version: number;
  qualification_sha256: string;
}

/** One immutable baseline, washout, or intervention schedule row. */
export interface PeriodPlan {
  period_index: number;
  cycle_index: number | null;
  phase: PeriodPhase;
  condition: ConditionCode | null;
  start_day: number;
  end_day: number;
  analysis_starts_day: number | null;
}

/** Content-addressed personal protocol frozen before assignment. */
export interface StudyProtocol {
  study_id: string;
  title: string;
  authority: "general_self_tracking";
  programme_a: FrozenProgramme;
  programme_b: FrozenProgramme;
  outcome_registry: {
    registry_id: string;
    revision: number;
    primary_outcome_id: string;
    primary_outcome_label: string;
    unit: string;
    direction: string;
  };
  baseline_days: number;
  period_days: number;
  washout_days: number;
  early_measurement_exclusion_days: number;
  cycles: number;
  minimum_adherence: number;
  masking: "open_label_self_administered";
  protocol_sha256: string;
  schedule: PeriodPlan[];
  created_at: string;
}

/** Immutable outcome or missingness record for one measurable period. */
export interface PeriodObservation {
  protocol_sha256: string;
  adherence: number;
  outcome_value: number | null;
  missing_reason: string | null;
  note: string | null;
  period_index: number;
  recorded_at: string;
}

/** Append-only deviation, adverse event, stop, or safety-veto record. */
export interface StudyEvent {
  event_id: string;
  kind: "deviation" | "adverse_event" | "manual_stop" | "safety_veto";
  description: string;
  period_index: number | null;
  severity: string | null;
  occurred_at: string;
}

/** Complete owner-visible state of one personal study. */
export interface StudySnapshot {
  protocol: StudyProtocol;
  status: StudyStatus;
  observations: PeriodObservation[];
  events: StudyEvent[];
  stopped_reason: string | null;
  updated_at: string;
}

/** Current fail-closed decision for the next incomplete period. */
export interface AssignmentEligibility {
  eligible: boolean;
  period: PeriodPlan | null;
  veto_reasons: string[];
  safety_checked_at: string;
}

/** Within-person descriptive result with an explicit claim ceiling. */
export interface StudyAnalysis {
  study_id: string;
  status: "insufficient_data" | "descriptive_complete";
  unit: string;
  mean_difference_b_minus_a: number | null;
  exact_randomization_p_value: number | null;
  analyzable_cycles: number;
  carryover_handling: string;
  limitations: string[];
  claim_ceiling: "within_person_descriptive_comparison";
}

/** User choices accepted once before the server freezes a protocol. */
export interface StudyCreateInput {
  title: string;
  programme_a: {
    programme_id: string;
    version: string;
    qualification_id: string;
  };
  programme_b: {
    programme_id: string;
    version: string;
    qualification_id: string;
  };
  outcome_registry_id: string;
  primary_outcome_id: string;
  baseline_days: number;
  period_days: number;
  washout_days: number;
  early_measurement_exclusion_days: number;
  cycles: number;
  minimum_adherence: number;
  limitations_acknowledged: true;
}

async function prerequisites(): Promise<ExperimentPrerequisites> {
  const [programmes, qualifications, registries] = await Promise.all([
    authenticatedJson<Programme[]>("/api/v1/programmes"),
    authenticatedJson<QualificationClaim[]>("/api/v1/qualification/claims"),
    authenticatedJson<OutcomeRegistry[]>("/api/v1/outcome-registries"),
  ]);
  const versions = (
    await Promise.all(
      programmes.map((programme) =>
        authenticatedJson<ProgrammeVersion[]>(
          `/api/v1/programmes/${encodeURIComponent(programme.programme_id)}/versions`,
        ),
      ),
    )
  ).flat();
  const eligible = versions.flatMap((version) => {
    const qualification = qualifications.find(
      (claim) =>
        claim.status === "qualified" &&
        claim.target.protocol_id === version.programme_id &&
        claim.target.protocol_version === version.version,
    );
    return version.lifecycle === "active" && qualification
      ? [{ ...version, qualification_id: qualification.qualification_id }]
      : [];
  });
  return { programmes: eligible, registries };
}

/** Authenticated client for the complete personal-study lifecycle. */
export const experimentStudioApi = {
  prerequisites,
  listStudies: () => authenticatedJson<StudySnapshot[]>(STUDIES),
  createStudy: (body: StudyCreateInput) =>
    authenticatedJson<StudySnapshot>(STUDIES, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  getStudy: (studyId: string) =>
    authenticatedJson<StudySnapshot>(`${STUDIES}/${encodeURIComponent(studyId)}`),
  nextAssignment: (studyId: string) =>
    authenticatedJson<AssignmentEligibility>(
      `${STUDIES}/${encodeURIComponent(studyId)}/next-assignment`,
    ),
  recordObservation: (
    studyId: string,
    periodIndex: number,
    body: {
      protocol_sha256: string;
      adherence: number;
      outcome_value?: number;
      missing_reason?: string;
      note?: string;
    },
  ) =>
    authenticatedJson<StudySnapshot>(
      `${STUDIES}/${encodeURIComponent(studyId)}/periods/${periodIndex}/observation`,
      { method: "POST", body: JSON.stringify(body) },
    ),
  addEvent: (
    studyId: string,
    body: {
      protocol_sha256: string;
      kind: "deviation" | "adverse_event" | "manual_stop";
      description: string;
      period_index?: number;
      severity?: "mild" | "moderate" | "severe" | "urgent_help_suggested";
    },
  ) =>
    authenticatedJson<StudySnapshot>(
      `${STUDIES}/${encodeURIComponent(studyId)}/events`,
      { method: "POST", body: JSON.stringify(body) },
    ),
  analysis: (studyId: string) =>
    authenticatedJson<StudyAnalysis>(
      `${STUDIES}/${encodeURIComponent(studyId)}/analysis`,
    ),
  exportStudy: (studyId: string) =>
    authenticatedJson<Record<string, unknown>>(
      `${STUDIES}/${encodeURIComponent(studyId)}/export`,
    ),
};
