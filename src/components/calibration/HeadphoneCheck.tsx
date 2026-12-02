// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Left, right and anti-phase headphone check
"use client";

import { useState } from "react";
import type { ProbeRoute, ToneProbe } from "@/lib/calibration-audio";
import type { HeadphoneComponent } from "@/lib/calibration-passport-contracts";
import type { CalibrationMessages } from "@/lib/calibration-messages";

const STEPS: readonly Exclude<ProbeRoute, "both">[] = ["left", "right", "antiphase"];
/** Level of the check tones: clearly audible, well under the probe ceiling. */
const CHECK_LEVEL_DBFS = -30;

/** Outcome of the three answers as a passport component. */
export function headphoneResult(answers: readonly boolean[], measuredAt: string): HeadphoneComponent {
  const [left, right, antiphase] = answers;
  return {
    measured_at: measuredAt,
    source_record_id: null,
    left_channel_heard: left,
    right_channel_heard: right,
    phase_check_passed: antiphase,
    mono_downmix_detected: left && right && !antiphase,
    provenance: "behavioral_check",
  };
}

/** Plays the three check tones and reports the answers as a headphone component. */
export function HeadphoneCheck({ probe, messages, onDone }: {
  /** Probe that plays the tones, or ``null`` when audio is unavailable. */ probe: ToneProbe | null;
  /** Interface messages. */ messages: CalibrationMessages;
  /** Receives the finished component. */ onDone: (component: HeadphoneComponent) => void;
}) {
  const [step, setStep] = useState<number | null>(null);
  const [answers, setAnswers] = useState<boolean[]>([]);
  const [playing, setPlaying] = useState(false);

  async function play(active: ToneProbe, index: number) {
    setPlaying(true);
    try {
      await active.play({ frequencyHz: 1000, levelDbfs: CHECK_LEVEL_DBFS, route: STEPS[index], durationMs: 1000 });
    } finally {
      setPlaying(false);
    }
  }

  async function begin(active: ToneProbe) {
    setAnswers([]);
    setStep(0);
    await play(active, 0);
  }

  async function answer(active: ToneProbe, current: number, heard: boolean) {
    const next = [...answers, heard];
    setAnswers(next);
    if (next.length === STEPS.length) {
      setStep(null);
      onDone(headphoneResult(next, new Date().toISOString()));
      return;
    }
    setStep(current + 1);
    await play(active, current + 1);
  }

  return (
    <section aria-labelledby="headphone-check" className="rounded-xl border border-border bg-surface p-5">
      <h2 id="headphone-check" className="text-lg font-semibold">{messages.headphonesTitle}</h2>
      <p className="mt-2 text-sm text-muted">{messages.headphonesHint}</p>
      <div
        dir="ltr"
        data-anatomical-lr="true"
        data-testid="headphone-anatomical-lr"
        className="anatomical-lr mt-3 flex items-center justify-between rounded-lg border border-border bg-surface-2 px-4 py-2 font-mono text-xs"
      >
        <span
          data-testid="headphone-anatomical-left"
          data-active={step !== null && (STEPS[step] === "left" || STEPS[step] === "antiphase") ? "true" : "false"}
          className={step !== null && (STEPS[step] === "left" || STEPS[step] === "antiphase") ? "font-semibold text-accent" : "text-muted"}
        >
          L
        </span>
        <span aria-hidden="true" className="text-muted">↔</span>
        <span
          data-testid="headphone-anatomical-right"
          data-active={step !== null && (STEPS[step] === "right" || STEPS[step] === "antiphase") ? "true" : "false"}
          className={step !== null && (STEPS[step] === "right" || STEPS[step] === "antiphase") ? "font-semibold text-accent" : "text-muted"}
        >
          R
        </span>
      </div>
      {!probe ? <p role="alert" className="mt-3 text-sm">{messages.noAudio}</p> : step === null ? (
        <button type="button" className="mt-4 min-h-11 rounded-lg bg-accent px-4 font-medium text-background" onClick={() => void begin(probe)}>{messages.start}</button>
      ) : (
        <div className="mt-4 space-y-3">
          <p role="status">{messages.headphoneQuestions[STEPS[step]]}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={playing} className="min-h-11 rounded-lg border border-border px-4" onClick={() => void answer(probe, step, true)}>{messages.heard}</button>
            <button type="button" disabled={playing} className="min-h-11 rounded-lg border border-border px-4" onClick={() => void answer(probe, step, false)}>{messages.notHeard}</button>
            <button type="button" disabled={playing} className="min-h-11 rounded-lg px-4 text-accent underline" onClick={() => void play(probe, step)}>{messages.replay}</button>
          </div>
        </div>
      )}
    </section>
  );
}
