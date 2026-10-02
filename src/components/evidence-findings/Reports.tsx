// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Non-mutating proposals and suppression-preserving aggregates
import type { Aggregate, Impact } from "@/lib/evidence-findings/contracts";
import { findingLabel } from "@/lib/evidence-findings/messages";
import type { FindingMessages } from "@/lib/evidence-findings/messages";

/** Render actual read-only proposals and aggregate privacy decisions, never synthetic zeros. */
export function Reports({ impact, aggregate: report, messages: m, language }: {
  /** Actual owner/claim-filtered proposal report. */
  impact: Impact;
  /** Actual owner aggregate with threshold and complementary suppression. */
  aggregate: Aggregate;
  /** Complete translated interface. */
  messages: FindingMessages;
  /** Language of known descriptive labels. */
  language: string;
}) {
  return <section className="space-y-4" aria-label={m.reports}>
    <h2 className="text-xl font-semibold">{m.proposals}</h2>
    {impact.actions.length ? <ul className="list-inside list-disc">{impact.actions.map((code) => <li key={code}>{findingLabel(code, language)}</li>)}</ul> : <p>{m.noActions}</p>}
    <ul className="space-y-1 text-sm">{impact.finding_ids.map((id) => <li className="break-all" key={id}>{id}</li>)}</ul>
    <h2 className="text-xl font-semibold">{m.aggregate}</h2><p>{m.threshold}: {report.minimum_distinct_subjects}</p>
    {report.suppressed ? <p>{m.suppressed}</p> : <>
      <p>{m.total}: {report.total_findings} · {m.subjects}: {report.total_distinct_subjects}</p>
      <div className="space-y-3">{report.cells.map((cell, index) => <article key={index} className="rounded-lg border border-border p-3"><h3 className="font-semibold">{findingLabel(cell.kind, language)}</h3>
        {cell.suppressed ? <p>{m.suppressed}</p> : <dl className="grid gap-2 sm:grid-cols-2"><div><dt>{m.total}</dt><dd>{cell.finding_count}</dd></div><div><dt>{m.subjects}</dt><dd>{cell.distinct_subjects}</dd></div><div><dt>{m.proportion}</dt><dd>{cell.proportion}</dd></div><div><dt>{findingLabel("protocol", language)}</dt><dd>{cell.protocol_version ?? m.none}</dd></div><div><dt>{findingLabel("setup", language)}</dt><dd>{cell.setup_version ?? m.none}</dd></div></dl>}
      </article>)}</div>
    </>}
  </section>;
}
