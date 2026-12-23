// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Claim review public-surface tests
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { claimsApi, type ClaimEvidenceReference } from "@/lib/claims-api";
import { evidence, expiresAt, reviewedClaim, submission } from "../../../../tests/claim-runtime";
import { selectAccount, startRuntime, stopRuntime, waitForRuntimeRequests } from "../../../../tests/neuron-model-runtime";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({ user: { id: "owner" } as object | null, hydrated: true }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: authState.user, hydrated: authState.hydrated }),
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => <div>Application header</div> }));


import ClaimReviewPage from "./page";

/** A shorter expiry as the reader types it, in local time. */
const renewed = new Date(Date.parse(expiresAt) - 10 * 86_400_000).toISOString().slice(0, 16);

/** The minute of an instant; the form has no seconds. */
const minute = (instant: string) => Math.floor(Date.parse(instant) / 60_000);

/** Each operation uses its own persisted graph and stable submission key. */
async function submit(name: string) {
  return claimsApi.submit({ ...submission(name, await evidence(name)), intended_use: "evidence_statement" });
}

function change(label: string, value: string): void {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function fillEvidence(prefix: string, ref: ClaimEvidenceReference): void {
  change(`${prefix} Evidence Graph ID`, ref.graph_id);
  change(`${prefix} Evidence Graph revision`, String(ref.graph_revision));
  change(`${prefix} Evidence Graph SHA-256`, ref.graph_sha256);
}

function fillSubmission(ref: ClaimEvidenceReference): void {
  change("Statement", "A bounded product statement");
  change("Source ID", "source.product");
  change("Source version", "2");
  change("Source SHA-256", `sha256:${"b".repeat(64)}`);
  fillEvidence("Initial", ref);
  change("Expiry", expiresAt.slice(0, 16));
}

beforeAll(async () => {
  await startRuntime();
  // The server stores UTC. Only a reader in another zone sees a form that mixes both.
  process.env.TZ = "Asia/Tokyo";
}, 120_000);
afterAll(stopRuntime, 120_000);
beforeEach(() => {
  selectAccount(0);
  router.replace.mockReset();
  authState.user = { id: "owner" };
  authState.hydrated = true;
});
afterEach(async () => {
  cleanup();
  await waitForRuntimeRequests();
});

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
    selectAccount(3);
    render(<ClaimReviewPage />);
    await act(waitForRuntimeRequests);
    expect(screen.getByText("No claims submitted yet.")).toBeInTheDocument();
    expect(screen.getByText(/Operator review controls are not available/)).toBeInTheDocument();
    expect(screen.getByText(/Software cannot approve a promotion/)).toBeInTheDocument();
    cleanup();

    selectAccount(null);
    render(<ClaimReviewPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Not authenticated");
    cleanup();

    for (const account of [4, null]) {
      selectAccount(account);
      const pending = render(<ClaimReviewPage />);
      pending.unmount();
      await act(waitForRuntimeRequests);
      expect(pending.container).toBeEmptyDOMElement();
    }
  });

  it("enforces origin boundaries and submits exact evidence", async () => {
    const user = userEvent.setup();
    const reference = await evidence("initial");
    render(<ClaimReviewPage />);
    await act(waitForRuntimeRequests);

    await user.selectOptions(screen.getByLabelText("Origin"), "cultural_record");
    expect(screen.getByLabelText("Intended use")).toHaveValue("cultural_context");
    expect(screen.getByLabelText("Intended use")).toBeDisabled();
    await user.selectOptions(screen.getByLabelText("Origin"), "experimental_lab");
    expect(screen.getByLabelText("Intended use")).toHaveValue("exploratory_hypothesis");
    await user.selectOptions(screen.getByLabelText("Origin"), "evidence_review");
    await user.selectOptions(screen.getByLabelText("Intended use"), "product_claim");
    fillSubmission(reference);
    fireEvent.click(screen.getByRole("button", { name: "Submit claim" }));
    expect(screen.getByRole("button", { name: "Submitting…" })).toBeDisabled();
    expect(await screen.findByText("Claim submitted with exact evidence custody")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "A bounded product statement" })).toBeInTheDocument();
    const saved = (await claimsApi.list()).items.filter(item => item.source.source_id === "source.product");
    expect(saved).toMatchObject([{
      origin: "evidence_review", intended_use: "product_claim", stage: "speculative", evidence: [reference],
    }]);

    fillSubmission({ ...reference, graph_revision: reference.graph_revision + 1 });
    await user.click(screen.getByRole("button", { name: "Submit claim" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("claim evidence is missing, stale, withdrawn, or unavailable");
  });

  it("loads and closes immutable history and reports history failure", async () => {
    const user = userEvent.setup();
    const item = await submit("history");
    render(<ClaimReviewPage />);
    const article = (await screen.findByRole("heading", { name: item.statement })).closest("article")!;
    await user.click(within(article).getByRole("button", { name: "History" }));
    expect(await screen.findByText(`Immutable history for ${item.claim_id}`)).toBeInTheDocument();
    expect(screen.getByText("Revision 1: submit")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByText(/Immutable history for/)).not.toBeInTheDocument();

    selectAccount(1);
    await user.click(within(article).getByRole("button", { name: "History" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Claim not found");
  });

  it("appends evidence-review and cultural corrections and handles cancellation and failure", async () => {
    const user = userEvent.setup();
    const item = await submit("correction-target");
    const sibling = await submit("correction-sibling");
    const cultural = await claimsApi.submit({
      ...submission("cultural", await evidence("cultural")), origin: "cultural_record",
      intended_use: "cultural_context", stage: "cultural",
    });
    render(<ClaimReviewPage />);
    const first = (await screen.findByRole("heading", { name: item.statement })).closest("article")!;
    await user.click(within(first).getByRole("button", { name: "Correct" }));
    expect(screen.getByRole("dialog", { name: "Append a correction" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    await user.click(within(first).getByRole("button", { name: "Correct" }));
    change("Corrected statement", "Corrected evidence statement");
    fillEvidence("Replacement", await evidence("replacement"));
    change("Correction reason", "New source version");
    fireEvent.change(within(screen.getByRole("dialog")).getByLabelText("Expiry"), {
      target: { value: renewed },
    });
    await user.click(screen.getByRole("button", { name: "Append correction" }));
    expect(await screen.findByText(/evidence maturity was reset/)).toBeInTheDocument();
    const saved = (await claimsApi.history(item.claim_id)).at(-1)!;
    expect(saved).toMatchObject({
      action: "correct", intended_use: "evidence_statement", statement: "Corrected evidence statement",
    });
    expect(minute(saved.expires_at)).toBe(minute(renewed));
    expect(screen.getByRole("heading", { name: sibling.statement })).toBeInTheDocument();
    const corrected = screen.getByRole("heading", { name: "Corrected evidence statement" }).closest("article")!;
    await user.click(within(corrected).getByRole("button", { name: "History" }));
    const revision = (await screen.findByText("Revision 2: correct")).closest("li")!;
    expect(revision).toHaveTextContent("speculative · New source version");

    const culturalArticle = screen.getByRole("heading", { name: cultural.statement }).closest("article")!;
    await user.click(within(culturalArticle).getByRole("button", { name: "Correct" }));
    fillEvidence("Replacement", cultural.evidence[0]!);
    change("Correction reason", "Archive correction");
    await user.click(screen.getByRole("button", { name: "Append correction" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("correction requires replacement evidence");
    fillEvidence("Replacement", await evidence("archive"));
    await user.click(screen.getByRole("button", { name: "Append correction" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    const unchanged = (await claimsApi.history(cultural.claim_id)).at(-1)!;
    expect(unchanged).toMatchObject({ action: "correct", intended_use: "cultural_context" });
    expect(minute(unchanged.expires_at)).toBe(minute(cultural.expires_at));
  });

  it("confirms terminal revocation and reports a failed attempt", async () => {
    const user = userEvent.setup();
    const item = await submit("revocation");
    const other = await submit("revocation-sibling");
    render(<ClaimReviewPage />);
    const first = (await screen.findByRole("heading", { name: item.statement })).closest("article")!;
    await user.click(within(first).getByRole("button", { name: "Revoke" }));
    expect(screen.getByRole("button", { name: "Confirm revocation" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(within(first).getByRole("button", { name: "Revoke" }));
    change("Revocation reason", "Evidence withdrawn");
    await user.click(screen.getByRole("button", { name: "Confirm revocation" }));
    expect(await screen.findByText(/immutable history remains/)).toBeInTheDocument();
    expect((await claimsApi.history(item.claim_id)).at(-1)).toMatchObject({ disposition: "revoked", reason: "Evidence withdrawn" });
    expect(screen.getByRole("heading", { name: other.statement })).toBeInTheDocument();

    const sibling = screen.getByRole("heading", { name: other.statement }).closest("article")!;
    await user.click(within(sibling).getByRole("button", { name: "Revoke" }));
    change("Revocation reason", "Attempt");
    await claimsApi.revoke(other.claim_id, 1, "Another tab");
    await user.click(screen.getByRole("button", { name: "Confirm revocation" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("claim revision is not current");
  });

  it("records only accountable human adjacent promotions and handles review failure", async () => {
    const user = userEvent.setup();
    const terminal = await reviewedClaim("terminal", "product_supported");
    const review = await submit("review");
    const revoked = await submit("withdrawn");
    await claimsApi.revoke(revoked.claim_id, 1, "Withdrawn");
    const fresh = await evidence("review-new", review.claim_id);
    selectAccount(4);
    render(<ClaimReviewPage />);
    const reviewArticle = (await screen.findByText(review.statement)).closest("article")!;
    const supported = screen.getByText(terminal.statement).closest("article")!;
    expect(within(supported).getByText("No upward transition is available.")).toBeInTheDocument();
    const withdrawn = screen.getByText(revoked.statement).closest("article")!;
    expect(within(withdrawn).getByText("No upward transition is available.")).toBeInTheDocument();
    await user.click(within(reviewArticle).getByRole("button", { name: "Review for exploratory" }));
    expect(screen.getByText(/Target: exploratory/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    await user.click(within(reviewArticle).getByRole("button", { name: "Review for exploratory" }));
    fillEvidence("Fresh", fresh);
    change("Review reason", "Independent evidence review");
    fireEvent.change(within(screen.getByRole("dialog")).getByLabelText("Expiry"), {
      target: { value: renewed },
    });
    await user.click(screen.getByRole("button", { name: "Record human promotion" }));
    expect(await screen.findByText(/advanced the claim to exploratory/)).toBeInTheDocument();
    const advanced = screen.getByText(review.statement).closest("article")!;
    await user.click(within(advanced).getByRole("button", { name: "Review for measured" }));
    expect(within(screen.getByRole("dialog")).getByLabelText("Expiry")).toHaveValue(renewed);
    fillEvidence("Fresh", fresh);
    change("Review reason", "Attempted review");
    await user.click(screen.getByRole("button", { name: "Record human promotion" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("promotion requires a fresh evidence version");
    selectAccount(0);
    expect(await claimsApi.history(review.claim_id)).toMatchObject([
      { revision: 1, stage: "speculative" },
      { revision: 2, stage: "exploratory", reviewer_kind: "accountable_human", evidence: [fresh] },
    ]);
  });
});
