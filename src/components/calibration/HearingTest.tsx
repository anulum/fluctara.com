// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Per-ear pure-tone threshold test
"use client";

import { useState } from "react";
import type { ToneProbe } from "@/lib/calibration-audio";
import type { Ear, HearingComponent, HearingThreshold } from "@/lib/calibration-passport-contracts";
import type { CalibrationMessages } from "@/lib/calibration-messages";
import { answerStaircase, startStaircase, type StaircaseState } from "@/lib/hearing-staircase";

/** One staircase of the test: the ear that hears the tone and its frequency. */
export interface HearingRun {
  /** Ear the tone plays in. */ ear: Ear;
  /** Tone frequency in Hz. */ frequencyHz: number;
}

/** Ear and tone order of one test: the mid tones first, then the high and low ones. */
export const HEARING_RUNS: readonly HearingRun[] = [1000, 2000, 4000, 500].flatMap(
  (frequencyHz) => (["left", "right"] as const).map((ear) => ({ ear, frequencyHz })),
);

/** Runs one adaptive staircase per ear and tone and reports the settled thresholds. */
export function HearingTest({ probe, messages, onDone }: {
  /** Probe that plays the tones, or ``null`` when audio is unavailable. */ probe: ToneProbe | null;
  /** Interface messages. */ messages: CalibrationMessages;
  /** Receives the finished component (only when at least one threshold settled). */ onDone: (component: HearingComponent) => void;
}) {
  const [device, setDevice] = useState("");
  const [run, setRun] = useState<number | null>(null);
  const [state, setState] = useState<StaircaseState>(startStaircase());
  const [thresholds, setThresholds] = useState<HearingThreshold[]>([]);
  const [unsettled, setUnsettled] = useState<string[]>([]);
  const [playing, setPlaying] = useState(false);

  async function play(active: ToneProbe, index: number, level: number) {
    setPlaying(true);
    try {
      await active.play({ frequencyHz: HEARING_RUNS[index].frequencyHz, levelDbfs: level, route: HEARING_RUNS[index].ear, durationMs: 700 });
    } finally {
      setPlaying(false);
    }
  }

  async function begin(active: ToneProbe) {
    const first = startStaircase();
    setThresholds([]);
    setUnsettled([]);
    setState(first);
    setRun(0);
    await play(active, 0, first.levelDbfs);
  }

  async function answer(active: ToneProbe, current: number, heard: boolean) {
    const next = answerStaircase(state, heard);
    if (!next.done) {
      setState(next);
      await play(active, current, next.levelDbfs);
      return;
    }
    const { ear, frequencyHz } = HEARING_RUNS[current];
    const settled = next.thresholdDbfs === null ? thresholds : [...thresholds, { ear, frequency_hz: frequencyHz, threshold_dbfs: next.thresholdDbfs }];
    const missing = next.thresholdDbfs === null ? [...unsettled, messages.notAudible(ear, frequencyHz)] : unsettled;
    setThresholds(settled);
    setUnsettled(missing);
    if (current + 1 < HEARING_RUNS.length) {
      const fresh = startStaircase();
      setState(fresh);
      setRun(current + 1);
      await play(active, current + 1, fresh.levelDbfs);
      return;
    }
    setRun(null);
    if (settled.length > 0) {
      onDone({
        measured_at: new Date().toISOString(),
        source_record_id: null,
        output_device_label: device.trim(),
        thresholds: settled,
        provenance: "behavioral_psychophysics",
      });
    }
  }

  const label = device.trim();
  return (
    <section aria-labelledby="hearing-test" className="rounded-xl border border-border bg-surface p-5">
      <h2 id="hearing-test" className="text-lg font-semibold">{messages.hearingTitle}</h2>
      <p className="mt-2 text-sm text-muted">{messages.hearingHint}</p>
      <label className="mt-4 block text-sm">
        {messages.deviceLabel}
        <input value={device} maxLength={64} onChange={(event) => setDevice(event.target.value)} className="mt-1 block min-h-11 w-full rounded-lg border border-border bg-bg px-3" />
      </label>
      {!probe ? <p role="alert" className="mt-3 text-sm">{messages.noAudio}</p> : run === null ? (
        <button type="button" disabled={label.length === 0} className="mt-4 min-h-11 rounded-lg bg-accent px-4 font-medium text-background disabled:opacity-50" onClick={() => void begin(probe)}>{messages.start}</button>
      ) : (
        <div className="mt-4 space-y-3">
          <div
            dir="ltr"
            data-anatomical-lr="true"
            data-testid="hearing-anatomical-lr"
            className="anatomical-lr flex items-center justify-between rounded-lg border border-border bg-surface-2 px-4 py-2 font-mono text-xs"
          >
            <span
              data-testid="hearing-anatomical-left"
              className={HEARING_RUNS[run].ear === "left" ? "font-semibold text-accent" : "text-muted"}
            >
              L
            </span>
            <span
              data-testid="hearing-anatomical-right"
              className={HEARING_RUNS[run].ear === "right" ? "font-semibold text-accent" : "text-muted"}
            >
              R
            </span>
          </div>
          <p role="status">{messages.probe(HEARING_RUNS[run].ear, HEARING_RUNS[run].frequencyHz)}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={playing} className="min-h-11 rounded-lg border border-border px-4" onClick={() => void answer(probe, run, true)}>{messages.heard}</button>
            <button type="button" disabled={playing} className="min-h-11 rounded-lg border border-border px-4" onClick={() => void answer(probe, run, false)}>{messages.notHeard}</button>
            <button type="button" disabled={playing} className="min-h-11 rounded-lg px-4 text-accent underline" onClick={() => void play(probe, run, state.levelDbfs)}>{messages.replay}</button>
          </div>
        </div>
      )}
      {unsettled.length > 0 ? <ul className="mt-3 list-disc ps-5 text-sm text-muted">{unsettled.map((note) => <li key={note}>{note}</li>)}</ul> : null}
    </section>
  );
}
