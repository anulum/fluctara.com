// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Source-separated progress results
import type { Overview } from "@/lib/progress/contracts";
import type { ProgressMessages } from "@/lib/progress/messages";

/** Render admitted reports, independent reward counts and honest achievement criteria. */
export function Results({ value, messages: m }: { value: Overview; messages: ProgressMessages }) {
  const { summary: s, level: l, earned, available } = value;
  const earnedIds = new Set(earned.map((a) => a.id));
  return <div className="space-y-6">
    <section aria-label={m.rewards} className="rounded-xl border border-border bg-surface p-5">
      <h2 className="text-xl font-semibold">{m.rewards}</h2><p className="mt-2 text-sm text-muted">{m.rewardBasis}</p>
      <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
        <div><dt>{m.level}</dt><dd>{l.level}</dd></div><div><dt>{m.xp}</dt><dd>{l.xp}</dd></div>
        <div><dt>{m.next}</dt><dd>{l.xp_to_next_level === 0 ? m.max : l.xp_to_next_level}</dd></div>
        <div><dt>{m.coins}</dt><dd>{s.progress.coins}</dd></div><div><dt>{m.streak}</dt><dd>{l.streak_days}</dd></div><div><dt>{m.best}</dt><dd>{l.streak_best}</dd></div>
      </dl>
    </section>
    <section aria-label={m.reports} className="rounded-xl border border-border bg-surface p-5">
      <h2 className="text-xl font-semibold">{m.reports}</h2><p className="mt-2 text-sm text-muted">{m.reportBasis}</p>
      <dl className="mt-4 grid grid-cols-2 gap-4">
        <div><dt>{m.records}</dt><dd>{s.metrics.total_sessions} / {s.recorded_session_limit}</dd></div>
        <div><dt>{m.allRecords}</dt><dd>{s.recorded_session_count}</dd></div>
        <div><dt>{m.minutes}</dt><dd>{s.metrics.total_duration_min}</dd></div>
        <div><dt>{m.average}</dt><dd>{s.metrics.avg_duration_min}</dd></div>
        <div><dt>{m.completed}</dt><dd>{s.metrics.completed_sessions}</dd></div>
      </dl>
      {s.metrics.total_sessions === 0 && <p className="mt-4 text-muted">{m.empty}</p>}
    </section>
    <section aria-label={m.goals} className="rounded-xl border border-border bg-surface p-5">
      <h2 className="text-xl font-semibold">{m.goals}</h2><p className="mt-2 text-sm text-muted">{m.goalBasis}</p>
      {s.goals.length === 0 ? <p className="mt-4 text-muted">{m.noGoals}</p> : <ul className="mt-4 space-y-3">
        {s.goals.map((g) => <li key={g.goal_id} className="rounded-lg border border-border p-3">
          <h3 className="font-medium">{g.goal_type}</h3><p>{g.current_value} / {g.target_value} {g.unit}</p>
          <p className="text-sm text-muted">{g.achieved ? m.achieved : m.pending}</p>
        </li>)}
      </ul>}
    </section>
    <section aria-label={m.achievements} className="rounded-xl border border-border bg-surface p-5">
      <h2 className="text-xl font-semibold">{m.achievements}</h2><p className="mt-2 text-sm text-muted">{m.catalogue}</p>
      {earned.length === 0 && <p className="mt-3 text-muted">{m.noEarned}</p>}
      <ul className="mt-4 space-y-3">{[...earned, ...available.filter((a) => !earnedIds.has(a.id))].map((a) => <li key={a.id} className="rounded-lg border border-border p-3">
        <h3 className="font-medium">{a.name}</h3><p className="text-sm text-muted">{a.description}</p>
        <p className="mt-1 text-sm">{earnedIds.has(a.id) ? m.earned : a.evaluated ? m.available : m.unavailable}</p>
      </li>)}</ul>
    </section>
  </div>;
}
