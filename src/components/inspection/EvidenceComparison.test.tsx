// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Evidence comparison presentation regression

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { parseEvidenceComparison } from "@/lib/inspection/comparison";
import { comparisonFixture } from "@/lib/inspection/comparison.test";
import { EvidenceComparisonView } from "./EvidenceComparison";

describe("EvidenceComparisonView", () => {
  it("shows exact version change, missing observation and non-causal evidence lens", () => {
    render(<EvidenceComparisonView comparison={parseEvidenceComparison(comparisonFixture())} />);
    const section = screen.getByLabelText("Evidence revision comparison");
    expect(section).toHaveTextContent("v1");
    expect(section).toHaveTextContent("v2");
    expect(section).toHaveTextContent("Cannot transfer to changed source");
    expect(section).toHaveTextContent("Interval: unavailable");
    expect(section).toHaveTextContent("Study inference: unavailable");
    expect(section).toHaveTextContent("adverse_event:event-1");
    expect(screen.getByRole("link", { name: "Review self-tracking studies" })).toHaveAttribute("href", "/experiments");
    expect(screen.getByRole("link", { name: "Review claims" })).toHaveAttribute("href", "/evidence/claims");
    expect(section.querySelectorAll("table tbody tr")).toHaveLength(2);
  });

  it("shows removed relationships and withheld parameter values as text", () => {
    const fixture = comparisonFixture();
    fixture.objects[0].changed_fields = ["parameter_value", "state"];
    fixture.objects[0].target.state = "withdrawn";
    fixture.relations = [{ relation_id: "receipt-supports", base: ["receipt-1", "claim-1", "supports_claim"], target: null }] as never;
    render(<EvidenceComparisonView comparison={parseEvidenceComparison(fixture)} />);
    const section = screen.getByLabelText("Evidence revision comparison");
    expect(section).toHaveTextContent("receipt-supports");
    expect(section).toHaveTextContent("value withheld");
    expect(section).toHaveTextContent("withdrawn");
    expect(section).toHaveTextContent("not recorded");
  });

  it("prints an exact recorded interval and an added relationship", () => {
    const fixture = comparisonFixture();
    fixture.delivery.receipt.exact_intervals = [{ start: "2026-09-19T12:00:00Z", end: "2026-09-19T12:10:00Z" }];
    fixture.delivery.receipt.interval_status = "recorded";
    fixture.objects[0].changed_fields = ["interval"];
    fixture.objects[0].target.interval = { start: "2026-09-19T12:00:00Z", end: "2026-09-19T12:10:00Z" } as never;
    fixture.relations = [{ relation_id: "new-claim-link", base: null, target: ["receipt-1", "claim-1", "contradicts_claim"] }] as never;
    render(<EvidenceComparisonView comparison={parseEvidenceComparison(fixture)} />);
    const section = screen.getByLabelText("Evidence revision comparison");
    expect(section).toHaveTextContent("2026-09-19T12:00:00Z – 2026-09-19T12:10:00Z");
    expect(section).toHaveTextContent("new-claim-link");
  });

  it("identifies no changed objects or relations without hiding evidence state", () => {
    const fixture = comparisonFixture();
    fixture.objects = [];
    render(<EvidenceComparisonView comparison={parseEvidenceComparison(fixture)} />);
    expect(screen.getByLabelText("Evidence revision comparison")).toHaveTextContent("No object fields changed");
    expect(screen.getByLabelText("Evidence revision comparison")).toHaveTextContent("No recorded relation changed");
  });

  it("keeps removed evidence and unchanged transfer implications explicit", () => {
    const fixture = comparisonFixture();
    fixture.objects[0].target = null as never;
    fixture.objects[0].changed_fields = ["recorded_at"];
    fixture.objects[0].old_evidence_transfer = "not_affected";
    render(<EvidenceComparisonView comparison={parseEvidenceComparison(fixture)} />);
    const section = screen.getByLabelText("Evidence revision comparison");
    expect(section).toHaveTextContent("No source-transfer change");
    expect(section).toHaveTextContent("not recorded");
  });
});
