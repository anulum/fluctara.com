// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Level-capped calibration tone probe

import { pauseEveryAudioSession } from "./audio-session-bus";
import { STAIRCASE_CEILING_DBFS } from "./hearing-staircase";

/** Where a probe tone is routed. ``antiphase`` plays the tone inverted in the right ear. */
export type ProbeRoute = "left" | "right" | "both" | "antiphase";

/** One short probe tone. */
export interface ProbeTone {
  /** Pure-tone frequency in Hz (clamped to 125–16 000). */ frequencyHz: number;
  /** Level in dB re full scale; never above {@link STAIRCASE_CEILING_DBFS}. */ levelDbfs: number;
  /** Ear routing. */ route: ProbeRoute;
  /** Tone length in milliseconds (clamped to 100–3000). */ durationMs: number;
}

/** Fade length that keeps a probe free of onset and offset clicks. */
const RAMP_S = 0.02;

/**
 * Wait after pausing a listening session before a probe sounds: longer than the session
 * player's 12 ms pause ramp and its gate, so the measurement starts in silence.
 */
export const SILENCE_SETTLE_MS = 100;

/** Linear gain for a level in dB re full scale, capped at the probe ceiling. */
export function probeGain(levelDbfs: number): number {
  const capped = Math.min(STAIRCASE_CEILING_DBFS, Number.isFinite(levelDbfs) ? levelDbfs : -Infinity);
  return capped === -Infinity ? 0 : 10 ** (capped / 20);
}

/** Minimal audio graph surface the probe needs (the browser ``AudioContext`` or a test double). */
export type ProbeContext = Pick<
  AudioContext,
  "currentTime" | "destination" | "createOscillator" | "createGain" | "createChannelMerger" | "resume" | "close" | "state"
>;

/** Plays level-capped pure tones to one ear, both ears, or both in anti-phase. */
export class ToneProbe {
  private readonly context: ProbeContext;

  /** Wrap an audio context; the caller owns its lifetime through {@link dispose}. */
  constructor(context: ProbeContext) {
    this.context = context;
  }

  /**
   * Play one probe and resolve when it has finished.
   *
   * A measurement needs silence: a listening session still playing, such as a plan kept playing
   * from another page, is paused first and stays paused until the listener resumes it.
   */
  async play(tone: ProbeTone): Promise<void> {
    if (pauseEveryAudioSession()) await new Promise((resolve) => setTimeout(resolve, SILENCE_SETTLE_MS));
    if (this.context.state === "suspended") await this.context.resume();
    const frequency = Math.min(16_000, Math.max(125, tone.frequencyHz));
    const seconds = Math.min(3, Math.max(0.1, tone.durationMs / 1000));
    const peak = probeGain(tone.levelDbfs);
    const start = this.context.currentTime + 0.01;
    const oscillator = this.context.createOscillator();
    oscillator.frequency.value = frequency;
    const envelope = this.context.createGain();
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(peak, start + RAMP_S);
    envelope.gain.setValueAtTime(peak, start + seconds - RAMP_S);
    envelope.gain.linearRampToValueAtTime(0, start + seconds);
    oscillator.connect(envelope);
    const merger = this.context.createChannelMerger(2);
    if (tone.route === "left" || tone.route === "both" || tone.route === "antiphase") envelope.connect(merger, 0, 0);
    if (tone.route === "right" || tone.route === "both") envelope.connect(merger, 0, 1);
    if (tone.route === "antiphase") {
      const invert = this.context.createGain();
      invert.gain.value = -1;
      envelope.connect(invert);
      invert.connect(merger, 0, 1);
    }
    merger.connect(this.context.destination);
    await new Promise<void>((resolve) => {
      oscillator.onended = () => {
        merger.disconnect();
        resolve();
      };
      oscillator.start(start);
      oscillator.stop(start + seconds);
    });
  }

  /** Close the audio context. */
  async dispose(): Promise<void> {
    await this.context.close();
  }
}

/** Create a probe on the browser's audio context, or ``null`` when Web Audio is unavailable. */
export function createToneProbe(): ToneProbe | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  const Ctor = w.AudioContext ?? w.webkitAudioContext;
  return Ctor ? new ToneProbe(new Ctor()) : null;
}
