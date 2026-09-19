// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Accessible evidence inspector tests

import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import type { EvidenceInspection } from "@/lib/inspection/evidence";
import { EvidenceInspector } from "./EvidenceInspector";

const DIGEST = `sha256:${"a".repeat(64)}`;

function fixture(edgeCount = 2): EvidenceInspection {
  return {
    schema: "fluctara.evidence-inspection.v1", graph_id: "owned-graph", revision: 2,
    revision_digest: DIGEST, causal_conclusion: "not_inferred",
    limits: { max_nodes: 256, max_edges: 512 },
    nodes: [
      { node_id: "measure-1", kind: "measure", version: "v1", status: "missing", unit_ucum: "uV", source_ref: "measure:measure-1@v1", evidence_digest: null, contract_schema: "fluctara.evidence-graph.v1/EvidenceObject" },
      { node_id: "claim-1", kind: "claim_state", version: "v2", status: "withdrawn", unit_ucum: null, source_ref: "claim_state:claim-1@v2", evidence_digest: DIGEST, contract_schema: "fluctara.evidence-graph.v1/EvidenceObject" },
    ],
    edges: Array.from({ length: edgeCount }, (_, index) => ({
      edge_id: `relation-${String(index + 1).padStart(2, "0")}`, source_node_id: "measure-1",
      target_node_id: "claim-1", relation_type: "contradicts_claim",
      source_status: "missing", target_status: "withdrawn",
    })),
  };
}

afterEach(() => cleanup());

describe("EvidenceInspector", () => {
  it("exposes stable node and relation tables, details and non-causal limits", async () => {
    const user = userEvent.setup();
    render(<EvidenceInspector inspection={fixture()} />);
    expect(screen.getByText(/not causal or clinical conclusions/)).toBeInTheDocument();
    expect(screen.getAllByRole("table")).toHaveLength(2);
    expect(screen.getByText("missing")).toBeInTheDocument();
    expect(screen.getByText("withdrawn")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "measure-1" }));
    expect(screen.getByText(/Redacted evidence digest:/)).toHaveTextContent("unavailable");
    expect(screen.getByRole("link", { name: "fluctara.evidence-graph.v1/EvidenceObject" })).toHaveAttribute("href", "/docs");
    await user.click(screen.getByRole("button", { name: "relation-01" }));
    expect(screen.getByLabelText("Selected evidence details")).toHaveTextContent("recorded non-causal relation");
    expect(screen.queryByRole("button", { name: /edit|promote|export/i })).not.toBeInTheDocument();
  });

  it("filters and paginates relations deterministically with focusable controls", async () => {
    const user = userEvent.setup();
    render(<EvidenceInspector inspection={fixture(30)} />);
    expect(screen.getByRole("button", { name: "relation-01" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "relation-30" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("button", { name: "relation-30" })).toBeInTheDocument();
    expect(screen.getByText("Page 2 of 2")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Previous" }));
    expect(screen.getByRole("button", { name: "relation-01" })).toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: "Search nodes or relation types" }), "claim_state");
    expect(screen.getByRole("button", { name: "claim-1" })).toBeInTheDocument();
    await user.selectOptions(screen.getByRole("combobox", { name: "Node status" }), "missing");
    expect(screen.queryByRole("button", { name: "claim-1" })).not.toBeInTheDocument();
    await user.clear(screen.getByRole("textbox", { name: "Search nodes or relation types" }));
    expect(screen.getByRole("button", { name: "measure-1" })).toBeInTheDocument();
  });

  it("shows honest empty states when nothing matches", async () => {
    const user = userEvent.setup();
    render(<EvidenceInspector inspection={fixture()} />);
    await user.type(screen.getByRole("textbox", { name: "Search nodes or relation types" }), "not-in-graph");
    expect(screen.getByText("No matching nodes.")).toBeInTheDocument();
    expect(screen.getByText("No matching relations.")).toBeInTheDocument();
  });
});
