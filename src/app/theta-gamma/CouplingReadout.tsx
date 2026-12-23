// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Theta–gamma measurement values and calibrated display bands
import type { PACResult } from "@/lib/api";

/** Format a Tort (2010) 18-bin KL-divergence Modulation Index on its true [0, 1] scale. */
function formatTortMi(mi: number): string {
  if (!Number.isFinite(mi) || mi <= 0) return "0.0000";
  if (mi < 0.0001) return mi.toFixed(6);
  if (mi < 0.1) return mi.toPrecision(4);
  return mi.toFixed(4);
}

/**
 * Classify a 4-second Tort MI readout against the analytic demo depths and
 * finite-sample noise floor (1024-sample white noise: median ~0.0014, p95 ~0.0027;
 * demo c = 0.5 -> ~0.0029, c = 0.75 -> ~0.0055, c = 1.0 -> ~0.0083).
 */
function couplingBand(mi: number): { label: string; colorClass: string } {
  if (mi >= 0.005) {
    return { label: "Strong (above noise floor)", colorClass: "text-emerald-400" };
  }
  if (mi >= 0.0025) {
    return { label: "Moderate (near/above p95 noise)", colorClass: "text-amber-400" };
  }
  return { label: "Near noise floor", colorClass: "text-muted" };
}

/** Display the current measurement, including results without a raw mean vector length. */
export function CouplingReadout({ result }: { result: PACResult | null }) {
  return (
    <>
      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-surface p-4">
          <p
            className={`font-mono text-3xl ${
              result ? couplingBand(result.modulation_index).colorClass : ""
            }`}
          >
            {result ? formatTortMi(result.modulation_index) : "—"}
          </p>
          <p className="text-[10px] uppercase tracking-wide text-muted">
            Tort MI (18-bin KL)
          </p>
          {result && (
            <p className="mt-1 text-xs text-muted">
              {couplingBand(result.modulation_index).label}
            </p>
          )}
        </div>
        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="font-mono text-3xl">
            {result
              ? result.raw_mvl !== undefined
                ? result.raw_mvl.toFixed(4)
                : formatTortMi(result.coupling_strength)
              : "—"}
          </p>
          <p className="text-[10px] uppercase tracking-wide text-muted">
            {result?.raw_mvl !== undefined ? "Raw MVL (Canolty)" : "Coupling strength"}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="font-mono text-3xl">
            {result ? `${result.preferred_phase.toFixed(2)}` : "—"}
          </p>
          <p className="text-[10px] uppercase tracking-wide text-muted">
            Preferred phase (rad)
          </p>
        </div>
      </div>

      <p className="mt-3 text-xs text-muted">
        Scale-invariant Tort et al. (2010) 18-bin KL Modulation Index in [0, 1]. Four-second
        coupled demo envelopes span ~0.0009 (25% drive) to ~0.0083 (100% drive); finite-length
        4 s uncoupled white noise has median ~0.0014 (95th percentile ~0.0027).
      </p>

      {result && (
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="rounded-lg border border-border bg-surface px-3 py-2">
            <p className="font-mono text-sm">{result.theta_power.toFixed(2)}</p>
            <p className="text-[10px] uppercase tracking-wide text-muted">Theta power</p>
          </div>
          <div className="rounded-lg border border-border bg-surface px-3 py-2">
            <p className="font-mono text-sm">{result.gamma_power.toFixed(2)}</p>
            <p className="text-[10px] uppercase tracking-wide text-muted">Gamma power</p>
          </div>
        </div>
      )}
    </>
  );
}
