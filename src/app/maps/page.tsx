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
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { EvidenceInspection } from "@/lib/inspection/evidence";

function MapsWorkspace() {
  const [graphId, setGraphId] = useState("");
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const [inspection, setInspection] = useState<EvidenceInspection | null>(null);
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
    setError(null);
    try {
      const head = await api.evidenceGraphForInspection(selected);
      const projection = await api.inspectEvidenceGraph(selected, head.graph.revision);
      if (projection.revision_digest !== head.revision_digest) {
        throw new Error("The graph changed while loading. Reload its latest revision.");
      }
      if (currentRequest === requestId.current) setInspection(projection);
    } catch (reason: unknown) {
      if (currentRequest === requestId.current) {
        setError(reason instanceof Error ? reason.message : "Evidence inspection is unavailable");
      }
    } finally {
      if (currentRequest === requestId.current) setLoading(false);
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
