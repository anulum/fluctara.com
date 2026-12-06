// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Calibrated visual executor with local fail-closed stop
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  CapabilityDescriptor,
  PersonalConstraintResult,
  QualificationClaim,
  VisualCalibrationProfile,
} from "@/lib/api";
import {
  VISUAL_MODALITIES,
  assessRefreshHarmonicity,
  assessVisualDose,
  detectRepetitiveFlashHz,
  driveForLuminance,
  isDocumentReducedMotion,
  quantiseCorticalPhaseOffsetDeg,
  resolveAudioLockedVisualTimeNs,
  visualCommandAt,
  visualTimingEvidence,
  type AudioClockReader,
  type VisualDoseEvidence,
  type VisualIrChannel,
} from "@/lib/visual-dose";

interface VisualDoseRuntimeProps {
  result: PersonalConstraintResult;
  capability: CapabilityDescriptor | null;
  qualification: QualificationClaim | null;
  profiles: VisualCalibrationProfile[];
  /** Optional read-only Web Audio output-clock reader for audiovisual phase locking. */
  audioClock?: AudioClockReader;
  /**
   * Optical scale from {@link safetyDoseDecision}. The default is the inactive
   * open-loop scale. A governed render passes pending (0) or the decided scale.
   */
  safetyOpticalScale?: number;
  onDelivered: (channelId: string, evidence: VisualDoseEvidence) => Promise<void> | void;
  onStopped: (channelId: string, evidence: VisualDoseEvidence | null, reason: string) => Promise<void> | void;
}

interface ActiveVisualSession {
  channel: VisualIrChannel;
  profile: VisualCalibrationProfile;
}

/** Paint a normalised [0, 1] optical drive directly onto the calibrated field element. */
export function applyFieldDrive(
  element: HTMLDivElement | null,
  drive: number,
  audioLocked = false,
): void {
  if (!element) return;
  const level = Math.round(drive * 255);
  element.dataset.drive = drive.toFixed(6);
  element.dataset.audioLocked = String(audioLocked);
  element.style.backgroundColor = `rgb(${level} ${level} ${level})`;
}

/** Execute one qualified visual IR channel and preserve browser timing evidence. */
export function VisualDoseRuntime({
  result,
  capability,
  qualification,
  profiles,
  audioClock,
  safetyOpticalScale = 1,
  onDelivered,
  onStopped,
}: VisualDoseRuntimeProps) {
  const [screeningConfirmed, setScreeningConfirmed] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() => isDocumentReducedMotion());
  const [running, setRunning] = useState(false);
  const [phaseOffsetDeg, setPhaseOffsetDeg] = useState(0);
  const [runtimeStatus, setRuntimeStatus] = useState("Visual output has not started.");
  const fieldRef = useRef<HTMLDivElement | null>(null);
  const safetyScaleRef = useRef(safetyOpticalScale);
  useEffect(() => {
    safetyScaleRef.current = safetyOpticalScale;
  }, [safetyOpticalScale]);
  const frameRef = useRef(0);
  const startRef = useRef(0);
  const vsyncFrameRef = useRef(0);
  const cycleSlipRef = useRef(0);
  const audioAnchorRef = useRef<number | null>(null);
  const phaseOffsetRef = useRef(0);
  const priorFrameRef = useRef<number | null>(null);
  const intervalsRef = useRef<number[]>([]);
  const deliveredRef = useRef(false);
  const activeSessionRef = useRef<ActiveVisualSession | null>(null);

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

  const framesPerCycle = useMemo(() => {
    const visualChannels = result.compilation.ir.channels.filter((ch) =>
      VISUAL_MODALITIES.has(ch.modality_id),
    );
    if (visualChannels.length !== 1) return null;
    const flashHz = detectRepetitiveFlashHz(visualChannels[0]);
    if (flashHz === null) return null;
    if (!capability || !qualification) return null;
    const matchedProfile = profiles.find(
      (item) =>
        item.input.display_id === capability.descriptor_id &&
        item.input.capability_revision === capability.revision &&
        item.input.qualification_id === qualification.qualification_id &&
        item.input.qualification_version === qualification.version,
    );
    if (!matchedProfile) return null;
    return assessRefreshHarmonicity(
      flashHz,
      matchedProfile.input.refresh.minimum_hz,
      matchedProfile.input.refresh.variable_refresh,
      matchedProfile.input.refresh.maximum_hz,
    ).framesPerCycle;
  }, [result, capability, qualification, profiles]);

  const quantisedPhase = useMemo(
    () => quantiseCorticalPhaseOffsetDeg(phaseOffsetDeg, framesPerCycle),
    [phaseOffsetDeg, framesPerCycle],
  );

  const stop = useCallback(
    (reason: string) => {
      const session = activeSessionRef.current;
      if (!session) return;
      activeSessionRef.current = null;
      audioAnchorRef.current = null;
      cycleSlipRef.current = 0;
      setRunning(false);
      window.cancelAnimationFrame(frameRef.current);
      applyFieldDrive(fieldRef.current, 0, false);
      setRuntimeStatus(reason);
      const evidence =
        intervalsRef.current.length > 0
          ? visualTimingEvidence(intervalsRef.current, session.profile)
          : null;
      void onStopped(session.channel.channel_id, evidence, reason);
    },
    [onStopped],
  );

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => {
      const nextReduced = isDocumentReducedMotion();
      setReducedMotion(nextReduced);
      if (nextReduced) stop("Stopped because reduced-motion preference became active.");
    };
    update();
    media.addEventListener("change", update);
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-reduce-motion"],
    });
    return () => {
      media.removeEventListener("change", update);
      observer.disconnect();
    };
  }, [stop]);

  useEffect(() => {
    const visibilityStop = () => {
      if (document.visibilityState !== "visible") stop("Stopped because the page lost visibility.");
    };
    document.addEventListener("visibilitychange", visibilityStop);
    return () => document.removeEventListener("visibilitychange", visibilityStop);
  }, [stop]);

  const onStoppedRef = useRef(onStopped);
  useEffect(() => {
    onStoppedRef.current = onStopped;
  }, [onStopped]);

  useEffect(
    () => () => {
      const session = activeSessionRef.current;
      activeSessionRef.current = null;
      window.cancelAnimationFrame(frameRef.current);
      if (session) {
        const evidence =
          intervalsRef.current.length > 0
            ? visualTimingEvidence(intervalsRef.current, session.profile)
            : null;
        void onStoppedRef.current(
          session.channel.channel_id,
          evidence,
          "Stopped because the session page was left.",
        );
      }
    },
    [],
  );

  const start = () => {
    if (!assessment.profile || assessment.kind !== "ready") return;
    const channel = assessment.channels[0];
    const profile = assessment.profile;
    const nominalRefreshHz = profile.input.refresh.minimum_hz;
    const nominalFrameMs = 1_000 / nominalRefreshHz;
    activeSessionRef.current = { channel, profile };
    intervalsRef.current = [];
    priorFrameRef.current = null;
    deliveredRef.current = false;
    startRef.current = Number.NaN;
    vsyncFrameRef.current = 0;
    cycleSlipRef.current = 0;
    audioAnchorRef.current = null;
    phaseOffsetRef.current = quantisedPhase.phaseOffsetDeg;
    setRunning(true);
    setRuntimeStatus("Starting calibrated visual output…");

    const tick = (timestamp: number) => {
      if (!activeSessionRef.current) return;
      if (!Number.isFinite(startRef.current)) startRef.current = timestamp;
      const prior = priorFrameRef.current;
      if (prior !== null) {
        const deltaMs = timestamp - prior;
        intervalsRef.current.push(deltaMs);
        vsyncFrameRef.current += Math.max(1, Math.round(deltaMs / nominalFrameMs));
      }
      priorFrameRef.current = timestamp;

      const clockSnapshot = audioClock?.() ?? null;
      if (!clockSnapshot || !clockSnapshot.playing) {
        audioAnchorRef.current = null;
        cycleSlipRef.current = 0;
      } else if (audioAnchorRef.current === null) {
        const initial = resolveAudioLockedVisualTimeNs({
          rafTimestampMs: timestamp,
          visualStartMs: startRef.current,
          durationNs: result.compilation.ir.timing.duration_ns,
          flashFrequencyHz: assessment.flashFrequencyHz,
          refreshHz: nominalRefreshHz,
          vsyncFrame: vsyncFrameRef.current,
          phaseOffsetDeg: phaseOffsetRef.current,
          audioClock: clockSnapshot,
          audioAnchorSec: null,
          cycleSlip: 0,
        });
        if (initial.acousticTimeSec !== null) {
          audioAnchorRef.current = initial.acousticTimeSec - initial.elapsedNs / 1_000_000_000;
          cycleSlipRef.current = 0;
        }
      }

      const timing = resolveAudioLockedVisualTimeNs({
        rafTimestampMs: timestamp,
        visualStartMs: startRef.current,
        durationNs: result.compilation.ir.timing.duration_ns,
        flashFrequencyHz: assessment.flashFrequencyHz,
        refreshHz: nominalRefreshHz,
        vsyncFrame: vsyncFrameRef.current,
        phaseOffsetDeg: phaseOffsetRef.current,
        audioClock: clockSnapshot,
        audioAnchorSec: audioAnchorRef.current,
        cycleSlip: cycleSlipRef.current,
      });
      cycleSlipRef.current = timing.cycleSlip;

      if (timing.elapsedNs >= result.compilation.ir.timing.duration_ns) {
        stop("Visual programme completed and stopped locally.");
        return;
      }
      const command = visualCommandAt(channel, timing.lookupNs);
      if (!command) {
        stop("Stopped because compiled visual timing has an uncovered interval.");
        return;
      }
      try {
        applyFieldDrive(
          fieldRef.current,
          driveForLuminance(profile.input.transfer, command.target.value) *
            safetyScaleRef.current,
          timing.audioLocked,
        );
      } catch {
        stop("Stopped because a visual command left the measured optical envelope.");
        return;
      }
      if (intervalsRef.current.length >= 8) {
        const liveWindow =
          intervalsRef.current.length > 120
            ? intervalsRef.current.slice(-120)
            : intervalsRef.current;
        const evidence = visualTimingEvidence(liveWindow, profile);
        const harmonicOk =
          assessment.flashFrequencyHz === null ||
          assessRefreshHarmonicity(
            assessment.flashFrequencyHz,
            evidence.observed_refresh_hz,
            evidence.variable_refresh_observed,
          ).harmonic;
        if (
          assessment.requiredRefreshHz === null ||
          evidence.observed_refresh_hz < assessment.requiredRefreshHz ||
          evidence.maximum_frame_interval_ms > (1_000 / assessment.requiredRefreshHz) * 2 ||
          !harmonicOk
        ) {
          stop(
            harmonicOk
              ? "Stopped because observed browser frame timing cannot reproduce the programme."
              : "Stopped because observed browser frame timing would alias the flicker frequency.",
          );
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
        ref={fieldRef}
        aria-hidden="true"
        data-testid="visual-field"
        data-running={running}
        data-drive="0.000000"
        data-audio-locked="false"
        data-phase-offset-deg={quantisedPhase.phaseOffsetDeg}
        className="mt-4 h-40 w-full rounded-lg border border-border"
        style={{ backgroundColor: "rgb(0 0 0)" }}
      />

      {!reducedMotion && (
        <label className="mt-4 flex flex-wrap items-center gap-3 text-xs text-muted">
          <span className="shrink-0">Audiovisual phase offset (degrees)</span>
          <input
            type="range"
            min={-quantisedPhase.maxAbsDeg}
            max={quantisedPhase.maxAbsDeg}
            step={quantisedPhase.stepDeg}
            disabled={running}
            value={quantisedPhase.phaseOffsetDeg}
            aria-label="Audiovisual phase offset (degrees)"
            onChange={(event) => {
              const next = quantiseCorticalPhaseOffsetDeg(
                Number(event.target.value),
                framesPerCycle,
              ).phaseOffsetDeg;
              phaseOffsetRef.current = next;
              setPhaseOffsetDeg(next);
            }}
            className="min-w-0 flex-1 accent-accent disabled:cursor-not-allowed disabled:opacity-40"
          />
          <span className="w-12 text-right font-mono">{quantisedPhase.phaseOffsetDeg}°</span>
        </label>
      )}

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
