// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Closed-loop WebSocket protocol + a simulated biometric source.
//
// The /ws/closedloop endpoint authenticates from the httpOnly access cookie sent
// with the upgrade request (a WebSocket cannot send an Authorization header, and
// a token in the URL can leak through logs) and exchanges JSON actions:
// start / stop / status / ingest. An ingest carries HRV (hr_rr_ms) and an EEG
// frame; the server runs its adaptation rules and replies with adaptation
// events and, when the target entrainment frequency changes, a typed
// frequency_update. Real biometric hardware needs a BLE bridge, so this module
// also provides a deterministic simulated source for development.
import { API_BASE } from "./config";
import type { FrameProjectionSummary } from "./sensor-bus";

/** A frequency_update pushed when the adapted entrainment target changes. */
export interface FrequencyUpdate {
  type: "frequency_update";
  target_hz: number;
  timestamp?: number | null;
  evs_score?: number | null;
}

/** A raw adaptation event (always sent alongside any frequency change). */
export interface AdaptationMessage {
  /** Discriminator tag for adaptation events. */
  type: "adaptation";
  /** Adaptation rule outcome payload. */
  event: {
    /** Rule action string emitted by the coordinator. */
    action: string;
    /** Unix timestamp when the event was recorded. */
    timestamp?: number;
    /** Latest entrainment verification score, when present. */
    evs_score?: number | null;
    /** Normalized state estimates evaluated by the adaptation rules. */
    metrics?: Record<string, number | null> | number[];
  };
  /** Optional causal sensor-bus projection summary when driven by a SignalFrame. */
  projection?: FrameProjectionSummary | null;
}

/** Confirmation emitted when the closed-loop session starts. */
export interface StartedMessage {
  /** Discriminator tag for started confirmation. */
  type: "started";
}
/** Confirmation emitted when the closed-loop session stops. */
export interface StoppedMessage {
  /** Discriminator tag for stopped confirmation. */
  type: "stopped";
}
/** Confirmation emitted when an ingested packet or SignalFrame triggers no rule change. */
export interface IngestedMessage {
  /** Discriminator tag for ingested frames without rule firing. */
  type: "ingested";
  /** Null adaptation event marker. */
  event: null;
  /** Whether the ControlTrustGate admitted the SignalFrame. */
  admitted?: boolean;
  /** Trust-gate admission state string. */
  admission?: string;
  /** Trust-gate decision rationale. */
  reason?: string;
  /** Causal sensor projection summary for an admitted SignalFrame. */
  projection?: FrameProjectionSummary | null;
}
/** Confirmation emitted when a live sensor stream is hot-unplugged. */
export interface SensorUnpluggedMessage {
  /** Discriminator tag for sensor unplug confirmation. */
  type: "sensor_unplugged";
  /** Identifier of the unplugged sensor stream. */
  stream_id: string;
  /** Kuramoto observation indices zeroed during detachment. */
  detached_kuramoto_slots: number[];
}
/** Caller-safe error message returned on the closed-loop WebSocket. */
export interface ErrorMessage {
  /** Discriminator tag for error frames. */
  type: "error";
  /** Authored caller-safe refusal or fault sentence. */
  msg: string;
}

/** Union of JSON messages received from /ws/closedloop. */
export type ClosedLoopMessage =
  | FrequencyUpdate
  | AdaptationMessage
  | StartedMessage
  | StoppedMessage
  | IngestedMessage
  | SensorUnpluggedMessage
  | ErrorMessage
  | { type: string; [key: string]: unknown };

/** Build the WebSocket URL. The same-origin handshake carries the httpOnly access
 * cookie, so no token goes in the URL (which can leak via logs/referrers). */
export function closedLoopUrl(): string {
  const base =
    API_BASE || (typeof window !== "undefined" ? window.location.origin : "");
  const wsBase = base.replace(/^http/, "ws");
  return `${wsBase}/ws/closedloop`;
}

/**
 * Simulate one RR interval (ms) for a given coherence (0..1) and elapsed
 * seconds. High coherence yields a smooth ~0.1 Hz resonant oscillation around
 * 60 bpm (the breathing-paced HRV signature); low coherence adds erratic jitter
 * derived deterministically from the time index (no Math.random, so tests and
 * replays are stable).
 */
export function simulateRrInterval(coherence: number, t: number): number {
  const c = Math.max(0, Math.min(1, coherence));
  const resonant = Math.sin(2 * Math.PI * 0.1 * t) * 120 * c;
  // Deterministic per-step pseudo-random (fract(sin·k) hash) that genuinely
  // scatters step to step at low coherence and vanishes as coherence rises.
  const hash = Math.sin(t * 127.1 + 311.7) * 43758.5453;
  const jitter = (hash - Math.floor(hash) - 0.5) * 200 * (1 - c);
  return 1000 + resonant + jitter;
}

/**
 * A short synthetic EEG frame so the server's band-power path has a signal to
 * analyse. Deterministic: an alpha-dominant sinusoid plus a fixed ripple.
 */
export function simulateEegFrame(t: number, samples = 300): number[] {
  const frame: number[] = [];
  for (let i = 0; i < samples; i += 1) {
    const phase = (t * samples + i) / 32;
    frame.push(0.4 * Math.sin(2 * Math.PI * 0.04 * phase) + 0.1 * Math.sin(phase));
  }
  return frame;
}
