// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Functional harmonic carriers, velvet-pink envelopes, and cumulative LAeq dose panel
"use client";

import { failureText } from "@/lib/failure-text";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AcousticDoseTracker,
  DEFAULT_REFERENCE_SPL_DBA,
  EIGHT_HOUR_SECONDS,
  projectAcousticDose,
  type AcousticDoseSnapshot,
} from "@/lib/acoustic-dose";
import {
  CHORD_VOICINGS,
  DEFAULT_CEILING_DBTP,
  DEFAULT_TARGET_LUFS,
  TUNING_PROFILES,
  VELVET_PINK_GOVERNANCE,
  generateHarmonicTriad,
  generateVelvetPinkCarrier,
  normaliseLufsDbtp,
  renderServerFunctionalCarrierWav,
  type ChordVoicingId,
  type TuningProfileId,
} from "@/lib/functional-carriers";

/** Props for the functional harmonic and velvet-pink carrier studio/session panel. */
export interface FunctionalCarrierPanelProps {
  /** Authenticated account identifier scoping active audition resources. */
  accountId: string | undefined;
}

type CarrierMode = "harmonic_triad" | "velvet_pink";

const TUNING_KEYS = Object.keys(TUNING_PROFILES) as TuningProfileId[];
const VOICING_KEYS = Object.keys(CHORD_VOICINGS) as ChordVoicingId[];

function formatClaimBadge(stage: "cultural" | "exploratory"): string {
  return stage === "cultural"
    ? "Cultural context · non-clinical"
    : "Exploratory hypothesis · non-clinical";
}

/**
 * Render claim-governed harmonic triads, narrowband `1/f^alpha` velvet-pink carriers,
 * `-16 LUFS` / `-1 dBTP` linear mastering telemetry, and IEC 61672-1 `LAeq` dose readouts.
 */
export function FunctionalCarrierPanel({ accountId }: FunctionalCarrierPanelProps) {
  const [mode, setMode] = useState<CarrierMode>("harmonic_triad");
  const [tuning, setTuning] = useState<TuningProfileId>("verdi_432");
  const [voicing, setVoicing] = useState<ChordVoicingId>("major_just");
  const [beatHz, setBeatHz] = useState<number>(7.83);
  const [alpha, setAlpha] = useState<number>(1.0);
  const [centerHz, setCenterHz] = useState<number>(220);
  const [qFactor, setQFactor] = useState<number>(5.0);
  const [envelopeDepth, setEnvelopeDepth] = useState<number>(0.45);
  const [referenceSplDba, setReferenceSplDba] = useState<number>(DEFAULT_REFERENCE_SPL_DBA);
  const [auditioning, setAuditioning] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [liveDose, setLiveDose] = useState<AcousticDoseSnapshot | null>(null);

  const audioCleanupRef = useRef<(() => void) | null>(null);
  const exportUrlRef = useRef<string | null>(null);

  const governance =
    mode === "harmonic_triad" ? TUNING_PROFILES[tuning] : VELVET_PINK_GOVERNANCE;

  // Deterministic 0.5 s gated synthesis + `-16 LUFS` / `-1 dBTP` mastering + IEC 61672-1 observation.
  const masteredPreview = useMemo(() => {
    const sampleRateHz = 48_000;
    const numSamples = 24_000;
    const raw =
      mode === "harmonic_triad"
        ? generateHarmonicTriad({
            sampleRateHz,
            numSamples,
            tuning,
            voicing,
            beatHz,
            envelopeDepth,
            amplitude: 0.45,
          })
        : generateVelvetPinkCarrier({
            sampleRateHz,
            numSamples,
            alpha,
            centerHz,
            qFactor,
            modulationHz: beatHz,
            modulationDepth: envelopeDepth,
            amplitude: 0.35,
          });
    const mastered = normaliseLufsDbtp(
      raw.left,
      raw.right,
      sampleRateHz,
      DEFAULT_TARGET_LUFS,
      DEFAULT_CEILING_DBTP,
    );
    const tracker = new AcousticDoseTracker(sampleRateHz, referenceSplDba);
    const dose2s = tracker.ingestStereo(mastered.left, mastered.right);
    const projected8h =
      dose2s.estimated_laeq_dba !== null
        ? projectAcousticDose(
            dose2s.estimated_laeq_dba,
            EIGHT_HOUR_SECONDS,
            sampleRateHz,
            referenceSplDba,
          )
        : null;
    return { mastered, dose2s, projected8h, sampleRateHz };
  }, [alpha, beatHz, centerHz, envelopeDepth, mode, qFactor, referenceSplDba, tuning, voicing]);

  const stopAudition = useCallback(() => {
    const cleanup = audioCleanupRef.current;
    audioCleanupRef.current = null;
    if (cleanup) cleanup();
    setAuditioning(false);
  }, []);

  useEffect(
    () => () => {
      stopAudition();
      if (exportUrlRef.current) URL.revokeObjectURL(exportUrlRef.current);
    },
    [stopAudition, accountId],
  );

  const toggleAudition = useCallback(async () => {
    if (auditioning) {
      stopAudition();
      setStatusMessage("Functional carrier audition stopped.");
      return;
    }
    const w = window as unknown as {
      AudioContext?: typeof AudioContext;
      webkitAudioContext?: typeof AudioContext;
    };
    const Ctor = w.AudioContext ?? w.webkitAudioContext;
    if (!Ctor) {
      setStatusMessage("Web Audio API is unavailable in this browser.");
      return;
    }
    const ctx = new Ctor({ sampleRate: masteredPreview.sampleRateHz });
    if (ctx.state === "suspended") await ctx.resume();
    const { left, right } = masteredPreview.mastered;
    const buffer = ctx.createBuffer(2, left.length, masteredPreview.sampleRateHz);
    buffer.getChannelData(0).set(left);
    buffer.getChannelData(1).set(right);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(1, ctx.currentTime + 0.08);
    source.connect(gain);
    gain.connect(ctx.destination);
    source.start();

    const tracker = new AcousticDoseTracker(masteredPreview.sampleRateHz, referenceSplDba);
    setLiveDose(tracker.ingestStereo(left, right));
    const interval = setInterval(() => {
      setLiveDose(tracker.ingestStereo(left, right));
    }, 2_000);

    audioCleanupRef.current = () => {
      clearInterval(interval);
      try {
        source.stop();
      } catch {
        // Ignore already-stopped source.
      }
      source.disconnect();
      gain.disconnect();
      if (ctx.state !== "closed") void ctx.close().catch(() => undefined);
    };
    setAuditioning(true);
    setStatusMessage("Auditioning functional carrier at -16 LUFS / -1 dBTP ceiling.");
  }, [auditioning, masteredPreview, referenceSplDba, stopAudition]);

  // Only rendered for a signed-in account and disabled while an export runs.
  const exportServerWav = useCallback(async () => {
    setExporting(true);
    setStatusMessage("Rendering 24-bit mastered WAV on server…");
    try {
      const result = await renderServerFunctionalCarrierWav({
        mode,
        tuning,
        voicing,
        beat_hz: beatHz,
        envelope_depth: envelopeDepth,
        alpha,
        center_hz: centerHz,
        q_factor: qFactor,
        duration_s: 10,
        sample_rate_hz: 48_000,
        bit_depth: 24,
        reference_spl_dba: referenceSplDba,
      });
      if (exportUrlRef.current) URL.revokeObjectURL(exportUrlRef.current);
      const href = URL.createObjectURL(result.blob);
      exportUrlRef.current = href;
      const anchor = document.createElement("a");
      anchor.href = href;
      anchor.download = `fluctara-${mode}-${tuning}-24bit.wav`;
      anchor.click();
      setStatusMessage(
        `Exported 24-bit WAV (${result.integratedLufs.toFixed(1)} LUFS · ${result.truePeakDbtp.toFixed(1)} dBTP).`,
      );
    } catch (err) {
      setStatusMessage(failureText(err, "Server WAV export failed."));
    } finally {
      setExporting(false);
    }
  }, [alpha, beatHz, centerHz, envelopeDepth, mode, qFactor, referenceSplDba, tuning, voicing]);

  const activeDose = liveDose ?? masteredPreview.dose2s;
  const projected8h = masteredPreview.projected8h;

  return (
    <section
      aria-label="Functional harmonic carriers and acoustic dose"
      className="mt-6 rounded-xl border border-border bg-surface p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-foreground">
            Functional harmonic carriers &amp; velvet-pink envelopes
          </h3>
          <p className="mt-0.5 text-xs text-muted">
            Linear {DEFAULT_TARGET_LUFS} LUFS / {DEFAULT_CEILING_DBTP} dBTP mastering with IEC 61672-1 A-weighted exposure tracking.
          </p>
        </div>
        <span
          data-testid="functional-claim-badge"
          className="rounded-full border border-accent/40 bg-accent/10 px-3 py-1 text-xs font-medium text-accent"
        >
          {formatClaimBadge(governance.claim_stage)}
        </span>
      </div>

      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Functional carrier mode">
        <button
          type="button"
          aria-pressed={mode === "harmonic_triad"}
          onClick={() => {
            stopAudition();
            setMode("harmonic_triad");
          }}
          className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
            mode === "harmonic_triad"
              ? "border-accent bg-surface-2 text-foreground"
              : "border-border text-muted"
          }`}
        >
          Harmonic binaural triad
        </button>
        <button
          type="button"
          aria-pressed={mode === "velvet_pink"}
          onClick={() => {
            stopAudition();
            setMode("velvet_pink");
          }}
          className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
            mode === "velvet_pink"
              ? "border-accent bg-surface-2 text-foreground"
              : "border-border text-muted"
          }`}
        >
          Narrowband 1/f^alpha velvet-pink
        </button>
      </div>

      {mode === "harmonic_triad" ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="block text-xs text-muted">
            <span className="mb-1 block">Tuning anchor</span>
            <select
              aria-label="Tuning anchor"
              value={tuning}
              onChange={(e) => {
                stopAudition();
                setTuning(e.target.value as TuningProfileId);
              }}
              className="w-full rounded-lg border border-border bg-surface-2 px-3 py-2 text-sm text-foreground"
            >
              {TUNING_KEYS.map((key) => (
                <option key={key} value={key}>
                  {TUNING_PROFILES[key].title}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs text-muted">
            <span className="mb-1 block">Chord voicing</span>
            <select
              aria-label="Chord voicing"
              value={voicing}
              onChange={(e) => {
                stopAudition();
                setVoicing(e.target.value as ChordVoicingId);
              }}
              className="w-full rounded-lg border border-border bg-surface-2 px-3 py-2 text-sm text-foreground"
            >
              {VOICING_KEYS.map((key) => (
                <option key={key} value={key}>
                  {CHORD_VOICINGS[key].label}
                </option>
              ))}
            </select>
          </label>
        </div>
      ) : (
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <label className="block text-xs text-muted">
            <span className="mb-1 block">Spectral slope alpha ({alpha.toFixed(2)})</span>
            <input
              type="range"
              min={0}
              max={2}
              step={0.05}
              value={alpha}
              onChange={(e) => {
                stopAudition();
                setAlpha(Number(e.target.value));
              }}
              aria-label="Spectral slope alpha"
              className="w-full accent-accent"
            />
          </label>
          <label className="block text-xs text-muted">
            <span className="mb-1 block">Resonant centre ({centerHz} Hz)</span>
            <input
              type="range"
              min={60}
              max={1200}
              step={10}
              value={centerHz}
              onChange={(e) => {
                stopAudition();
                setCenterHz(Number(e.target.value));
              }}
              aria-label="Resonant centre (Hz)"
              className="w-full accent-accent"
            />
          </label>
          <label className="block text-xs text-muted">
            <span className="mb-1 block">Bandpass Q ({qFactor.toFixed(1)})</span>
            <input
              type="range"
              min={1}
              max={16}
              step={0.5}
              value={qFactor}
              onChange={(e) => {
                stopAudition();
                setQFactor(Number(e.target.value));
              }}
              aria-label="Bandpass Q"
              className="w-full accent-accent"
            />
          </label>
        </div>
      )}

      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <label className="block text-xs text-muted">
          <span className="mb-1 block">Modulation / beat ({beatHz.toFixed(2)} Hz)</span>
          <input
            type="range"
            min={0.5}
            max={40}
            step={0.01}
            value={beatHz}
            onChange={(e) => {
              stopAudition();
              setBeatHz(Number(e.target.value));
            }}
            aria-label="Modulation frequency (Hz)"
            className="w-full accent-accent"
          />
        </label>
        <label className="block text-xs text-muted">
          <span className="mb-1 block">Envelope depth ({Math.round(envelopeDepth * 100)}%)</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={envelopeDepth}
            onChange={(e) => {
              stopAudition();
              setEnvelopeDepth(Number(e.target.value));
            }}
            aria-label="Envelope depth"
            className="w-full accent-accent"
          />
        </label>
        <label className="block text-xs text-muted">
          <span className="mb-1 block">Nominal 0 dBFS SPL ({referenceSplDba} dBA)</span>
          <input
            type="range"
            min={70}
            max={110}
            step={1}
            value={referenceSplDba}
            onChange={(e) => setReferenceSplDba(Number(e.target.value))}
            aria-label="Nominal headphone reference SPL (dBA)"
            className="w-full accent-accent"
          />
        </label>
      </div>

      <p className="mt-2 text-xs text-muted">{governance.evidence_boundary}</p>

      <div
        data-testid="acoustic-dose-readout"
        className="mt-4 grid gap-3 rounded-lg border border-border bg-surface-2/60 p-3 text-xs sm:grid-cols-4"
      >
        <div>
          <p className="font-mono text-sm text-foreground">
            {masteredPreview.mastered.outputLufs.toFixed(1)} LUFS
          </p>
          <p className="text-[11px] text-muted">
            True peak {masteredPreview.mastered.outputTruePeakDbtp.toFixed(1)} dBTP
          </p>
        </div>
        <div>
          <p className="font-mono text-sm text-foreground">
            {activeDose.estimated_laeq_dba !== null
              ? `${activeDose.estimated_laeq_dba.toFixed(1)} dBA`
              : "—"}
          </p>
          <p className="text-[11px] text-muted">Nominal LAeq (uncalibrated)</p>
        </div>
        <div>
          <p className="font-mono text-sm text-foreground">
            {projected8h ? `${projected8h.dose_percent_80dba_8h.toFixed(1)}%` : "0.0%"}
          </p>
          <p className="text-[11px] text-muted">8 h daily dose @ 80 dBA ref</p>
        </div>
        <div>
          <p className="font-mono text-sm uppercase text-foreground">
            {projected8h?.status ?? activeDose.status}
          </p>
          <p className="text-[11px] text-muted">
            Cumulative {activeDose.elapsed_seconds.toFixed(0)} s observed
          </p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => void toggleAudition()}
          className="rounded-full bg-gradient-to-r from-accent to-accent-2 px-5 py-2 text-xs font-medium text-white"
        >
          {auditioning ? "Stop carrier audition" : "Audition carrier"}
        </button>
        {accountId && (
          <button
            type="button"
            disabled={exporting}
            onClick={() => void exportServerWav()}
            className="rounded-full border border-border bg-surface-2 px-5 py-2 text-xs font-medium text-foreground disabled:opacity-50"
          >
            {exporting ? "Exporting WAV…" : "Export 24-bit WAV"}
          </button>
        )}
      </div>

      {statusMessage && (
        <p role="status" aria-live="polite" className="mt-2 text-xs text-muted">
          {statusMessage}
        </p>
      )}
    </section>
  );
}
