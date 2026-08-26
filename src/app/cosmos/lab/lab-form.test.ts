// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Experimental Lab form adapter tests
import { describe, expect, it } from "vitest";
import type { LabExploration } from "@/lib/cosmic-lab-api";
import { buildLabContent, draftFromExploration, EMPTY_LAB_DRAFT, type LabDraft } from "./lab-form";

const NOW = "2026-08-26T12:00:00.000Z";
const DRAFT: LabDraft = {
  ...EMPTY_LAB_DRAFT,
  title: "  Ordering study  ",
  question: "  Is order audible?  ",
  rationale: "  Monotonic mapping.  ",
  falsification: "  Order is not identified.  ",
  limitations: "  Representation only.  ",
  datasetId: " dataset.demo ",
  datasetVersion: " 1 ",
  sourceRecordId: " record.demo ",
  sourceId: " owner.demo ",
  provenanceNote: " owner values ",
  dimensionId: " brightness ",
  startValue: "1",
  endValue: "0",
  outputMinimum: "220",
  outputMaximum: "440",
};

describe("Lab form adapter", () => {
  it("builds a provenance-complete bounded mapping without an empty annotation", () => {
    const content = buildLabContent(DRAFT, NOW);
    expect(content.title).toBe("Ordering study");
    expect(content.hypothesis.question).toBe("Is order audible?");
    expect(content.annotations).toEqual([]);
    expect(content.sonification_request.dataset.source_records[0]).toMatchObject({
      record_id: "record.demo",
      source_id: "owner.demo",
      layer: "user_annotation",
      provenance_note: "owner values",
    });
    expect(content.sonification_request.config.mappings[0]).toMatchObject({
      dimension_id: "brightness",
      input_minimum: 0,
      input_maximum: 1,
      output_minimum: 220,
      output_maximum: 440,
    });
    expect(content.sonification_request.dataset.points.map((point) => point.values)).toEqual([
      { brightness: 1 },
      { brightness: 0 },
    ]);
  });

  it("retains a normalized annotation and reconstructs an editable draft", () => {
    const content = buildLabContent({ ...DRAFT, annotation: "  Heard clear order.  " }, NOW);
    expect(content.annotations[0]).toMatchObject({
      kind: "note",
      text: "Heard clear order.",
      observed_at: NOW,
    });
    const exploration = {
      snapshot: { content },
    } as LabExploration;
    expect(draftFromExploration(exploration)).toMatchObject({
      title: "Ordering study",
      startValue: "1",
      endValue: "0",
      annotation: "Heard clear order.",
    });
    const noAnnotation = {
      snapshot: { content: { ...content, annotations: [] } },
    } as unknown as LabExploration;
    expect(draftFromExploration(noAnnotation).annotation).toBe("");
  });

  it("rejects non-finite values and a zero-width input range", () => {
    expect(() => buildLabContent({ ...DRAFT, startValue: "NaN" }, NOW)).toThrow(
      "Start value must be a finite number",
    );
    expect(() => buildLabContent({ ...DRAFT, endValue: "Infinity" }, NOW)).toThrow(
      "End value must be a finite number",
    );
    expect(() => buildLabContent({ ...DRAFT, outputMinimum: "NaN" }, NOW)).toThrow(
      "Output minimum must be a finite number",
    );
    expect(() => buildLabContent({ ...DRAFT, outputMaximum: "NaN" }, NOW)).toThrow(
      "Output maximum must be a finite number",
    );
    expect(() => buildLabContent({ ...DRAFT, startValue: "1", endValue: "1" }, NOW)).toThrow(
      "Start and end values must differ",
    );
  });
});
