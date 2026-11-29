// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Shared seven-class epistemic disclosure pill bound to backend contract
"use client";

import evidenceContract from "../../config/evidence-contract.json";
import type { Evidence } from "@/lib/learn-api";
import type { ResolvedEvidenceDisclosure } from "@/lib/reviewed-evidence";

/** Canonical ordered list of the seven permitted evidence classes (parity with backend). */
export const EVIDENCE_CLASSES_ORDER: readonly Evidence[] =
  evidenceContract.classes as readonly Evidence[];

/** Display names of the seven shared evidence classes from config/evidence-contract.json. */
export const EVIDENCE_LABELS: Record<Evidence, string> =
  evidenceContract.labels as Record<Evidence, string>;

const EVIDENCE_STYLES: Record<Evidence, string> = {
  astronomy: "border-accent/50 bg-accent/10 text-foreground",
  mathematics: "border-accent/50 bg-accent/10 text-foreground",
  established_science: "border-accent/50 bg-accent/10 text-foreground",
  history: "border-sky-500/50 bg-sky-500/10 text-foreground",
  contested_research: "border-amber-500/60 bg-amber-500/10 text-amber-300",
  cultural_tradition: "border-violet-500/60 bg-violet-500/10 text-violet-300",
  esoteric_tradition: "border-violet-500/60 bg-violet-500/10 text-violet-300",
};

const NEUTRAL_STYLE = "border-border bg-surface-2 text-muted";
const MIXED_STYLE = "border-amber-500/60 bg-amber-500/10 text-amber-200";

/** Props accepted by EvidencePill for either curated Learn entries or reviewed claim disclosures. */
export type EvidencePillProps =
  | {
      /** Evidence class for a directly classified disclosure. */
      evidence: Evidence;
      /** Reviewed claim disclosure resolved for the current surface. */
      disclosure?: undefined;
      /** Claim revision associated with the evidence when available. */
      claimRevision?: number;
      /** Additional classes for the rendered pill. */
      className?: string;
    }
  | {
      /** Reviewed claim disclosure resolved for the current surface. */
      disclosure: ResolvedEvidenceDisclosure;
      /** Evidence class for a directly classified disclosure. */
      evidence?: undefined;
      /** Claim revision associated with the evidence when available. */
      claimRevision?: undefined;
      /** Additional classes for the rendered pill. */
      className?: string;
    };

/** Reusable epistemic disclosure pill bound to curated Learn evidence or reviewed claim metadata. */
export function EvidencePill(props: EvidencePillProps) {
  const { className = "" } = props;

  if (props.evidence !== undefined) {
    const revSuffix = props.claimRevision !== undefined ? ` · rev ${props.claimRevision}` : "";
    return (
      <span
        data-evidence={props.evidence}
        data-evidence-state="verified"
        data-claim-revisions={props.claimRevision !== undefined ? String(props.claimRevision) : undefined}
        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${EVIDENCE_STYLES[props.evidence]} ${className}`.trim()}
      >
        {EVIDENCE_LABELS[props.evidence]}
        {revSuffix}
      </span>
    );
  }

  const { disclosure } = props;
  if (disclosure.kind === "loading") {
    return (
      <span
        data-evidence="loading"
        data-evidence-state="loading"
        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${NEUTRAL_STYLE} ${className}`.trim()}
      >
        Checking reviewed claims…
      </span>
    );
  }
  if (disclosure.kind === "unavailable") {
    return (
      <span
        data-evidence="unavailable"
        data-evidence-state="unavailable"
        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${NEUTRAL_STYLE} ${className}`.trim()}
      >
        Claim lookup unavailable
      </span>
    );
  }
  if (disclosure.kind === "absent") {
    return (
      <span
        data-evidence="unreviewed"
        data-evidence-state="absent"
        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${NEUTRAL_STYLE} ${className}`.trim()}
      >
        No reviewed claim attached
      </span>
    );
  }
  if (disclosure.kind === "mixed") {
    const revTag = disclosure.revisions.map((r) => `r${r}`).join(",");
    return (
      <span
        data-evidence="mixed"
        data-evidence-state="mixed"
        data-evidence-classes={disclosure.classes.join(",")}
        data-claim-revisions={disclosure.revisions.join(",")}
        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${MIXED_STYLE} ${className}`.trim()}
      >
        Mixed evidence: {disclosure.labels.join(" · ")} ({revTag})
      </span>
    );
  }

  const revTag =
    disclosure.revisions.length === 1
      ? `rev ${disclosure.revisions[0]}`
      : disclosure.revisions.map((r) => `r${r}`).join(",");
  return (
    <span
      data-evidence={disclosure.evidenceClass}
      data-evidence-state="verified"
      data-claim-revisions={disclosure.revisions.join(",")}
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${EVIDENCE_STYLES[disclosure.evidenceClass]} ${className}`.trim()}
    >
      {disclosure.label} · {revTag}
    </span>
  );
}

/** Alias preserving the existing Learn view export name. */
export const EvidenceBadge = EvidencePill;
