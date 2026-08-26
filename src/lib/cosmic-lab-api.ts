// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Typed Experimental Lab API client
import { authenticatedFetch, authenticatedJson, type CosmicRecord } from "./api";

/** User-authored note category retained inside an immutable Lab revision. */
export type LabAnnotationKind = "note" | "observation" | "limitation";

/** Explicit question, rationale, falsification criterion and uncertainty boundary. */
export interface LabHypothesis {
  question: string;
  rationale: string;
  falsification: string;
  limitations: string;
}

/** One bounded owner annotation with its observation time. */
export interface LabAnnotation {
  annotation_id: string;
  kind: LabAnnotationKind;
  text: string;
  observed_at: string;
}

/** Exact provenance-bearing input accepted by the deterministic sonification compiler. */
export interface LabSonificationRequest {
  schema_version: "fluctara.cosmic-sonification-request.v1";
  compiled_at: string;
  dataset: {
    dataset_id: string;
    dataset_version: string;
    source_records: CosmicRecord[];
    points: Array<{
      time_offset_ns: number;
      source_record_ids: string[];
      values: Record<string, number>;
    }>;
  };
  config: {
    sample_rate_hz: number;
    frames_per_point: number;
    mappings: Array<{
      mapping_id: string;
      dimension_id: string;
      parameter: "frequency_hz";
      input_minimum: number;
      input_maximum: number;
      output_minimum: number;
      output_maximum: number;
    }>;
  };
}

/** Complete private content captured by one Experimental Lab revision. */
export interface LabExplorationContent {
  title: string;
  hypothesis: LabHypothesis;
  sonification_request: LabSonificationRequest;
  annotations: LabAnnotation[];
}

/** Owner-visible immutable exploration revision and its non-promotion boundary. */
export interface LabExploration {
  exploration_id: string;
  revision: number;
  revision_count: number;
  snapshot: {
    schema_id: "fluctara.cosmic-lab-exploration.v1";
    evidence_label: "exploratory_not_validated";
    content: LabExplorationContent;
  };
  content_sha256: string;
  created_at: string;
  updated_at: string;
  promotion_allowed: false;
  public_sharing_allowed: false;
  authority: string;
}

/** Value-free confirmation that an exploration and all its revisions were erased. */
export interface LabDeletionResult {
  exploration_id: string;
  deleted: true;
  deleted_revisions: number;
  final_content_sha256: string;
  deleted_at: string;
  retained_boundary: string;
}

async function download(path: string): Promise<Blob> {
  const response = await authenticatedFetch(path);
  if (!response.ok) {
    let detail = `Lab download failed (${response.status})`;
    try {
      const body = (await response.json()) as { detail?: unknown };
      if (typeof body.detail === "string") detail = body.detail;
    } catch {
      // Keep the bounded status error for a non-JSON response.
    }
    throw new Error(detail);
  }
  return response.blob();
}

/** Typed owner-only CRUD, audition and reproducibility-download client. */
export const cosmicLabApi = {
  list: (limit = 50) =>
    authenticatedJson<{ items: LabExploration[]; count: number }>(
      `/api/v1/cosmic/lab/explorations?limit=${limit}`,
    ),
  create: (idempotencyKey: string, content: LabExplorationContent) =>
    authenticatedJson<LabExploration>("/api/v1/cosmic/lab/explorations", {
      method: "POST",
      body: JSON.stringify({ idempotency_key: idempotencyKey, content }),
    }),
  revise: (
    explorationId: string,
    expectedRevision: number,
    idempotencyKey: string,
    content: LabExplorationContent,
  ) =>
    authenticatedJson<LabExploration>(
      `/api/v1/cosmic/lab/explorations/${encodeURIComponent(explorationId)}` +
        `?expected_revision=${expectedRevision}`,
      {
        method: "PUT",
        body: JSON.stringify({ idempotency_key: idempotencyKey, content }),
      },
    ),
  delete: (explorationId: string, expectedRevision: number, idempotencyKey: string) =>
    authenticatedJson<LabDeletionResult>(
      `/api/v1/cosmic/lab/explorations/${encodeURIComponent(explorationId)}`,
      {
        method: "DELETE",
        body: JSON.stringify({
          idempotency_key: idempotencyKey,
          expected_revision: expectedRevision,
        }),
      },
    ),
  audition: (explorationId: string) =>
    download(
      `/api/v1/cosmic/lab/explorations/${encodeURIComponent(explorationId)}/audition`,
    ),
  bundle: (explorationId: string) =>
    download(`/api/v1/cosmic/lab/explorations/${encodeURIComponent(explorationId)}/bundle`),
};
