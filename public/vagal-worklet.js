// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Vagal rhythm on an adjustable carrier, amplitude-modulated or binaural.
/* global AudioWorkletProcessor, registerProcessor, sampleRate */

// The sample formulas are those of the server renderer
// (fluctara.audio.rhythm_delivery and protocol_generator_audio.vagal_rhythm), evaluated
// in the same operation order at the same float64 sample time, so a live voice and a
// rendered WAV carry the same waveform before fades and level normalisation.

/**
 * @typedef {object} VagalVoice A sanitised live voice.
 * @property {string} mode One of the rhythm patterns in MODES.
 * @property {string} delivery One of the deliveries in DELIVERIES.
 * @property {number} carrierHz Carrier in whole hertz, 100–600.
 * @property {number} intensity Output peak, 0–1.
 */

/**
 * @typedef {object} FadingVoice An outgoing voice currently crossfading to zero.
 * @property {VagalVoice} voice The outgoing voice parameters.
 * @property {number} startWeight Initial share of the output mix at the moment the fade began.
 * @property {number} blend Normalised fade progress from 0 to 1.
 */

/** Rhythm patterns; the first is used for an unknown mode. */
const MODES = ["ssp_inspired", "low_frequency", "anti_stress", "anti_inflammatory"];
/** Rhythm deliveries; the first is used for an unknown delivery. */
const DELIVERIES = ["amplitude_modulation", "binaural"];
/** Lowest carrier in hertz. */
const CARRIER_MIN_HZ = 100;
/** Highest carrier in hertz. */
const CARRIER_MAX_HZ = 600;
/** Carrier used when a voice names no finite carrier. */
const DEFAULT_CARRIER_HZ = 432;
/** Length of the raised-cosine crossfade after a carrier, mode or delivery change. */
const CROSSFADE_SECONDS = 0.04;
/** Length of a level glide after an intensity change, and the fallback fade. */
const ADJUST_SECONDS = 0.05;
/** Raised-cosine de-click edge length (12 ms) for periodic on/off gating. */
const GATE_EDGE_SECONDS = 0.012;
/** Longest fade-in or fade-out. */
const MAX_FADE_SECONDS = 60;

/**
 * Sanitise a voice: known mode and delivery, whole-hertz carrier in range, level in [0, 1].
 * @param {unknown} value Voice as received from the main thread.
 * @returns {VagalVoice} The voice that will sound.
 */
function voiceFrom(value) {
  const input = value !== null && typeof value === "object" ? value : {};
  const carrier = Math.round(Number(input.carrierHz));
  return {
    mode: MODES.includes(input.mode) ? input.mode : MODES[0],
    delivery: DELIVERIES.includes(input.delivery) ? input.delivery : DELIVERIES[0],
    carrierHz: Number.isFinite(carrier)
      ? Math.min(CARRIER_MAX_HZ, Math.max(CARRIER_MIN_HZ, carrier))
      : DEFAULT_CARRIER_HZ,
    intensity: Math.min(1, Math.max(0, Number(input.intensity) || 0)),
  };
}

/**
 * Bound a fade to (0, 60] seconds; an invalid fade uses the adjustment glide.
 * @param {unknown} value Requested fade in seconds.
 * @returns {number} Fade in seconds.
 */
function fadeFrom(value) {
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds > 0 ? Math.min(MAX_FADE_SECONDS, seconds) : ADJUST_SECONDS;
}

/**
 * Rhythm phase of a mode.
 * @param {string} mode A sanitised mode.
 * @param {number} t Sample time in seconds.
 * @returns {number} Phase in radians.
 */
function rhythmPhase(mode, t) {
  switch (mode) {
    case "low_frequency":
      return 2 * Math.PI * 1.0 * t;
    case "anti_stress":
      // Instantaneous rhythm 25 + 1.5·sin(2π·0.1t) Hz, integrated in closed form.
      return 2 * Math.PI * 25.0 * t + (1.5 / 0.1) * (1.0 - Math.cos(2 * Math.PI * 0.1 * t));
    case "anti_inflammatory":
      return 2 * Math.PI * 10.0 * t;
    default:
      return 2 * Math.PI * 0.1 * t;
  }
}

/**
 * Raised-cosine 0.5 Hz half-duty gate (1 s on, 1 s off) with 12 ms edges.
 * @param {number} t Sample time in seconds.
 * @returns {number} Envelope weight in [0, 1].
 */
function antiInflammatoryGate(t) {
  const cycle = t * 0.5 - Math.floor(t * 0.5);
  if (cycle >= 0.5) return 0;
  const edge = 0.5 * GATE_EDGE_SECONDS;
  if (cycle < edge) return 0.5 * (1 - Math.cos((Math.PI * cycle) / edge));
  if (cycle > 0.5 - edge) return 0.5 * (1 - Math.cos((Math.PI * (0.5 - cycle)) / edge));
  return 1;
}

/**
 * Write the left and right samples of a voice, before its level, into `out`.
 * @param {VagalVoice} voice The voice to sample.
 * @param {number} t Sample time in seconds.
 * @param {number[]} out Two-element array receiving left and right.
 */
function sample(voice, t, out) {
  const gate = voice.mode === "anti_inflammatory" ? antiInflammatoryGate(t) : 1;
  const carrierPhase = 2 * Math.PI * voice.carrierHz * t;
  const phase = rhythmPhase(voice.mode, t);
  if (voice.delivery === "binaural") {
    out[0] = Math.sin(carrierPhase) * gate;
    out[1] = Math.sin(carrierPhase + phase) * gate;
  } else {
    out[0] = Math.sin(carrierPhase) * (0.5 * (1.0 + Math.sin(phase))) * gate;
    out[1] = out[0];
  }
}

/**
 * Stereo vagal rhythm voice whose settings change live without clicks.
 *
 * Processor options: `voice`, `fadeSeconds` (fade-in) and `clockFrame` (sample clock
 * origin). Messages: `{type: "voice", voice}` crossfades to a new carrier, mode or
 * delivery and glides to a new intensity; `{type: "stop", fadeSeconds}` fades out and
 * reports `{type: "stopped", frame}` once.
 */
class FluctaraVagalRhythm extends AudioWorkletProcessor {
  /**
   * @param {{processorOptions?: {voice?: unknown, fadeSeconds?: unknown, clockFrame?: unknown}}} options
   *   Node options from the main thread.
   */
  constructor(options) {
    super();
    const settings = options?.processorOptions ?? {};
    /**
     * Voice now sounding.
     * @type {VagalVoice}
     */
    this.voice = voiceFrom(settings.voice);
    /**
     * Outgoing voices currently crossfading down to zero without overwriting active blends.
     * @type {FadingVoice[]}
     */
    this.fading = [];
    /** Sample clock; time is this frame divided by the sample rate. */
    this.frame = Math.max(0, Math.trunc(Number(settings.clockFrame) || 0));
    /** Current output level. */
    this.level = 0;
    /** Level the glide is moving to. */
    this.target = 0;
    /** Level change per frame. */
    this.step = 0;
    /** A fade-out has begun; later messages are ignored. */
    this.stopping = false;
    /** The stop has been reported. */
    this.finished = false;
    /** Scratch samples of the current voice. */
    this.current = [0, 0];
    /** Scratch samples of the previous voice. */
    this.prior = [0, 0];
    this.rampTo(this.voice.intensity, fadeFrom(settings.fadeSeconds));
    this.port.onmessage = (event) => this.receive(event.data);
  }

  /**
   * Move the level linearly to a target.
   * @param {number} target Level to reach.
   * @param {number} seconds Time to reach it.
   */
  rampTo(target, seconds) {
    this.target = target;
    this.step = Math.abs(target - this.level) / (seconds * sampleRate);
  }

  /**
   * Apply a message from the main thread.
   * @param {unknown} message A voice or stop message; anything else is ignored.
   */
  receive(message) {
    if (message?.type === "voice" && !this.stopping) {
      const next = voiceFrom(message.voice);
      const voice = this.voice;
      if (next.mode !== voice.mode || next.delivery !== voice.delivery || next.carrierHz !== voice.carrierHz) {
        let fadingWeight = 0;
        for (let i = 0; i < this.fading.length; i++) {
          const entry = this.fading[i];
          fadingWeight += entry.startWeight * 0.5 * (1 + Math.cos(Math.PI * entry.blend));
        }
        const activeWeight = Math.max(0, 1 - fadingWeight);
        if (activeWeight > 0) {
          this.fading.push({ voice, startWeight: activeWeight, blend: 0 });
        }
      }
      this.voice = next;
      this.rampTo(next.intensity, ADJUST_SECONDS);
    } else if (message?.type === "stop" && !this.stopping) {
      this.stopping = true;
      this.rampTo(0, fadeFrom(message.fadeSeconds));
    }
  }

  /**
   * Render one quantum into the first output.
   * @param {Float32Array[][]} _inputs Unused; the node has no inputs.
   * @param {Float32Array[][]} outputs Output channels to fill.
   * @returns {boolean} False once a stop has faded to silence.
   */
  process(_inputs, outputs) {
    const channels = outputs[0] ?? [];
    const frames = channels[0]?.length ?? 0;
    const blendStep = 1 / (CROSSFADE_SECONDS * sampleRate);
    for (let index = 0; index < frames; index++) {
      const t = this.frame / sampleRate;
      sample(this.voice, t, this.current);
      let left = this.current[0];
      let right = this.current[1];
      if (this.fading.length > 0) {
        let fadingWeight = 0;
        let fadeLeft = 0;
        let fadeRight = 0;
        for (let f = this.fading.length - 1; f >= 0; f--) {
          const entry = this.fading[f];
          sample(entry.voice, t, this.prior);
          const w = entry.startWeight * 0.5 * (1 + Math.cos(Math.PI * entry.blend));
          fadeLeft += this.prior[0] * w;
          fadeRight += this.prior[1] * w;
          fadingWeight += w;
          entry.blend += blendStep;
          if (entry.blend >= 1) this.fading.splice(f, 1);
        }
        const activeWeight = 1 - fadingWeight;
        left = fadeLeft + left * activeWeight;
        right = fadeRight + right * activeWeight;
      }
      if (this.level < this.target) this.level = Math.min(this.target, this.level + this.step);
      else if (this.level > this.target) this.level = Math.max(this.target, this.level - this.step);
      // The loop runs only when the first channel exists: `frames` is its length.
      channels[0][index] = left * this.level;
      if (channels[1]) channels[1][index] = right * this.level;
      this.frame++;
    }
    if (this.stopping && this.level === 0) {
      // Report once; a host may call process again before it releases the node.
      if (!this.finished) this.port.postMessage({ type: "stopped", frame: this.frame });
      this.finished = true;
      return false;
    }
    return true;
  }
}

registerProcessor("fluctara-vagal-rhythm-v1", FluctaraVagalRhythm);
