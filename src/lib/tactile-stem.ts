// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Secondary-sink 25–80 Hz somatic tactile stem with LR4 low-pass and safety gates
//
// Mixing a sub-bass tactile stem into the primary headphone AudioContext would alter the
// headphone signal and break bit-exact parity with Studio WAV/FLAC exports. Instead, this
// module opens an independent secondary AudioContext routed via `setSinkId(sinkId)` to a
// concrete non-default audio output device selected by the listener, generating a 25–80 Hz
// tactile stem derived from the session's own rhythm (2nd-order Butterworth 25 Hz high-pass
// + 4th-order Linkwitz-Riley 80 Hz low-pass, hard <= -12 dBFS excursion ceiling, 12 ms
// click-free AudioParam ramps), gated per session by the four-item somatic contraindication
// screen, and muted immediately when tactile output is switched off or the page is hidden.

import type { DiscreteMultichannelHost } from "./audio-graph";
import { isTactileOutputAllowed } from "./sensory-axes";
import {
  validateDiscreteMultichannelRoute,
  type DiscreteMultichannelRouteV1,
} from "./channel-route";
import type { Scene } from "./session-plans";
import type { VagalMode } from "./vagal-rhythm";

/** Lower cutoff of the tactile transducer passband in hertz (infrasonic excursion guard). */
export const TACTILE_MIN_HZ = 25;

/** Upper cutoff of the 4th-order Linkwitz-Riley low-pass filter in hertz. */
export const TACTILE_MAX_HZ = 80;

/**
 * Centre carrier in hertz for sub-25 Hz rhythms so raised-cosine AM sidebands
 * `52.5 ± rhythmHz` remain strictly inside `(27.5, 77.5) Hz ⊂ [25, 80] Hz`.
 */
export const TACTILE_SUBBASS_CARRIER_HZ = 52.5;

/** Hard tactile amplitude ceiling in dBFS (`-12 dBFS`). */
export const TACTILE_CEILING_DBFS = -12;

/** Linear peak gain corresponding to {@link TACTILE_CEILING_DBFS} (`10^(-12/20) ≈ 0.251189`). */
export const TACTILE_CEILING_GAIN = Math.pow(10, TACTILE_CEILING_DBFS / 20);

/** Odd lookup-table length for the hard `-12 dBFS` `WaveShaperNode` ceiling curve. */
export const TACTILE_CEILING_CURVE_SAMPLES = 8193;

/**
 * Build an odd-symmetric `WaveShaperNode` transfer curve that passes `[-c, +c]` linearly and
 * hard-clips every sample outside `[-c, +c]` to `±TACTILE_CEILING_GAIN` (`-12 dBFS`).
 *
 * Web Audio maps input `x ∈ [-1, 1]` linearly across `curve[0 .. N-1]` and clamps `|x| > 1` to
 * the endpoints, so `curve[i] = max(-c, min(c, x_i))` with `oversample = "none"` guarantees
 * `|y[n]| <= TACTILE_CEILING_GAIN` regardless of AM envelope products, FM glides or LR4
 * biquad step-response overshoot.
 *
 * @param samples Odd sample count (`>= 3`, defaults to `8193`) so `x = 0` maps to an exact `0` entry.
 * @returns `Float32Array` transfer curve bounded by `±TACTILE_CEILING_GAIN`.
 */
export function buildTactileCeilingCurve(
  samples: number = TACTILE_CEILING_CURVE_SAMPLES,
): Float32Array<ArrayBuffer> {
  const count = Math.max(3, Math.floor(samples) | 1);
  const ceiling = Math.fround(TACTILE_CEILING_GAIN);
  const curve = new Float32Array(new ArrayBuffer(count * Float32Array.BYTES_PER_ELEMENT));
  const half = (count - 1) / 2;
  for (let i = 0; i < count; i += 1) {
    const x = (i - half) / half;
    if (x <= -ceiling) curve[i] = -ceiling;
    else if (x >= ceiling) curve[i] = ceiling;
    else curve[i] = Math.fround(x);
  }
  return curve;
}

const TACTILE_CEILING_CURVE = buildTactileCeilingCurve();

/** Click-free AudioParam ramp duration in seconds (`12 ms`). */
export const TACTILE_RAMP_S = 0.012;

/** Butterworth second-order quality factor (`1 / sqrt(2)`), cascaded twice for LR4. */
const BUTTERWORTH_Q = Math.SQRT1_2;

/** Four-item per-session somatic contraindication screen (never persisted). */
export interface TactileScreenConfirmation {
  /** Listener confirms absence of cardiac pacemaker, ICD, neurostimulator or electronic implant. */
  readonly noPacemakerOrImplant: boolean;
  /** Listener confirms absence of acute venous thrombosis or thrombophlebitis. */
  readonly noAcuteThrombosis: boolean;
  /** Listener confirms they are not pregnant when using a body-worn transducer. */
  readonly notPregnant: boolean;
  /** Listener confirms intact skin without wounds, inflammation or rash at the contact site. */
  readonly intactContactSkin: boolean;
}

/** Initial unchecked somatic screening state for a fresh session. */
export const EMPTY_TACTILE_SCREEN: TactileScreenConfirmation = Object.freeze({
  noPacemakerOrImplant: false,
  noAcuteThrombosis: false,
  notPregnant: false,
  intactContactSkin: false,
});

/** Return `true` only when all four somatic contraindication checks are confirmed. */
export function isTactileScreenComplete(screen: TactileScreenConfirmation): boolean {
  return (
    screen.noPacemakerOrImplant &&
    screen.noAcuteThrombosis &&
    screen.notPregnant &&
    screen.intactContactSkin
  );
}

/** Selectable non-default audio output sink for tactile transducer routing. */
export interface TactileOutputSink {
  /** Browser-assigned `MediaDeviceInfo.deviceId` (never `""`, `"default"`, or `"communications"`). */
  readonly sinkId: string;
  /** Human-readable device label, or numbered fallback when permission hides labels. */
  readonly label: string;
}

/** Minimal `MediaDeviceInfo`-compatible entry returned by device enumeration or selection. */
export interface TactileMediaDeviceEntry {
  /** Browser media device kind (for example `"audiooutput"` or `"audioinput"`). */
  readonly kind?: string;
  /** Opaque device identifier passed to `AudioContext.setSinkId`. */
  readonly deviceId: string;
  /** Human-readable device name when permission has been granted. */
  readonly label: string;
}

/** Browser `MediaDevices` surface used to list or prompt for secondary audio outputs. */
export interface TactileMediaDevices {
  /** Enumerate known media input and output devices. */
  enumerateDevices?: () => Promise<ArrayLike<TactileMediaDeviceEntry>>;
  /** Optional W3C Audio Output Devices prompt for granting a specific speaker/transducer sink. */
  selectAudioOutput?: () => Promise<TactileMediaDeviceEntry>;
}

/** Web Audio context capable of routing its destination to an explicit `sinkId`. */
export interface SinkCapableAudioContext extends BaseAudioContext {
  /** Route this context's output exclusively to `sinkId` without affecting other contexts. */
  setSinkId(sinkId: string): Promise<void>;
  /** Resume a suspended context. */
  resume(): Promise<void>;
  /** Close the context and release hardware resources. */
  close(): Promise<void>;
}

/** Injectable browser environment seams for capability checks and unit tests. */
export interface TactileStemEnvironment {
  /** Custom factory creating a fresh secondary `SinkCapableAudioContext`. */
  createContext?: () => SinkCapableAudioContext;
  /** Explicit override indicating whether `AudioContext.prototype.setSinkId` exists. */
  supportsSetSinkId?: boolean;
  /** Custom `MediaDevices` implementation for sink enumeration. */
  mediaDevices?: TactileMediaDevices;
  /** Document observed for `visibilityState` and `dataset.tactileOutput`. */
  document?: Document;
  /** Window whose `AudioContext` constructor creates the secondary context. */
  window?: Window;
  /** Optional explicit override for hardware `AudioDestinationNode.maxChannelCount`. */
  maxChannelCount?: number;
}

function nativeAudioContextCtor(win?: Window): (new () => SinkCapableAudioContext) | undefined {
  const target = win ?? globalThis.window;
  const candidate = (target as { AudioContext?: unknown } | undefined)?.AudioContext;
  return typeof candidate === "function"
    ? (candidate as new () => SinkCapableAudioContext)
    : undefined;
}

function defaultMediaDevices(media?: TactileMediaDevices): TactileMediaDevices | undefined {
  return (
    media ??
    (globalThis.navigator?.mediaDevices as TactileMediaDevices | undefined)
  );
}

/**
 * Whether this browser supports secondary `AudioContext` routing via `setSinkId` and
 * output-device enumeration (`Chromium`-only where `AudioContext.prototype.setSinkId` exists).
 *
 * @param env Optional injectable browser environment.
 * @returns `true` when `setSinkId` and `enumerateDevices` are both available.
 */
export function canRouteTactileStem(env: TactileStemEnvironment = {}): boolean {
  const media = defaultMediaDevices(env.mediaDevices);
  if (typeof media?.enumerateDevices !== "function") return false;
  if (env.supportsSetSinkId !== undefined) return env.supportsSetSinkId;
  const Ctx = nativeAudioContextCtor(env.window);
  if (!Ctx) return false;
  return typeof (Ctx.prototype as { setSinkId?: unknown })?.setSinkId === "function";
}

/**
 * Whether `navigator.mediaDevices.selectAudioOutput` is available to authorise a sink directly.
 *
 * @param media Optional injectable `MediaDevices` object.
 * @returns `true` when `selectAudioOutput` is a function.
 */
export function canSelectAudioOutput(media?: TactileMediaDevices): boolean {
  return typeof defaultMediaDevices(media)?.selectAudioOutput === "function";
}

function isConcreteSecondarySinkId(deviceId: string): boolean {
  const trimmed = deviceId.trim();
  return trimmed !== "" && trimmed !== "default" && trimmed !== "communications";
}

/**
 * Enumerate concrete non-default `audiooutput` sinks suitable for a tactile transducer.
 *
 * The system `"default"` and `"communications"` aliases are excluded so the secondary
 * `AudioContext` is never routed implicitly into the primary headphone output.
 *
 * @param media Optional injectable `MediaDevices` object.
 * @returns Concrete selectable output sinks.
 */
export async function listTactileOutputSinks(
  media?: TactileMediaDevices,
): Promise<TactileOutputSink[]> {
  const target = defaultMediaDevices(media);
  if (typeof target?.enumerateDevices !== "function") return [];
  const raw = Array.from(await target.enumerateDevices());
  const seen = new Set<string>();
  const sinks: TactileOutputSink[] = [];
  for (const device of raw) {
    if (device.kind !== "audiooutput" || !isConcreteSecondarySinkId(device.deviceId)) continue;
    if (seen.has(device.deviceId)) continue;
    seen.add(device.deviceId);
    const label = device.label.trim() || `Secondary audio output ${sinks.length + 1}`;
    sinks.push({ sinkId: device.deviceId, label });
  }
  return sinks;
}

/**
 * Prompt the listener via `selectAudioOutput()` to grant access to one transducer sink.
 *
 * @param media Optional injectable `MediaDevices` object.
 * @returns Selected sink, or `null` when unsupported or referring to a default alias.
 */
export async function promptTactileOutputSink(
  media?: TactileMediaDevices,
): Promise<TactileOutputSink | null> {
  const target = defaultMediaDevices(media);
  if (typeof target?.selectAudioOutput !== "function") return null;
  const chosen = await target.selectAudioOutput();
  if (!isConcreteSecondarySinkId(chosen.deviceId)) return null;
  return {
    sinkId: chosen.deviceId,
    label: chosen.label.trim() || "Selected tactile output",
  };
}

/** Vagal preset rhythm descriptor driving the 25–80 Hz tactile stem. */
export interface TactileVagalRhythmInput {
  /** Discriminator selecting a vagal acoustic preset. */
  readonly kind: "vagal";
  /** Active vagal acoustic preset mode. */
  readonly mode: VagalMode;
}

/** Steady beat or pulse rhythm descriptor driving the 25–80 Hz tactile stem. */
export interface TactileSteadyRhythmInput {
  /** Discriminator selecting a steady beat or pulse frequency. */
  readonly kind: "steady";
  /** Session beat or pulse frequency in hertz, or `null` when the scene has no rhythm. */
  readonly rhythmHz: number | null;
}

/** Session rhythm descriptor from which the 25–80 Hz tactile stem is derived. */
export type TactileRhythmInput = TactileVagalRhythmInput | TactileSteadyRhythmInput;

/** Synthesised oscillator/envelope parameters inside `[25, 80] Hz`. */
export interface TactileStemSpec {
  /** Base tactile carrier frequency in `[25, 80] Hz`. */
  readonly carrierHz: number;
  /** Sinusoidal FM glide excursion in hertz (`0` when steady). */
  readonly glideHz: number;
  /** FM glide rate in hertz (`0` when steady). */
  readonly glideRateHz: number;
  /** Raised-cosine amplitude-modulation frequency in `(0, 25) Hz` (`0` for direct carrier). */
  readonly modulationHz: number;
  /** Optional slow burst-envelope frequency in hertz (`0.5 Hz` for 1 s on / 1 s off, else `0`). */
  readonly burstHz: number;
  /** Concise human-readable description of the active stem derivation. */
  readonly summary: string;
}

/**
 * Derive a `25–80 Hz` tactile stem specification from a `/plans` scene's own rhythm.
 *
 * Noise and unmodulated Solfeggio scenes carry no sub-80 Hz beat or pulse rhythm, returning
 * `{ kind: "steady", rhythmHz: null }` so the tactile stem stays silent during those scenes.
 *
 * @param scene Active plan scene, or `null` when no scene is playing.
 * @returns Rhythm input descriptor for {@link deriveTactileStemSpec}.
 */
export function tactileRhythmFromScene(scene: Scene | null): TactileRhythmInput {
  if (!scene) return { kind: "steady", rhythmHz: null };
  if (scene.body.type === "binaural") {
    return { kind: "steady", rhythmHz: scene.body.beatHz };
  }
  if (scene.body.type === "isochronic") {
    return { kind: "steady", rhythmHz: scene.body.pulseHz };
  }
  return { kind: "steady", rhythmHz: null };
}

/**
 * Map a session rhythm onto a `25–80 Hz` tactile stem specification.
 *
 * - Rhythms already inside `[25, 80] Hz` drive a direct fundamental tactile sine at `rhythmHz`.
 * - Vagal `"anti_stress"` (`25 ± 1.5 Hz` at `0.1 Hz`) centres its `± 1.5 Hz` glide at `26.5 Hz`
 *   so instantaneous frequency `25.0–28.0 Hz` remains strictly inside `[25, 80] Hz`.
 * - Sub-25 Hz rhythms (`(0, 25) Hz`) amplitude-modulate a `52.5 Hz` sub-bass carrier so both
 *   sidebands `52.5 ± rhythmHz` stay inside `(27.5, 77.5) Hz`.
 * - Rhythms above `80 Hz` fold down by powers of two into `[40, 80] Hz`.
 * - Non-positive or absent rhythms return `null` (silent stem).
 *
 * @param input Rhythm descriptor from the active session.
 * @returns Derived stem specification, or `null` when no rhythm is present.
 */
export function deriveTactileStemSpec(input: TactileRhythmInput): TactileStemSpec | null {
  if (input.kind === "vagal") {
    switch (input.mode) {
      case "anti_stress":
        return {
          carrierHz: 26.5,
          glideHz: 1.5,
          glideRateHz: 0.1,
          modulationHz: 0,
          burstHz: 0,
          summary: "26.5 ± 1.5 Hz direct glide (0.1 Hz sweep)",
        };
      case "anti_inflammatory":
        return {
          carrierHz: TACTILE_SUBBASS_CARRIER_HZ,
          glideHz: 0,
          glideRateHz: 0,
          modulationHz: 10,
          burstHz: 0.5,
          summary: "52.5 Hz sub-bass pulsed at 10 Hz (0.5 Hz envelope)",
        };
      case "low_frequency":
        return {
          carrierHz: TACTILE_SUBBASS_CARRIER_HZ,
          glideHz: 0,
          glideRateHz: 0,
          modulationHz: 1,
          burstHz: 0,
          summary: "52.5 Hz sub-bass modulated at 1 Hz",
        };
      case "ssp_inspired":
        return {
          carrierHz: TACTILE_SUBBASS_CARRIER_HZ,
          glideHz: 0,
          glideRateHz: 0,
          modulationHz: 0.1,
          burstHz: 0,
          summary: "52.5 Hz sub-bass modulated at 0.1 Hz",
        };
    }
  }

  const raw = input.rhythmHz;
  if (raw === null || !Number.isFinite(raw) || raw <= 0) return null;
  if (raw >= TACTILE_MIN_HZ && raw <= TACTILE_MAX_HZ) {
    const rounded = Math.round(raw * 100) / 100;
    return {
      carrierHz: raw,
      glideHz: 0,
      glideRateHz: 0,
      modulationHz: 0,
      burstHz: 0,
      summary: `${rounded} Hz direct tactile carrier`,
    };
  }
  if (raw > TACTILE_MAX_HZ) {
    let folded = raw;
    while (folded > TACTILE_MAX_HZ) folded /= 2;
    const rounded = Math.round(folded * 100) / 100;
    return {
      carrierHz: folded,
      glideHz: 0,
      glideRateHz: 0,
      modulationHz: 0,
      burstHz: 0,
      summary: `${rounded} Hz subharmonic tactile carrier`,
    };
  }
  const rounded = Math.round(raw * 100) / 100;
  return {
    carrierHz: TACTILE_SUBBASS_CARRIER_HZ,
    glideHz: 0,
    glideRateHz: 0,
    modulationHz: raw,
    burstHz: 0,
    summary: `52.5 Hz sub-bass modulated at ${rounded} Hz`,
  };
}

/** Reason a running tactile stem is currently muted to `0` linear gain. */
export type TactileMuteReason = "tactile_off" | "page_hidden" | "no_rhythm" | null;

/** Observable runtime snapshot emitted by {@link TactileStemController}. */
export interface TactileStemStatus {
  /** True while the secondary `AudioContext` is active and routed to `sinkId`. */
  readonly active: boolean;
  /** Bound output `sinkId`, or `null` when stopped. */
  readonly sinkId: string | null;
  /** Listener-chosen relative level in `[0, 1]` (scaled beneath `-12 dBFS`). */
  readonly level: number;
  /** Current linear gain target in `[0, TACTILE_CEILING_GAIN]`. */
  readonly targetGainLinear: number;
  /** Reason output is muted to `0`, or `null` when unmuted. */
  readonly muteReason: TactileMuteReason;
  /** Active stem derivation summary, or `null` when silent. */
  readonly summary: string | null;
  /** Active tactile transport mode (`"secondary-sink"` or `"discrete-multichannel"`). */
  readonly routingMode?: TactileRoutingMode;
}

/** Tactile output routing transport mode. */
export type TactileRoutingMode = "secondary-sink" | "discrete-multichannel";

/** Handle controlling a running secondary-context `25–80 Hz` tactile stem. */
export interface TactileStemController {
  /** Read the current status snapshot. */
  status(): TactileStemStatus;
  /** Update the listener's relative level in `[0, 1]` (`1.0` maps to `-12 dBFS`). */
  setLevel(level: number): void;
  /** Update the session rhythm driving the tactile stem without reopening the sink. */
  setRhythm(rhythm: TactileRhythmInput): void;
  /** Ramp output to `0` over `12 ms` and close the secondary `AudioContext`. */
  stop(): Promise<void>;
}

/** Parameters required to start a secondary-sink tactile stem. */
export interface StartTactileStemOptions {
  /** Concrete non-default output device `sinkId`. */
  readonly sinkId: string;
  /** Completed per-session somatic contraindication screen. */
  readonly screen: TactileScreenConfirmation;
  /** Initial rhythm descriptor from the active session. */
  readonly rhythm: TactileRhythmInput;
  /** Initial relative level in `[0, 1]` (defaults to `0.7`, capped at `-12 dBFS`). */
  readonly level?: number;
  /** Optional status listener invoked whenever gain, mute state or rhythm changes. */
  readonly onStatus?: (status: TactileStemStatus) => void;
  /** Optional abort signal cancelling pending sink selection or resume before oscillators start. */
  readonly signal?: AbortSignal;
  /** Optional injectable browser environment. */
  readonly env?: TactileStemEnvironment;
}

function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function rampAudioParam(param: AudioParam, target: number, context: BaseAudioContext): void {
  if (
    context.state === "running" &&
    typeof context.currentTime === "number" &&
    typeof param.setValueAtTime === "function" &&
    typeof param.linearRampToValueAtTime === "function"
  ) {
    const now = context.currentTime;
    if (typeof param.cancelAndHoldAtTime === "function") {
      param.cancelAndHoldAtTime(now);
      param.setValueAtTime(param.value, now);
    } else {
      param.cancelScheduledValues(now);
      param.setValueAtTime(param.value, now);
    }
    param.linearRampToValueAtTime(target, now + TACTILE_RAMP_S);
    return;
  }
  param.value = target;
}

async function safeCloseContext(context: Pick<SinkCapableAudioContext, "close">): Promise<void> {
  try {
    await context.close();
  } catch {
    // Ignore secondary-context teardown errors during cleanup.
  }
}

/**
 * Start the secondary `AudioContext`, bind it via `setSinkId` to `options.sinkId`, and build
 * the `25–80 Hz` tactile stem graph (`25 Hz` Butterworth HPF -> cascaded LR4 `80 Hz` LPF ->
 * `12 ms` ramped output gain -> `±TACTILE_CEILING_GAIN` `WaveShaperNode` hard ceiling).
 *
 * Fails closed before starting any oscillator if:
 * - any of the four somatic screening items is unconfirmed,
 * - `sinkId` is empty or refers to `"default"` / `"communications"`,
 * - `setSinkId` is unsupported or rejects (closing the context immediately).
 *
 * @param options Sink, screening confirmation, initial rhythm, level and environment seams.
 * @returns Running {@link TactileStemController}.
 */
export async function startTactileStem(
  options: StartTactileStemOptions,
): Promise<TactileStemController> {
  if (!isTactileScreenComplete(options.screen)) {
    throw new Error("Confirm all four somatic screening items before starting tactile output.");
  }
  if (!isConcreteSecondarySinkId(options.sinkId)) {
    throw new Error("Choose a dedicated secondary audio output device for the tactile stem.");
  }
  const makeAbortError = (): Error => {
    const err = new Error("Tactile stem startup cancelled.");
    err.name = "AbortError";
    return err;
  };
  if (options.signal?.aborted) {
    throw makeAbortError();
  }
  const env = options.env ?? {};
  const doc = env.document ?? globalThis.document;
  const win = env.window ?? globalThis.window;
  const createContext =
    env.createContext ??
    (() => {
      const Ctx = nativeAudioContextCtor(win);
      if (!Ctx || typeof (Ctx.prototype as { setSinkId?: unknown }).setSinkId !== "function") {
        throw new Error("This browser does not support secondary audio-device routing.");
      }
      return new Ctx();
    });

  const context = createContext();
  if (typeof context.setSinkId !== "function") {
    await safeCloseContext(context);
    throw new Error("This browser does not support secondary audio-device routing.");
  }

  const onAbort = () => {
    void safeCloseContext(context);
  };
  options.signal?.addEventListener("abort", onAbort, { once: true });

  try {
    if (options.signal?.aborted) {
      throw makeAbortError();
    }
    await context.setSinkId(options.sinkId);
    if (options.signal?.aborted) {
      throw makeAbortError();
    }
    if (context.state === "suspended") await context.resume();
    if (options.signal?.aborted) {
      throw makeAbortError();
    }
  } catch (cause) {
    options.signal?.removeEventListener("abort", onAbort);
    await safeCloseContext(context);
    if (options.signal?.aborted || (cause instanceof Error && cause.name === "AbortError")) {
      throw makeAbortError();
    }
    throw new Error(
      cause instanceof Error && cause.message
        ? `Could not route tactile output to the selected device: ${cause.message}`
        : "Could not route tactile output to the selected device.",
    );
  } finally {
    options.signal?.removeEventListener("abort", onAbort);
  }

  const carrierOsc = context.createOscillator();
  carrierOsc.type = "sine";
  const glideOsc = context.createOscillator();
  glideOsc.type = "sine";
  const glideGain = context.createGain();
  glideOsc.connect(glideGain);
  glideGain.connect(carrierOsc.frequency);

  const modGain = context.createGain();
  const modOsc = context.createOscillator();
  modOsc.type = "sine";
  const modDepth = context.createGain();
  modOsc.connect(modDepth);
  modDepth.connect(modGain.gain);

  const burstGain = context.createGain();
  const burstOsc = context.createOscillator();
  burstOsc.type = "sine";
  const burstDepth = context.createGain();
  burstOsc.connect(burstDepth);
  burstDepth.connect(burstGain.gain);

  const highpass = context.createBiquadFilter();
  highpass.type = "highpass";
  highpass.frequency.value = TACTILE_MIN_HZ;
  highpass.Q.value = BUTTERWORTH_Q;

  const lowpassA = context.createBiquadFilter();
  lowpassA.type = "lowpass";
  lowpassA.frequency.value = TACTILE_MAX_HZ;
  lowpassA.Q.value = BUTTERWORTH_Q;

  const lowpassB = context.createBiquadFilter();
  lowpassB.type = "lowpass";
  lowpassB.frequency.value = TACTILE_MAX_HZ;
  lowpassB.Q.value = BUTTERWORTH_Q;

  const outputGain = context.createGain();
  outputGain.gain.value = 0;

  const ceilingLimiter = context.createWaveShaper();
  ceilingLimiter.curve = TACTILE_CEILING_CURVE;
  ceilingLimiter.oversample = "none";

  carrierOsc.connect(modGain);
  modGain.connect(burstGain);
  burstGain.connect(highpass);
  highpass.connect(lowpassA);
  lowpassA.connect(lowpassB);
  lowpassB.connect(outputGain);
  outputGain.connect(ceilingLimiter);
  ceilingLimiter.connect(context.destination);

  let currentLevel = clampUnit(options.level ?? 0.7);
  let currentSpec = deriveTactileStemSpec(options.rhythm);
  let stopped = false;

  const applySpec = (spec: TactileStemSpec | null) => {
    if (!spec) return;
    rampAudioParam(carrierOsc.frequency, spec.carrierHz, context);
    glideOsc.frequency.value = spec.glideRateHz > 0 ? spec.glideRateHz : 0.1;
    rampAudioParam(glideGain.gain, spec.glideHz, context);
    if (spec.modulationHz > 0) {
      modOsc.frequency.value = spec.modulationHz;
      rampAudioParam(modGain.gain, 0.5, context);
      rampAudioParam(modDepth.gain, 0.5, context);
    } else {
      rampAudioParam(modGain.gain, 1, context);
      rampAudioParam(modDepth.gain, 0, context);
    }
    if (spec.burstHz > 0) {
      burstOsc.frequency.value = spec.burstHz;
      rampAudioParam(burstGain.gain, 0.5, context);
      rampAudioParam(burstDepth.gain, 0.5, context);
    } else {
      rampAudioParam(burstGain.gain, 1, context);
      rampAudioParam(burstDepth.gain, 0, context);
    }
  };

  const currentMuteReason = (): TactileMuteReason => {
    // Reduced motion governs visual motion only; tactile output has its own axis.
    if (doc?.documentElement && !isTactileOutputAllowed(doc)) {
      return "tactile_off";
    }
    if (doc && doc.visibilityState !== "visible") return "page_hidden";
    if (!currentSpec) return "no_rhythm";
    return null;
  };

  let snapshot: TactileStemStatus = {
    active: true,
    sinkId: options.sinkId,
    level: currentLevel,
    targetGainLinear: 0,
    muteReason: currentMuteReason(),
    summary: currentSpec?.summary ?? null,
  };

  const syncOutputGain = () => {
    if (stopped) return;
    const muteReason = currentMuteReason();
    const targetGainLinear =
      muteReason === null ? currentLevel * TACTILE_CEILING_GAIN : 0;
    rampAudioParam(outputGain.gain, targetGainLinear, context);
    snapshot = {
      active: true,
      sinkId: options.sinkId,
      level: currentLevel,
      targetGainLinear,
      muteReason,
      summary: currentSpec?.summary ?? null,
    };
    options.onStatus?.(snapshot);
  };

  applySpec(currentSpec);
  carrierOsc.start();
  glideOsc.start();
  modOsc.start();
  burstOsc.start();
  syncOutputGain();

  const onEnvironmentChange = () => syncOutputGain();
  doc?.addEventListener("visibilitychange", onEnvironmentChange);
  const observer = doc?.documentElement ? new MutationObserver(onEnvironmentChange) : null;
  observer?.observe(doc!.documentElement, {
    attributes: true,
    attributeFilter: ["data-tactile-output"],
  });

  let stopPromise: Promise<void> | null = null;

  return {
    status: () => snapshot,
    setLevel: (nextLevel: number) => {
      currentLevel = clampUnit(nextLevel);
      syncOutputGain();
    },
    setRhythm: (nextRhythm: TactileRhythmInput) => {
      currentSpec = deriveTactileStemSpec(nextRhythm);
      applySpec(currentSpec);
      syncOutputGain();
    },
    stop: () => {
      if (stopPromise) return stopPromise;
      stopped = true;
      doc?.removeEventListener("visibilitychange", onEnvironmentChange);
      observer?.disconnect();
      rampAudioParam(outputGain.gain, 0, context);
      snapshot = {
        active: false,
        sinkId: null,
        level: currentLevel,
        targetGainLinear: 0,
        muteReason: null,
        summary: null,
      };
      options.onStatus?.(snapshot);
      const settleMs = context.state === "running" ? Math.ceil(TACTILE_RAMP_S * 1000) : 0;
      stopPromise = new Promise<void>((resolve) => {
        setTimeout(() => {
          carrierOsc.stop();
          glideOsc.stop();
          modOsc.stop();
          burstOsc.stop();
          void safeCloseContext(context).finally(resolve);
        }, settleMs);
      });
      return stopPromise;
    },
  };
}


/**
 * Probe the hardware destination maximum channel count without leaving an open `AudioContext`.
 * Returns `2` when Web Audio is unavailable.
 *
 * @param env Optional injectable browser environment.
 * @returns Integer hardware `maxChannelCount` (`>= 1`).
 */
export function probeHardwareMaxChannelCount(env: TactileStemEnvironment = {}): number {
  if (
    typeof env.maxChannelCount === "number" &&
    Number.isFinite(env.maxChannelCount) &&
    env.maxChannelCount >= 1
  ) {
    return Math.floor(env.maxChannelCount);
  }
  const Ctx = nativeAudioContextCtor(env.window);
  if (!Ctx) return 2;
  let probe: SinkCapableAudioContext | null = null;
  try {
    probe = new Ctx();
    const count = probe.destination?.maxChannelCount;
    return typeof count === "number" && Number.isFinite(count) && count >= 1
      ? Math.floor(count)
      : 2;
  } catch {
    return 2;
  } finally {
    if (probe && typeof probe.close === "function") {
      void safeCloseContext(probe);
    }
  }
}

/**
 * Whether this device exposes `>= 4` discrete Web Audio output channels for clock-locked
 * headphone + tactile multichannel routing.
 *
 * @param env Optional injectable browser environment.
 * @returns `true` when `probeHardwareMaxChannelCount(env) >= 4`.
 */
export function canRouteDiscreteMultichannel(env: TactileStemEnvironment = {}): boolean {
  return probeHardwareMaxChannelCount(env) >= 4;
}

/**
 * Derive a `25–80 Hz` tactile rhythm descriptor from an audited Studio generator request body.
 * Recognises beat, pulse, and modulation frequency keys; returns silent `{ rhythmHz: null }`
 * for unmodulated noise or pure-carrier renders.
 *
 * @param body Frozen Studio generator request parameters.
 * @returns Rhythm input descriptor for {@link deriveTactileStemSpec}.
 */
export function tactileRhythmFromStudioRequest(
  body: Readonly<Record<string, unknown>>,
): TactileRhythmInput {
  const rhythmKeys = [
    "beat_frequency",
    "beat_hz",
    "pulse_frequency",
    "pulse_hz",
    "modulation_frequency",
    "modulation_hz",
    "rhythm_hz",
  ] as const;
  for (const key of rhythmKeys) {
    const raw = body[key];
    if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
      return { kind: "steady", rhythmHz: raw };
    }
  }
  return { kind: "steady", rhythmHz: null };
}

/** Parameters required to attach a clock-locked `25–80 Hz` tactile stem to a discrete multichannel merger. */
export interface AttachDiscreteTactileOptions {
  /** Shared `BaseAudioContext` (live `AudioContext` or `OfflineAudioContext`) owning the hardware clock. */
  readonly context: BaseAudioContext;
  /** Explicit discrete `ChannelMergerNode` feeding `context.destination`. */
  readonly merger: ChannelMergerNode;
  /** Validated discrete multichannel route declaring non-overlapping headphone and tactile channels. */
  readonly route: DiscreteMultichannelRouteV1;
  /** Completed per-session four-item somatic contraindication screen. */
  readonly screen: TactileScreenConfirmation;
  /** Initial rhythm descriptor from the active session. */
  readonly rhythm: TactileRhythmInput;
  /** Initial relative level in `[0, 1]` (defaults to `0.7`, capped at `-12 dBFS`). */
  readonly level?: number;
  /** Optional status listener invoked whenever gain, mute state or rhythm changes. */
  readonly onStatus?: (status: TactileStemStatus) => void;
  /** Optional live discrete multichannel host so merger rebuilds (e.g. seek) keep tactile output wired. */
  readonly host?: DiscreteMultichannelHost;
  /** Optional injectable browser environment (e.g. custom `document`). */
  readonly env?: TactileStemEnvironment;
}

/**
 * Attach the `25–80 Hz` somatic tactile stem (`25 Hz` Butterworth HPF -> cascaded LR4 `80 Hz`
 * LPF -> `12 ms` ramped gain -> hard `-12 dBFS` `WaveShaperNode` ceiling) strictly onto
 * `options.route.tactileChannels` of `options.merger`, locked to the exact same hardware sample
 * clock as the dichotic headphone channels with zero cross-channel bleed.
 *
 * Enforces the identical four-item somatic contraindication screen, independent
 * `data-tactile-output` accessibility axis, and `visibilityState` mute rule. Stopping tears down
 * only the tactile oscillator/filter nodes without closing the shared `BaseAudioContext`.
 *
 * @param options Shared context, discrete merger, validated route, screening confirmation and rhythm.
 * @returns Running {@link TactileStemController}.
 */
export function attachDiscreteMultichannelTactileStem(
  options: AttachDiscreteTactileOptions,
): TactileStemController {
  if (!isTactileScreenComplete(options.screen)) {
    throw new Error("Confirm all four somatic screening items before starting tactile output.");
  }
  const { context, merger, route } = options;
  validateDiscreteMultichannelRoute(route, context.destination.maxChannelCount);

  const doc = options.env?.document ?? globalThis.document;
  const [tactileLeft, tactileRight] = route.tactileChannels;
  const channelLabel = `channels:${tactileLeft + 1}-${tactileRight + 1}`;

  const carrierOsc = context.createOscillator();
  carrierOsc.type = "sine";
  const glideOsc = context.createOscillator();
  glideOsc.type = "sine";
  const glideGain = context.createGain();
  glideOsc.connect(glideGain);
  glideGain.connect(carrierOsc.frequency);

  const modGain = context.createGain();
  const modOsc = context.createOscillator();
  modOsc.type = "sine";
  const modDepth = context.createGain();
  modOsc.connect(modDepth);
  modDepth.connect(modGain.gain);

  const burstGain = context.createGain();
  const burstOsc = context.createOscillator();
  burstOsc.type = "sine";
  const burstDepth = context.createGain();
  burstOsc.connect(burstDepth);
  burstDepth.connect(burstGain.gain);

  const highpass = context.createBiquadFilter();
  highpass.type = "highpass";
  highpass.frequency.value = TACTILE_MIN_HZ;
  highpass.Q.value = BUTTERWORTH_Q;

  const lowpassA = context.createBiquadFilter();
  lowpassA.type = "lowpass";
  lowpassA.frequency.value = TACTILE_MAX_HZ;
  lowpassA.Q.value = BUTTERWORTH_Q;

  const lowpassB = context.createBiquadFilter();
  lowpassB.type = "lowpass";
  lowpassB.frequency.value = TACTILE_MAX_HZ;
  lowpassB.Q.value = BUTTERWORTH_Q;

  const outputGain = context.createGain();
  outputGain.gain.value = 0;

  const ceilingLimiter = context.createWaveShaper();
  ceilingLimiter.curve = TACTILE_CEILING_CURVE;
  ceilingLimiter.oversample = "none";

  carrierOsc.connect(modGain);
  modGain.connect(burstGain);
  burstGain.connect(highpass);
  highpass.connect(lowpassA);
  lowpassA.connect(lowpassB);
  lowpassB.connect(outputGain);
  outputGain.connect(ceilingLimiter);
  let activeMerger: ChannelMergerNode = merger;
  ceilingLimiter.connect(activeMerger, 0, tactileLeft);
  ceilingLimiter.connect(activeMerger, 0, tactileRight);

  let currentLevel = clampUnit(options.level ?? 0.7);
  let currentSpec = deriveTactileStemSpec(options.rhythm);
  let stopped = false;

  const applySpec = (spec: TactileStemSpec | null) => {
    if (!spec) return;
    rampAudioParam(carrierOsc.frequency, spec.carrierHz, context);
    glideOsc.frequency.value = spec.glideRateHz > 0 ? spec.glideRateHz : 0.1;
    rampAudioParam(glideGain.gain, spec.glideHz, context);
    if (spec.modulationHz > 0) {
      modOsc.frequency.value = spec.modulationHz;
      rampAudioParam(modGain.gain, 0.5, context);
      rampAudioParam(modDepth.gain, 0.5, context);
    } else {
      rampAudioParam(modGain.gain, 1, context);
      rampAudioParam(modDepth.gain, 0, context);
    }
    if (spec.burstHz > 0) {
      burstOsc.frequency.value = spec.burstHz;
      rampAudioParam(burstGain.gain, 0.5, context);
      rampAudioParam(burstDepth.gain, 0.5, context);
    } else {
      rampAudioParam(burstGain.gain, 1, context);
      rampAudioParam(burstDepth.gain, 0, context);
    }
  };

  const currentMuteReason = (): TactileMuteReason => {
    if (doc?.documentElement && !isTactileOutputAllowed(doc)) {
      return "tactile_off";
    }
    if (doc && doc.visibilityState !== "visible") return "page_hidden";
    if (!currentSpec) return "no_rhythm";
    return null;
  };

  let snapshot: TactileStemStatus = {
    active: true,
    sinkId: channelLabel,
    level: currentLevel,
    targetGainLinear: 0,
    muteReason: currentMuteReason(),
    summary: currentSpec?.summary ?? null,
    routingMode: "discrete-multichannel",
  };

  const syncOutputGain = () => {
    if (stopped) return;
    const muteReason = currentMuteReason();
    const targetGainLinear =
      muteReason === null ? currentLevel * TACTILE_CEILING_GAIN : 0;
    rampAudioParam(outputGain.gain, targetGainLinear, context);
    snapshot = {
      active: true,
      sinkId: channelLabel,
      level: currentLevel,
      targetGainLinear,
      muteReason,
      summary: currentSpec?.summary ?? null,
      routingMode: "discrete-multichannel",
    };
    options.onStatus?.(snapshot);
  };

  applySpec(currentSpec);
  carrierOsc.start();
  glideOsc.start();
  modOsc.start();
  burstOsc.start();
  syncOutputGain();

  const onEnvironmentChange = () => syncOutputGain();
  doc?.addEventListener("visibilitychange", onEnvironmentChange);
  const observer = doc?.documentElement ? new MutationObserver(onEnvironmentChange) : null;
  observer?.observe(doc!.documentElement, {
    attributes: true,
    attributeFilter: ["data-tactile-output"],
  });
  const unsubscribeReattach = options.host?.onDiscreteOutputReattached?.((nextOutput) => {
    if (stopped || nextOutput.merger === activeMerger) return;
    try {
      ceilingLimiter.disconnect(activeMerger);
    } catch {
      // Ignore already-disconnected merger.
    }
    activeMerger = nextOutput.merger;
    ceilingLimiter.connect(activeMerger, 0, nextOutput.route.tactileChannels[0]);
    ceilingLimiter.connect(activeMerger, 0, nextOutput.route.tactileChannels[1]);
  });

  let stopPromise: Promise<void> | null = null;

  return {
    status: () => snapshot,
    setLevel: (nextLevel: number) => {
      currentLevel = clampUnit(nextLevel);
      syncOutputGain();
    },
    setRhythm: (nextRhythm: TactileRhythmInput) => {
      currentSpec = deriveTactileStemSpec(nextRhythm);
      applySpec(currentSpec);
      syncOutputGain();
    },
    stop: () => {
      if (stopPromise) return stopPromise;
      stopped = true;
      unsubscribeReattach?.();
      doc?.removeEventListener("visibilitychange", onEnvironmentChange);
      observer?.disconnect();
      rampAudioParam(outputGain.gain, 0, context);
      snapshot = {
        active: false,
        sinkId: null,
        level: currentLevel,
        targetGainLinear: 0,
        muteReason: null,
        summary: null,
        routingMode: "discrete-multichannel",
      };
      options.onStatus?.(snapshot);
      const settleMs = context.state === "running" ? Math.ceil(TACTILE_RAMP_S * 1000) : 0;
      stopPromise = new Promise<void>((resolve) => {
        setTimeout(() => {
          try {
            carrierOsc.stop();
            glideOsc.stop();
            modOsc.stop();
            burstOsc.stop();
          } catch {
            // Ignore oscillators already stopped on teardown.
          }
          try {
            ceilingLimiter.disconnect();
          } catch {
            // Ignore already-disconnected limiter.
          }
          resolve();
        }, settleMs);
      });
      return stopPromise;
    },
  };
}
