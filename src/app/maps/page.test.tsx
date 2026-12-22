// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Evidence map page auth and revision tests

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { settlePage } from "../../../tests/settle-page";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "owner-a", email: "a@b.c", display_name: "Owner" } as
    | { id: string; email: string; display_name: string } | null,
  hydrated: true,
}));
const apiMock = vi.hoisted(() => ({
  evidenceGraphsForInspection: vi.fn(),
  evidenceGraphForInspection: vi.fn(),
  inspectEvidenceGraph: vi.fn(),
  compareEvidenceGraph: vi.fn(),
  exportEvidenceComparison: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: authState.user, hydrated: authState.hydrated }) }));
vi.mock("@/lib/api", () => ({ api: apiMock }));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));

import MapsPage from "./page";

const DIGEST = `sha256:${"a".repeat(64)}`;
const head = { graph: { graph_id: "owned-graph", revision: 2 }, revision_digest: DIGEST };
const projection = {
  schema: "fluctara.evidence-inspection.v1", graph_id: "owned-graph", revision: 2,
  revision_digest: DIGEST, causal_conclusion: "not_inferred", limits: { max_nodes: 256, max_edges: 512 },
  nodes: [], edges: [],
};
const comparison = {
  schema: "fluctara.evidence-comparison.v1", base_revision: 1, base_revision_digest: DIGEST,
  target_revision: 2, target_revision_digest: DIGEST, current_revision: 2,
  current_revision_digest: DIGEST, causal_conclusion: "not_inferred", inference_status: "unavailable",
  source_state_basis: "recorded_graph_only", objects: [], relations: [],
  evidence: { supports: [], contradicts: [], unavailable: [], adverse_events: [], outcomes: [] },
  delivery: Object.fromEntries(["programme", "compiler", "qualification", "receipt", "observation"].map((stage) =>
    [stage, { availability: "unavailable", source_refs: [], exact_intervals: [], interval_status: "unavailable" }])),
};

beforeEach(() => {
  router.replace.mockReset();
  Object.values(apiMock).forEach((mock) => mock.mockReset());
  authState.user = { id: "owner-a", email: "a@b.c", display_name: "Owner" };
  authState.hydrated = true;
  apiMock.evidenceGraphsForInspection.mockResolvedValue([head]);
  apiMock.evidenceGraphForInspection.mockResolvedValue(head);
  apiMock.inspectEvidenceGraph.mockResolvedValue(projection);
  apiMock.compareEvidenceGraph.mockResolvedValue(comparison);
});
afterEach(() => cleanup());

describe("MapsPage", () => {
  it("never fetches for an unauthenticated visitor", () => {
    authState.hydrated = false;
    render(<MapsPage />);
    expect(apiMock.evidenceGraphsForInspection).not.toHaveBeenCalled();
    cleanup();
    authState.hydrated = true;
    authState.user = null;
    render(<MapsPage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
    expect(apiMock.evidenceGraphsForInspection).not.toHaveBeenCalled();
  });

  it("loads only an exact current owner revision and keeps graph ID out of page URL", async () => {
    const user = userEvent.setup();
    render(<MapsPage />);
    await user.click(await screen.findByRole("button", { name: "owned-graph" }));
    await user.click(screen.getByRole("button", { name: "Inspect current revision" }));
    expect(await screen.findByLabelText("Evidence relation inspector")).toHaveTextContent("owned-graph, revision 2");
    expect(apiMock.inspectEvidenceGraph).toHaveBeenCalledWith("owned-graph", 2);
    expect(window.location.pathname).not.toContain("owned-graph");
    expect(screen.queryByRole("button", { name: /promote|export|edit/i })).not.toBeInTheDocument();
  });

  it("leaves foreign and stale graph responses unrendered", async () => {
    const user = userEvent.setup();
    apiMock.evidenceGraphForInspection.mockRejectedValueOnce(new Error("Evidence graph not found"));
    render(<MapsPage />);
    await user.type(screen.getByRole("textbox", { name: "Graph ID" }), "foreign-graph");
    await user.click(screen.getByRole("button", { name: "Inspect current revision" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Evidence graph not found");
    expect(apiMock.inspectEvidenceGraph).not.toHaveBeenCalled();
    apiMock.inspectEvidenceGraph.mockResolvedValueOnce({ ...projection, revision_digest: `sha256:${"b".repeat(64)}` });
    await user.clear(screen.getByRole("textbox", { name: "Graph ID" }));
    await user.type(screen.getByRole("textbox", { name: "Graph ID" }), "owned-graph");
    await user.click(screen.getByRole("button", { name: "Inspect current revision" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("changed while loading"));
    expect(screen.queryByLabelText("Evidence relation inspector")).not.toBeInTheDocument();
  });

  it("drops prior account evidence when the account changes", async () => {
    const user = userEvent.setup();
    const view = render(<MapsPage />);
    await user.click(await screen.findByRole("button", { name: "owned-graph" }));
    await user.click(screen.getByRole("button", { name: "Inspect current revision" }));
    expect(await screen.findByLabelText("Evidence relation inspector")).toBeInTheDocument();
    authState.user = { id: "owner-b", email: "b@c.d", display_name: "Other" };
    apiMock.evidenceGraphsForInspection.mockResolvedValue([]);
    view.rerender(<MapsPage />);
    expect(screen.queryByLabelText("Evidence relation inspector")).not.toBeInTheDocument();
    await settlePage();
  });

  it("handles failed recent listing and refuses empty graph IDs", async () => {
    const user = userEvent.setup();
    apiMock.evidenceGraphsForInspection.mockRejectedValueOnce(new Error("Offline"));
    render(<MapsPage />);
    await waitFor(() => expect(apiMock.evidenceGraphsForInspection).toHaveBeenCalledOnce());
    await user.click(screen.getByRole("button", { name: "Inspect current revision" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Enter a valid graph ID");
    expect(apiMock.evidenceGraphForInspection).not.toHaveBeenCalled();
  });

  it("does not apply a late older graph response over a newer inspection", async () => {
    let resolveFirst!: (value: typeof head) => void;
    apiMock.evidenceGraphForInspection.mockImplementation((id: string) => id === "first-graph"
      ? new Promise((resolve) => { resolveFirst = resolve; })
      : Promise.resolve(head));
    render(<MapsPage />);
    const input = screen.getByRole("textbox", { name: "Graph ID" });
    const form = screen.getByRole("button", { name: "Inspect current revision" }).closest("form")!;
    fireEvent.change(input, { target: { value: "first-graph" } });
    fireEvent.submit(form);
    fireEvent.change(input, { target: { value: "owned-graph" } });
    fireEvent.submit(form);
    expect(await screen.findByLabelText("Evidence relation inspector")).toHaveTextContent("owned-graph");
    await act(async () => { resolveFirst(head); });
    expect(screen.getByLabelText("Evidence relation inspector")).toHaveTextContent("owned-graph");
    expect(apiMock.inspectEvidenceGraph).toHaveBeenCalledWith("first-graph", 2);
  });

  it("keeps an untyped failed lookup inert", async () => {
    const user = userEvent.setup();
    apiMock.evidenceGraphForInspection.mockRejectedValueOnce("offline");
    render(<MapsPage />);
    await user.type(screen.getByRole("textbox", { name: "Graph ID" }), "owned-graph");
    await user.click(screen.getByRole("button", { name: "Inspect current revision" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Evidence inspection is unavailable");
    expect(screen.queryByLabelText("Evidence relation inspector")).not.toBeInTheDocument();
  });

  it("ignores a recent-list response after unmount", async () => {
    let resolveList!: (value: (typeof head)[]) => void;
    apiMock.evidenceGraphsForInspection.mockReturnValue(new Promise((resolve) => { resolveList = resolve; }));
    const view = render(<MapsPage />);
    view.unmount();
    await act(async () => { resolveList([head]); });
    expect(screen.queryByRole("button", { name: "owned-graph" })).not.toBeInTheDocument();
  });

  it("compares selected exact revisions and refuses a changed head digest", async () => {
    const user = userEvent.setup();
    render(<MapsPage />);
    await user.click(await screen.findByRole("button", { name: "owned-graph" }));
    await user.click(screen.getByRole("button", { name: "Inspect current revision" }));
    await user.click(screen.getByRole("button", { name: "Compare revisions" }));
    expect(await screen.findByLabelText("Evidence revision comparison")).toHaveTextContent("Revision comparison");
    expect(apiMock.compareEvidenceGraph).toHaveBeenCalledWith("owned-graph", 1, 2, 2);
    apiMock.compareEvidenceGraph.mockResolvedValueOnce({ ...comparison, current_revision_digest: `sha256:${"b".repeat(64)}` });
    await user.click(screen.getByRole("button", { name: "Compare revisions" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("changed while comparing");
    expect(screen.queryByLabelText("Evidence revision comparison")).not.toBeInTheDocument();
  });

  it("rejects invalid revision selection before an API call", async () => {
    const user = userEvent.setup();
    render(<MapsPage />);
    await user.click(await screen.findByRole("button", { name: "owned-graph" }));
    await user.click(screen.getByRole("button", { name: "Inspect current revision" }));
    const base = screen.getByRole("spinbutton", { name: "Base revision" });
    await user.clear(base);
    await user.type(base, "2");
    await user.click(screen.getByRole("button", { name: "Compare revisions" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("ascending revisions");
    expect(apiMock.compareEvidenceGraph).not.toHaveBeenCalled();
  });

  it("downloads only a digest-matched redacted comparison", async () => {
    const user = userEvent.setup();
    const create = vi.fn(() => "blob:comparison");
    const revoke = vi.fn();
    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    URL.createObjectURL = create;
    URL.revokeObjectURL = revoke;
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    apiMock.exportEvidenceComparison.mockResolvedValue({
      schema: "fluctara.evidence-comparison-export.v1", base_revision_digest: DIGEST,
      target_revision_digest: DIGEST, current_revision_digest: DIGEST, objects: [],
    });
    try {
      render(<MapsPage />);
      await user.click(await screen.findByRole("button", { name: "owned-graph" }));
      await user.click(screen.getByRole("button", { name: "Inspect current revision" }));
      await user.click(screen.getByRole("button", { name: "Compare revisions" }));
      await user.click(await screen.findByRole("button", { name: "Download redacted JSON diff" }));
      await waitFor(() => expect(apiMock.exportEvidenceComparison).toHaveBeenCalledWith("owned-graph", 1, 2, 2));
      expect(click).toHaveBeenCalledOnce();
      expect(create).toHaveBeenCalledOnce();
      expect(revoke).toHaveBeenCalledWith("blob:comparison");
      apiMock.exportEvidenceComparison.mockResolvedValueOnce({ current_revision_digest: `sha256:${"b".repeat(64)}`, base_revision_digest: DIGEST, target_revision_digest: DIGEST });
      await user.click(screen.getByRole("button", { name: "Download redacted JSON diff" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("changed before export");
      expect(click).toHaveBeenCalledOnce();
    } finally {
      URL.createObjectURL = originalCreate;
      URL.revokeObjectURL = originalRevoke;
      click.mockRestore();
    }
  });

  it("shows a failed comparison without exposing a previous diff", async () => {
    const user = userEvent.setup();
    apiMock.compareEvidenceGraph.mockRejectedValueOnce(new Error("Evidence graph revision changed"));
    render(<MapsPage />);
    await user.click(await screen.findByRole("button", { name: "owned-graph" }));
    await user.click(screen.getByRole("button", { name: "Inspect current revision" }));
    await user.click(screen.getByRole("button", { name: "Compare revisions" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("revision changed");
    expect(screen.queryByLabelText("Evidence revision comparison")).not.toBeInTheDocument();
  });

  it("keeps a first-only graph out of comparison controls", async () => {
    const user = userEvent.setup();
    apiMock.evidenceGraphForInspection.mockResolvedValueOnce({ graph: { graph_id: "owned-graph", revision: 1 }, revision_digest: DIGEST });
    apiMock.inspectEvidenceGraph.mockResolvedValueOnce({ ...projection, revision: 1 });
    render(<MapsPage />);
    await user.click(await screen.findByRole("button", { name: "owned-graph" }));
    await user.click(screen.getByRole("button", { name: "Inspect current revision" }));
    expect(await screen.findByLabelText("Evidence relation inspector")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Compare revisions" })).not.toBeInTheDocument();
  });

  it("validates a changed target revision and leaves the last graph intact", async () => {
    const user = userEvent.setup();
    render(<MapsPage />);
    await user.click(await screen.findByRole("button", { name: "owned-graph" }));
    await user.click(screen.getByRole("button", { name: "Inspect current revision" }));
    const target = screen.getByRole("spinbutton", { name: "Target revision" });
    await user.clear(target);
    await user.type(target, "1");
    await user.click(screen.getByRole("button", { name: "Compare revisions" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("ascending revisions");
    expect(screen.getByLabelText("Evidence relation inspector")).toBeInTheDocument();
  });
});
