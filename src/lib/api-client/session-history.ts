// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Backend client: the owner's compiled-session history

/**
 * Types and client methods for `/api/v1/session-history`: privacy-minimised records of
 * compiled sessions bound to their delivery receipts, value-free comparison, exact
 * reconstruction that never starts output, append-only annotations and corrections,
 * redaction with tombstones, offline synchronisation and the owner export. A record is a
 * retrospective association, never proof of efficacy.
 *
 * @module
 */
import type { PersonalConstraintResult, RegisteredConstraintCompileInput } from "./personalization";
import { request } from "./transport";

/** User-authored observation retained as an append-only session-history revision. */
export interface SessionHistoryAnnotation {
  /** Annotation identifier. */
  annotation_id: string;
  /** `outcome` (with a value and unit), `adverse` (with a severity) or `note`. */
  kind: "outcome" | "adverse" | "note";
  /** The observation in the user's words, up to 2,000 characters. */
  summary: string;
  /** When it was observed, as an ISO 8601 UTC timestamp. */
  observed_at: string;
  /** Outcome value, present with its unit on outcome annotations only. */
  outcome_value: number | null;
  /** Unit of the outcome value, or `null`. */
  outcome_unit: string | null;
  /** Non-diagnostic severity, on adverse annotations only. */
  severity: "mild" | "moderate" | "severe" | null;
  /** The annotation this one corrects, or `null`. */
  correction_of: string | null;
  /** The annotation that corrected this one, or `null` while it is current. */
  corrected_by: string | null;
  /** When the annotation was stored, as an ISO 8601 UTC timestamp. */
  created_at: string;
}

/** The current, conservative decision whether a historical setup can be reconstructed. */
export interface SessionHistoryReplayDecision {
  /** Whether the setup can be reconstructed now. */
  eligible: boolean;
  /** Why it can or cannot be. */
  reasons: string[];
}

/** Privacy-minimised original compiled-session record and current replay decision. */
export interface SessionHistoryEntry {
  /** Record identifier. */
  history_id: string;
  /** Revision of the record, from 1; annotations and deletion raise it. */
  revision: number;
  /** Always `original`: the record is the compiled setup as it was. */
  data_label: "original";
  /** The programme compiled. */
  programme_id: string;
  /** Version of that programme. */
  programme_version: string;
  /** Profile revision used. */
  profile_revision: number;
  /** Context revision used. */
  context_revision: number;
  /** The candidate selected. */
  candidate_id: string;
  /** The device compiled for. */
  device_id: string;
  /** Capability descriptor revision used. */
  capability_revision: number;
  /** Qualification used. */
  qualification_id: string;
  /** Version of that qualification. */
  qualification_version: number;
  /** The delivery receipt the record is bound to. */
  receipt_id: string;
  /** That receipt's reconciliation status. */
  receipt_status: "complete" | "partial";
  /** Digest of the constraint decision. */
  constraint_sha256: string;
  /** Digest of the compiled IR. */
  ir_sha256: string;
  /** Instant the compilation applied to, as an ISO 8601 UTC timestamp. */
  compile_at: string;
  /** When the record was created. */
  created_at: string;
  /** When the record last changed. */
  updated_at: string;
  /** The current annotations. */
  annotations: SessionHistoryAnnotation[];
  /** Every annotation revision, corrected ones included. */
  annotation_history: SessionHistoryAnnotation[];
  /** Whether the setup can be reconstructed now. */
  replay: SessionHistoryReplayDecision;
  /** Always states that the record is a retrospective association, not proof of efficacy. */
  association_boundary: "retrospective_association_not_efficacy_proof";
}

/** Opaque-cursor page; absence of a cursor means no older retained rows. */
export interface SessionHistoryPage {
  /** Records on this page. */
  items: SessionHistoryEntry[];
  /** Cursor for the next, older page, or `null` when there is none. */
  next_cursor: string | null;
  /** Start of the history that the plan shows, or `null` when everything is shown. */
  shown_since?: string | null;
  /** Stored records from before that start; the export has them. Absent on older servers. */
  older_entries?: number;
}

/** One value-free field difference between two records. */
export interface SessionHistoryDifference {
  /** The field that differs. */
  field: string;
  /** Its value in the left record. */
  left: string | number;
  /** Its value in the right record. */
  right: string | number;
}

/** Value-free comparison between two owned original records. */
export interface SessionHistoryComparison {
  /** The left record. */
  left_history_id: string;
  /** The right record. */
  right_history_id: string;
  /** Fields that differ. */
  differences: SessionHistoryDifference[];
  /** Number of annotations the two records share. */
  shared_annotations: number;
  /** Always states that no causal conclusion is drawn. */
  conclusion: "comparison_only_no_causal_inference";
}

/** Reconstructed compiler output; the endpoint never starts physical delivery. */
export interface SessionHistoryReplay {
  /** The record reconstructed. */
  source_history_id: string;
  /** Always `reconstructed`. */
  data_label: "reconstructed";
  /** The reconstructed compiler result. */
  result: PersonalConstraintResult;
  /** Always `true`: the reconstruction matches the original exactly. */
  exact_match: true;
  /** Always `false`: no output was started. */
  execution_started: false;
}

/** Validated annotation input for direct or offline-synchronised mutation. */
export interface SessionHistoryAnnotationInput {
  /** Key that makes a retried append replay the stored annotation. */
  idempotency_key: string;
  /** `outcome`, `adverse` or `note`. */
  kind: "outcome" | "adverse" | "note";
  /** The observation, 1 to 2,000 characters; surrounding whitespace is trimmed. */
  summary: string;
  /** When it was observed, as an ISO 8601 timestamp with offset. */
  observed_at: string;
  /** Outcome value; only with kind `outcome`, and only together with its unit. */
  outcome_value?: number;
  /** Unit of the outcome value, up to 64 characters. */
  outcome_unit?: string;
  /** Severity; only with kind `adverse`. */
  severity?: "mild" | "moderate" | "severe";
  /** The annotation this one corrects. */
  correction_of?: string;
}

/** The request that binds a server-reconstructed compile result to an owned receipt. */
export interface SessionHistoryCreate {
  /** Key that makes a retried creation replay the stored record. */
  idempotency_key: string;
  /** The delivery receipt to bind. */
  receipt_id: string;
  /** The compile command the server reconstructs. */
  command: RegisteredConstraintCompileInput;
  /** Constraint digest the caller observed; a different reconstruction is refused. */
  expected_constraint_sha256: string;
  /** IR digest the caller observed; a different reconstruction is refused. */
  expected_ir_sha256: string;
}

/** Value-free evidence that a record and its notes were redacted. */
export interface SessionHistoryDeletion {
  /** The redacted record. */
  history_id: string;
  /** Always `true`. */
  deleted: true;
  /** The record's revision after redaction, at least 2. */
  revision: number;
  /** Number of annotations redacted with it. */
  deleted_annotations: number;
  /** When it was redacted, as an ISO 8601 UTC timestamp. */
  deleted_at: string;
  /** Places outside this store that redaction does not reach. */
  retained_boundaries: string[];
}

/** One client-generated, idempotent mutation in an offline sync batch. */
export interface SessionHistorySyncOperation {
  /** Operation identifier, used to replay its acknowledgement. */
  operation_id: string;
  /** The record the operation changes. */
  history_id: string;
  /** What the operation does. */
  action: "add_annotation" | "delete_history";
  /** The revision the operation expects. */
  expected_revision: number;
  /** The annotation to add, for `add_annotation`. */
  annotation?: SessionHistoryAnnotationInput;
}

/** An ordered offline mutation batch from one local installation. */
export interface SessionHistorySyncRequest {
  /** The local installation sending the batch. */
  device_id: string;
  /** The operations in order, 1 to 100. */
  operations: SessionHistorySyncOperation[];
}

/** The durable acknowledgement of one offline operation. */
export interface SessionHistorySyncAcknowledgement {
  /** The operation acknowledged. */
  operation_id: string;
  /** `applied`, `replayed` for a repeat, `conflict` for a revision mismatch, or `not_found`. */
  status: "applied" | "replayed" | "conflict" | "not_found";
  /** The record concerned. */
  history_id: string;
  /** The record's revision afterwards, or `null`. */
  revision: number | null;
  /** Explanation of the outcome. */
  detail: string;
}

/** Ordered offline mutation and its durable server acknowledgement. */
export interface SessionHistorySyncResult {
  /** One acknowledgement per operation, in order. */
  acknowledgements: SessionHistorySyncAcknowledgement[];
  /** A fresh first page of the caller's records. */
  page: SessionHistoryPage;
}

/** Value-free proof that a record was redacted. */
export interface SessionHistoryTombstone {
  /** The redacted record. */
  history_id: string;
  /** Its revision after redaction. */
  revision: number;
  /** When it was redacted. */
  deleted_at: string;
}

/** Owner export with active records and value-free deletion tombstones. */
export interface SessionHistoryExport {
  /** Version of the export contract. */
  schema_id: "fluctara.session-history-export.v1";
  /** When the export was made, as an ISO 8601 UTC timestamp. */
  exported_at: string;
  /** The active records with their correction chains. */
  entries: SessionHistoryEntry[];
  /** Tombstones of redacted records. */
  tombstones: SessionHistoryTombstone[];
  /** What the export does not contain. */
  limitations: string[];
}

/** Client methods for the session history routes, merged into the shared `api` object. */
export const sessionHistoryApi = {
  /** Persist one server-reconstructed original after compiler receipt checkpoints exist. */
  createSessionHistory: (body: SessionHistoryCreate) =>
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
    request<SessionHistoryDeletion>(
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
  syncSessionHistory: (body: SessionHistorySyncRequest) =>
    request<SessionHistorySyncResult>(
      "/api/v1/session-history/sync",
      { method: "POST", body: JSON.stringify(body) },
      true,
    ),

  /** Export current records, correction chains and deletion tombstones. */
  exportSessionHistory: () =>
    request<SessionHistoryExport>("/api/v1/session-history/export", {}, true),
};
