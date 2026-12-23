// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Consumer output compatibility panel
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  api,
  type ConsumerOutputFeedback,
  type ConsumerOutputFeedbackInput,
  type ConsumerOutputObservation,
  type ConsumerOutputProfile,
} from "@/lib/api";
import {
  observeConsumerOutput,
  persistConsumerOutputProfile,
} from "@/lib/outputCapability";

type RouteKind = ConsumerOutputObservation["route_kind"];
type Outcome = ConsumerOutputFeedbackInput["outcome"];

function operationId(prefix: string): string {
  return `${prefix}.${crypto.randomUUID()}`;
}

/** Detects the active browser output, exposes fallbacks, and manages voluntary reports. */
export function ConsumerOutputPanel() {
  const [profile, setProfile] = useState<ConsumerOutputProfile | null>(null);
  const [routeKind, setRouteKind] = useState<RouteKind>("unknown");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<ConsumerOutputFeedback | null>(null);
  const [outcome, setOutcome] = useState<Outcome>("compatible");
  const [summary, setSummary] = useState("");
  const [consent, setConsent] = useState(false);
  // A new route starts a new observation at once; only the newest one may show its answer.
  const newest = useRef(0);

  const detect = useCallback(async () => {
    const own = ++newest.current;
    setBusy(true);
    setError(null);
    try {
      const observation = await observeConsumerOutput();
      if (routeKind !== "unknown") {
        observation.route_kind = routeKind;
        observation.route_kind_authority = "user_reported";
      }
      const nextProfile = await api.recordConsumerOutput(observation);
      if (own !== newest.current) return;
      persistConsumerOutputProfile(nextProfile);
      setProfile(nextProfile);
    } catch (cause) {
      if (own !== newest.current) return;
      setProfile(null);
      setError(cause instanceof Error ? cause.message : "Output detection failed");
    } finally {
      if (own === newest.current) setBusy(false);
    }
  }, [routeKind]);

  useEffect(() => {
    const timer = window.setTimeout(() => void detect(), 0);
    return () => window.clearTimeout(timer);
  }, [detect]);

  useEffect(() => {
    if (!profile) return;
    const delay = Math.max(0, Math.min(profile.retest_after_ms - Date.now(), 2_147_483_647));
    const timer = window.setTimeout(() => void detect(), delay);
    return () => window.clearTimeout(timer);
  }, [detect, profile]);

  useEffect(() => {
    const media = navigator.mediaDevices;
    if (!media?.addEventListener) return;
    const changed = () => void detect();
    media.addEventListener("devicechange", changed);
    return () => media.removeEventListener("devicechange", changed);
  }, [detect]);

  const submitFeedback = useCallback(async () => {
    if (!profile || !consent) return;
    setBusy(true);
    setError(null);
    const report: ConsumerOutputFeedbackInput = {
      schema_version: "fluctara.consumer-output-feedback.v1",
      idempotency_key: operationId(feedback ? "feedback.replacement" : "feedback.create"),
      profile_id: profile.profile_id,
      profile_revision: profile.revision,
      build_id: profile.observation.build_id,
      tested_at_ms: Date.now(),
      outcome,
      stage: "playback",
      voluntary_consent: true,
      summary: summary.trim() || null,
    };
    try {
      const stored = feedback
        ? await api.correctConsumerOutputFeedback(
            feedback.feedback_id,
            feedback.current_revision,
            operationId("feedback.correct"),
            report,
          )
        : await api.createConsumerOutputFeedback(report);
      setFeedback(stored);
      setConsent(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save feedback");
    } finally {
      setBusy(false);
    }
  }, [consent, feedback, outcome, profile, summary]);

  const deleteFeedback = useCallback(async () => {
    if (!feedback) return;
    setBusy(true);
    setError(null);
    try {
      await api.deleteConsumerOutputFeedback(
        feedback.feedback_id,
        feedback.current_revision,
        operationId("feedback.delete"),
      );
      setFeedback(null);
      setSummary("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not delete feedback");
    } finally {
      setBusy(false);
    }
  }, [feedback]);

  return (
    <section className="mt-8 rounded-xl border border-border bg-surface p-5" aria-labelledby="output-title">
      <h3 id="output-title" className="text-sm font-semibold uppercase tracking-wide text-muted">
        Consumer audio output
      </h3>
      <p className="mt-2 text-sm text-muted">
        Runtime facts select a bounded render profile without relying on a device-model list. Physical
        output remains unverified, and FLUCTARA cannot control your amplifier or listening volume.
      </p>

      <div className="mt-4 flex flex-wrap items-end gap-3">
        <label className="text-sm text-muted">
          <span className="block">Output route (optional)</span>
          <select
            aria-label="Output route"
            value={routeKind}
            onChange={(event) => setRouteKind(event.target.value as RouteKind)}
            className="mt-1 rounded-lg border border-border bg-surface-2 px-3 py-2 text-foreground"
          >
            <option value="unknown">Let browser report</option>
            <option value="headphones">Headphones</option>
            <option value="speakers">Speakers</option>
            <option value="bluetooth">Bluetooth</option>
            <option value="dac">External DAC</option>
            <option value="other">Other / future device</option>
          </select>
        </label>
        <button
          type="button"
          onClick={() => void detect()}
          disabled={busy}
          className="rounded-full border border-border px-4 py-2 text-sm text-muted hover:text-foreground disabled:opacity-50"
        >
          {busy ? "Checking…" : "Retest output"}
        </button>
      </div>

      {error && <p role="alert" className="mt-3 text-sm text-red-400">{error}</p>}
      {profile && (
        <div className="mt-4 rounded-lg border border-border bg-surface-2 p-4 text-sm">
          <p>
            Status: <strong>{profile.adaptation_state}</strong> · profile {profile.profile_id} revision {profile.revision}
          </p>
          <p className="mt-1 text-muted">
            {profile.playback_allowed
              ? `${profile.render_sample_rate_hz ?? "unknown"} Hz · ${profile.render_bit_depth ?? "unknown"}-bit · ${profile.render_channel_count ?? "unknown"} channel`
              : "Playback blocked until an active route is detected."}
          </p>
          <p className="mt-1 text-muted">
            Binaural playback: {profile.binaural_eligible ? "eligible from current runtime facts" : "disabled pending compatible stereo facts"}
          </p>
          <p className="mt-1 font-mono text-xs text-muted">{profile.reason_codes.join(" · ")}</p>
        </div>
      )}

      {profile && (
        <div className="mt-5 border-t border-border pt-4">
          <h4 className="text-sm font-medium">Optional compatibility feedback</h4>
          <p className="mt-1 text-xs text-muted">
            Reports are private to your account, linked to this exact build/profile, and may be corrected
            or deleted. Negative and adverse reports are retained unless you change or delete them.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="text-sm text-muted">
              <span className="block">Result</span>
              <select
                aria-label="Compatibility result"
                value={outcome}
                onChange={(event) => setOutcome(event.target.value as Outcome)}
                className="mt-1 w-full rounded-lg border border-border bg-surface-2 px-3 py-2 text-foreground"
              >
                <option value="compatible">Compatible</option>
                <option value="degraded">Degraded</option>
                <option value="incompatible">Incompatible</option>
                <option value="adverse">Adverse / stop playback</option>
                <option value="unknown">Unknown</option>
              </select>
            </label>
            <label className="text-sm text-muted">
              <span className="block">What happened (optional)</span>
              <input
                aria-label="Compatibility notes"
                maxLength={1000}
                value={summary}
                onChange={(event) => setSummary(event.target.value)}
                className="mt-1 w-full rounded-lg border border-border bg-surface-2 px-3 py-2 text-foreground"
              />
            </label>
          </div>
          <label className="mt-3 flex items-start gap-2 text-sm text-muted">
            <input
              type="checkbox"
              checked={consent}
              onChange={(event) => setConsent(event.target.checked)}
            />
            I voluntarily submit this device-compatibility report.
          </label>
          <div className="mt-3 flex gap-3">
            <button
              type="button"
              disabled={!consent || busy}
              onClick={() => void submitFeedback()}
              className="rounded-full bg-accent px-4 py-2 text-sm text-white disabled:opacity-50"
            >
              {feedback ? "Save correction" : "Submit feedback"}
            </button>
            {feedback && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void deleteFeedback()}
                className="rounded-full border border-red-500/40 px-4 py-2 text-sm text-red-400 disabled:opacity-50"
              >
                Delete my report
              </button>
            )}
          </div>
          {feedback && (
            <p role="status" className="mt-3 text-xs text-muted">
              Saved revision {feedback.current_revision}. You can submit a correction or erase the report.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
