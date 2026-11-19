// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Optional tinnitus pitch and loudness match
"use client";

import { useState } from "react";
import type { ToneProbe } from "@/lib/calibration-audio";
import type { TinnitusComponent } from "@/lib/calibration-passport-contracts";
import type { CalibrationMessages } from "@/lib/calibration-messages";
import { STAIRCASE_CEILING_DBFS } from "@/lib/hearing-staircase";

/** Lowest and highest selectable pitch in Hz. */
const PITCH_RANGE = [125, 12_000] as const;
/** Slider positions across the logarithmic pitch range. */
const PITCH_STEPS = 400;

/** Pitch in Hz for a slider position on a logarithmic scale. */
export function pitchAt(position: number): number {
  const [low, high] = PITCH_RANGE;
  const fraction = Math.min(1, Math.max(0, position / PITCH_STEPS));
  return Math.round(low * (high / low) ** fraction);
}

/** Lets the listener match a tone to their tinnitus and save the match. */
export function TinnitusMatch({ probe, messages, onDone }: {
  /** Probe that plays the tone, or ``null`` when audio is unavailable. */ probe: ToneProbe | null;
  /** Interface messages. */ messages: CalibrationMessages;
  /** Receives the saved match. */ onDone: (component: TinnitusComponent) => void;
}) {
  const [position, setPosition] = useState(Math.round(PITCH_STEPS * 0.75));
  const [loudness, setLoudness] = useState(-50);
  const [playing, setPlaying] = useState(false);
  const pitch = pitchAt(position);

  async function play(active: ToneProbe) {
    setPlaying(true);
    try {
      await active.play({ frequencyHz: pitch, levelDbfs: loudness, route: "both", durationMs: 1500 });
    } finally {
      setPlaying(false);
    }
  }

  return (
    <section aria-labelledby="tinnitus-match" className="rounded-xl border border-border bg-surface p-5">
      <h2 id="tinnitus-match" className="text-lg font-semibold">{messages.tinnitusTitle}</h2>
      <p className="mt-2 text-sm text-muted">{messages.tinnitusHint}</p>
      {!probe ? <p role="alert" className="mt-3 text-sm">{messages.noAudio}</p> : (
        <div className="mt-4 space-y-3">
          <label className="block text-sm">
            {messages.pitch}: {pitch}
            <input type="range" min={0} max={PITCH_STEPS} value={position} onChange={(event) => setPosition(Number(event.target.value))} className="mt-1 block w-full" />
          </label>
          <label className="block text-sm">
            {messages.loudness}: {loudness}
            <input type="range" min={-90} max={STAIRCASE_CEILING_DBFS} value={loudness} onChange={(event) => setLoudness(Number(event.target.value))} className="mt-1 block w-full" />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={playing} className="min-h-11 rounded-lg border border-border px-4" onClick={() => void play(probe)}>{messages.replay}</button>
            <button
              type="button"
              className="min-h-11 rounded-lg bg-accent px-4 font-medium text-background"
              onClick={() => onDone({ measured_at: new Date().toISOString(), source_record_id: null, matched_frequency_hz: pitch, loudness_dbfs: loudness, provenance: "behavioral_match" })}
            >{messages.saveMatch}</button>
          </div>
        </div>
      )}
    </section>
  );
}
