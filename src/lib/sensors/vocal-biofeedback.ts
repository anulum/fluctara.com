// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Local-only vocal toning and Bhramari humming WASM worklet driver

import { failureText, refusalText } from "@/lib/failure-text";
import {
  ModuleIntegrityError,
  verifyRuntimeModule,
  type IntegrityFetcher,
} from "@/lib/module-integrity";
import type { Evidence } from "@/lib/learn-api";
import type {
  AcousticNavigatorLike,
  AudioNodeLike,
  MicStreamLike,
  SilentGainNodeLike,
} from "./acoustic-breath";

/** Logical URL of the local vocal biofeedback AudioWorklet module. */
export const VOCAL_WORKLET_URL = "/vocal-biofeedback-worklet.js";

/** Logical URL of the integrity-verified WebAssembly module hosting `vocal_worklet_*`. */
export const VOCAL_WASM_URL = "/fluctara_wasm_bg.wasm";

/** Registered AudioWorkletProcessor name for vocal toning biofeedback. */
export const VOCAL_PROCESSOR_NAME = "fluctara-vocal-biofeedback";

/** Bounded companion reference drone amplitude ceiling (~−18.4 dBFS). */
export const VOCAL_DRONE_MAX_GAIN = 0.12;

/** Linear ramp time in seconds for gentle click-free companion drone transitions. */
export const VOCAL_DRONE_RAMP_SECONDS = 0.04;

/** Lower and upper vocal humming target bounds in hertz (`55–600 Hz`). */
export const VOCAL_TARGET_RANGE_HZ = {
  /** Lowest supported target vocal fundamental in hertz (`55 Hz`). */
  min: 55,
  /** Highest supported target vocal fundamental in hertz (`600 Hz`). */
  max: 600,
} as const;

/** User-selectable comfortable vocal reference pitch preset with epistemic badge. */
export interface VocalPitchPreset {
  /** Stable preset identifier. */
  readonly id: string;
  /** Human-readable preset name. */
  readonly label: string;
  /** Target pitch in hertz (`55–600 Hz`). */
  readonly hz: number;
  /** Epistemic provenance badge (`cultural_tradition` for 136.1 Hz; `mathematics` for scale notes). */
  readonly evidence: Evidence;
}

/** Curated comfortable vocal resonance reference pitches across `55–600 Hz`. */
export const VOCAL_PITCH_PRESETS: readonly VocalPitchPreset[] = [
  { id: "bass_98", label: "Low hum (G2)", hz: 98, evidence: "mathematics" },
  { id: "baritone_110", label: "Baritone (A2)", hz: 110, evidence: "mathematics" },
  { id: "bhramari_136_1", label: "Bhramari / Om (136.1 Hz)", hz: 136.1, evidence: "cultural_tradition" },
  { id: "tenor_146_8", label: "Mid hum (D3)", hz: 146.83, evidence: "mathematics" },
  { id: "alto_196", label: "Alto (G3)", hz: 196, evidence: "mathematics" },
  { id: "soprano_261_6", label: "Upper hum (C4)", hz: 261.63, evidence: "mathematics" },
];

/** Validated scalar telemetry tick emitted by `vocal-biofeedback-worklet.js`. */
export interface VocalBiofeedbackTelemetry {
  /** Detected fundamental frequency in hertz (`0` when unvoiced). */
  f0Hz: number;
  /** Whether voiced phonation was detected in `55–600 Hz`. */
  voiced: boolean;
  /** Active target pitch in hertz. */
  targetHz: number;
  /** Signed pitch difference (`f0Hz - targetHz`) in hertz. */
  pitchErrorHz: number;
  /** Signed pitch difference in cents. */
  pitchErrorCents: number;
  /** True when voiced within tolerance and harmonic-noise threshold. */
  pitchLocked: boolean;
  /** Calibrated Boersma autocorrelation Harmonics-to-Noise Ratio in dB. */
  hnrDb: number;
  /** Cycle-locked local period jitter (%). */
  jitterPercent: number;
  /** Composite harmonic-overtone stability in `[0, 1]`. */
  harmonicStability: number;
  /** Current continuous exhalation humming duration in seconds. */
  exhaleHumContinuityS: number;
  /** Longest continuous exhalation humming duration in seconds. */
  longestExhaleHumS: number;
  /** Bounded `[0, 1]` resonance coherence driving local cymatic feedback. */
  resonanceCoherence: number;
}

/** Minimal AudioParam surface supporting gentle linear ramps. */
export interface RampedParamLike {
  /** Current numeric value. */
  value: number;
  /** Schedule an immediate anchor at `time`. */
  setValueAtTime?(value: number, time: number): void;
  /** Cancel future scheduled automations at `time`. */
  cancelScheduledValues?(time: number): void;
  /** Linearly ramp to `value` ending at `endTime`. */
  linearRampToValueAtTime?(value: number, endTime: number): void;
}

/** Minimal OscillatorNode surface for the gentle companion reference drone. */
export interface DroneOscillatorLike extends AudioNodeLike {
  /** Waveform shape (`"sine"`). */
  type: string;
  /** Frequency parameter in hertz. */
  frequency: RampedParamLike;
  /** Start oscillating. */
  start(): void;
  /** Stop oscillating. */
  stop(): void;
}

/** Minimal GainNode surface for the ramped companion reference drone. */
export interface DroneGainLike extends AudioNodeLike {
  /** Amplitude gain parameter bounded by `VOCAL_DRONE_MAX_GAIN`. */
  gain: RampedParamLike;
}

/** Minimal AudioWorkletNode surface for vocal biofeedback telemetry. */
export interface VocalWorkletNodeLike extends AudioNodeLike {
  /** MessagePort exchanging scalar telemetry and control commands. */
  port: {
    /** Listener for scalar telemetry messages. */
    onmessage: ((event: { data: unknown }) => void) | null;
    /** Post a control command to the processor. */
    postMessage(message: unknown): void;
  };
}

/** Minimal AudioContext surface used by the local vocal biofeedback session. */
export interface VocalAudioContextLike {
  /** Context sample rate in hertz. */
  sampleRate: number;
  /** Current audio clock time in seconds. */
  currentTime?: number;
  /** Context state (`"running"` / `"suspended"`). */
  state?: string;
  /** Destination node driving AudioWorklet rendering and optional companion drone. */
  destination: AudioNodeLike;
  /** AudioWorklet loader. */
  audioWorklet: {
    /** Register the integrity-verified worklet module URL. */
    addModule(url: string): Promise<void>;
  };
  /** Resume a suspended context on user gesture. */
  resume?: () => Promise<void>;
  /** Create a source node for the local microphone stream. */
  createMediaStreamSource(stream: MicStreamLike): AudioNodeLike;
  /** Create a gain node (used at zero for silent mic sink and ramped for drone). */
  createGain(): SilentGainNodeLike & DroneGainLike;
  /** Create an oscillator node for the optional gentle companion reference drone. */
  createOscillator?: () => DroneOscillatorLike;
  /** Close the AudioContext on teardown. */
  close(): Promise<void>;
}

/** Processor options passed into the local vocal biofeedback AudioWorklet. */
export interface VocalWorkletProcessorOptions {
  /** Precompiled WebAssembly module exporting `vocal_worklet_*`. */
  wasmModule: WebAssembly.Module;
  /** Initial target vocal pitch in hertz (`55–600 Hz`). */
  targetHz: number;
  /** Symmetric pitch-lock tolerance in cents. */
  lockToleranceCents: number;
}

/** Options wrapper passed to the AudioWorkletNode constructor. */
export interface VocalWorkletNodeOptions {
  /** Structured-cloned processor options for the worklet constructor. */
  processorOptions: VocalWorkletProcessorOptions;
}

/** Injectable hooks enabling deterministic unit testing alongside live Web Audio. */
export interface VocalBiofeedbackRuntimeHooks {
  /** Optional navigator override. */
  navigator?: AcousticNavigatorLike;
  /** Optional AudioContext factory. */
  createAudioContext?: () => VocalAudioContextLike;
  /** Optional AudioWorkletNode factory. */
  createWorkletNode?: (
    context: VocalAudioContextLike,
    name: string,
    options: VocalWorkletNodeOptions,
  ) => VocalWorkletNodeLike;
  /** Optional runtime module integrity verifier. */
  verifyModule?: (modulePath: string, fetcher?: IntegrityFetcher) => Promise<string>;
  /** Optional fetcher passed to module verification and WASM compilation. */
  fetcher?: IntegrityFetcher;
  /** Optional precompiled WebAssembly.Module loader override for deterministic tests. */
  compileWasm?: (verifiedUrl: string, fetcher?: IntegrityFetcher) => Promise<WebAssembly.Module>;
  /** Whether AudioWorkletNode is available in the current environment. */
  hasAudioWorklet?: boolean;
}

/** Options to start a local-only vocal toning and Bhramari biofeedback session. */
export interface StartVocalBiofeedbackOptions extends VocalBiofeedbackRuntimeHooks {
  /** Callback invoked on every validated `20 ms` scalar telemetry update. */
  onTelemetry: (telemetry: VocalBiofeedbackTelemetry) => void;
  /** Initial target pitch in hertz (`55–600 Hz`, default `136.1`). */
  targetHz?: number;
  /** Symmetric pitch-lock tolerance in cents (default `35`). */
  lockToleranceCents?: number;
  /** Optional AbortSignal governing startup and teardown lifetime. */
  signal?: AbortSignal;
}

/** Active local vocal toning biofeedback session handle. */
export interface VocalBiofeedbackSession {
  /** AudioContext sample rate in hertz. */
  readonly sampleRate: number;
  /** Update the target resonance pitch (`55–600 Hz`) and companion drone if active. */
  setTargetHz(hz: number): void;
  /** Enable or gently mute the bounded companion reference drone. */
  setDrone(enabled: boolean, hz?: number): void;
  /** Reset the worklet ring buffers and exhalation continuity without releasing the mic. */
  reset(): void;
  /** Mute drone, destroy WASM tracker, release microphone tracks, and close AudioContext. */
  stop(): Promise<void>;
}

/** Connected start outcome carrying the active session handle. */
export interface VocalBiofeedbackConnectedResult {
  /** Outcome discriminator (`"connected"`). */
  status: "connected";
  /** Active local biofeedback session handle. */
  session: VocalBiofeedbackSession;
}

/** Cancelled start outcome returned when `AbortSignal` fires during setup. */
export interface VocalBiofeedbackAbortedResult {
  /** Outcome discriminator (`"aborted"`). */
  status: "aborted";
}

/** Error start outcome returned on integrity refusal, unsupported browser, or mic failure. */
export interface VocalBiofeedbackErrorResult {
  /** Outcome discriminator (`"error"`). */
  status: "error";
  /** Caller-safe diagnostic message. */
  message: string;
}

/** Discriminated start result matching the acoustic breath session contract. */
export type VocalBiofeedbackConnectResult =
  | VocalBiofeedbackConnectedResult
  | VocalBiofeedbackAbortedResult
  | VocalBiofeedbackErrorResult;

/** Validate and parse an untrusted scalar telemetry payload from the worklet. */
export function parseVocalTelemetry(raw: unknown): VocalBiofeedbackTelemetry | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (r.type !== "telemetry") return null;
  const nums = [
    r.f0Hz, r.targetHz, r.pitchErrorHz, r.pitchErrorCents, r.hnrDb, r.jitterPercent,
    r.harmonicStability, r.exhaleHumContinuityS, r.longestExhaleHumS, r.resonanceCoherence,
  ];
  if (!nums.every((v) => typeof v === "number" && Number.isFinite(v))) return null;
  if (typeof r.voiced !== "boolean" || typeof r.pitchLocked !== "boolean") return null;
  return {
    f0Hz: r.f0Hz as number,
    voiced: r.voiced,
    targetHz: r.targetHz as number,
    pitchErrorHz: r.pitchErrorHz as number,
    pitchErrorCents: r.pitchErrorCents as number,
    pitchLocked: r.pitchLocked,
    hnrDb: r.hnrDb as number,
    jitterPercent: r.jitterPercent as number,
    harmonicStability: Math.min(1, Math.max(0, r.harmonicStability as number)),
    exhaleHumContinuityS: Math.max(0, r.exhaleHumContinuityS as number),
    longestExhaleHumS: Math.max(0, r.longestExhaleHumS as number),
    resonanceCoherence: Math.min(1, Math.max(0, r.resonanceCoherence as number)),
  };
}

/** Clamp a requested pitch into `[55, 600] Hz`. */
export function clampVocalTargetHz(hz: number): number {
  if (!Number.isFinite(hz)) return 136.1;
  return Math.min(VOCAL_TARGET_RANGE_HZ.max, Math.max(VOCAL_TARGET_RANGE_HZ.min, hz));
}

/** Return true when the current browser supports local microphone + AudioWorklet + WASM. */
export function isVocalBiofeedbackSupported(hooks: VocalBiofeedbackRuntimeHooks = {}): boolean {
  const nav = hooks.navigator ?? (typeof navigator !== "undefined" ? navigator : undefined);
  const hasMic = typeof nav?.mediaDevices?.getUserMedia === "function";
  const hasWorklet =
    hooks.hasAudioWorklet ?? (typeof AudioWorkletNode !== "undefined" && typeof WebAssembly !== "undefined");
  return hasMic && hasWorklet;
}

function rampParam(param: RampedParamLike, target: number, now: number, durS: number): void {
  if (param.cancelScheduledValues && param.setValueAtTime && param.linearRampToValueAtTime) {
    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
    param.linearRampToValueAtTime(target, now + durS);
  } else {
    param.value = target;
  }
}

async function defaultCompileWasm(url: string, fetcher?: IntegrityFetcher): Promise<WebAssembly.Module> {
  const load = fetcher ?? fetch;
  const resp = await load(url);
  if (!resp.ok) throw new Error(`The voice analysis could not be loaded. ${refusalText(resp.status)}`);
  return WebAssembly.compile(await resp.arrayBuffer());
}

/**
 * Start a 100%-local vocal toning and Bhramari humming WebAssembly biofeedback session.
 *
 * Verifies both `/vocal-biofeedback-worklet.js` and `/fluctara_wasm_bg.wasm` digests before
 * opening the microphone, mutes speaker loopback, and performs zero network uploads during capture.
 */
export async function startVocalBiofeedbackSession(
  options: StartVocalBiofeedbackOptions,
): Promise<VocalBiofeedbackConnectResult> {
  if (options.signal?.aborted) return { status: "aborted" };
  if (!isVocalBiofeedbackSupported(options)) {
    return { status: "error", message: "Local microphone AudioWorklet capture is not supported in this browser." };
  }

  let targetHz = clampVocalTargetHz(options.targetHz ?? 136.1);
  const lockToleranceCents = options.lockToleranceCents ?? 35;
  const verify = options.verifyModule ?? verifyRuntimeModule;
  const compile = options.compileWasm ?? defaultCompileWasm;

  let verifiedWorkletUrl: string;
  let wasmModule: WebAssembly.Module;
  try {
    const [wUrl, wasmUrl] = await Promise.all([
      verify(VOCAL_WORKLET_URL, options.fetcher),
      verify(VOCAL_WASM_URL, options.fetcher),
    ]);
    verifiedWorkletUrl = wUrl;
    wasmModule = await compile(wasmUrl, options.fetcher);
  } catch (err) {
    const msg =
      err instanceof ModuleIntegrityError
        ? "Refused unverified vocal biofeedback runtime module."
        : failureText(err, "Failed to verify vocal biofeedback WASM module.");
    return { status: "error", message: msg };
  }
  if (options.signal?.aborted) return { status: "aborted" };

  let stream: MicStreamLike | null = null;
  let ctx: VocalAudioContextLike | null = null;
  const releaseMic = () => {
    if (!stream) return;
    for (const track of stream.getTracks()) track.stop();
    stream = null;
  };

  try {
    const nav = options.navigator ?? navigator;
    stream = await nav.mediaDevices!.getUserMedia!({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      video: false,
    });
    if (options.signal?.aborted) {
      releaseMic();
      return { status: "aborted" };
    }

    ctx = options.createAudioContext
      ? options.createAudioContext()
      : (new AudioContext() as unknown as VocalAudioContextLike);
    if (ctx.state === "suspended" && ctx.resume) await ctx.resume();
    await ctx.audioWorklet.addModule(verifiedWorkletUrl);
    if (options.signal?.aborted) {
      releaseMic();
      await ctx.close();
      return { status: "aborted" };
    }

    const source = ctx.createMediaStreamSource(stream);
    const worklet = options.createWorkletNode
      ? options.createWorkletNode(ctx, VOCAL_PROCESSOR_NAME, {
          processorOptions: { wasmModule, targetHz, lockToleranceCents },
        })
      : (new AudioWorkletNode(ctx as unknown as AudioContext, VOCAL_PROCESSOR_NAME, {
          processorOptions: { wasmModule, targetHz, lockToleranceCents },
        }) as unknown as VocalWorkletNodeLike);
    const zeroSink = ctx.createGain();
    zeroSink.gain.value = 0;
    source.connect(worklet);
    worklet.connect(zeroSink);
    zeroSink.connect(ctx.destination);

    let droneOsc1: DroneOscillatorLike | null = null;
    let droneOsc2: DroneOscillatorLike | null = null;
    let droneGain: DroneGainLike | null = null;
    let droneOn = false;
    let stopped = false;

    const ensureDroneNodes = () => {
      if (droneGain || !ctx?.createOscillator) return;
      const g = ctx.createGain();
      g.gain.value = 0;
      const o1 = ctx.createOscillator();
      const o2 = ctx.createOscillator();
      const g2 = ctx.createGain();
      o1.type = "sine";
      o2.type = "sine";
      o1.frequency.value = targetHz;
      o2.frequency.value = targetHz * 2;
      g2.gain.value = 0.2;
      o1.connect(g);
      o2.connect(g2);
      g2.connect(g);
      g.connect(ctx.destination);
      o1.start();
      o2.start();
      droneOsc1 = o1;
      droneOsc2 = o2;
      droneGain = g;
    };

    const setDrone = (enabled: boolean, hz?: number) => {
      if (stopped || !ctx) return;
      if (hz !== undefined) targetHz = clampVocalTargetHz(hz);
      const now = ctx.currentTime ?? 0;
      if (enabled) {
        ensureDroneNodes();
        if (droneOsc1 && droneOsc2 && droneGain) {
          rampParam(droneOsc1.frequency, targetHz, now, VOCAL_DRONE_RAMP_SECONDS);
          rampParam(droneOsc2.frequency, targetHz * 2, now, VOCAL_DRONE_RAMP_SECONDS);
          rampParam(droneGain.gain, VOCAL_DRONE_MAX_GAIN, now, VOCAL_DRONE_RAMP_SECONDS);
        }
        droneOn = true;
      } else {
        if (droneGain) rampParam(droneGain.gain, 0, now, VOCAL_DRONE_RAMP_SECONDS);
        droneOn = false;
      }
    };

    worklet.port.onmessage = (event) => {
      if (stopped) return;
      const parsed = parseVocalTelemetry(event.data);
      if (parsed) options.onTelemetry(parsed);
    };

    const stop = async () => {
      if (stopped) return;
      stopped = true;
      if (droneGain && ctx) rampParam(droneGain.gain, 0, ctx.currentTime ?? 0, VOCAL_DRONE_RAMP_SECONDS);
      try {
        droneOsc1?.stop();
        droneOsc2?.stop();
      } catch {
        // Ignore oscillators already stopped during teardown.
      }
      droneOsc1?.disconnect();
      droneOsc2?.disconnect();
      droneGain?.disconnect();
      worklet.port.onmessage = null;
      worklet.port.postMessage({ type: "stop" });
      source.disconnect();
      worklet.disconnect();
      zeroSink.disconnect();
      releaseMic();
      if (ctx) await ctx.close();
    };

    if (options.signal) {
      options.signal.addEventListener("abort", () => { void stop(); }, { once: true });
    }

    return {
      status: "connected",
      session: {
        sampleRate: ctx.sampleRate,
        setTargetHz(hz: number) {
          if (stopped) return;
          targetHz = clampVocalTargetHz(hz);
          worklet.port.postMessage({ type: "target", targetHz });
          if (droneOn) setDrone(true, targetHz);
        },
        setDrone,
        reset() {
          if (!stopped) worklet.port.postMessage({ type: "reset" });
        },
        stop,
      },
    };
  } catch (err) {
    releaseMic();
    if (ctx) await ctx.close().catch(() => {});
    return {
      status: "error",
      message: failureText(err, "Could not start local microphone capture."),
    };
  }
}
