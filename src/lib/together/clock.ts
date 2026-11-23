// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Shared clock-offset estimation and synchronised room timeline maths

/** Room lifecycle status reported by the group-session backend. */
export type TogetherRoomStatus = "waiting" | "active" | "paused" | "ended";

/** Playback phase derived from the room status and the corrected server clock. */
export type SynchronisedPhase = "waiting" | "countdown" | "playing" | "paused" | "ended";

/** One NTP-style round-trip sample measured over the `/ws/group` socket. */
export interface ClockSample {
  /** Estimated `serverMs - clientMs` clock offset in milliseconds. */
  readonly offsetMs: number;
  /** Observed round-trip latency in milliseconds (non-negative). */
  readonly rttMs: number;
}

/** Rolling NTP clock filter that retains recent probes and selects the best-RTT median. */
export interface ClockFilterState {
  /** Recent valid samples, newest last, capped at {@link CLOCK_SAMPLE_WINDOW}. */
  readonly samples: readonly ClockSample[];
  /** Filtered `serverMs - clientMs` offset in milliseconds (`0` before the first sample). */
  readonly offsetMs: number;
  /** Lowest round-trip latency observed in the active window, or `null` before calibration. */
  readonly bestRttMs: number | null;
}

/** Room schedule inputs used to compute synchronised countdown and playback position. */
export interface RoomTimelineInput {
  /** Current room lifecycle state. */
  readonly status: TogetherRoomStatus;
  /** Server epoch milliseconds at which synchronised playback starts, or `null` before start. */
  readonly startsAtMs: number | null;
  /** Server epoch milliseconds at which the room paused, or `null` when not paused. */
  readonly pausedAtMs: number | null;
  /** Server epoch milliseconds at which the room ended, or `null` before ending. */
  readonly endedAtMs: number | null;
  /** Accumulated paused duration in milliseconds excluding any ongoing pause. */
  readonly pausedMs: number;
  /** Optional server-reported fallback position in milliseconds when timestamps are absent. */
  readonly fallbackPositionMs?: number | null;
}

/** Computed timeline snapshot for a given corrected server instant. */
export interface SynchronisedTimeline {
  /** Effective playback phase at `serverNowMs`. */
  readonly phase: SynchronisedPhase;
  /** Remaining milliseconds until synchronised playback begins (`0` once started or inactive). */
  readonly countdownMs: number;
  /** Playback position within the protocol audio in milliseconds (`>= 0`). */
  readonly positionMs: number;
}

/** Maximum number of recent `ping`/`pong` probes retained by the clock filter. */
export const CLOCK_SAMPLE_WINDOW = 7;

/** Default seek tolerance in milliseconds before correcting `<audio>` drift. */
export const DEFAULT_SYNC_TOLERANCE_MS = 250;

/** Initial uncalibrated clock filter state. */
export const INITIAL_CLOCK_FILTER: ClockFilterState = {
  samples: [],
  offsetMs: 0,
  bestRttMs: null,
};

/**
 * Compute a single NTP-style clock-offset sample from one `ping`/`pong` exchange.
 *
 * Returns `null` when any timestamp is non-finite or the response arrived before it was sent.
 *
 * @param clientSentMs Local epoch ms recorded when `ping` was sent (`t0`).
 * @param serverMs Server epoch ms reported in `pong`.
 * @param clientReceivedMs Local epoch ms recorded when `pong` arrived (`t1`).
 * @returns The measured offset and round-trip delay, or `null` for an invalid reading.
 */
export function measureClockSample(
  clientSentMs: number,
  serverMs: number,
  clientReceivedMs: number,
): ClockSample | null {
  if (
    !Number.isFinite(clientSentMs) ||
    !Number.isFinite(serverMs) ||
    !Number.isFinite(clientReceivedMs) ||
    clientReceivedMs < clientSentMs
  ) {
    return null;
  }
  const rttMs = clientReceivedMs - clientSentMs;
  const midpointMs = clientSentMs + rttMs / 2;
  return {
    offsetMs: Math.round(serverMs - midpointMs),
    rttMs,
  };
}

/**
 * Fold a new probe sample into the rolling clock filter.
 *
 * Keeps at most {@link CLOCK_SAMPLE_WINDOW} recent samples, discards the slowest half by
 * round-trip time to resist transient jitter spikes, and returns the median offset of the
 * lowest-latency subset.
 *
 * @param state Previous filter state.
 * @param sample New probe sample produced by {@link measureClockSample}.
 * @returns Updated filter state with the filtered offset and lowest RTT.
 */
export function recordClockSample(
  state: ClockFilterState,
  sample: ClockSample,
): ClockFilterState {
  const samples = [...state.samples, sample].slice(-CLOCK_SAMPLE_WINDOW);
  const byRtt = [...samples].sort((a, b) => a.rttMs - b.rttMs);
  const keepCount = Math.max(1, Math.ceil(byRtt.length / 2));
  const lowestOffsets = byRtt
    .slice(0, keepCount)
    .map((entry) => entry.offsetMs)
    .sort((a, b) => a - b);
  const mid = Math.floor(lowestOffsets.length / 2);
  const offsetMs =
    lowestOffsets.length % 2 === 1
      ? lowestOffsets[mid]
      : Math.round((lowestOffsets[mid - 1] + lowestOffsets[mid]) / 2);
  return {
    samples,
    offsetMs,
    bestRttMs: byRtt[0].rttMs,
  };
}

/**
 * Convert a local epoch timestamp into estimated server epoch milliseconds.
 *
 * @param localNowMs Local `Date.now()` reading in milliseconds.
 * @param offsetMs Filtered `serverMs - clientMs` offset in milliseconds.
 * @returns Estimated server epoch milliseconds.
 */
export function estimatedServerNowMs(localNowMs: number, offsetMs: number): number {
  return localNowMs + offsetMs;
}

/**
 * Parse an optional ISO-8601 timestamp or numeric epoch value into milliseconds.
 *
 * @param value ISO string, numeric epoch milliseconds, or null/undefined.
 * @returns Finite epoch milliseconds, or `null` when absent or unparseable.
 */
export function parseTimestampMs(value: string | number | null | undefined): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "string" && value.length > 0) {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/**
 * Compute the synchronised room phase, countdown and playback position at `serverNowMs`.
 *
 * Matches the server formula:
 * - countdown before start: `max(0, startsAtMs - serverNowMs)`
 * - paused: `max(0, pausedAtMs - startsAtMs - pausedMs)`
 * - ended: frozen at `pausedAtMs ?? endedAtMs`
 * - playing: `max(0, serverNowMs - startsAtMs - pausedMs)`
 *
 * @param input Room status, schedule timestamps and accumulated paused time.
 * @param serverNowMs Estimated current server epoch milliseconds.
 * @returns The phase, remaining countdown and target playback position in milliseconds.
 */
export function computeSynchronisedTimeline(
  input: RoomTimelineInput,
  serverNowMs: number,
): SynchronisedTimeline {
  const pausedMs = Math.max(0, input.pausedMs);
  const fallbackMs = Math.max(0, input.fallbackPositionMs ?? 0);

  if (input.status === "waiting") {
    return { phase: "waiting", countdownMs: 0, positionMs: 0 };
  }

  if (input.startsAtMs === null) {
    if (input.status === "ended") {
      return { phase: "ended", countdownMs: 0, positionMs: fallbackMs };
    }
    return {
      phase: input.status === "paused" ? "paused" : "playing",
      countdownMs: 0,
      positionMs: fallbackMs,
    };
  }

  if (input.status === "ended") {
    const stopMs = input.pausedAtMs ?? input.endedAtMs;
    const positionMs =
      stopMs !== null ? Math.max(0, Math.floor(stopMs - input.startsAtMs - pausedMs)) : fallbackMs;
    return { phase: "ended", countdownMs: 0, positionMs };
  }

  if (input.status === "paused") {
    const positionMs =
      input.pausedAtMs !== null
        ? Math.max(0, Math.floor(input.pausedAtMs - input.startsAtMs - pausedMs))
        : fallbackMs;
    return { phase: "paused", countdownMs: 0, positionMs };
  }

  if (serverNowMs < input.startsAtMs) {
    return {
      phase: "countdown",
      countdownMs: Math.max(0, Math.ceil(input.startsAtMs - serverNowMs)),
      positionMs: 0,
    };
  }

  return {
    phase: "playing",
    countdownMs: 0,
    positionMs: Math.max(0, Math.floor(serverNowMs - input.startsAtMs - pausedMs)),
  };
}

/**
 * Return whether an `<audio>` element's position has drifted beyond `toleranceMs`.
 *
 * @param actualSeconds Current `audio.currentTime` in seconds.
 * @param targetMs Target synchronised position in milliseconds.
 * @param toleranceMs Allowed drift in milliseconds before seeking.
 * @returns `true` when `|actualSeconds * 1000 - targetMs| > toleranceMs`.
 */
export function needsPlaybackSeek(
  actualSeconds: number,
  targetMs: number,
  toleranceMs = DEFAULT_SYNC_TOLERANCE_MS,
): boolean {
  return Math.abs(actualSeconds * 1000 - targetMs) > toleranceMs;
}

/**
 * Format a duration in milliseconds as `M:SS` (never negative).
 *
 * @param ms Duration in milliseconds.
 * @returns Formatted minute-second string.
 */
export function formatTogetherClock(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}
