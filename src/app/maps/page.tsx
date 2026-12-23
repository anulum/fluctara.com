// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Owner-scoped read-only evidence inspector
"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { EvidenceInspector } from "@/components/inspection/EvidenceInspector";
import { EvidenceComparisonView } from "@/components/inspection/EvidenceComparison";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { EvidenceInspection } from "@/lib/inspection/evidence";
import type { EvidenceComparison } from "@/lib/inspection/comparison";

function MapsWorkspace() {
  const [graphId, setGraphId] = useState("");
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const [inspection, setInspection] = useState<EvidenceInspection | null>(null);
  const [comparison, setComparison] = useState<EvidenceComparison | null>(null);
  const [baseRevision, setBaseRevision] = useState(1);
  const [targetRevision, setTargetRevision] = useState(2);
  const [comparisonError, setComparisonError] = useState<string | null>(null);
  const [comparisonBusy, setComparisonBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const requestId = useRef(0);

  useEffect(() => {
    let current = true;
    api.evidenceGraphsForInspection()
      .then((graphs) => {
        if (current) setRecentIds(graphs.map((item) => item.graph.graph_id));
      })
      .catch(() => { if (current) setRecentIds([]); });
    return () => { current = false; };
  }, []);

  async function load(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const selected = graphId.trim();
    if (!selected || selected.length > 128) {
      setError("Enter a valid graph ID (1–128 characters).");
      return;
    }
    const currentRequest = ++requestId.current;
    setLoading(true);
    setInspection(null);
    setComparisonBusy(false);
    setComparison(null);
    setComparisonError(null);
    setError(null);
    try {
      const head = await api.evidenceGraphForInspection(selected);
      const projection = await api.inspectEvidenceGraph(selected, head.graph.revision);
      if (projection.revision_digest !== head.revision_digest) {
        throw new Error("The graph changed while loading. Reload its latest revision.");
      }
      if (currentRequest === requestId.current) {
        setInspection(projection);
        setBaseRevision(Math.max(1, projection.revision - 1));
        setTargetRevision(projection.revision);
      }
    } catch (reason: unknown) {
      if (currentRequest === requestId.current) {
        setError(reason instanceof Error ? reason.message : "Evidence inspection is unavailable");
      }
    } finally {
      if (currentRequest === requestId.current) setLoading(false);
    }
  }

  async function compare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const selected = inspection;
    if (!selected || !Number.isInteger(baseRevision) || !Number.isInteger(targetRevision) ||
        baseRevision < 1 || baseRevision >= targetRevision || targetRevision > selected.revision) {
      setComparisonError("Choose two ascending revisions at or below the current head.");
      return;
    }
    const currentRequest = requestId.current;
    setComparisonBusy(true);
    setComparison(null);
    setComparisonError(null);
    try {
      const result = await api.compareEvidenceGraph(selected.graph_id, baseRevision, targetRevision, selected.revision);
      if (result.current_revision_digest !== selected.revision_digest) {
        throw new Error("The graph changed while comparing. Reload its latest revision.");
      }
      if (currentRequest === requestId.current) setComparison(result);
    } catch (reason: unknown) {
      if (currentRequest === requestId.current) setComparisonError(reason instanceof Error ? reason.message : "Evidence comparison is unavailable");
    } finally {
      if (currentRequest === requestId.current) setComparisonBusy(false);
    }
  }

  async function exportComparison() {
    const selected = inspection;
    const result = comparison;
    if (!selected || !result) return;
    const currentRequest = requestId.current;
    setComparisonBusy(true);
    setComparisonError(null);
    try {
      const exported = await api.exportEvidenceComparison(selected.graph_id, result.base_revision, result.target_revision, selected.revision);
      if (exported.current_revision_digest !== selected.revision_digest ||
          exported.base_revision_digest !== result.base_revision_digest ||
          exported.target_revision_digest !== result.target_revision_digest) {
        throw new Error("The graph changed before export. Reload and compare again.");
      }
      if (currentRequest !== requestId.current) return;
      const url = URL.createObjectURL(new Blob([JSON.stringify(exported, null, 2)], { type: "application/json" }));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `evidence-comparison-r${result.base_revision}-r${result.target_revision}.json`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (reason: unknown) {
      if (currentRequest === requestId.current) setComparisonError(reason instanceof Error ? reason.message : "Evidence export is unavailable");
    } finally {
      if (currentRequest === requestId.current) setComparisonBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-semibold">Evidence map</h1>
      <p className="mt-2 text-muted">Inspect recorded, non-causal relationships in one owned graph. Missing and withdrawn evidence stays visible.</p>
      <form onSubmit={load} className="mt-6 flex flex-wrap items-end gap-3">
        <label className="flex min-w-64 flex-col gap-1 text-sm">Graph ID
          <input value={graphId} onChange={(event) => setGraphId(event.target.value)} maxLength={128}
            className="min-h-11 rounded-lg border border-border bg-surface px-3 focus-visible:outline-2 focus-visible:outline-accent" />
        </label>
        <button type="submit" disabled={loading} className="min-h-11 rounded-lg border border-border px-4 focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50">Inspect current revision</button>
      </form>
      {recentIds.length > 0 ? <div className="mt-3 text-sm">
        <p>Recent owned graph IDs:</p>
        <div className="mt-1 flex flex-wrap gap-2">{recentIds.map((id) => <button key={id} type="button" onClick={() => setGraphId(id)} className="min-h-11 rounded-lg border border-border px-3 underline focus-visible:outline-2 focus-visible:outline-accent">{id}</button>)}</div>
      </div> : null}
      {loading ? <p role="status" className="mt-5">Loading exact revision…</p> : null}
      {error ? <p role="alert" className="mt-5 rounded-lg border border-amber-500/50 p-3">{error}</p> : null}
      {inspection ? <div className="mt-8"><EvidenceInspector key={`${inspection.graph_id}:${inspection.revision_digest}`} inspection={inspection} /></div> : null}
      {inspection && inspection.revision >= 2 ? <section aria-label="Choose evidence revisions" className="mt-8 rounded-xl border border-border p-4">
        <h2 className="text-lg font-semibold">Compare recorded revisions</h2>
        <p className="mt-1 text-sm text-muted">Choose two historical revisions. The current head must remain unchanged while the comparison loads.</p>
        <form noValidate onSubmit={compare} className="mt-4 flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm">Base revision
            <input type="number" min={1} max={inspection.revision - 1} value={baseRevision} onChange={(event) => setBaseRevision(Number(event.target.value))} className="min-h-11 w-28 rounded-lg border border-border bg-surface px-3 focus-visible:outline-2 focus-visible:outline-accent" />
          </label>
          <label className="flex flex-col gap-1 text-sm">Target revision
            <input type="number" min={2} max={inspection.revision} value={targetRevision} onChange={(event) => setTargetRevision(Number(event.target.value))} className="min-h-11 w-28 rounded-lg border border-border bg-surface px-3 focus-visible:outline-2 focus-visible:outline-accent" />
          </label>
          <button type="submit" disabled={comparisonBusy} className="min-h-11 rounded-lg border border-border px-4 focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50">Compare revisions</button>
        </form>
        {comparisonBusy ? <p role="status" className="mt-3">Checking exact revisions…</p> : null}
        {comparisonError ? <p role="alert" className="mt-3 rounded-lg border border-amber-500/50 p-3">{comparisonError}</p> : null}
        {comparison ? <div className="mt-6 space-y-4"><EvidenceComparisonView comparison={comparison} />
          <button type="button" disabled={comparisonBusy} onClick={() => void exportComparison()} className="min-h-11 rounded-lg border border-border px-4 focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50">Download redacted JSON diff</button>
        </div> : null}
      </section> : null}
    </main>
  );
}

/** Account-keyed workspace drops prior account evidence on an auth switch. */
export default function MapsPage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);
  if (!hydrated || !user) return <div className="flex-1 p-6 text-muted">Loading…</div>;
  return <div className="flex-1"><AppHeader /><MapsWorkspace key={user.id} /></div>;
}
