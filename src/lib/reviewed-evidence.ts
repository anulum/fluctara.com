// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Reviewed backend claim disclosure resolution and citation counting
"use client";

import { useEffect, useState } from "react";
import evidenceContract from "../../config/evidence-contract.json";
import type { EvidenceGraphEnvelope } from "./api";
import { claimsApi, type ClaimEvidenceDisclosure } from "./claims-api";
import type { Evidence } from "./learn-api";
import type { EvidenceState } from "./session-evidence";

const ALLOWED_CLASSES: ReadonlySet<string> = new Set(evidenceContract.classes);
const CONTRACT_LABELS: Readonly<Record<string, string>> = evidenceContract.labels;

/** Lookup lifecycle state for account-owned reviewed claim disclosures. */
export type ClaimDisclosureLookupState = "ready" | "loading" | "unavailable";

/** Account-scoped reviewed claim disclosure snapshot. */
export interface AccountClaimDisclosures {
  /** Disclosures returned for the active account. */
  items: ClaimEvidenceDisclosure[];
  /** Status of the account-scoped disclosure lookup. */
  state: ClaimDisclosureLookupState;
}

/** Explicit epistemic disclosure state derived strictly from reviewed backend claim metadata. */
export type ResolvedEvidenceDisclosure =
  | {
    /** Resolution state of the applicable claim evidence. */
    kind: "loading" }
  | {
    /** Resolution state of the applicable claim evidence. */
    kind: "unavailable" }
  | {
    /** Resolution state of the applicable claim evidence. */
    kind: "absent" }
  | {
      /** Resolution state of the applicable claim evidence. */
      kind: "verified";
      /** Canonical class shared by the verified claims. */
      evidenceClass: Evidence;
      /** Display label of the resolved evidence class. */
      label: string;
      /** Identifiers of the claims included in the disposition. */
      claimIds: string[];
      /** Reviewed claim revisions included in the disposition. */
      revisions: number[];
    }
  | {
      /** Resolution state of the applicable claim evidence. */
      kind: "mixed";
      /** Distinct evidence classes represented by the relevant claims. */
      classes: Evidence[];
      /** Display labels for the represented evidence classes. */
      labels: string[];
      /** Identifiers of the claims included in the disposition. */
      claimIds: string[];
      /** Reviewed claim revisions included in the disposition. */
      revisions: number[];
    };

/** Validate whether a backend evidence_class string belongs to the canonical seven-class union. */
export function isCanonicalEvidenceClass(value: string): value is Evidence {
  return ALLOWED_CLASSES.has(value);
}

/** Count citation objects across loaded evidence graph envelopes without conflating graph count. */
export function countEvidenceCitations(graphs: readonly EvidenceGraphEnvelope[]): number {
  let count = 0;
  for (const envelope of graphs) {
    for (const obj of envelope.graph.objects) {
      if (obj.kind === "citation" || obj.kind === "literature_citation") {
        count += 1;
      }
    }
  }
  return count;
}

/** Format an evidence-graph or citation summary carrying explicit lookup state. */
export function formatLookupCount(
  count: number,
  state: EvidenceState,
  singularUnit: string,
  pluralUnit: string,
): string {
  if (state === "loading") return "Loading…";
  if (state === "unavailable") return "Lookup unavailable";
  if (count <= 0) return "None attached";
  return `${count} ${count === 1 ? singularUnit : pluralUnit}`;
}

/** Resolve active reviewed claims bound to specific evidence graphs and/or source identifiers. */
export function resolveReviewedEvidence(params: {
  disclosures: readonly ClaimEvidenceDisclosure[];
  claimsState: ClaimDisclosureLookupState;
  evidenceGraphs?: readonly EvidenceGraphEnvelope[];
  evidenceState?: EvidenceState;
  sourceIds?: readonly string[];
}): ResolvedEvidenceDisclosure {
  const { disclosures, claimsState, evidenceGraphs = [], evidenceState = "ready", sourceIds = [] } =
    params;

  if (claimsState === "loading" || evidenceState === "loading") {
    return { kind: "loading" };
  }
  if (claimsState === "unavailable" || evidenceState === "unavailable") {
    return { kind: "unavailable" };
  }

  const graphKeys = new Set(
    evidenceGraphs.map((env) => `${env.graph.graph_id}:${env.graph.revision}`),
  );
  const sourceSet = new Set(
    sourceIds.map((id) => id.trim()).filter((id) => id.length > 0),
  );

  const matched = disclosures.filter((item) => {
    if (!item.active_for_disclosure) return false;
    if (!isCanonicalEvidenceClass(item.evidence_class)) return false;
    const bySource = sourceSet.size > 0 && sourceSet.has(item.source.source_id);
    const byGraph =
      graphKeys.size > 0 &&
      item.evidence.some((ref) => graphKeys.has(`${ref.graph_id}:${ref.graph_revision}`));
    return bySource || byGraph;
  });

  if (matched.length === 0) {
    return { kind: "absent" };
  }

  const orderedClasses: Evidence[] = [];
  const seen = new Set<Evidence>();
  const claimIds: string[] = [];
  const revisions: number[] = [];

  for (const item of matched) {
    const cls = item.evidence_class as Evidence;
    if (!seen.has(cls)) {
      seen.add(cls);
      orderedClasses.push(cls);
    }
    claimIds.push(item.claim_id);
    revisions.push(item.revision);
  }

  if (orderedClasses.length === 1) {
    const only = orderedClasses[0]!;
    return {
      kind: "verified",
      evidenceClass: only,
      label: CONTRACT_LABELS[only] ?? only,
      claimIds,
      revisions,
    };
  }

  return {
    kind: "mixed",
    classes: orderedClasses,
    labels: orderedClasses.map((cls) => CONTRACT_LABELS[cls] ?? cls),
    claimIds,
    revisions,
  };
}

/** Optional server-side filter scope for reviewed claim disclosure lookups. */
export interface ClaimDisclosureLookupScope {
  /** Optional source identifiers to include in the lookup. */
  readonly sourceIds?: readonly string[];
  /** Optional evidence graph identifiers to include in the lookup. */
  readonly evidenceGraphIds?: readonly string[];
}

/** Load reviewed backend claim disclosures fenced strictly to the signed-in account. */
export function useReviewedClaimDisclosures(
  enabled: boolean,
  accountId: string | null,
  scope?: ClaimDisclosureLookupScope,
): AccountClaimDisclosures {
  const cleanSources = Array.from(
    new Set((scope?.sourceIds ?? []).map((id) => id.trim()).filter((id) => id.length > 0)),
  ).sort();
  const cleanGraphs = Array.from(
    new Set((scope?.evidenceGraphIds ?? []).map((id) => id.trim()).filter((id) => id.length > 0)),
  ).sort();
  const requestKey = `${accountId ?? ""}|s:${cleanSources.join(",")}|g:${cleanGraphs.join(",")}`;

  const [lookup, setLookup] = useState<{
    requestKey: string | null;
    items: ClaimEvidenceDisclosure[];
    state: Exclude<ClaimDisclosureLookupState, "loading">;
  }>({ requestKey: null, items: [], state: "ready" });

  useEffect(() => {
    if (!enabled || !accountId) return;
    let active = true;
    const [, sPart = "", gPart = ""] = requestKey.split("|");
    const parsedSources = sPart.slice(2).split(",").filter(Boolean);
    const parsedGraphs = gPart.slice(2).split(",").filter(Boolean);
    const sourcesArg = parsedSources.length > 0 ? parsedSources : undefined;
    const graphsArg = parsedGraphs.length > 0 ? parsedGraphs : undefined;
    claimsApi
      .disclosures({
        limit: 200,
        ...(sourcesArg ? { sourceIds: sourcesArg } : {}),
        ...(graphsArg ? { evidenceGraphIds: graphsArg } : {}),
      })
      .then((page) => {
        if (!active) return;
        const truncated = Boolean(page?.truncated);
        setLookup({
          requestKey,
          items: Array.isArray(page?.items) ? page.items : [],
          state: truncated ? "unavailable" : "ready",
        });
      })
      .catch(() => {
        if (!active) return;
        setLookup({ requestKey, items: [], state: "unavailable" });
      });
    return () => {
      active = false;
    };
  }, [enabled, accountId, requestKey]);

  if (!enabled || !accountId) {
    return { items: [], state: "ready" };
  }
  if (lookup.requestKey !== requestKey) {
    return { items: [], state: "loading" };
  }
  return { items: lookup.items, state: lookup.state };
}
