// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Browser audio output sink discovery and explicit AudioContext sink binding

/** Minimal `AudioContext` surface needed to bind and verify an explicit output sink. */
export interface SinkBindableContextLike {
  /** Currently bound sink ID when `AudioContext.sinkId` is exposed by the browser. */
  readonly sinkId?: string | {
    /** Browser sink kind when represented without a device ID. */
    type: "none";
  };
  /** Bind this context to an explicit output sink (`AudioContext.setSinkId`). */
  setSinkId?(sinkId: string | { type: "none" }): Promise<void>;
}

/** Enumerated browser audio output sink metadata. */
export interface AudioOutputSinkInfo {
  /** Browser-reported `MediaDeviceInfo.deviceId`. */
  deviceId: string;
  /** Human-readable sink label (may be empty prior to permission grant). */
  label: string;
  /** True iff `deviceId` identifies a concrete sink rather than an OS-movable default alias. */
  concrete: boolean;
}

/** Result of binding an `AudioContext` to an explicit resolved output sink via `setSinkId`. */
export interface SinkBindingOutcome {
  /** True iff `context.setSinkId` bound and verified the exact concrete `sinkId`. */
  bound: boolean;
  /** Verified concrete sink ID when bound, otherwise `null`. */
  sinkId: string | null;
  /** Caller-safe diagnostic message when binding failed or is unsupported. */
  reason: string | null;
}

/** Return true iff `sinkId` identifies a concrete, non-default browser output sink. */
export function isConcreteAudioSinkId(sinkId: unknown): sinkId is string {
  if (typeof sinkId !== "string") return false;
  const trimmed = sinkId.trim();
  if (!trimmed || trimmed.length > 128) return false;
  const lower = trimmed.toLowerCase();
  return lower !== "default" && lower !== "communications";
}

/** Return true when `AudioContext.prototype.setSinkId` is exposed by this browser. */
export function supportsExplicitAudioSinkBinding(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as unknown as {
    AudioContext?: { prototype?: { setSinkId?: unknown } };
    webkitAudioContext?: { prototype?: { setSinkId?: unknown } };
  };
  const Ctor = w.AudioContext ?? w.webkitAudioContext;
  return typeof Ctor?.prototype?.setSinkId === "function";
}

/** Enumerate browser `audiooutput` sinks, marking concrete pinned IDs separately from OS-default aliases. */
export async function listAudioOutputSinks(
  mediaDevices?: Pick<MediaDevices, "enumerateDevices"> | null,
): Promise<AudioOutputSinkInfo[]> {
  const md = mediaDevices ?? (typeof navigator !== "undefined" ? navigator.mediaDevices : undefined);
  if (!md || typeof md.enumerateDevices !== "function") {
    return [];
  }
  const devices = await md.enumerateDevices();
  const seen = new Set<string>();
  const sinks: AudioOutputSinkInfo[] = [];
  for (const device of devices) {
    if (device.kind !== "audiooutput") continue;
    const id = typeof device.deviceId === "string" ? device.deviceId.trim() : "";
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const concrete = isConcreteAudioSinkId(id);
    const label = typeof device.label === "string" && device.label.trim().length > 0
      ? device.label.trim()
      : concrete
        ? `Audio output (${id.slice(0, 8)})`
        : "System default output (unpinned)";
    sinks.push({ deviceId: id, label, concrete });
  }
  return sinks;
}

/** Bind an `AudioContext` to a concrete output sink via `setSinkId` and verify correspondence. */
export async function bindContextOutputSink(
  context: SinkBindableContextLike,
  sinkId: string | null | undefined,
): Promise<SinkBindingOutcome> {
  if (!isConcreteAudioSinkId(sinkId)) {
    return {
      bound: false,
      sinkId: null,
      reason: "An explicit non-default output sink must be selected to bind route correspondence",
    };
  }
  if (typeof context.setSinkId !== "function") {
    return {
      bound: false,
      sinkId: null,
      reason: "This browser does not expose AudioContext.setSinkId to bind a specific output device",
    };
  }
  const target = sinkId.trim();
  try {
    await context.setSinkId(target);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    return {
      bound: false,
      sinkId: null,
      reason: `Browser refused output sink binding: ${detail}`,
    };
  }
  const readbackError = verifyBoundSinkUnchanged(context, target);
  if (readbackError !== null) {
    return {
      bound: false,
      sinkId: null,
      reason: readbackError,
    };
  }
  return { bound: true, sinkId: target, reason: null };
}

/** Verify that an AudioContext still reports the exact concrete `boundSinkId`. */
export function verifyBoundSinkUnchanged(
  context: Pick<SinkBindableContextLike, "sinkId">,
  boundSinkId: string,
): string | null {
  if (typeof context.sinkId !== "string" || !isConcreteAudioSinkId(context.sinkId)) {
    return "AudioContext output sink readback is missing, non-concrete, or unpinned";
  }
  if (context.sinkId.trim() !== boundSinkId) {
    return "Audio output route changed during loopback capture; repeat the check on the active sink";
  }
  return null;
}
