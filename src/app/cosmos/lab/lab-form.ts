// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Experimental Lab form contract adapter
import type { LabExploration, LabExplorationContent } from "@/lib/cosmic-lab-api";

/** String-backed accessible form state for one bounded two-point exploration. */
export interface LabDraft {
  title: string;
  question: string;
  rationale: string;
  falsification: string;
  limitations: string;
  datasetId: string;
  datasetVersion: string;
  sourceRecordId: string;
  sourceId: string;
  provenanceNote: string;
  dimensionId: string;
  startValue: string;
  endValue: string;
  outputMinimum: string;
  outputMaximum: string;
  annotation: string;
}

/** Empty new-exploration form with conservative audition defaults. */
export const EMPTY_LAB_DRAFT: LabDraft = {
  title: "",
  question: "",
  rationale: "",
  falsification: "",
  limitations: "",
  datasetId: "",
  datasetVersion: "1",
  sourceRecordId: "",
  sourceId: "",
  provenanceNote: "",
  dimensionId: "value",
  startValue: "0",
  endValue: "1",
  outputMinimum: "220",
  outputMaximum: "440",
  annotation: "",
};

function finite(value: string, label: string): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw new Error(`${label} must be a finite number`);
  return parsed;
}

/** Convert normalized form values into a complete provenance-bearing write contract. */
export function buildLabContent(draft: LabDraft, compiledAt: string): LabExplorationContent {
  const start = finite(draft.startValue, "Start value");
  const end = finite(draft.endValue, "End value");
  if (start === end) throw new Error("Start and end values must differ");
  const outputMinimum = finite(draft.outputMinimum, "Output minimum");
  const outputMaximum = finite(draft.outputMaximum, "Output maximum");
  const annotation = draft.annotation.trim();
  return {
    title: draft.title.trim(),
    hypothesis: {
      question: draft.question.trim(),
      rationale: draft.rationale.trim(),
      falsification: draft.falsification.trim(),
      limitations: draft.limitations.trim(),
    },
    sonification_request: {
      schema_version: "fluctara.cosmic-sonification-request.v1",
      compiled_at: compiledAt,
      dataset: {
        dataset_id: draft.datasetId.trim(),
        dataset_version: draft.datasetVersion.trim(),
        source_records: [
          {
            schema_id: "fluctara.cosmic-record.v1",
            record_id: draft.sourceRecordId.trim(),
            subject_id: draft.datasetId.trim(),
            layer: "user_annotation",
            source_id: draft.sourceId.trim(),
            time: {
              epoch: "observation",
              time_scale: "utc",
              observed_at: compiledAt,
              valid_from: null,
              valid_until: null,
            },
            coordinates: [],
            transformations: [],
            astronomical_data: null,
            interpretive_data: {
              description: "Owner-supplied Experimental Lab values",
            },
            freshness: {
              generated_at: compiledAt,
              valid_until: null,
              cache_status: "immutable_snapshot",
              availability: "cached_offline",
              offline_available: true,
              availability_reason: null,
              fallback_used: false,
              fallback_reason: null,
            },
            provenance_note: draft.provenanceNote.trim(),
          },
        ],
        points: [
          {
            time_offset_ns: 0,
            source_record_ids: [draft.sourceRecordId.trim()],
            values: { [draft.dimensionId.trim()]: start },
          },
          {
            time_offset_ns: 1_000_000_000,
            source_record_ids: [draft.sourceRecordId.trim()],
            values: { [draft.dimensionId.trim()]: end },
          },
        ],
      },
      config: {
        sample_rate_hz: 8_000,
        frames_per_point: 800,
        mappings: [
          {
            mapping_id: "pitch",
            dimension_id: draft.dimensionId.trim(),
            parameter: "frequency_hz",
            input_minimum: Math.min(start, end),
            input_maximum: Math.max(start, end),
            output_minimum: outputMinimum,
            output_maximum: outputMaximum,
          },
        ],
      },
    },
    annotations: annotation
      ? [
          {
            annotation_id: `note-${compiledAt.replace(/[^0-9]/g, "")}`,
            kind: "note",
            text: annotation,
            observed_at: compiledAt,
          },
        ]
      : [],
  };
}

/** Reconstruct editable form state from an exact retained Lab revision. */
export function draftFromExploration(exploration: LabExploration): LabDraft {
  const content = exploration.snapshot.content;
  const request = content.sonification_request;
  const mapping = request.config.mappings[0];
  const points = request.dataset.points;
  const record = request.dataset.source_records[0];
  return {
    title: content.title,
    question: content.hypothesis.question,
    rationale: content.hypothesis.rationale,
    falsification: content.hypothesis.falsification,
    limitations: content.hypothesis.limitations,
    datasetId: request.dataset.dataset_id,
    datasetVersion: request.dataset.dataset_version,
    sourceRecordId: record.record_id,
    sourceId: record.source_id,
    provenanceNote: record.provenance_note,
    dimensionId: mapping.dimension_id,
    startValue: String(points[0].values[mapping.dimension_id]),
    endValue: String(points[1].values[mapping.dimension_id]),
    outputMinimum: String(mapping.output_minimum),
    outputMaximum: String(mapping.output_maximum),
    annotation: content.annotations.at(-1)?.text ?? "",
  };
}
