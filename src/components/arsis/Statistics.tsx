// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Source-separated recorded history
import type { Stats } from "@/lib/arsis/contracts";
import { label, type Messages } from "@/lib/arsis/messages";

/** Display absence, valid zero and unknown legacy provenance as distinct states. */
export function Statistics({ value, m }: { value: Stats; m: Messages }) {
  return <section className="space-y-4 rounded-xl border border-border bg-surface p-5" aria-label={m.statistics}>
    <h2 className="text-xl font-semibold">{m.statistics}</h2>
    <dl className="grid gap-3 sm:grid-cols-2"><div><dt className="text-sm text-muted">{m.sessions}</dt><dd>{value.total_sessions}</dd></div>
      <div><dt className="text-sm text-muted">{m.completion}</dt><dd>{value.total_sessions === 0 ? m.unknown : `${Math.round(value.completion_rate * 100)}%`}</dd></div>
      <div><dt className="text-sm text-muted">{m.last}</dt><dd className="break-words">{value.last_session ?? m.unknown}</dd></div><div><dt className="text-sm text-muted">{m.legacyOutcomes}</dt><dd>{value.legacy_unverified_outcomes}</dd></div>
    </dl><p lang="en" translate="no" className="text-sm leading-6 text-muted">{m.sourceNote}</p>
    <div className="overflow-x-auto"><table className="w-full text-left text-sm"><caption className="sr-only">{m.observations}</caption><thead><tr><th scope="col" className="p-2">{m.observations}</th><th scope="col" className="p-2">{m.samples}</th><th scope="col" className="p-2">{m.mean}</th></tr></thead>
      <tbody>{(["user_rating", "session_evs", "legacy_unknown"] as const).map((source) => <tr key={source} className="border-t border-border"><th scope="row" className="p-2 font-medium">{m[source]}</th><td className="p-2">{value.score_summaries[source].samples}</td><td className="p-2">{value.score_summaries[source].mean === null ? m.unknown : String(value.score_summaries[source].mean)}</td></tr>)}</tbody></table></div>
    {([[m.goals, value.goal_distribution], [m.protocols, value.protocol_distribution]] as const).map(([title, counts]) => <details key={title}><summary className="min-h-11 cursor-pointer">{title}</summary><ul>{Object.entries(counts).map(([key, count]) => <li key={key}>{label(m, key)} · {count}</li>)}</ul></details>)}
  </section>;
}
