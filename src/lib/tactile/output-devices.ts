// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tactile output devices and the browser capabilities the stem needs
//
// Where a tactile stem can play and whether this browser can play it: the injectable
// browser environment, discovery and selection of a concrete non-default output device
// for the secondary-sink route, the hardware channel-count probe behind the discrete
// multichannel route, and the checks that say whether either route is available.

import type { TactileTransducerProfile } from "./transducer-profiles";
import type { TactileDoseLimiter, TactileDoseLimiterEnvironment } from "./vibration-dose";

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
export interface TactileStemEnvironment extends TactileDoseLimiterEnvironment {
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
  /** Custom factory for the vibration-dose limiter (defaults to {@link createTactileDoseLimiter}). */
  createDoseLimiter?: (
    context: BaseAudioContext,
    profile: TactileTransducerProfile,
  ) => Promise<TactileDoseLimiter>;
}

/**
 * Return the `AudioContext` constructor of `win` (or the global window), if it has one.
 *
 * @param win Window to read; the global window when omitted.
 * @returns The constructor, or `undefined` when Web Audio is unavailable.
 */
export function nativeAudioContextCtor(win?: Window): (new () => SinkCapableAudioContext) | undefined {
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

/**
 * Whether `deviceId` names one concrete output device rather than the default or
 * communications alias, which would follow the system output instead of the transducer.
 *
 * @param deviceId A `MediaDeviceInfo.deviceId` or a requested sink id.
 * @returns `true` for a non-empty id other than `"default"` and `"communications"`.
 */
export function isConcreteSecondarySinkId(deviceId: string): boolean {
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

/**
 * Close an audio context during cleanup, ignoring a teardown error.
 *
 * @param context The context to close.
 */
export async function safeCloseContext(context: Pick<SinkCapableAudioContext, "close">): Promise<void> {
  try {
    await context.close();
  } catch {
    // Ignore secondary-context teardown errors during cleanup.
  }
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
