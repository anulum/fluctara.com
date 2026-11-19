// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual single-neuron numerical result views

import type { ModelResults, PlvStatus } from "@/lib/neuron-model-contracts";
import type { ModelMessages } from "@/lib/neuron-model-messages";

/** Accessible static results retain the actual run's clock and exact seed. */
export function Results({ results, messages, language }: { results: ModelResults; messages: ModelMessages; language: string }) {
  const number = (value: number) => new Intl.NumberFormat(language === "sk" ? "sk" : "en", { maximumSignificantDigits: 6 }).format(value);
  const plv = (point: { phase_locking_value: number; plv_status: PlvStatus }) => point.plv_status === "available"
    ? number(point.phase_locking_value)
    : point.plv_status === "insufficient_cycles" ? messages.unavailablePlvCycles : messages.unavailablePlv;
  const panel = "rounded-xl border border-border bg-surface p-5";
  const simulation = results.simulation?.response.simulation;
  const sweep = results.sweep;
  const bands = results.bands;
  if (!simulation && !sweep && !bands) return <p className={panel + " text-muted"}>{messages.empty}</p>;
  return (
    <div className="space-y-5">
      {simulation && <section className={panel} aria-labelledby="model-run-result">
        <h2 id="model-run-result" className="text-xl font-semibold">{messages.result}</h2>
        <dl className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[
            [messages.plv, plv(simulation)],
            [messages.firing, number(simulation.firing_rate_hz)], [messages.spikes, number(simulation.spike_count)],
            [messages.potential, number(simulation.mean_membrane_potential)], [messages.steps, number(simulation.steps)],
            [messages.qualityLabel, messages.quality[simulation.entrainment_quality]],
            [messages.frequency, `${number(simulation.entrainment_freq_hz)} Hz`],
            [messages.duration, `${number(simulation.duration_s)} s`], [messages.interval, `${number(simulation.dt_ms)} ms`],
            [messages.runSeed, simulation.seed], [messages.version, simulation.model_version],
          ].map(([label, value]) => <div key={label}><dt className="text-xs text-muted">{label}</dt><dd className="mt-1 break-all font-medium">{value}</dd></div>)}
        </dl>
        <p className="mt-4 break-all text-xs text-muted">{messages.timestamp}: {results.simulation!.response.timestamp}</p>
      </section>}
      {sweep && <section className={panel} aria-labelledby="model-grid-result">
        <h2 id="model-grid-result" className="text-xl font-semibold">{messages.gridResult}</h2>
        <p className="mt-2 text-sm text-muted">{messages.best}: {number(sweep.response.optimal_frequency_hz)} Hz · PLV {number(sweep.response.peak_plv)}</p>
        <svg className="mt-5 w-full max-w-2xl text-accent" viewBox="0 0 360 180" role="img" aria-label={messages.chart}>
          <path d="M20 20 V150 H340" fill="none" stroke="currentColor" strokeOpacity="0.3" />
          <polyline fill="none" stroke="currentColor" strokeWidth="2" points={sweep.response.frequency_response.filter((point) => point.plv_status === "available").map((point) => {
            const width = sweep.controls.max_freq - sweep.controls.min_freq;
            const x = width === 0 ? 180 : 20 + (point.frequency_hz - sweep.controls.min_freq) / width * 320;
            return `${x},${150 - point.phase_locking_value * 130}`;
          }).join(" ")} />
          <text x="20" y="170" fill="currentColor" fontSize="11">{number(sweep.controls.min_freq)} Hz</text>
          <text x="340" y="170" textAnchor="end" fill="currentColor" fontSize="11">{number(sweep.controls.max_freq)} Hz</text>
          <text x="3" y="25" fill="currentColor" fontSize="10">1</text>
          <text x="3" y="150" fill="currentColor" fontSize="10">0</text>
        </svg>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm"><caption className="mb-3 text-left text-muted">{messages.table}</caption>
            <thead><tr>{[messages.frequency, messages.plv, messages.firing, messages.qualityLabel].map((label) => <th key={label} scope="col" className="border-b border-border p-2">{label}</th>)}</tr></thead>
            <tbody>{sweep.response.frequency_response.map((point, index) => <tr key={index}>
              <td className="p-2">{number(point.frequency_hz)} Hz</td><td className="p-2">{plv(point)}</td>
              <td className="p-2">{number(point.firing_rate_hz)}</td><td className="p-2">{messages.quality[point.entrainment_quality]}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </section>}
      {bands && <section className={panel} aria-labelledby="model-bands-result">
        <h2 id="model-bands-result" className="text-xl font-semibold">{messages.bandResult}</h2>
        <div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm">
          <thead><tr>{[messages.band, messages.frequency, messages.plv, messages.firing].map((label) => <th key={label} scope="col" className="border-b border-border p-2">{label}</th>)}</tr></thead>
          <tbody>{bands.bands.map((point) => <tr key={point.band}><th scope="row" className="p-2 font-medium">{point.band}</th>
            <td className="p-2">{number(point.frequency_hz)} Hz</td><td className="p-2">{plv(point)}</td><td className="p-2">{number(point.firing_rate_hz)}</td>
          </tr>)}</tbody>
        </table></div>
        <p className="mt-4 text-sm text-muted">{messages.ranking}: {bands.ranking.map((row) => row.band).join(" → ")}</p>
      </section>}
    </div>
  );
}
