// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Complete immutable finding display
import type { Finding } from "@/lib/evidence-findings/contracts";
import { referenceKeys } from "@/lib/evidence-findings/contracts";
import { findingLabel } from "@/lib/evidence-findings/messages";
import type { FindingMessages } from "@/lib/evidence-findings/messages";

/** Display every descriptive field and the exact source without upgrading its authority. */
export function Details({ finding: f, messages: m, language }: {
  /** Actual admitted server revision. */
  finding: Finding;
  /** Complete translated interface. */
  messages: FindingMessages;
  /** Contract-code label language. */
  language: string;
}) {
  const label = (value: string) => findingLabel(value, language);
  const rows: [string, string | number][] = [
    [m.revision, f.revision], [m.kind, label(f.kind)], [m.lifecycle, label(f.lifecycle)], [m.basis, label(f.basis)], [m.concern, label(f.concern_level)],
    [m.occurred, f.occurred_at], [m.recorded, f.recorded_at], [m.actor, f.operator_id], [m.subject, f.subject_ref],
    [m.source, f.source.object_id], [m.source + " · " + m.version, f.source.version], [m.sourceType, label(f.source.source_type)], [m.source + " · SHA-256", f.source.sha256],
    [m.graphId, f.evidence_graph.graph_id], [m.graph + " · " + m.revision, f.evidence_graph.revision], [m.graph + " · SHA-256", f.evidence_graph.sha256],
    [m.direction, label(f.observation.direction)], [m.reason, f.observation.reason_code], [m.unit, f.observation.unit ?? m.none],
    [m.expected, f.observation.expected_category ?? m.none], [m.observed, f.observation.observed_category ?? m.none],
    [m.missingness, label(f.observation.missingness)], [m.adherence, label(f.observation.adherence)], [m.endpoint, f.observation.affects_prespecified_endpoint ? m.yes : m.no],
    [m.contradiction, f.contradicts_finding_id ?? m.none], [m.correctionReason, f.correction_reason ?? m.none], [m.digest, f.finding_sha256],
  ];
  return <article className="space-y-3 rounded-lg border border-border p-4" aria-label={f.finding_id + " · " + m.revision + " " + f.revision}>
    <h3 className="break-all font-semibold">{f.finding_id} · {m.revision} {f.revision} · {label(f.lifecycle)}</h3>
    <details><summary className="min-h-11 cursor-pointer">{m.details}</summary><dl className="grid gap-2 text-sm sm:grid-cols-2">{rows.map(([name, value]) => <div key={name} className="break-all"><dt className="text-muted">{name}</dt><dd>{value}</dd></div>)}{referenceKeys.map((key) => <div key={key} className="break-all"><dt className="text-muted">{label(key)}</dt><dd>{f[key] ? f[key].object_id + " · " + f[key].version : m.none}</dd></div>)}</dl></details>
  </article>;
}
