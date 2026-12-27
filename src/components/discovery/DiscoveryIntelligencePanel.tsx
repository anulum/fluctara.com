// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Discovery intelligence workspace (dose-response, washout, habituation, polyvagal)
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  checkProtocolReproducibility,
  classifyPolyvagalState,
  isBiometricConsentError,
  loadDiscoveryOverview,
  type DiscoveryOverview,
  type PolyvagalResponse,
  type ReproducibilityResponse,
} from "@/lib/discovery-client";

const STRICT_NON_NEGATIVE_DECIMAL = /^\d+(?:\.\d+)?$/;

/** Result of validating comma-separated measured session EVS scores (`0..100`). */
export type ParsedEvsScores =
  | {
      /** The measured scores, in the order entered. */
      readonly scores: number[];
      /** No error: every entry was a valid score. */
      readonly error: null;
    }
  | {
      /** No scores: the input was refused. */
      readonly scores: null;
      /** Caller-facing reason the input was refused. */
      readonly error: string;
    };

/**
 * Validate comma-separated measured EVS scores before numeric conversion so blank,
 * omitted, trailing-comma, or malformed entries are never coerced to zero measurements.
 */
export function parseMeasuredEvsScores(raw: string): ParsedEvsScores {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      scores: null,
      error: "Insufficient data: enter at least two measured session EVS scores (0–100).",
    };
  }
  const parts = trimmed.split(",");
  const scores: number[] = [];
  for (const part of parts) {
    const token = part.trim();
    if (!token) {
      return {
        scores: null,
        error: "Invalid entry: remove blank comma-separated fields and enter measured EVS scores (0–100).",
      };
    }
    if (!STRICT_NON_NEGATIVE_DECIMAL.test(token)) {
      return {
        scores: null,
        error: `Invalid EVS score "${token}": enter numeric values between 0 and 100.`,
      };
    }
    const value = Number(token);
    if (!Number.isFinite(value) || value < 0 || value > 100) {
      return {
        scores: null,
        error: `Out-of-range EVS score "${token}": enter numeric values between 0 and 100.`,
      };
    }
    scores.push(value);
  }
  if (scores.length < 2) {
    return {
      scores: null,
      error: "Insufficient data: enter at least two measured session EVS scores (0–100).",
    };
  }
  return { scores, error: null };
}

function parsePositiveMeasurement(raw: string): number | null {
  const token = raw.trim();
  if (!token || !STRICT_NON_NEGATIVE_DECIMAL.test(token)) return null;
  const value = Number(token);
  return Number.isFinite(value) && value > 0 ? value : null;
}

/**
 * Account-scoped Discovery Intelligence panel surfacing dose-response status, washout
 * decay, and optional biometric checks for EVS and polyvagal state.
 * Displays explicit "Insufficient data" whenever measurements are absent rather than
 * fabricating readiness or autonomic scores.
 */
export function DiscoveryIntelligencePanel({ account }: { account: string }) {
  return <AccountDiscovery key={account} account={account} />;
}

function AccountDiscovery({ account }: { account: string }) {
  const [overview, setOverview] = useState<DiscoveryOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Reproducibility / habituation alert check from measured EVS scores
  const [evsInput, setEvsInput] = useState("");
  const [repro, setRepro] = useState<ReproducibilityResponse | null>(null);
  const [reproChoiceNeeded, setReproChoiceNeeded] = useState(false);
  const [checking, setChecking] = useState(false);
  const [reproError, setReproError] = useState<string | null>(null);

  // Strictly opt-in PUR-BIOMETRIC polyvagal classification from measured HRV
  const [rmssdMs, setRmssdMs] = useState("");
  const [hfPower, setHfPower] = useState("");
  const [respRate, setRespRate] = useState("");
  const [heartRate, setHeartRate] = useState("");
  const [polyvagal, setPolyvagal] = useState<PolyvagalResponse | null>(null);
  const [polyvagalConsentNeeded, setPolyvagalConsentNeeded] = useState(false);
  const [polyvagalError, setPolyvagalError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    void loadDiscoveryOverview(controller.signal)
      .then((res) => {
        if (active) {
          setOverview(res);
          setLoadError(null);
        }
      })
      .catch(() => {
        if (active && !controller.signal.aborted) {
          setLoadError("Could not load discovery intelligence data.");
        }
      })
      .finally(() => {
        if (active && !controller.signal.aborted) {
          setLoading(false);
        }
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [account]);

  async function handleReproducibilityCheck() {
    setRepro(null);
    setReproChoiceNeeded(false);
    setReproError(null);
    const parsed = parseMeasuredEvsScores(evsInput);
    if (parsed.scores === null) {
      setReproError(parsed.error);
      return;
    }
    setChecking(true);
    try {
      const res = await checkProtocolReproducibility(parsed.scores);
      setRepro(res);
    } catch (error) {
      if (isBiometricConsentError(error)) {
        setReproChoiceNeeded(true);
        setEvsInput("");
      } else {
        setReproError("Could not evaluate protocol reproducibility.");
      }
    } finally {
      setChecking(false);
    }
  }

  async function handlePolyvagalCheck() {
    setPolyvagalError(null);
    setPolyvagalConsentNeeded(false);
    const rmssd = parsePositiveMeasurement(rmssdMs);
    const hf = parsePositiveMeasurement(hfPower);
    const rr = parsePositiveMeasurement(respRate);
    const hr = parsePositiveMeasurement(heartRate);
    if (rmssd === null || hf === null || rr === null || hr === null) {
      setPolyvagal(null);
      setPolyvagalError(
        "Insufficient data: enter measured RMSSD (ms), HF power, respiratory rate, and heart rate.",
      );
      return;
    }
    try {
      const res = await classifyPolyvagalState({
        rmssd_ms: rmssd,
        hf_power: hf,
        respiratory_rate: rr,
        heart_rate_bpm: hr,
      });
      setPolyvagal(res);
    } catch (err) {
      setPolyvagal(null);
      if (isBiometricConsentError(err)) {
        setPolyvagalConsentNeeded(true);
      } else {
        setPolyvagalError("Could not classify polyvagal state.");
      }
    }
  }

  const hasDoseHistory =
    overview !== null &&
    ((overview.dose.session_count ?? 0) > 0 || (overview.dose.cumulative_dose ?? 0) > 0);
  const hasWashout = overview !== null && overview.washout.effect_remaining > 0;

  return (
    <section
      lang="en"
      aria-label="Discovery intelligence"
      className="space-y-4 rounded-xl border border-border bg-surface p-5"
    >
      <header>
        <h2 className="text-lg font-semibold">Discovery intelligence</h2>
        <p className="mt-1 text-xs text-muted">
          Dose-response exposure, post-session washout decay, habituation rotation checks, and
          opt-in HRV polyvagal classification. Absent measurements are reported honestly as
          insufficient data.
        </p>
      </header>

      {loading && <p role="status" className="text-sm text-muted">Loading discovery intelligence…</p>}
      {loadError && <p role="alert" className="text-sm text-red-400">{loadError}</p>}

      {overview && (
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-border bg-background/60 p-3">
            <p className="text-[11px] uppercase tracking-wide text-muted">Dose-response</p>
            {hasDoseHistory ? (
              <p className="mt-1 font-mono text-sm">
                Dose {(overview.dose.cumulative_dose ?? 0).toFixed(1)} ·{" "}
                {overview.dose.habituation_detected ? "Habituation watch" : "Within prior range"}
              </p>
            ) : (
              <p className="mt-1 text-sm text-muted">Insufficient data</p>
            )}
            <p className="mt-1 text-[11px] text-muted">{overview.priorTiming.claim_boundary}</p>
          </div>

          <div className="rounded-lg border border-border bg-background/60 p-3">
            <p className="text-[11px] uppercase tracking-wide text-muted">Washout decay</p>
            {hasWashout ? (
              <p className="mt-1 font-mono text-sm">
                Remaining effect: {overview.washout.effect_remaining.toFixed(2)}
              </p>
            ) : (
              <p className="mt-1 text-sm text-muted">Insufficient data</p>
            )}
            <p className="mt-1 text-[11px] text-muted">
              {overview.priorTiming.population_prior_next_session_interval_hours !== null
                ? `Prior interval hypothesis: ${overview.priorTiming.population_prior_next_session_interval_hours} h`
                : "No prior interval available yet"}
            </p>
          </div>

          <div className="rounded-lg border border-border bg-background/60 p-3">
            <p className="text-[11px] uppercase tracking-wide text-muted">Pattern insights</p>
            {overview.insights.length > 0 ? (
              <p className="mt-1 text-sm">
                {overview.insights[0].title ?? overview.insights[0].description ?? "Pattern found"}
              </p>
            ) : (
              <p className="mt-1 text-sm text-muted">Insufficient data</p>
            )}
          </div>
        </div>
      )}

      <div className="grid gap-4 pt-2 sm:grid-cols-2">
        <div className="space-y-2 rounded-lg border border-border bg-background/40 p-4">
          <h3 className="text-sm font-medium">Habituation &amp; protocol rotation check</h3>
          <label className="block text-xs text-muted">
            <span>Recent measured EVS scores (comma-separated)</span>
            <input
              type="text"
              value={evsInput}
              disabled={checking}
              onChange={(e) => {
                setRepro(null);
                setReproError(null);
                setEvsInput(e.target.value);
              }}
              placeholder="e.g. 72, 68, 61"
              className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-foreground"
            />
          </label>
          <button
            type="button"
            disabled={checking}
            onClick={() => void handleReproducibilityCheck()}
            className="rounded-full border border-border px-4 py-1.5 text-xs font-medium text-foreground hover:border-accent"
          >
            Check habituation
          </button>
          {reproChoiceNeeded && (
            <p role="alert" className="text-xs text-amber-300">
              Checking EVS scores requires your consent to biometric processing.{" "}
              <Link href="/privacy" className="underline">Review privacy choices</Link>
            </p>
          )}
          {reproError && <p role="status" className="text-xs text-amber-300">{reproError}</p>}
          {repro && (
            <p role="status" className="font-mono text-xs text-foreground">
              Consistency {repro.coefficient.toFixed(2)} ({repro.level}) ·{" "}
              {repro.should_rotate
                ? "Washout / protocol rotation advised"
                : "Protocol response remains consistent"}
            </p>
          )}
        </div>

        <div className="space-y-2 rounded-lg border border-border bg-background/40 p-4">
          <h3 className="text-sm font-medium">Polyvagal HRV state (biometric opt-in)</h3>
          <div className="grid grid-cols-2 gap-2 text-xs text-muted">
            <label>
              <span>RMSSD (ms)</span>
              <input
                type="number"
                value={rmssdMs}
                onChange={(e) => setRmssdMs(e.target.value)}
                aria-label="RMSSD (ms)"
                className="mt-0.5 w-full rounded border border-border bg-background px-2 py-1 text-foreground"
              />
            </label>
            <label>
              <span>HF power</span>
              <input
                type="number"
                value={hfPower}
                onChange={(e) => setHfPower(e.target.value)}
                aria-label="HF power"
                className="mt-0.5 w-full rounded border border-border bg-background px-2 py-1 text-foreground"
              />
            </label>
            <label>
              <span>Resp. rate (bpm)</span>
              <input
                type="number"
                value={respRate}
                onChange={(e) => setRespRate(e.target.value)}
                aria-label="Respiratory rate"
                className="mt-0.5 w-full rounded border border-border bg-background px-2 py-1 text-foreground"
              />
            </label>
            <label>
              <span>Heart rate (bpm)</span>
              <input
                type="number"
                value={heartRate}
                onChange={(e) => setHeartRate(e.target.value)}
                aria-label="Heart rate"
                className="mt-0.5 w-full rounded border border-border bg-background px-2 py-1 text-foreground"
              />
            </label>
          </div>
          <button
            type="button"
            onClick={() => void handlePolyvagalCheck()}
            className="rounded-full border border-border px-4 py-1.5 text-xs font-medium text-foreground hover:border-accent"
          >
            Classify polyvagal state
          </button>
          {polyvagalConsentNeeded && (
            <p role="alert" className="text-xs text-amber-300">
              Polyvagal classification requires the optional biometric processing choice. Enable it
              on the{" "}
              <Link href="/privacy" className="underline">
                privacy page
              </Link>
              .
            </p>
          )}
          {polyvagalError && <p role="status" className="text-xs text-amber-300">{polyvagalError}</p>}
          {polyvagal && (
            <p role="status" className="font-mono text-xs text-foreground">
              State: {polyvagal.state}
              {typeof polyvagal.confidence === "number"
                ? ` (${Math.round(polyvagal.confidence * 100)}%)`
                : ""}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
