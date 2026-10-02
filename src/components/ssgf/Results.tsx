// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Observed native geometry and audio intent
"use client";

import { useId, useState } from "react";
import type { Observation, StepLog } from "@/lib/ssgf/contracts";
import type { SsgfMessages } from "@/lib/ssgf/messages";

const METRICS = ["r_global", "fiedler_value", "spectral_gap", "u_total", "c_micro"] as const;
const LOG_FIELDS: (keyof StepLog)[] = ["step", "r_global", "fiedler_value", "spectral_gap", "u_total", "c_micro", "gate_open", "refusal", "tcbo_p_h1", "tcbo_gate_open", "pgbo_u_norm", "pgbo_h_frob"];

/** Present every actual receipt, with static model history and explicit absent data. */
export function Results({ observation, messages }: { observation: Observation; messages: SsgfMessages }) {
  const titleId = useId(), metricId = useId();
  const [metric, setMetric] = useState<typeof METRICS[number]>("r_global");
  const { logs, state, audio } = observation;
  const values = logs.map((row) => row[metric]);
  const minimum = Math.min(...values), maximum = Math.max(...values);
  const points = logs.map((row, index) => `${logs.length === 1 ? 160 : 10 + index * 300 / (logs.length - 1)},${maximum === minimum ? 60 : 110 - (row[metric] - minimum) * 100 / (maximum - minimum)}`).join(" ");
  const display = (value: string | number | boolean): string => typeof value === "boolean" ? (value ? messages.yes : messages.no) : String(value);
  return <section className="space-y-4" aria-labelledby={titleId}>
    <h3 id={titleId} className="font-semibold">{messages.results}</h3>
    <p className="text-sm text-muted">{observation.initialisation ? messages.known : messages.unknown}</p>
    {state && <p className="font-mono text-sm">r_global: {state.r_global} · {messages.cycles}: {state.step_count}</p>}
    <p className="text-xs text-muted">{messages.lifetime} {messages.units}</p>
    {!state && !audio && logs.length === 0 && <p className="text-sm text-muted">{messages.empty}</p>}
    {logs.length > 0 && <>
      <figure className="rounded-lg border border-border p-3">
        <figcaption className="mb-3 text-sm">{messages.chart}</figcaption>
        <label htmlFor={metricId} className="mr-3 text-sm">{messages.metric}</label>
        <select id={metricId} className="min-h-11 rounded border border-border bg-background px-3" value={metric}
          onChange={(event) => setMetric(event.currentTarget.value as typeof metric)}>
          {METRICS.map((key) => <option key={key} value={key}>{key}</option>)}
        </select>
        <svg viewBox="0 0 320 120" className="mt-3 h-32 w-full text-accent" role="img" aria-label={`${messages.chart}: ${metric}`}>
          <polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
        <p className="font-mono text-xs text-muted">{minimum} … {maximum}</p>
      </figure>
      <div className="overflow-x-auto rounded-lg border border-border" tabIndex={0} role="region" aria-label={messages.history}>
        <table className="w-full text-left font-mono text-xs"><caption className="p-3 text-left">{messages.history}</caption>
          <thead><tr>{LOG_FIELDS.map((key) => <th key={key} scope="col" className="whitespace-nowrap p-3">{key}</th>)}</tr></thead>
          <tbody>{logs.map((row) => <tr key={row.step}>{LOG_FIELDS.map((key) => <td key={key} className="whitespace-nowrap border-t border-border p-3">{display(row[key])}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </>}
    {audio && <div className="rounded-lg border border-border p-4">
      <h4 className="text-sm font-semibold">{messages.nativeIntent}</h4>
      <dl className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
        {Object.entries(audio).map(([key, value]) => <div key={key} className="flex flex-wrap justify-between gap-2">
          <dt className="font-mono">{key}{key.endsWith("_hz") ? " (Hz)" : key.endsWith("_deg") ? " (°)" : ""}</dt>
          <dd className="font-mono">{display(value)}</dd>
        </div>)}
      </dl>
    </div>}
  </section>;
}
