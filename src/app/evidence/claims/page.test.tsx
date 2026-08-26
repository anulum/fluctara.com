// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Claim review public-surface tests
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ClaimLifecycleRevision } from "@/lib/claims-api";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({ user: { id: "owner" } as object | null, hydrated: true }));
const claims = vi.hoisted(() => ({
  list: vi.fn(),
  reviewQueue: vi.fn(),
  history: vi.fn(),
  submit: vi.fn(),
  promote: vi.fn(),
  correct: vi.fn(),
  revoke: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: authState.user, hydrated: authState.hydrated }),
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => <div>Application header</div> }));
vi.mock("@/lib/claims-api", () => ({ claimsApi: claims }));

import ClaimReviewPage from "./page";

function claim(
  id: string,
  changes: Partial<ClaimLifecycleRevision> = {},
): ClaimLifecycleRevision {
  return {
    schema: "fluctara.claim-lifecycle.v1",
    claim_id: id,
    revision: 1,
    owner_id: "owner",
    statement: `Statement ${id}`,
    origin: "evidence_review",
    intended_use: "evidence_statement",
    stage: "speculative",
    disposition: "active",
    source: { source_id: "source.1", source_version: "1", source_sha256: `sha256:${"1".repeat(64)}` },
    evidence: [{ graph_id: "graph.1", graph_revision: 1, graph_sha256: `sha256:${"2".repeat(64)}` }],
    expires_at: "2027-08-26T12:00:00Z",
    recorded_at: "2026-08-26T12:00:00Z",
    action: "submit",
    reason: null,
    reviewer_id: null,
    reviewer_kind: null,
    previous_record_sha256: null,
    record_sha256: `sha256:${"3".repeat(64)}`,
    integrity_mac: "4".repeat(64),
    ...changes,
  };
}

const FIRST = claim("claim.first");
const SECOND = claim("claim.second", { statement: "Sibling statement" });

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

function change(label: string, value: string): void {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function fillEvidence(prefix: string, suffix: string): void {
  change(`${prefix} Evidence Graph ID`, `graph.${suffix}`);
  change(`${prefix} Evidence Graph revision`, "2");
  change(`${prefix} Evidence Graph SHA-256`, `sha256:${"a".repeat(64)}`);
}

function fillSubmission(): void {
  change("Statement", "A bounded product statement");
  change("Source ID", "source.product");
  change("Source version", "2");
  change("Source SHA-256", `sha256:${"b".repeat(64)}`);
  fillEvidence("Initial", "initial");
  change("Expiry", "2027-08-26T12:00");
}

beforeEach(() => {
  router.replace.mockReset();
  authState.user = { id: "owner" };
  authState.hydrated = true;
  claims.list.mockReset().mockResolvedValue({ items: [] });
  claims.reviewQueue.mockReset().mockResolvedValue({ items: [] });
  claims.history.mockReset().mockResolvedValue([
    FIRST,
    claim("claim.first", { revision: 2, action: "correct", reason: "Source correction" }),
  ]);
  claims.submit.mockReset().mockResolvedValue(FIRST);
  claims.promote.mockReset().mockResolvedValue(claim("claim.review", { revision: 2, stage: "exploratory", action: "promote", reviewer_id: "operator", reviewer_kind: "accountable_human" }));
  claims.correct.mockReset().mockResolvedValue(claim("claim.first", { revision: 2, action: "correct" }));
  claims.revoke.mockReset().mockResolvedValue(claim("claim.first", { revision: 2, disposition: "revoked", action: "revoke" }));
});

afterEach(() => cleanup());

describe("ClaimReviewPage", () => {
  it("waits for hydration and redirects a confirmed anonymous user", () => {
    authState.user = null;
    authState.hydrated = false;
    const { rerender } = render(<ClaimReviewPage />);
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
    authState.hydrated = true;
    rerender(<ClaimReviewPage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("shows empty boundaries, load failures and ignores late results after unmount", async () => {
    claims.reviewQueue.mockRejectedValueOnce(new Error("operator only"));
    render(<ClaimReviewPage />);
    expect(await screen.findByText("No claims submitted yet.")).toBeInTheDocument();
    expect(await screen.findByText(/Operator review controls are not available/)).toBeInTheDocument();
    expect(screen.getByText(/Software cannot approve a promotion/)).toBeInTheDocument();
    cleanup();

    claims.list.mockRejectedValueOnce("offline");
    render(<ClaimReviewPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Claim lifecycle is unavailable");
    cleanup();

    const lateList = deferred<{ items: ClaimLifecycleRevision[] }>();
    const lateQueue = deferred<{ items: ClaimLifecycleRevision[] }>();
    claims.list.mockReturnValueOnce(lateList.promise);
    claims.reviewQueue.mockReturnValueOnce(lateQueue.promise);
    const pending = render(<ClaimReviewPage />);
    pending.unmount();
    await act(async () => {
      lateList.resolve({ items: [FIRST] });
      lateQueue.resolve({ items: [FIRST] });
    });

    const lateFailureList = deferred<{ items: ClaimLifecycleRevision[] }>();
    const lateFailureQueue = deferred<{ items: ClaimLifecycleRevision[] }>();
    claims.list.mockReturnValueOnce(lateFailureList.promise);
    claims.reviewQueue.mockReturnValueOnce(lateFailureQueue.promise);
    const failing = render(<ClaimReviewPage />);
    failing.unmount();
    await act(async () => {
      lateFailureList.reject(new Error("late"));
      lateFailureQueue.reject(new Error("late"));
    });
  });

  it("enforces origin boundaries and submits exact evidence", async () => {
    const user = userEvent.setup();
    const save = deferred<ClaimLifecycleRevision>();
    claims.submit.mockReturnValueOnce(save.promise);
    render(<ClaimReviewPage />);

    await user.selectOptions(screen.getByLabelText("Origin"), "cultural_record");
    expect(screen.getByLabelText("Intended use")).toHaveValue("cultural_context");
    expect(screen.getByLabelText("Intended use")).toBeDisabled();
    await user.selectOptions(screen.getByLabelText("Origin"), "experimental_lab");
    expect(screen.getByLabelText("Intended use")).toHaveValue("exploratory_hypothesis");
    await user.selectOptions(screen.getByLabelText("Origin"), "evidence_review");
    await user.selectOptions(screen.getByLabelText("Intended use"), "product_claim");
    fillSubmission();
    await user.click(screen.getByRole("button", { name: "Submit claim" }));
    expect(screen.getByRole("button", { name: "Submitting…" })).toBeDisabled();
    await act(async () => save.resolve(FIRST));
    expect(await screen.findByText("Claim submitted with exact evidence custody")).toBeInTheDocument();
    expect(claims.submit).toHaveBeenCalledWith(expect.objectContaining({
      origin: "evidence_review",
      intended_use: "product_claim",
      stage: "speculative",
      evidence: [expect.objectContaining({ graph_revision: 2 })],
    }));
    expect(screen.getByRole("heading", { name: "Statement claim.first" })).toBeInTheDocument();

    fillSubmission();
    claims.submit.mockRejectedValueOnce(new Error("Evidence is stale"));
    await user.click(screen.getByRole("button", { name: "Submit claim" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Evidence is stale");
  });

  it("loads and closes immutable history and reports history failure", async () => {
    const user = userEvent.setup();
    claims.list.mockResolvedValueOnce({ items: [FIRST] });
    render(<ClaimReviewPage />);
    const article = (await screen.findByRole("heading", { name: "Statement claim.first" })).closest("article")!;
    await user.click(within(article).getByRole("button", { name: "History" }));
    expect(await screen.findByText(/Immutable history for claim.first/)).toBeInTheDocument();
    expect(screen.getByText("Revision 1: submit")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByText(/Immutable history for/)).not.toBeInTheDocument();

    claims.history.mockRejectedValueOnce(new Error("History unavailable"));
    await user.click(within(article).getByRole("button", { name: "History" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("History unavailable");
  });

  it("appends evidence-review and cultural corrections and handles cancellation and failure", async () => {
    const user = userEvent.setup();
    const cultural = claim("claim.cultural", {
      origin: "cultural_record",
      intended_use: "cultural_context",
      stage: "cultural",
    });
    claims.list.mockResolvedValueOnce({ items: [FIRST, SECOND, cultural] });
    render(<ClaimReviewPage />);
    const first = (await screen.findByRole("heading", { name: "Statement claim.first" })).closest("article")!;
    await user.click(within(first).getByRole("button", { name: "Correct" }));
    expect(screen.getByRole("dialog", { name: "Append a correction" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    await user.click(within(first).getByRole("button", { name: "Correct" }));
    change("Corrected statement", "Corrected evidence statement");
    fillEvidence("Replacement", "correction");
    change("Correction reason", "New source version");
    fireEvent.change(within(screen.getByRole("dialog")).getByLabelText("Expiry"), {
      target: { value: "2027-09-01T12:00" },
    });
    await user.click(screen.getByRole("button", { name: "Append correction" }));
    expect(await screen.findByText(/evidence maturity was reset/)).toBeInTheDocument();
    expect(claims.correct).toHaveBeenCalledWith("claim.first", expect.objectContaining({ intended_use: "evidence_statement" }));
    expect(screen.getByRole("heading", { name: "Sibling statement" })).toBeInTheDocument();

    const culturalArticle = screen.getByRole("heading", { name: "Statement claim.cultural" }).closest("article")!;
    await user.click(within(culturalArticle).getByRole("button", { name: "Correct" }));
    fillEvidence("Replacement", "cultural");
    change("Correction reason", "Archive correction");
    claims.correct.mockRejectedValueOnce("service offline");
    await user.click(screen.getByRole("button", { name: "Append correction" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Claim lifecycle is unavailable");
    expect(claims.correct).toHaveBeenLastCalledWith("claim.cultural", expect.objectContaining({ intended_use: "cultural_context" }));
  });

  it("confirms terminal revocation and reports a failed attempt", async () => {
    const user = userEvent.setup();
    claims.list.mockResolvedValueOnce({ items: [FIRST, SECOND] });
    render(<ClaimReviewPage />);
    const first = (await screen.findByRole("heading", { name: "Statement claim.first" })).closest("article")!;
    await user.click(within(first).getByRole("button", { name: "Revoke" }));
    expect(screen.getByRole("button", { name: "Confirm revocation" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(within(first).getByRole("button", { name: "Revoke" }));
    change("Revocation reason", "Evidence withdrawn");
    await user.click(screen.getByRole("button", { name: "Confirm revocation" }));
    expect(await screen.findByText(/immutable history remains/)).toBeInTheDocument();
    expect(claims.revoke).toHaveBeenCalledWith("claim.first", 1, "Evidence withdrawn");
    expect(screen.getByRole("heading", { name: "Sibling statement" })).toBeInTheDocument();

    const sibling = screen.getByRole("heading", { name: "Sibling statement" }).closest("article")!;
    await user.click(within(sibling).getByRole("button", { name: "Revoke" }));
    change("Revocation reason", "Attempt");
    claims.revoke.mockRejectedValueOnce(new Error("Revision conflict"));
    await user.click(screen.getByRole("button", { name: "Confirm revocation" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Revision conflict");
  });

  it("records only accountable human adjacent promotions and handles review failure", async () => {
    const user = userEvent.setup();
    const review = claim("claim.review");
    const terminal = claim("claim.terminal", { stage: "product_supported" });
    const revoked = claim("claim.revoked", { disposition: "revoked" });
    claims.reviewQueue.mockResolvedValueOnce({ items: [review, terminal, revoked] });
    render(<ClaimReviewPage />);
    const reviewArticle = (await screen.findByText("Statement claim.review")).closest("article")!;
    expect(screen.getAllByText("No upward transition is available.")).toHaveLength(2);
    await user.click(within(reviewArticle).getByRole("button", { name: "Review for exploratory" }));
    expect(screen.getByText(/Target: exploratory/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    await user.click(within(reviewArticle).getByRole("button", { name: "Review for exploratory" }));
    fillEvidence("Fresh", "review");
    change("Review reason", "Independent evidence review");
    fireEvent.change(within(screen.getByRole("dialog")).getByLabelText("Expiry"), {
      target: { value: "2027-09-02T12:00" },
    });
    await user.click(screen.getByRole("button", { name: "Record human promotion" }));
    expect(await screen.findByText(/advanced the claim to exploratory/)).toBeInTheDocument();
    expect(claims.promote).toHaveBeenCalledWith("claim.review", expect.objectContaining({
      target_stage: "exploratory",
      reviewer_kind: "accountable_human",
    }));

    const advanced = screen.getByText("Statement claim.review").closest("article")!;
    await user.click(within(advanced).getByRole("button", { name: "Review for measured" }));
    fillEvidence("Fresh", "failed-review");
    change("Review reason", "Attempted review");
    claims.promote.mockRejectedValueOnce(new Error("Contradictory evidence"));
    await user.click(screen.getByRole("button", { name: "Record human promotion" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Contradictory evidence");
  });
});
