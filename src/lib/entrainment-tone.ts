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

import {
  createDiscreteMultichannelHost,
  type DiscreteMultichannelHost,
  type ManagedDiscreteMultichannelHost,
} from "./audio-graph";
import { readAudioContextClock, type AudioClockSnapshot } from "./visual-dose";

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

/** Live binaural tone synthesiser controller with optional read-only analyser tap. */
export interface EntrainmentTone {
  /** Read-only post-master Web Audio analyser tapped for live cymatics, or null when unsupported. */
  readonly analyser?: AnalyserNode | null;
  /** Read the live Web Audio output clock snapshot for audiovisual phase alignment. */
  readAudioClock?(): AudioClockSnapshot | null;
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
  /** Live discrete multichannel destination host owned by this tone context, or `null` when unavailable. */
  readonly multichannelHost?: DiscreteMultichannelHost | null;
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
  left.frequency.value = carrier;
  right.frequency.value = carrier + beat;

  let setLevel: (value: number) => void;
  let multichannelHost: ManagedDiscreteMultichannelHost | null = null;
  let output: AudioNode;

  if (typeof context.createChannelMerger === "function") {
    const leftGain = context.createGain();
    const rightGain = context.createGain();
    const stereoMerger = context.createChannelMerger(2);
    stereoMerger.channelCountMode = "explicit";
    stereoMerger.channelInterpretation = "discrete";
    leftGain.gain.value = 0;
    rightGain.gain.value = 0;
    left.connect(leftGain);
    right.connect(rightGain);
    leftGain.connect(stereoMerger, 0, 0);
    rightGain.connect(stereoMerger, 0, 1);
    stereoMerger.connect(context.destination);
    output = stereoMerger;
    setLevel = (value: number) => {
      leftGain.gain.value = value;
      rightGain.gain.value = value;
    };
    multichannelHost = createDiscreteMultichannelHost({
      context,
      getLeftNode: () => leftGain,
      getRightNode: () => rightGain,
      disconnectStereo: () => {
        try {
          stereoMerger.disconnect(context.destination);
        } catch {
          // Ignore if stereo merger was already disconnected.
        }
      },
      reconnectStereo: () => {
        if (context.state !== "closed") {
          stereoMerger.connect(context.destination);
        }
      },
    });
  } else {
    const leftPan = context.createStereoPanner();
    const rightPan = context.createStereoPanner();
    const master = context.createGain();
    leftPan.pan.value = -1;
    rightPan.pan.value = 1;
    master.gain.value = 0;
    left.connect(leftPan);
    right.connect(rightPan);
    leftPan.connect(master);
    rightPan.connect(master);
    master.connect(context.destination);
    output = master;
    setLevel = (value: number) => {
      master.gain.value = value;
    };
  }
  // A read-only tap on the mixed output feeds the live cymatics view; it never reaches the speakers.
  let analyser: AnalyserNode | null = null;
  if (typeof context.createAnalyser === "function") {
    analyser = context.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.6;
    output.connect(analyser);
  }
  let playing = false;
  let disposed = false;

  left.start();
  right.start();

  return {
    analyser,
    readAudioClock: () => (disposed ? null : readAudioContextClock(context, playing)),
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
      setLevel(clamp(volume, 0, 1));
      playing = true;
    },
    stop: () => {
      playing = false;
      setLevel(0);
    },
    dispose: () => {
      playing = false;
      disposed = true;
      try {
        analyser?.disconnect();
      } catch {
        /* already disconnected */
      }
      multichannelHost?.dispose();
      left.stop();
      right.stop();
      if (context.state !== "closed") void context.close();
    },
    multichannelHost,
  };
}
