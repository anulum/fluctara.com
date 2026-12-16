// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Typed client for personal N-of-1 Experiment Studio

import { authenticatedFetch, authenticatedJson } from "@/lib/api";

const STUDIES = "/api/v1/self-tracking-studies";

/** Lifecycle state of a frozen personal study. */
export type StudyStatus = "active" | "completed" | "stopped";
/** Opaque condition labels used by the prespecified analysis; ``concealed`` in a double-blind study. */
export type ConditionCode = "baseline" | "A" | "B" | "concealed";
/** Open-label programme comparison, or double-blind active beat versus matched sham. */
export type StudyMasking = "open_label_self_administered" | "double_blind_active_sham";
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

/** Binaural beat a double-blind study plays: arm A active, arm B its matched sham. */
export interface AudioPreset {
  /** Carrier in Hz, 100 to 1000 in 0.5 Hz steps. */
  carrier_hz: number;
  /** Binaural beat in Hz, 1 to 30 in 0.5 Hz steps. */
  beat_hz: number;
  /** Minutes the player repeats the period's loop, 5 to 60. */
  session_minutes: number;
}

/** An audio preset frozen into a protocol with the renderer that plays it. */
export interface FrozenAudioPreset extends AudioPreset {
  /** Renderer that plays both arms. */
  renderer: "active_sham_loop_v1";
  /** Sample rate of the rendered loop in Hz. */
  sample_rate_hz: number;
  /** Length of the seamless loop the player repeats, in seconds. */
  loop_seconds: number;
  /** Integrated loudness both arms are scaled to, in LUFS. */
  target_lufs: number;
  /** True-peak ceiling both arms stay below, in dBTP. */
  true_peak_ceiling_dbtp: number;
}

/** Today's opaque permission to fetch one double-blind period's sound. */
export interface PlaybackTicket {
  /** Opaque HMAC that names no arm. */
  ticket_id: string;
  /** The intervention period the ticket opens. */
  period_index: number;
  /** The study day the ticket is valid on. */
  study_day: number;
  /** Minutes the player repeats the loop for. */
  session_minutes: number;
  /** When the ticket stops being accepted (end of the study day). */
  expires_at: string;
}

/** A stored confirmation that a double-blind period's session was played. */
export interface PlaybackReceipt {
  /** The ticket the session was played with. */
  ticket_id: string;
  /** Seconds actually played, as the player counted them. */
  listened_seconds: number;
  /** The period the confirmation unlocks. */
  period_index: number;
  /** When the server stored the confirmation. */
  confirmed_at: string;
}

/** The arms of a completed or stopped double-blind study, with the nonce of its commitment. */
export interface AllocationReveal {
  /** Arm of each intervention period in schedule order: ``A`` active, ``B`` sham. */
  conditions: ("A" | "B")[];
  /** Secret drawn with the allocation; with the arms it reproduces the commitment. */
  nonce: string;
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
  /** Present in an open-label study only. */
  programme_a?: FrozenProgramme;
  /** Present in an open-label study only. */
  programme_b?: FrozenProgramme;
  /** Present in a double-blind study only. */
  audio?: FrozenAudioPreset;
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
  masking: StudyMasking;
  /** SHA-256 of the concealed allocation and its nonce, in a double-blind study. */
  allocation_commitment_sha256?: string;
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
  /** Confirmed playbacks of a double-blind study's periods. */
  playbacks?: PlaybackReceipt[];
  /** The revealed allocation, once a double-blind study is completed or stopped. */
  allocation?: AllocationReveal;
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
  /** Omitted for an open-label study. */
  masking?: StudyMasking;
  /** Required for an open-label study, absent from a double-blind one. */
  programme_a?: {
    programme_id: string;
    version: string;
    qualification_id: string;
  };
  /** Required for an open-label study, absent from a double-blind one. */
  programme_b?: {
    programme_id: string;
    version: string;
    qualification_id: string;
  };
  /** Required for a double-blind study. */
  audio?: AudioPreset;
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

/** Names of a study's two arms: its programmes, or the active beat and its matched sham. */
export function armNames(protocol: StudyProtocol): { a: string; b: string } {
  if (protocol.audio) {
    return {
      a: `Active ${protocol.audio.beat_hz} Hz beat on ${protocol.audio.carrier_hz} Hz`,
      b: "matched sham",
    };
  }
  return { a: protocol.programme_a?.name ?? "Programme A", b: protocol.programme_b?.name ?? "Programme B" };
}

/**
 * Whether a revealed allocation is the one the protocol committed to at creation.
 *
 * The server hashes the canonical JSON of the arms and the nonce with sorted keys and no spaces;
 * ``JSON.stringify`` of ``{conditions, nonce}`` gives the same bytes.
 */
export async function allocationMatchesCommitment(
  protocol: StudyProtocol,
  allocation: AllocationReveal,
): Promise<boolean> {
  const canonical = JSON.stringify({ conditions: allocation.conditions, nonce: allocation.nonce });
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return hex === protocol.allocation_commitment_sha256;
}

/** Fetch a double-blind period's concealed sound, a WAV loop that names no arm. */
async function blindedAudio(studyId: string, periodIndex: number, ticketId: string): Promise<Blob> {
  const response = await authenticatedFetch(
    `${STUDIES}/${encodeURIComponent(studyId)}/periods/${periodIndex}/blinded-audio?ticket=${encodeURIComponent(ticketId)}`,
  );
  if (!response.ok) {
    let detail = `The session sound could not be loaded (${response.status})`;
    try {
      const body = (await response.json()) as { detail?: unknown };
      if (typeof body.detail === "string") detail = body.detail;
    } catch {
      // Keep the bounded status message for a non-JSON answer.
    }
    throw new Error(detail);
  }
  return response.blob();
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
  /** Issue today's opaque ticket for a double-blind study's current intervention period. */
  playbackTicket: (studyId: string, periodIndex: number) =>
    authenticatedJson<PlaybackTicket>(
      `${STUDIES}/${encodeURIComponent(studyId)}/periods/${periodIndex}/playback-ticket`,
      { method: "POST" },
    ),
  /** Fetch a double-blind period's concealed sound with today's ticket. */
  blindedAudio,
  /** Confirm today's session of a double-blind period, which unlocks its record. */
  confirmPlayback: (
    studyId: string,
    periodIndex: number,
    body: { ticket_id: string; listened_seconds: number },
  ) =>
    authenticatedJson<PlaybackReceipt>(
      `${STUDIES}/${encodeURIComponent(studyId)}/periods/${periodIndex}/playback`,
      { method: "POST", body: JSON.stringify(body) },
    ),
};
