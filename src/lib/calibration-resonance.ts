// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Breath-pacer resonance test client: validated server answers and heart-beat batching
import { authenticatedJson } from "./api";
import { rethrowBiometricRefusal } from "./privacy-choice";

const PATH = "/api/v2/breath-pacer/resonance/test";
const PHASES = ["baseline", "testing", "analysis", "complete"] as const;

/** Server phase of a resonance test. */
export type ResonancePhase = (typeof PHASES)[number];

/** A started test as the server planned it. */
export interface ResonanceStart {
  /** Server test identifier. */ testId: string;
  /** Breathing rates to test, in Hz. */ frequenciesHz: number[];
  /** Seconds spent at each rate. */ perFrequencyS: number;
  /** Seconds of the opening baseline. */ baselineS: number;
}

/** Where the test stands and how to pace breathing now. */
export interface ResonanceState {
  /** Server phase. */ phase: ResonancePhase;
  /** Index of the rate being tested. */ frequencyIdx: number;
  /** Seconds of inhale, or ``null`` when no pacing applies. */ inhaleS: number | null;
  /** Seconds of exhale, or ``null`` when no pacing applies. */ exhaleS: number | null;
  /** Breaths per minute being paced, or ``null``. */ breathsPerMin: number | null;
  /** Rate with the best coherence once the test completes, in Hz. */ optimumHz: number | null;
}

/** The server's answer to one batch of heart-beat intervals. */
export interface ResonanceProgress {
  /** Server phase after the batch. */ phase: ResonancePhase;
  /** Index of the rate being tested. */ frequencyIdx: number;
  /** Coherence score of the current window (server scale, 0 when none). */ coherence: number;
  /** Rate with the best coherence once the test completes, in Hz. */ optimumHz: number | null;
}

function object(value: unknown, what: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error(`Invalid ${what}`);
  return value as Record<string, unknown>;
}

function positive(value: unknown, what: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) throw new Error(`Invalid ${what}`);
  return value;
}

function index(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) throw new Error("Invalid rate index");
  return value;
}

function phase(value: unknown): ResonancePhase {
  if (typeof value !== "string" || !(PHASES as readonly string[]).includes(value)) throw new Error("Invalid test phase");
  return value as ResonancePhase;
}

function optimum(value: unknown): number | null {
  return value === null || value === undefined ? null : positive(value, "optimum");
}

/** Validate the answer to starting a test. */
export function parseStart(value: unknown): ResonanceStart {
  const row = object(value, "test start");
  const testId = row.test_id;
  if (typeof testId !== "string" || !/^[0-9a-f]{8,32}$/.test(testId)) throw new Error("Invalid test id");
  const rates = row.frequencies_to_test;
  if (!Array.isArray(rates) || rates.length === 0) throw new Error("Invalid tested rates");
  return {
    testId,
    frequenciesHz: rates.map((rate) => positive(rate, "tested rate")),
    perFrequencyS: positive(row.duration_per_frequency_seconds, "rate duration"),
    baselineS: positive(row.baseline_duration_seconds, "baseline duration"),
  };
}

/** Validate a test state, including the pacing pattern the server prescribes. */
export function parseState(value: unknown): ResonanceState {
  const row = object(value, "test state");
  const pattern = row.current_pattern === null ? null : object(row.current_pattern, "pacing pattern");
  return {
    phase: phase(row.phase),
    frequencyIdx: index(row.current_frequency_idx),
    inhaleS: pattern === null ? null : positive(pattern.inhale, "inhale"),
    exhaleS: pattern === null ? null : positive(pattern.exhale, "exhale"),
    breathsPerMin: pattern === null ? null : positive(pattern.breaths_per_min, "breathing rate"),
    optimumHz: optimum(row.optimal_frequency),
  };
}

/** Validate the answer to one batch of intervals. */
export function parseProgress(value: unknown): ResonanceProgress {
  const row = object(value, "test progress");
  const coherence = row.current_coherence;
  if (typeof coherence !== "number" || !Number.isFinite(coherence) || coherence < 0) throw new Error("Invalid coherence");
  return { phase: phase(row.phase), frequencyIdx: index(row.current_frequency_idx), coherence, optimumHz: optimum(row.optimal_frequency) };
}

/** Collects heart-beat intervals between sends; a batch needs at least two. */
export class RrBatch {
  private pending: number[] = [];

  /** Add intervals in milliseconds; non-finite or non-positive values are dropped. */
  add(intervalsMs: readonly number[]): void {
    for (const value of intervalsMs) if (Number.isFinite(value) && value > 0) this.pending.push(value);
  }

  /** Number of intervals waiting. */
  get size(): number {
    return this.pending.length;
  }

  /** Remove and return the waiting intervals, or ``null`` while fewer than two wait. */
  take(): number[] | null {
    if (this.pending.length < 2) return null;
    const batch = this.pending;
    this.pending = [];
    return batch;
  }
}

/** Resonance test endpoints of the breath pacer. */
export const resonanceTestApi = {
  /** Start a test with the server's default rates and durations. */
  async start(signal: AbortSignal): Promise<ResonanceStart> {
    return parseStart(await authenticatedJson<unknown>(`${PATH}/start`, {
      method: "POST", body: "{}", signal,
    }));
  },
  /** Read the test's phase and pacing. */
  async state(testId: string, signal: AbortSignal): Promise<ResonanceState> {
    return parseState(await authenticatedJson<unknown>(`${PATH}/${testId}`, { signal }));
  },
  /**
   * Send one batch of intervals in milliseconds.
   *
   * Heart beats need the biometric choice; the server's refusal becomes ``BiometricChoiceRequired``.
   */
  async send(testId: string, intervalsMs: readonly number[], signal: AbortSignal): Promise<ResonanceProgress> {
    const answer = await authenticatedJson<unknown>(`${PATH}/${testId}/hrv`, {
      method: "POST", body: JSON.stringify({ rr_intervals: intervalsMs }), signal,
    }).catch(rethrowBiometricRefusal);
    return parseProgress(answer);
  },
};
