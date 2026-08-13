// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Calibrated visual executor with local fail-closed stop
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type {
  CapabilityDescriptor,
  PersonalConstraintResult,
  QualificationClaim,
  VisualCalibrationProfile,
} from "@/lib/api";
import {
  assessVisualDose,
  driveForLuminance,
  visualCommandAt,
  visualTimingEvidence,
  type VisualDoseEvidence,
} from "@/lib/visual-dose";

interface VisualDoseRuntimeProps {
  result: PersonalConstraintResult;
  capability: CapabilityDescriptor | null;
  qualification: QualificationClaim | null;
  profiles: VisualCalibrationProfile[];
  onDelivered: (channelId: string, evidence: VisualDoseEvidence) => Promise<void> | void;
  onStopped: (channelId: string, evidence: VisualDoseEvidence | null, reason: string) => Promise<void> | void;
}

/** Execute one qualified visual IR channel and preserve browser timing evidence. */
export function VisualDoseRuntime({
  result,
  capability,
  qualification,
  profiles,
  onDelivered,
  onStopped,
}: VisualDoseRuntimeProps) {
  const [screeningConfirmed, setScreeningConfirmed] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(true);
  const [running, setRunning] = useState(false);
  const [drive, setDrive] = useState(0);
  const [runtimeStatus, setRuntimeStatus] = useState("Visual output has not started.");
  const frameRef = useRef(0);
  const startRef = useRef(0);
  const priorFrameRef = useRef<number | null>(null);
  const intervalsRef = useRef<number[]>([]);
  const deliveredRef = useRef(false);
  const runningRef = useRef(false);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  const assessment = useMemo(
    () =>
      assessVisualDose({
        result,
        capability,
        qualification,
        profiles,
        reducedMotion,
        screeningConfirmed,
      }),
    [result, capability, qualification, profiles, reducedMotion, screeningConfirmed],
  );

  const stop = (reason: string) => {
    if (!runningRef.current) return;
    runningRef.current = false;
    setRunning(false);
    window.cancelAnimationFrame(frameRef.current);
    setDrive(0);
    setRuntimeStatus(reason);
    const channel = assessment.channels[0];
    const profile = assessment.profile;
    const evidence =
      profile && intervalsRef.current.length > 0
        ? visualTimingEvidence(intervalsRef.current, profile)
        : null;
    if (channel) void onStopped(channel.channel_id, evidence, reason);
  };

  useEffect(() => {
    const visibilityStop = () => {
      if (document.visibilityState !== "visible") stop("Stopped because the page lost visibility.");
    };
    document.addEventListener("visibilitychange", visibilityStop);
    return () => document.removeEventListener("visibilitychange", visibilityStop);
  });

  useEffect(
    () => () => {
      runningRef.current = false;
      window.cancelAnimationFrame(frameRef.current);
    },
    [],
  );

  const start = () => {
    if (assessment.kind !== "ready" || !assessment.profile) return;
    const channel = assessment.channels[0];
    const profile = assessment.profile;
    intervalsRef.current = [];
    priorFrameRef.current = null;
    deliveredRef.current = false;
    // The RAF timestamp denotes the start of its rendering frame and may be a
    // few milliseconds earlier than performance.now() when scheduled mid-frame.
    // Anchor elapsed time to the first callback to avoid a false negative gap.
    startRef.current = Number.NaN;
    runningRef.current = true;
    setRunning(true);
    setRuntimeStatus("Starting calibrated visual output…");

    const tick = (timestamp: number) => {
      if (!runningRef.current) return;
      if (!Number.isFinite(startRef.current)) startRef.current = timestamp;
      const prior = priorFrameRef.current;
      if (prior !== null) intervalsRef.current.push(timestamp - prior);
      priorFrameRef.current = timestamp;
      const elapsedNs = (timestamp - startRef.current) * 1_000_000;
      if (elapsedNs >= result.compilation.ir.timing.duration_ns) {
        stop("Visual programme completed and stopped locally.");
        return;
      }
      const command = visualCommandAt(channel, elapsedNs);
      if (!command) {
        stop("Stopped because compiled visual timing has an uncovered interval.");
        return;
      }
      try {
        setDrive(driveForLuminance(profile.input.transfer, command.target.value));
      } catch {
        stop("Stopped because a visual command left the measured optical envelope.");
        return;
      }
      if (intervalsRef.current.length >= 8) {
        const evidence = visualTimingEvidence(intervalsRef.current, profile);
        if (
          assessment.requiredRefreshHz === null ||
          evidence.observed_refresh_hz < assessment.requiredRefreshHz ||
          evidence.maximum_frame_interval_ms > 1_000 / assessment.requiredRefreshHz * 2
        ) {
          stop("Stopped because observed browser frame timing cannot reproduce the programme.");
          return;
        }
        if (!deliveredRef.current) {
          deliveredRef.current = true;
          setRuntimeStatus("Running with host-observed frame timing. Stop remains available.");
          void onDelivered(channel.channel_id, evidence);
        }
      }
      frameRef.current = window.requestAnimationFrame(tick);
    };
    frameRef.current = window.requestAnimationFrame(tick);
  };

  const canStart = assessment.kind === "ready" && !running;

  return (
    <section className="mt-4 rounded-xl border border-border bg-surface-2 p-4" aria-labelledby="visual-dose-title">
      <h3 id="visual-dose-title" className="font-medium">Calibrated visual output</h3>
      <p className="mt-1 text-sm text-muted">{assessment.title}. {assessment.detail}</p>
      <p className="mt-2 text-xs text-amber-300">
        Flicker protocols, including 40 Hz, remain investigational. This software cannot determine
        whether flashing light is safe for an individual.
      </p>

      <div
        aria-hidden="true"
        data-testid="visual-field"
        data-running={running}
        data-drive={drive.toFixed(6)}
        className="mt-4 h-40 w-full rounded-lg border border-border"
        style={{ backgroundColor: `rgb(${Math.round(drive * 255)} ${Math.round(drive * 255)} ${Math.round(drive * 255)})` }}
      />

      {!reducedMotion && (
        <label className="mt-4 flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            checked={screeningConfirmed}
            disabled={running}
            onChange={(event) => setScreeningConfirmed(event.target.checked)}
            className="mt-1 h-5 w-5 accent-accent"
          />
          <span>
            I reviewed the flashing-light warning, have no known reason to avoid it, and will stop
            immediately if I feel unwell or uncomfortable.
          </span>
        </label>
      )}

      <p role="status" aria-live="polite" className="mt-3 text-sm">{runtimeStatus}</p>
      <div className="mt-3 flex flex-wrap gap-3">
        <button
          type="button"
          disabled={!canStart}
          onClick={start}
          className="min-h-11 rounded-full bg-accent px-5 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-40"
        >
          Start visual output
        </button>
        <button
          type="button"
          disabled={!running}
          onClick={() => stop("Stopped locally by the user.")}
          className="min-h-11 rounded-full border border-border px-5 text-sm disabled:opacity-40"
        >
          Stop visual output
        </button>
      </div>
    </section>
  );
}
