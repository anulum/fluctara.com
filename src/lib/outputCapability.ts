// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Consumer output runtime observation
import type { ConsumerOutputObservation } from "./api";

/** Browser-storage key for the current, expiring consumer-output profile. */
export const CONSUMER_OUTPUT_PROFILE_KEY = "fluctara_consumer_output_profile_v1";

interface AudioContextObservation {
  sampleRate: number;
  destination: { maxChannelCount: number };
  outputLatency?: number;
  baseLatency?: number;
  close(): Promise<void>;
}

interface OutputDeviceObservation {
  kind: string;
  deviceId: string;
  label: string;
}

/** The names under which a runtime offers its devices and its audio engine; a server may have none. */
export interface ConsumerOutputPage {
  /** The browser's own description and its list of devices. */
  navigator?: Pick<Navigator, "mediaDevices" | "userAgent" | "platform">;
  /** The audio engine under its standard name. */
  AudioContext?: typeof AudioContext;
  /** The audio engine as Safari named it before version 14.1. */
  webkitAudioContext?: typeof AudioContext;
}

/** Injectable browser seams used to observe an output route without model-name assumptions. */
export interface ConsumerOutputEnvironment {
  /** Where the browser's own names are read; the running page when omitted. */
  page?: ConsumerOutputPage;
  enumerateDevices?: () => Promise<OutputDeviceObservation[]>;
  createAudioContext?: () => AudioContextObservation;
  digest?: (value: string) => Promise<string>;
  now?: () => number;
  randomId?: () => string;
  userAgent?: string;
  platform?: string;
  buildId?: string;
}

function family(value: string | undefined, candidates: string[]): string | null {
  if (!value) return null;
  const lower = value.toLowerCase();
  return candidates.find((candidate) => lower.includes(candidate)) ?? "other";
}

async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function identifier(value: string): string {
  const cleaned = value.replace(/[^A-Za-z0-9._:+/-]/g, "-").slice(0, 120);
  return cleaned && /^[A-Za-z0-9]/.test(cleaned) ? cleaned : "unknown";
}

/**
 * Observe current browser/runtime facts and return only privacy-minimised data.
 * Device ids and labels never leave this function; only their SHA-256 route
 * fingerprint does. Failure and denied-permission states remain explicit so the
 * server can choose a conservative profile instead of guessing compatibility.
 */
export async function observeConsumerOutput(
  environment: ConsumerOutputEnvironment = {},
): Promise<ConsumerOutputObservation> {
  const page: ConsumerOutputPage = environment.page ?? globalThis;
  const nativeMedia = page.navigator?.mediaDevices;
  const enumerate = environment.enumerateDevices ?? nativeMedia?.enumerateDevices?.bind(nativeMedia);
  const NativeAudioContext = page.AudioContext ?? page.webkitAudioContext;
  const createAudio =
    environment.createAudioContext ?? (NativeAudioContext ? () => new NativeAudioContext() : undefined);

  let permission: ConsumerOutputObservation["permission"] = enumerate ? "prompt_required" : "unavailable";
  let routeState: ConsumerOutputObservation["route_state"] = "unknown";
  let devices: OutputDeviceObservation[] = [];
  try {
    devices = enumerate ? (await enumerate()).filter((device) => device.kind === "audiooutput") : [];
    if (devices.length > 0) {
      routeState = "active";
      permission = devices.some((device) => device.label.trim()) ? "granted" : "prompt_required";
    }
  } catch (error) {
    permission = error instanceof DOMException && error.name === "NotAllowedError" ? "denied" : "unavailable";
  }

  let sampleRate: number | null = null;
  let channels: number | null = null;
  let latency: number | null = null;
  if (createAudio) {
    try {
      const context = createAudio();
      sampleRate = Number.isFinite(context.sampleRate) ? context.sampleRate : null;
      channels = Number.isInteger(context.destination.maxChannelCount)
        ? context.destination.maxChannelCount
        : null;
      const observedLatency = context.outputLatency ?? context.baseLatency;
      latency = observedLatency !== undefined && Number.isFinite(observedLatency) ? observedLatency : null;
      routeState = routeState === "unknown" ? "active" : routeState;
      await context.close();
    } catch {
      // The profile keeps unavailable facts explicit; no guessed hardware facts.
    }
  }

  const fingerprintInput = JSON.stringify({
    routes: devices.map((device) => device.deviceId).sort(),
    sampleRate,
    channels,
  });
  const digest = environment.digest ?? sha256;
  const routeFingerprint = await digest(fingerprintInput);
  const now = environment.now ?? Date.now;
  const randomId = environment.randomId ?? (() => crypto.randomUUID());
  const userAgent = environment.userAgent ?? page.navigator?.userAgent;
  const platform = environment.platform ?? page.navigator?.platform;
  const build = environment.buildId ?? process.env.NEXT_PUBLIC_BUILD_ID ?? "web.unknown";

  return {
    observation_id: identifier(`obs.${randomId()}`),
    route_fingerprint: routeFingerprint,
    build_id: identifier(build),
    observed_at_ms: now(),
    route_state: routeState,
    permission,
    route_kind: "browser",
    route_kind_authority: "platform_reported",
    sample_rate_hz: sampleRate,
    max_channel_count: channels,
    output_latency_s: latency,
    platform_family: family(platform, ["android", "iphone", "ipad", "windows", "mac", "linux"]),
    browser_family: family(userAgent, ["edg", "chrome", "firefox", "safari"]),
  };
}

/** Persist the server-validated profile used by later playback screens. */
export function persistConsumerOutputProfile(
  profile: import("./api").ConsumerOutputProfile,
  storage: Pick<Storage, "setItem"> = localStorage,
): void {
  storage.setItem(CONSUMER_OUTPUT_PROFILE_KEY, JSON.stringify(profile));
}

/**
 * Read a current server-validated profile, rejecting stale or malformed local
 * state. Absence returns null so playback can expose its conservative default.
 */
export function readConsumerOutputProfile(
  now = Date.now(),
  storage: Pick<Storage, "getItem" | "removeItem"> = localStorage,
): import("./api").ConsumerOutputProfile | null {
  const raw = storage.getItem(CONSUMER_OUTPUT_PROFILE_KEY);
  if (!raw) return null;
  try {
    const profile = JSON.parse(raw) as import("./api").ConsumerOutputProfile;
    if (
      profile.schema_version !== "fluctara.consumer-output-profile.v1" ||
      typeof profile.profile_id !== "string" ||
      !Number.isInteger(profile.revision) ||
      !["adapted", "conservative", "blocked"].includes(profile.adaptation_state) ||
      typeof profile.playback_allowed !== "boolean" ||
      !Number.isFinite(profile.retest_after_ms) ||
      profile.retest_after_ms <= now
    ) {
      storage.removeItem(CONSUMER_OUTPUT_PROFILE_KEY);
      return null;
    }
    return profile;
  } catch {
    storage.removeItem(CONSUMER_OUTPUT_PROFILE_KEY);
    return null;
  }
}
