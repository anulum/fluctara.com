// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Authenticated editorial listening operations
import { authenticatedJson } from "../api";
import { rethrowBiometricRefusal } from "../privacy-choice";
import { sessionEpoch } from "../session-transition";
import { goals, numeric, object, preferenceInput, preferences, protocols, stats, suggestions, text } from "./admission";
import type { Goal, Preferences, Protocol, Selection, SessionReport } from "./contracts";

/** Use shared authenticated transport and reject cancelled or superseded responses. */
async function request(path: string, signal: AbortSignal, method = "GET", value?: unknown): Promise<unknown> {
  const epoch = sessionEpoch(); signal.throwIfAborted();
  const result = await authenticatedJson<unknown>(path, { method, signal, body: value === undefined ? undefined : JSON.stringify(value) });
  signal.throwIfAborted();
  if (sessionEpoch() !== epoch) throw new Error("Session changed during ARSIS request");
  return result;
}

/** Own one mounted account's transport and validate every successful source response. */
export class ArsisClient {
  constructor(
    /** Account identity confirmed from the actual authenticated cookie session. */
    readonly account: string,
  ) {}

  /** Load actual service readiness and both declared catalogues without recording a session. */
  async catalogue(signal: AbortSignal): Promise<{
    /** Admitted source goal identities and editorial descriptions. */
    goals: Goal[];
    /** Admitted source protocol controls, without inferred delivery or benefit. */
    protocols: Protocol[];
  }> {
    const [state, available] = await Promise.all([
      request("/api/v1/arsis/status", signal), request("/api/v1/arsis/goals", signal),
    ]);
    const row = object(state); const aims = goals(available);
    if (row.status !== "ok" || row.service !== "arsis" || row.initialized !== true || row.available_goals !== aims.length) throw new Error("ARSIS service unavailable");
    const catalogue = protocols(await request("/api/v1/arsis/protocols", signal), aims);
    if (row.available_protocols !== catalogue.length) throw new Error("ARSIS catalogue incomplete");
    return { goals: aims, protocols: catalogue };
  }

  /** Read all existing preferences without sending an empty, side-effecting update. */
  async load(signal: AbortSignal): Promise<Preferences> {
    return preferences(await request("/api/v1/arsis/preferences", signal), this.account, "ok");
  }

  /** Persist the explicit settings and require an exact committed echo before announcing saved. */
  async save(value: Preferences, signal: AbortSignal): Promise<Preferences> {
    const input = preferenceInput(value);
    const retained = preferences(await request("/api/v1/arsis/preferences", signal, "POST", input), this.account, "updated");
    if (JSON.stringify(input) !== JSON.stringify(retained)) throw new Error("Saved ARSIS preferences differ from submitted settings");
    return retained;
  }

  /**
   * Submit source-supplied context and admit editorial ranks against the actual catalogue.
   *
   * A supplied context value needs the biometric choice; the server's refusal becomes
   * ``BiometricChoiceRequired``.
   */
  async recommend(input: Selection, catalogue: readonly Protocol[], signal: AbortSignal) {
    const answer = await request("/api/v1/arsis/recommendations", signal, "POST", input).catch(rethrowBiometricRefusal);
    return suggestions(answer, this.account, catalogue, input);
  }

  /** Read the actual owner counts and independently labelled observation series. */
  async statistics(signal: AbortSignal) {
    return stats(await request(`/api/v1/arsis/user/${encodeURIComponent(this.account)}/stats`, signal), this.account);
  }

  /** Explicitly append reported metadata and verify that no clinical measurement is claimed. */
  async record(report: SessionReport, signal: AbortSignal): Promise<string> {
    const input = { goal: report.protocol.goal, protocol: report.protocol.protocol_name,
      duration_minutes: numeric(report.duration_minutes, 1, 60, true), frequency_hz: report.protocol.frequency_hz, completed: report.completed };
    const row = object(await request("/api/v1/arsis/session/record", signal, "POST", input));
    if (row.status !== "recorded" || row.user_id !== this.account || row.observation_source !== "session_metadata"
      || row.goal !== input.goal || row.protocol !== input.protocol || row.duration_minutes !== input.duration_minutes
      || row.frequency_hz !== input.frequency_hz || row.completed !== input.completed) throw new Error("ARSIS session report is unconfirmed");
    return text(row.session_id);
  }

  /** Append only a subjective user rating, including an explicitly selected zero. */
  async rate(protocol: Protocol, score: number, signal: AbortSignal): Promise<number> {
    const input = { goal_or_protocol: protocol.protocol_name, score: numeric(score, 0, 1) };
    const row = object(await request("/api/v1/arsis/effectiveness", signal, "POST", input));
    if (row.status !== "recorded" || row.user_id !== this.account || row.goal_or_protocol !== input.goal_or_protocol
      || row.observation_source !== "user_rating" || row.source_ref !== null
      || Math.abs(numeric(row.score, 0, 1) - score) > 0.000500000001) throw new Error("ARSIS rating source is unconfirmed");
    numeric(row.average_score, 0, 1);
    return numeric(row.samples, 1, Number.MAX_SAFE_INTEGER, true);
  }
}
