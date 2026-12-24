// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for shared EvidencePill component and cross-repo contract parity
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ClaimEvidenceDisclosure } from "@/lib/claims-api";
import { resolveReviewedEvidence } from "@/lib/reviewed-evidence";
import {
  EVIDENCE_CLASSES_ORDER,
  EVIDENCE_LABELS,
  EvidenceBadge,
  EvidencePill,
} from "./EvidencePill";

const COMMITTED_CONTRACT = JSON.parse(
  readFileSync(resolve(process.cwd(), "config/evidence-contract.json"), "utf8"),
) as { schema: string; classes: string[]; labels: Record<string, string> };

afterEach(() => cleanup());

describe("EvidencePill", () => {
  it("matches config/evidence-contract.json classes and labels identically", () => {
    expect(COMMITTED_CONTRACT.schema).toBe("fluctara.evidence-contract.v1");
    expect(EVIDENCE_CLASSES_ORDER).toEqual(COMMITTED_CONTRACT.classes);
    expect(EVIDENCE_LABELS).toEqual(COMMITTED_CONTRACT.labels);
    for (const ev of EVIDENCE_CLASSES_ORDER) {
      cleanup();
      render(<EvidencePill evidence={ev} />);
      const badge = screen.getByText(EVIDENCE_LABELS[ev]);
      expect(badge).toHaveAttribute("data-evidence", ev);
    }
    expect(EvidenceBadge).toBe(EvidencePill);
  });

  it("renders explicit loading, unavailable, absent, verified, and mixed reviewed claim states", () => {
    const { rerender } = render(<EvidencePill disclosure={{ kind: "loading" }} />);
    expect(screen.getByText("Checking reviewed claims…")).toHaveAttribute(
      "data-evidence-state",
      "loading",
    );

    rerender(<EvidencePill disclosure={{ kind: "unavailable" }} />);
    expect(screen.getByText("Claim lookup unavailable")).toHaveAttribute(
      "data-evidence-state",
      "unavailable",
    );

    rerender(<EvidencePill disclosure={{ kind: "absent" }} />);
    expect(screen.getByText("No reviewed claim attached")).toHaveAttribute(
      "data-evidence-state",
      "absent",
    );

    rerender(
      <EvidencePill
        disclosure={{
          kind: "verified",
          evidenceClass: "established_science",
          label: "Established science",
          claimIds: ["c1"],
          revisions: [4],
        }}
      />,
    );
    expect(screen.getByText("Established science · rev 4")).toHaveAttribute(
      "data-evidence",
      "established_science",
    );

    rerender(
      <EvidencePill
        disclosure={{
          kind: "mixed",
          classes: ["established_science", "esoteric_tradition"],
          labels: ["Established science", "Esoteric tradition"],
          claimIds: ["c1", "c2"],
          revisions: [2, 1],
        }}
      />,
    );
    expect(
      screen.getByText("Mixed evidence: Established science · Esoteric tradition (r2,r1)"),
    ).toHaveAttribute("data-evidence-state", "mixed");
  });

  it("names every revision when several reviewed claims share one evidence class", () => {
    const claim = (claim_id: string, revision: number): ClaimEvidenceDisclosure => ({
      claim_id,
      revision,
      origin: "evidence_review",
      stage: "replicated",
      disposition: "active",
      expired: false,
      active_for_disclosure: true,
      evidence_class: "established_science",
      evidence_label: "Established science",
      source: { source_id: "proto-1", source_version: "1", source_sha256: `sha256:${"a".repeat(64)}` },
      evidence: [],
      expires_at: "2099-01-01T00:00:00Z",
    });
    const disclosure = resolveReviewedEvidence({
      disclosures: [claim("c1", 4), claim("c2", 7)],
      claimsState: "ready",
      sourceIds: ["proto-1"],
    });

    render(<EvidencePill disclosure={disclosure} />);

    const pill = screen.getByText("Established science · r4,r7");
    expect(pill).toHaveAttribute("data-evidence-state", "verified");
    expect(pill).toHaveAttribute("data-claim-revisions", "4,7");
  });
});
