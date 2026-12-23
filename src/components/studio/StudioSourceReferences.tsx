// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Saved project source inspection
"use client";
import { useEffect, useState } from "react";
import { failureText } from "@/lib/failure-text";
import { resolveWorkspaceReference } from "@/lib/workspace-reference-client";
import type { WorkspaceReference } from "@/lib/workspace-reference";

function SourceReference({ reference }: { reference: WorkspaceReference }) {
  const [result, setResult] = useState<{ available: boolean; detail: string } | null>(null);
  useEffect(() => {
    const request = new AbortController();
    void resolveWorkspaceReference(reference, request.signal).then(() => {
      if (!request.signal.aborted) setResult({ available: true, detail: "Exact saved version is available." });
    }).catch((failure: unknown) => {
      if (!request.signal.aborted) setResult({ available: false,
        detail: failureText(failure, "Source could not be verified.") });
    });
    return () => request.abort();
  }, [reference]);
  return <li className="rounded border border-border p-3">
    <p className="break-all">{reference.authority}: {reference.id} · version {reference.version}</p>
    <p className="break-all text-xs text-muted">SHA-256: {reference.sha256}</p>
    <p role="status">{!result ? "Checking saved source…" : result.available ? "Available" : "Unavailable or unverified"}</p>
    {result && <p className="text-sm text-muted">{result.detail}</p>}
  </li>;
}

/** Inspect exact pinned references without substituting versions or granting output permission. */
export function StudioSourceReferences({ references }: { references: readonly WorkspaceReference[] }) {
  const [refresh, setRefresh] = useState(0);
  if (!references.length) return null;
  return <section aria-label="Linked sources" className="mt-4">
    <h3 className="font-semibold">Linked sources</h3>
    <p className="text-sm text-muted">Checks preserve each saved version and digest. Availability does not authorize rendering linked sources.</p>
    <button type="button" className="my-3 underline" onClick={() => setRefresh(value => value + 1)}>Check sources again</button>
    <ul className="space-y-2">{references.map((reference, index) => <SourceReference
      key={`${refresh}:${index}:${JSON.stringify(reference)}`} reference={reference} />)}</ul>
  </section>;
}
