// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Vagal rhythm voices: live browser playback and server render requests.
//
// A vagal rhythm (0.1, 1, 10 or 25 ± 1.5 Hz) is below the audible band, so it rides on an
// audible carrier of 100–600 Hz in whole hertz. Amplitude modulation puts the rhythm in
// the loudness of one tone; binaural delivery plays the carrier to the left ear and the
// carrier plus the rhythm to the right ear, so the rhythm is the difference between the
// ears. Live playback runs in `public/vagal-worklet.js` with the server renderer's
// formulas; a WAV of the same voice is rendered by `/api/v1/protocols/vagus/generate`.

import { verifyRuntimeModule } from "./module-integrity";

/** Vagal rhythm patterns shared with the server renderer. */
export const VAGAL_MODES = ["ssp_inspired", "low_frequency", "anti_stress", "anti_inflammatory"] as const;
/** One vagal rhythm pattern. */
export type VagalMode = (typeof VAGAL_MODES)[number];

/** How the rhythm reaches the listener. */
export const VAGAL_DELIVERIES = ["amplitude_modulation", "binaural"] as const;
/** One rhythm delivery. */
export type VagalDelivery = (typeof VAGAL_DELIVERIES)[number];

/** Lowest carrier in hertz. */
export const CARRIER_MIN_HZ = 100;
/** Highest carrier in hertz. */
export const CARRIER_MAX_HZ = 600;
/** Carrier when none is chosen. */
export const DEFAULT_CARRIER_HZ = 432;
/** Longest server render in seconds. */
export const MAX_RENDER_SECONDS = 3600;

/** Presentation of one mode: its name, nominal rhythm and what it sounds like. */
export interface VagalModeInfo {
  /** Display name. */
  label: string;
  /** Nominal rhythm in hertz; the difference between the ears in binaural delivery. */
  rhythmHz: number;
  /** Rhythm as shown, including a glide range where there is one. */
  rhythm: string;
  /** One-line description of the pattern. */
  description: string;
}

/** Name, rhythm and description of every mode. */
export const VAGAL_MODE_INFO: Readonly<Record<VagalMode, VagalModeInfo>> = Object.freeze({
  ssp_inspired: {
    label: "Slow swell",
    rhythmHz: 0.1,
    rhythm: "0.1 Hz",
    description: "One slow rise and fall every ten seconds.",
  },
  low_frequency: {
    label: "Low frequency",
    rhythmHz: 1,
    rhythm: "1 Hz",
    description: "One pulse every second.",
  },
  anti_stress: {
    label: "Anti-stress",
    rhythmHz: 25,
    rhythm: "25 ± 1.5 Hz",
    description: "A fast rhythm gliding between 23.5 and 26.5 Hz once every ten seconds.",
  },
  anti_inflammatory: {
    label: "Anti-inflammatory",
    rhythmHz: 10,
    rhythm: "10 Hz",
    description: "Ten pulses a second, sounding for one second and resting for the next.",
  },
});

/** Everything that defines the sound of a vagal voice. */
export interface VagalVoice {
  /** Rhythm pattern. */
  mode: VagalMode;
  /** Amplitude modulation or binaural delivery. */
  delivery: VagalDelivery;
  /** Whole hertz between {@link CARRIER_MIN_HZ} and {@link CARRIER_MAX_HZ}. */
  carrierHz: number;
  /** Output peak, above 0 and at most 1. */
  intensity: number;
}

/** Voice of a new player: amplitude modulation of the default carrier. */
export const DEFAULT_VAGAL_VOICE: Readonly<VagalVoice> = Object.freeze({
  mode: "low_frequency",
  delivery: "amplitude_modulation",
  carrierHz: DEFAULT_CARRIER_HZ,
  intensity: 0.5,
});

/** Round a carrier to whole hertz inside the range; a non-number becomes the default. */
export function clampCarrierHz(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_CARRIER_HZ;
  return Math.min(CARRIER_MAX_HZ, Math.max(CARRIER_MIN_HZ, Math.round(value)));
}

/** Nominal tone of each ear in hertz. */
export interface EarFrequencies {
  /** Left ear: always the carrier. */
  leftHz: number;
  /** Right ear: the carrier, raised by the nominal rhythm in binaural delivery. */
  rightHz: number;
}

/** Nominal tone in each ear: equal for amplitude modulation, right raised by the rhythm when binaural. */
export function earFrequencies(voice: VagalVoice): EarFrequencies {
  const offset = voice.delivery === "binaural" ? VAGAL_MODE_INFO[voice.mode].rhythmHz : 0;
  return { leftHz: voice.carrierHz, rightHz: voice.carrierHz + offset };
}

/** Body of `POST /api/v1/protocols/vagus/generate` for a voice and a duration. */
export function vagalRenderRequest(voice: VagalVoice, durationS: number): Record<string, unknown> {
  if (!Number.isFinite(durationS) || durationS <= 0 || durationS > MAX_RENDER_SECONDS) {
    throw new RangeError(`duration must be above 0 and at most ${MAX_RENDER_SECONDS} seconds`);
  }
  if (!Number.isFinite(voice.intensity) || voice.intensity <= 0 || voice.intensity > 1) {
    throw new RangeError("intensity must be above 0 and at most 1");
  }
  return {
    duration_s: durationS,
    mode: voice.mode,
    intensity: voice.intensity,
    carrier_hz: clampCarrierHz(voice.carrierHz),
    delivery: voice.delivery,
  };
}

/** A running live voice. */
export interface VagalPlayback {
  /** Change the sound; carrier, mode and delivery crossfade and the level glides. */
  update(voice: VagalVoice): void;
  /** Fade out over `fadeSeconds` and resolve once the worklet has fallen silent. */
  stop(fadeSeconds?: number): Promise<void>;
}

const PROCESSOR = "fluctara-vagal-rhythm-v1";
const moduleLoads = new WeakMap<BaseAudioContext, Promise<void>>();

async function loadModule(context: BaseAudioContext): Promise<void> {
  if (!context.audioWorklet) throw new Error("This browser cannot play live vagal rhythms (AudioWorklet is missing).");
  let load = moduleLoads.get(context);
  if (!load) {
    const worklet = context.audioWorklet;
    load = verifyRuntimeModule("/vagal-worklet.js").then((verifiedUrl) => worklet.addModule(verifiedUrl));
    moduleLoads.set(context, load);
    // A failed load must not be cached, so a later attempt can succeed.
    load.catch(() => moduleLoads.delete(context));
  }
  await load;
}

/**
 * Start a live stereo voice on `destination` (the context output by default).
 *
 * @param options.fadeSeconds Fade-in length; the worklet bounds it to (0, 60] seconds.
 */
export async function startVagalPlayback(
  context: BaseAudioContext,
  voice: VagalVoice,
  options: { fadeSeconds?: number; destination?: AudioNode } = {},
): Promise<VagalPlayback> {
  await loadModule(context);
  const node = new AudioWorkletNode(context, PROCESSOR, {
    numberOfInputs: 0,
    numberOfOutputs: 1,
    outputChannelCount: [2],
    processorOptions: { voice: { ...voice }, fadeSeconds: options.fadeSeconds },
  });
  node.connect(options.destination ?? context.destination);
  let stopping: Promise<void> | null = null;
  return {
    update(next) {
      if (!stopping) node.port.postMessage({ type: "voice", voice: { ...next } });
    },
    stop(fadeSeconds) {
      stopping ??= new Promise<void>((resolve) => {
        node.port.onmessage = (event: MessageEvent<{ type?: string }>) => {
          if (event.data?.type !== "stopped") return;
          node.disconnect();
          resolve();
        };
        node.port.postMessage({ type: "stop", fadeSeconds });
      });
      return stopping;
    },
  };
}
