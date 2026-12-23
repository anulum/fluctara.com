// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Accountable claim review workspace
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { AppHeader } from "@/components/AppHeader";
import { PoliteMessage } from "@/components/PoliteMessage";
import { useAuth } from "@/lib/auth";
import {
  claimsApi,
  type ClaimEvidenceReference,
  type ClaimIntendedUse,
  type ClaimLifecycleRevision,
  type ClaimOrigin,
  type ClaimStage,
} from "@/lib/claims-api";
import { failureText } from "@/lib/failure-text";

type EvidenceDraft = { graphId: string; graphRevision: string; graphSha256: string };

type SubmissionDraft = EvidenceDraft & {
  statement: string;
  origin: ClaimOrigin;
  intendedUse: ClaimIntendedUse;
  stage: ClaimStage;
  sourceId: string;
  sourceVersion: string;
  sourceSha256: string;
  expiresAt: string;
};

const EMPTY_EVIDENCE: EvidenceDraft = { graphId: "", graphRevision: "1", graphSha256: "" };
const EMPTY_SUBMISSION: SubmissionDraft = {
  ...EMPTY_EVIDENCE,
  statement: "",
  origin: "evidence_review",
  intendedUse: "evidence_statement",
  stage: "speculative",
  sourceId: "",
  sourceVersion: "",
  sourceSha256: "",
  expiresAt: "",
};

const NEXT_STAGE: Partial<Record<ClaimStage, ClaimStage>> = {
  speculative: "exploratory",
  exploratory: "measured",
  measured: "analysed",
  analysed: "replicated",
  replicated: "product_supported",
};

const UNAVAILABLE = "Claim lifecycle is unavailable";

/** Value of a `datetime-local` field for an instant. The form reads it back as local time. */
function localField(instant: string): string {
  const at = new Date(instant);
  return new Date(at.getTime() - at.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function identity(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function originBoundary(origin: ClaimOrigin): Pick<SubmissionDraft, "intendedUse" | "stage"> {
  if (origin === "cultural_record") return { intendedUse: "cultural_context", stage: "cultural" };
  if (origin === "experimental_lab") {
    return { intendedUse: "exploratory_hypothesis", stage: "exploratory" };
  }
  return { intendedUse: "evidence_statement", stage: "speculative" };
}

function evidence(draft: EvidenceDraft): ClaimEvidenceReference[] {
  return [
    {
      graph_id: draft.graphId,
      graph_revision: Number(draft.graphRevision),
      graph_sha256: draft.graphSha256,
    },
  ];
}

function replaceClaim(
  items: ClaimLifecycleRevision[],
  saved: ClaimLifecycleRevision,
): ClaimLifecycleRevision[] {
  return items.map((item) => (item.claim_id === saved.claim_id ? saved : item));
}

function EvidenceInputs({
  draft,
  setDraft,
  prefix,
}: {
  draft: EvidenceDraft;
  setDraft: (draft: EvidenceDraft) => void;
  prefix: string;
}) {
  const fields: Array<[keyof EvidenceDraft, string, string]> = [
    ["graphId", "Evidence Graph ID", "text"],
    ["graphRevision", "Evidence Graph revision", "number"],
    ["graphSha256", "Evidence Graph SHA-256", "text"],
  ];
  return fields.map(([key, label, type]) => (
    <label key={key} className="text-sm">
      <span className="font-medium">{prefix} {label}</span>
      <input
        required
        type={type}
        min={type === "number" ? 1 : undefined}
        value={draft[key]}
        onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
        className="mt-2 min-h-11 w-full rounded-lg border border-border bg-background px-3"
      />
    </label>
  ));
}

/** Present owner claim custody and operator-only accountable review. */
export default function ClaimReviewPage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, router, user]);

  if (!hydrated || !user) {
    return <div className="flex flex-1 items-center justify-center text-muted">Loading…</div>;
  }

  return <AccountClaims key={user.id} />;
}

/** Keep claim revisions, private drafts and operator decisions with their verified owner. */
function AccountClaims() {
  const [items, setItems] = useState<ClaimLifecycleRevision[]>([]);
  const [queue, setQueue] = useState<ClaimLifecycleRevision[]>([]);
  const [draft, setDraft] = useState<SubmissionDraft>({ ...EMPTY_SUBMISSION });
  const [history, setHistory] = useState<ClaimLifecycleRevision[] | null>(null);
  const [historyClaim, setHistoryClaim] = useState("");
  const [correctionTarget, setCorrectionTarget] = useState<ClaimLifecycleRevision | null>(null);
  const [correctionEvidence, setCorrectionEvidence] = useState<EvidenceDraft>({ ...EMPTY_EVIDENCE });
  const [correctionStatement, setCorrectionStatement] = useState("");
  const [correctionReason, setCorrectionReason] = useState("");
  const [correctionExpiry, setCorrectionExpiry] = useState("");
  const [reviewTarget, setReviewTarget] = useState<ClaimLifecycleRevision | null>(null);
  const [reviewEvidence, setReviewEvidence] = useState<EvidenceDraft>({ ...EMPTY_EVIDENCE });
  const [reviewReason, setReviewReason] = useState("");
  const [reviewExpiry, setReviewExpiry] = useState("");
  const [revokeTarget, setRevokeTarget] = useState<ClaimLifecycleRevision | null>(null);
  const [revokeReason, setRevokeReason] = useState("");
  const [reviewNotice, setReviewNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    claimsApi
      .list()
      .then((response) => {
        if (active) setItems(response.items);
      })
      .catch((reason) => {
        if (active) setError(failureText(reason, UNAVAILABLE));
      });
    claimsApi
      .reviewQueue()
      .then((response) => {
        if (active) setQueue(response.items);
      })
      .catch(() => {
        if (active) setReviewNotice("Operator review controls are not available for this account.");
      });
    return () => {
      active = false;
    };
  }, []);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy("submit");
    setError("");
    try {
      const saved = await claimsApi.submit({
        idempotency_key: identity("claim-submit"),
        statement: draft.statement,
        origin: draft.origin,
        intended_use: draft.intendedUse,
        stage: draft.stage,
        source: {
          source_id: draft.sourceId,
          source_version: draft.sourceVersion,
          source_sha256: draft.sourceSha256,
        },
        evidence: evidence(draft),
        expires_at: new Date(draft.expiresAt).toISOString(),
      });
      setItems((current) => [saved, ...current]);
      setDraft({ ...EMPTY_SUBMISSION });
      setStatus("Claim submitted with exact evidence custody");
    } catch (reason) {
      setError(failureText(reason, UNAVAILABLE));
    } finally {
      setBusy("");
    }
  };

  const showHistory = async (claim: ClaimLifecycleRevision) => {
    setBusy(`history-${claim.claim_id}`);
    setError("");
    try {
      setHistory(await claimsApi.history(claim.claim_id));
      setHistoryClaim(claim.claim_id);
    } catch (reason) {
      setError(failureText(reason, UNAVAILABLE));
    } finally {
      setBusy("");
    }
  };

  const startCorrection = (claim: ClaimLifecycleRevision) => {
    setCorrectionTarget(claim);
    setCorrectionStatement(claim.statement);
    setCorrectionReason("");
    setCorrectionExpiry(localField(claim.expires_at));
    setCorrectionEvidence({ ...EMPTY_EVIDENCE });
  };

  const correct = async (
    event: FormEvent<HTMLFormElement>,
    target: ClaimLifecycleRevision,
  ) => {
    event.preventDefault();
    setBusy("correct");
    setError("");
    try {
      const saved = await claimsApi.correct(target.claim_id, {
        expected_revision: target.revision,
        statement: correctionStatement,
        intended_use:
          target.origin === "evidence_review"
            ? target.intended_use
            : originBoundary(target.origin).intendedUse,
        evidence: evidence(correctionEvidence),
        reason: correctionReason,
        expires_at: new Date(correctionExpiry).toISOString(),
      });
      setItems((current) => replaceClaim(current, saved));
      setCorrectionTarget(null);
      setStatus("Correction appended; evidence maturity was reset conservatively");
    } catch (reason) {
      setError(failureText(reason, UNAVAILABLE));
    } finally {
      setBusy("");
    }
  };

  const revoke = async (target: ClaimLifecycleRevision) => {
    setBusy("revoke");
    setError("");
    try {
      const saved = await claimsApi.revoke(
        target.claim_id,
        target.revision,
        revokeReason,
      );
      setItems((current) => replaceClaim(current, saved));
      setRevokeTarget(null);
      setRevokeReason("");
      setStatus("Claim revoked; immutable history remains available");
    } catch (reason) {
      setError(failureText(reason, UNAVAILABLE));
    } finally {
      setBusy("");
    }
  };

  const promote = async (
    event: FormEvent<HTMLFormElement>,
    targetClaim: ClaimLifecycleRevision,
    targetStage: ClaimStage,
  ) => {
    event.preventDefault();
    setBusy("promote");
    setError("");
    try {
      const saved = await claimsApi.promote(targetClaim.claim_id, {
        expected_revision: targetClaim.revision,
        target_stage: targetStage,
        evidence: evidence(reviewEvidence),
        reason: reviewReason,
        expires_at: new Date(reviewExpiry).toISOString(),
        reviewer_kind: "accountable_human",
      });
      setQueue((current) => replaceClaim(current, saved));
      setReviewTarget(null);
      setStatus(`Accountable human review advanced the claim to ${targetStage}`);
    } catch (reason) {
      setError(failureText(reason, UNAVAILABLE));
    } finally {
      setBusy("");
    }
  };

  const inputClass = "mt-2 min-h-11 w-full rounded-lg border border-border bg-background px-3";
  return (
    <div className="min-h-full flex-1 bg-[radial-gradient(circle_at_top_left,rgba(34,211,238,0.10),transparent_34%),radial-gradient(circle_at_bottom_right,rgba(139,92,246,0.12),transparent_30%)]">
      <AppHeader />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <header className="max-w-4xl border-l-4 border-cyan-400 pl-5">
          <p className="text-xs font-semibold uppercase tracking-[0.24em] text-cyan-300">Evidence custody · accountable review</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Claim lifecycle firewall</h1>
          <p className="mt-3 max-w-3xl leading-7 text-muted">Every statement keeps its origin, exact Evidence Graph revision, expiry and immutable history. Software cannot approve a promotion. Only an authenticated accountable human reviewer can advance one adjacent evidence stage.</p>
          <div className="mt-4 flex flex-wrap gap-4 text-sm">
            <Link href="/cosmos/lab" className="text-accent hover:underline">Experimental Lab boundary</Link>
            <Link href="/" className="text-accent hover:underline">Return to application</Link>
          </div>
        </header>

        <div className="mt-6 rounded-xl border border-amber-400/40 bg-amber-400/10 p-4 text-sm text-amber-100">Cultural records remain cultural context. Experimental Lab records remain exploratory hypotheses. Health recommendations are unavailable under the current non-diagnostic scope.</div>
        <p aria-live="polite" className="mt-3 min-h-6 text-sm text-accent">{status}</p>
        {error && <p role="alert" className="mt-2 rounded-xl border border-red-400/40 bg-red-400/10 p-4 text-sm text-red-200">{error}</p>}

        <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(22rem,0.8fr)]">
          <form onSubmit={submit} className="rounded-2xl border border-cyan-400/30 bg-surface/90 p-5">
            <h2 className="text-xl font-semibold">Submit a traceable statement</h2>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className="text-sm sm:col-span-2"><span className="font-medium">Statement</span><textarea required value={draft.statement} onChange={(event) => setDraft({ ...draft, statement: event.target.value })} rows={3} className={`${inputClass} py-2`} /></label>
              <label className="text-sm"><span className="font-medium">Origin</span><select value={draft.origin} onChange={(event) => { const origin = event.target.value as ClaimOrigin; setDraft({ ...draft, origin, ...originBoundary(origin) }); }} className={inputClass}><option value="evidence_review">Evidence review</option><option value="cultural_record">Cultural record</option><option value="experimental_lab">Experimental Lab</option></select></label>
              <label className="text-sm"><span className="font-medium">Intended use</span><select disabled={draft.origin !== "evidence_review"} value={draft.intendedUse} onChange={(event) => setDraft({ ...draft, intendedUse: event.target.value as ClaimIntendedUse })} className={inputClass}>{draft.origin === "evidence_review" ? <><option value="evidence_statement">Evidence statement</option><option value="product_claim">Product claim candidate</option></> : <option value={draft.intendedUse}>{draft.intendedUse.replaceAll("_", " ")}</option>}</select></label>
              <label className="text-sm"><span className="font-medium">Source ID</span><input required value={draft.sourceId} onChange={(event) => setDraft({ ...draft, sourceId: event.target.value })} className={inputClass} /></label>
              <label className="text-sm"><span className="font-medium">Source version</span><input required value={draft.sourceVersion} onChange={(event) => setDraft({ ...draft, sourceVersion: event.target.value })} className={inputClass} /></label>
              <label className="text-sm sm:col-span-2"><span className="font-medium">Source SHA-256</span><input required value={draft.sourceSha256} onChange={(event) => setDraft({ ...draft, sourceSha256: event.target.value })} className={inputClass} /></label>
              <EvidenceInputs draft={draft} setDraft={(next) => setDraft({ ...draft, ...next })} prefix="Initial" />
              <label className="text-sm"><span className="font-medium">Expiry</span><input required type="datetime-local" value={draft.expiresAt} onChange={(event) => setDraft({ ...draft, expiresAt: event.target.value })} className={inputClass} /></label>
            </div>
            <button type="submit" disabled={busy === "submit"} className="mt-6 min-h-11 rounded-lg bg-cyan-600 px-5 font-semibold text-white disabled:opacity-50">{busy === "submit" ? "Submitting…" : "Submit claim"}</button>
          </form>

          <section aria-labelledby="owned-claims-heading" className="rounded-2xl border border-border bg-surface/80 p-5">
            <h2 id="owned-claims-heading" className="text-xl font-semibold">Your current claims</h2>
            {items.length === 0 ? <p className="mt-5 text-sm text-muted">No claims submitted yet.</p> : <div className="mt-5 space-y-4">{items.map((item) => <article key={item.claim_id} className="rounded-xl border border-border bg-background/80 p-4"><p className="text-xs font-semibold uppercase tracking-wider text-cyan-300">{item.stage.replaceAll("_", " ")} · {item.disposition}</p><h3 className="mt-2 font-medium">{item.statement}</h3><p className="mt-2 text-sm text-muted">Revision {item.revision} · {item.origin.replaceAll("_", " ")} · expires {new Date(item.expires_at).toLocaleDateString()}</p><div className="mt-4 flex flex-wrap gap-2"><button type="button" disabled={busy === `history-${item.claim_id}`} onClick={() => void showHistory(item)} className="min-h-11 rounded-lg border border-border px-3 text-sm">History</button>{item.disposition === "active" && <><button type="button" onClick={() => startCorrection(item)} className="min-h-11 rounded-lg border border-amber-400/40 px-3 text-sm">Correct</button><button type="button" onClick={() => { setRevokeTarget(item); setRevokeReason(""); }} className="min-h-11 rounded-lg border border-red-400/40 px-3 text-sm text-red-200">Revoke</button></>}</div></article>)}</div>}
          </section>
        </div>

        {history && <section className="mt-6 rounded-2xl border border-border bg-surface/80 p-5"><div className="flex items-center justify-between gap-3"><h2 className="text-xl font-semibold">Immutable history for {historyClaim}</h2><button type="button" onClick={() => setHistory(null)} className="min-h-11 rounded-lg border border-border px-3">Close</button></div><ol className="mt-4 space-y-3">{history.map((revision) => <li key={revision.revision} className="rounded-lg border border-border p-3 text-sm"><strong>Revision {revision.revision}: {revision.action}</strong><span className="ml-2 text-muted">{revision.stage.replaceAll("_", " ")}{revision.reason ? ` · ${revision.reason}` : ""}</span></li>)}</ol></section>}

        <section className="mt-6 rounded-2xl border border-violet-400/30 bg-surface/80 p-5"><h2 className="text-xl font-semibold">Accountable human review queue</h2><p className="mt-2 text-sm text-muted">A score, model or automated system cannot approve a promotion. Every control below records the authenticated human reviewer.</p><PoliteMessage message={reviewNotice} className="mt-4 rounded-lg border border-border p-3 text-sm text-muted" />{queue.length > 0 && <div className="mt-5 space-y-3">{queue.map((item) => { const next = NEXT_STAGE[item.stage]; return <article key={item.claim_id} className="rounded-xl border border-border p-4"><p className="font-medium">{item.statement}</p><p className="mt-1 text-sm text-muted">Current stage: {item.stage.replaceAll("_", " ")}</p>{next && item.disposition === "active" ? <button type="button" onClick={() => { setReviewTarget(item); setReviewEvidence({ ...EMPTY_EVIDENCE }); setReviewReason(""); setReviewExpiry(localField(item.expires_at)); }} className="mt-3 min-h-11 rounded-lg border border-violet-400/50 px-3 text-sm">Review for {next.replaceAll("_", " ")}</button> : <p className="mt-3 text-sm text-muted">No upward transition is available.</p>}</article>; })}</div>}</section>

        {correctionTarget && <div role="dialog" aria-modal="true" aria-labelledby="correct-title" className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/75 p-4"><form onSubmit={(event) => void correct(event, correctionTarget)} className="my-8 w-full max-w-2xl rounded-2xl border border-amber-400/40 bg-background p-6"><h2 id="correct-title" className="text-xl font-semibold">Append a correction</h2><p className="mt-2 text-sm text-muted">A correction never overwrites history and requires replacement evidence.</p><label className="mt-4 block text-sm"><span className="font-medium">Corrected statement</span><textarea required value={correctionStatement} onChange={(event) => setCorrectionStatement(event.target.value)} className={`${inputClass} py-2`} /></label><div className="mt-4 grid gap-4 sm:grid-cols-2"><EvidenceInputs draft={correctionEvidence} setDraft={setCorrectionEvidence} prefix="Replacement" /><label className="text-sm sm:col-span-2"><span className="font-medium">Correction reason</span><input required value={correctionReason} onChange={(event) => setCorrectionReason(event.target.value)} className={inputClass} /></label><label className="text-sm"><span className="font-medium">Expiry</span><input required type="datetime-local" value={correctionExpiry} onChange={(event) => setCorrectionExpiry(event.target.value)} className={inputClass} /></label></div><div className="mt-5 flex gap-3"><button type="submit" disabled={busy === "correct"} className="min-h-11 rounded-lg bg-amber-600 px-4 font-semibold text-white">Append correction</button><button type="button" onClick={() => setCorrectionTarget(null)} className="min-h-11 rounded-lg border border-border px-4">Cancel</button></div></form></div>}

        {reviewTarget && NEXT_STAGE[reviewTarget.stage] && <div role="dialog" aria-modal="true" aria-labelledby="review-title" className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/75 p-4"><form onSubmit={(event) => void promote(event, reviewTarget, NEXT_STAGE[reviewTarget.stage]!)} className="my-8 w-full max-w-2xl rounded-2xl border border-violet-400/40 bg-background p-6"><h2 id="review-title" className="text-xl font-semibold">Accountable human promotion review</h2><p className="mt-2 text-sm text-muted">Target: {NEXT_STAGE[reviewTarget.stage]!.replaceAll("_", " ")}. The evidence must explicitly support this claim and contain no contradiction.</p><div className="mt-4 grid gap-4 sm:grid-cols-2"><EvidenceInputs draft={reviewEvidence} setDraft={setReviewEvidence} prefix="Fresh" /><label className="text-sm sm:col-span-2"><span className="font-medium">Review reason</span><input required value={reviewReason} onChange={(event) => setReviewReason(event.target.value)} className={inputClass} /></label><label className="text-sm"><span className="font-medium">Expiry</span><input required type="datetime-local" value={reviewExpiry} onChange={(event) => setReviewExpiry(event.target.value)} className={inputClass} /></label></div><div className="mt-5 flex gap-3"><button type="submit" disabled={busy === "promote"} className="min-h-11 rounded-lg bg-violet-600 px-4 font-semibold text-white">Record human promotion</button><button type="button" onClick={() => setReviewTarget(null)} className="min-h-11 rounded-lg border border-border px-4">Cancel</button></div></form></div>}

        {revokeTarget && <div role="dialog" aria-modal="true" aria-labelledby="revoke-title" className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"><div className="w-full max-w-md rounded-2xl border border-red-400/40 bg-background p-6"><h2 id="revoke-title" className="text-xl font-semibold">Revoke this claim?</h2><p className="mt-2 text-sm text-muted">Revocation is terminal. The authenticated history remains.</p><label className="mt-4 block text-sm"><span className="font-medium">Revocation reason</span><input required value={revokeReason} onChange={(event) => setRevokeReason(event.target.value)} className={inputClass} /></label><div className="mt-5 flex gap-3"><button type="button" disabled={!revokeReason || busy === "revoke"} onClick={() => void revoke(revokeTarget)} className="min-h-11 rounded-lg bg-red-600 px-4 font-semibold text-white disabled:opacity-50">Confirm revocation</button><button type="button" onClick={() => setRevokeTarget(null)} className="min-h-11 rounded-lg border border-border px-4">Cancel</button></div></div></div>}
      </main>
    </div>
  );
}
