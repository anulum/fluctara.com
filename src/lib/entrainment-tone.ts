// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Live binaural entrainment tone driven by Web Audio oscillators.
//
// For closed-loop adaptation the beat frequency changes continuously, so the
// tone is synthesised live rather than re-rendered: a carrier oscillator in the
// left ear and a second oscillator a beat-width higher in the right ear, each
// panned hard and summed through a master gain that gates playback. setBeat
// retunes the right oscillator in place, so adaptation is heard immediately.

type AudioContextCtor = typeof AudioContext;

function audioContextCtor(): AudioContextCtor | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return w.AudioContext ?? w.webkitAudioContext;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export interface EntrainmentTone {
  /** Retune the binaural beat (the L/R offset) in Hz. */
  setBeat(hz: number): void;
  /** Set the carrier pitch (both ears) in Hz. */
  setCarrier(hz: number): void;
  /** Begin (or unmute) playback at the given volume, 0…1. */
  start(volume?: number): Promise<void>;
  /** Mute playback without tearing the oscillators down. */
  stop(): void;
  /** Tear the oscillators and context down. */
  dispose(): void;
}

/** True when the Web Audio API is available in this environment. */
export function isEntrainmentToneSupported(): boolean {
  return audioContextCtor() !== undefined;
}

/**
 * Build a live binaural tone. Returns null when Web Audio is unavailable. The
 * beat is clamped to a sane entrainment band and the carrier to the audible
 * range; the tone starts muted until {@link EntrainmentTone.start}.
 */
export function createEntrainmentTone(
  carrierHz = 200,
  beatHz = 10,
): EntrainmentTone | null {
  const Ctx = audioContextCtor();
  if (!Ctx) return null;

  let carrier = clamp(carrierHz, 20, 20000);
  let beat = clamp(beatHz, 0.5, 40);

  const context = new Ctx();
  const left = context.createOscillator();
  const right = context.createOscillator();
  const leftPan = context.createStereoPanner();
  const rightPan = context.createStereoPanner();
  const master = context.createGain();

  left.frequency.value = carrier;
  right.frequency.value = carrier + beat;
  leftPan.pan.value = -1;
  rightPan.pan.value = 1;
  master.gain.value = 0;

  left.connect(leftPan);
  right.connect(rightPan);
  leftPan.connect(master);
  rightPan.connect(master);
  master.connect(context.destination);
  left.start();
  right.start();

  return {
    setBeat: (hz: number) => {
      beat = clamp(hz, 0.5, 40);
      right.frequency.value = carrier + beat;
    },
    setCarrier: (hz: number) => {
      carrier = clamp(hz, 20, 20000);
      left.frequency.value = carrier;
      right.frequency.value = carrier + beat;
    },
    start: async (volume = 0.4) => {
      if (context.state !== "closed") await context.resume();
      master.gain.value = clamp(volume, 0, 1);
    },
    stop: () => {
      master.gain.value = 0;
    },
    dispose: () => {
      left.stop();
      right.stop();
      if (context.state !== "closed") void context.close();
    },
  };
}
