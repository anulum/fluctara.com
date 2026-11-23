// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for shared clock offset and synchronised room timeline calculations
import { describe, expect, it } from "vitest";
import {
  CLOCK_SAMPLE_WINDOW,
  INITIAL_CLOCK_FILTER,
  computeSynchronisedTimeline,
  estimatedServerNowMs,
  formatTogetherClock,
  measureClockSample,
  needsPlaybackSeek,
  parseTimestampMs,
  recordClockSample,
} from "./clock";

describe("NTP clock filter", () => {
  it("computes symmetric midpoint offset and rejects invalid or backwards timestamps", () => {
    expect(measureClockSample(1000, 1250, 1040)).toEqual({ offsetMs: 230, rttMs: 40 });
    expect(measureClockSample(1000, 1000, 999)).toBeNull();
    expect(measureClockSample(Number.NaN, 1000, 1020)).toBeNull();
    expect(measureClockSample(1000, Number.POSITIVE_INFINITY, 1020)).toBeNull();
    expect(measureClockSample(1000, 1000, Number.NaN)).toBeNull();
  });

  it("rejects high-RTT spikes, averages even low-RTT medians, and bounds the rolling window", () => {
    let state = INITIAL_CLOCK_FILTER;
    // First single sample
    state = recordClockSample(state, { offsetMs: 100, rttMs: 20 });
    expect(state.offsetMs).toBe(100);
    expect(state.bestRttMs).toBe(20);

    // High-RTT jitter spike should be ignored because lowest-RTT half keeps only the 20 ms sample
    state = recordClockSample(state, { offsetMs: 900, rttMs: 400 });
    expect(state.offsetMs).toBe(100);
    expect(state.bestRttMs).toBe(20);

    // Third sample gives ceil(3/2)=2 lowest-RTT samples -> even median average of 100 and 110
    state = recordClockSample(state, { offsetMs: 110, rttMs: 30 });
    expect(state.offsetMs).toBe(105);
    expect(state.bestRttMs).toBe(20);

    // Fill past CLOCK_SAMPLE_WINDOW to verify oldest samples roll off
    for (let i = 0; i < CLOCK_SAMPLE_WINDOW + 3; i += 1) {
      state = recordClockSample(state, { offsetMs: 200 + i, rttMs: 10 + i });
    }
    expect(state.samples).toHaveLength(CLOCK_SAMPLE_WINDOW);
    expect(state.bestRttMs).toBe(13);
    expect(estimatedServerNowMs(5000, state.offsetMs)).toBe(5000 + state.offsetMs);
  });
});

describe("timestamp parsing", () => {
  it("accepts finite epoch numbers and ISO strings and rejects absent or invalid values", () => {
    expect(parseTimestampMs(1_700_000_000_000)).toBe(1_700_000_000_000);
    expect(parseTimestampMs(Number.NaN)).toBeNull();
    expect(parseTimestampMs("2026-11-22T20:00:00.000Z")).toBe(Date.parse("2026-11-22T20:00:00.000Z"));
    expect(parseTimestampMs("not-a-date")).toBeNull();
    expect(parseTimestampMs("")).toBeNull();
    expect(parseTimestampMs(null)).toBeNull();
    expect(parseTimestampMs(undefined)).toBeNull();
  });
});

describe("synchronised timeline", () => {
  it("reports waiting with zero countdown and zero position", () => {
    expect(
      computeSynchronisedTimeline(
        { status: "waiting", startsAtMs: null, pausedAtMs: null, endedAtMs: null, pausedMs: 0 },
        10_000,
      ),
    ).toEqual({ phase: "waiting", countdownMs: 0, positionMs: 0 });
  });

  it("handles countdown before startsAtMs and active playback afterwards without paused time", () => {
    expect(
      computeSynchronisedTimeline(
        { status: "active", startsAtMs: 20_000, pausedAtMs: null, endedAtMs: null, pausedMs: 0 },
        16_250,
      ),
    ).toEqual({ phase: "countdown", countdownMs: 3_750, positionMs: 0 });

    expect(
      computeSynchronisedTimeline(
        { status: "active", startsAtMs: 20_000, pausedAtMs: null, endedAtMs: null, pausedMs: 4_000 },
        35_500,
      ),
    ).toEqual({ phase: "playing", countdownMs: 0, positionMs: 11_500 });
  });

  it("freezes position when paused and when ended (both from active and while paused)", () => {
    expect(
      computeSynchronisedTimeline(
        { status: "paused", startsAtMs: 10_000, pausedAtMs: 25_000, endedAtMs: null, pausedMs: 3_000 },
        99_000,
      ),
    ).toEqual({ phase: "paused", countdownMs: 0, positionMs: 12_000 });

    // Ended while paused freezes at pausedAtMs rather than endedAtMs
    expect(
      computeSynchronisedTimeline(
        { status: "ended", startsAtMs: 10_000, pausedAtMs: 25_000, endedAtMs: 80_000, pausedMs: 3_000 },
        99_000,
      ),
    ).toEqual({ phase: "ended", countdownMs: 0, positionMs: 12_000 });

    // Ended while active freezes at endedAtMs
    expect(
      computeSynchronisedTimeline(
        { status: "ended", startsAtMs: 10_000, pausedAtMs: null, endedAtMs: 40_000, pausedMs: 5_000 },
        99_000,
      ),
    ).toEqual({ phase: "ended", countdownMs: 0, positionMs: 25_000 });
  });

  it("falls back safely when timestamps are absent", () => {
    expect(
      computeSynchronisedTimeline(
        {
          status: "active",
          startsAtMs: null,
          pausedAtMs: null,
          endedAtMs: null,
          pausedMs: 0,
          fallbackPositionMs: 7_500,
        },
        50_000,
      ),
    ).toEqual({ phase: "playing", countdownMs: 0, positionMs: 7_500 });

    expect(
      computeSynchronisedTimeline(
        {
          status: "paused",
          startsAtMs: null,
          pausedAtMs: null,
          endedAtMs: null,
          pausedMs: 0,
          fallbackPositionMs: 4_200,
        },
        50_000,
      ),
    ).toEqual({ phase: "paused", countdownMs: 0, positionMs: 4_200 });

    expect(
      computeSynchronisedTimeline(
        {
          status: "ended",
          startsAtMs: null,
          pausedAtMs: null,
          endedAtMs: null,
          pausedMs: 0,
          fallbackPositionMs: 9_000,
        },
        50_000,
      ),
    ).toEqual({ phase: "ended", countdownMs: 0, positionMs: 9_000 });

    expect(
      computeSynchronisedTimeline(
        {
          status: "paused",
          startsAtMs: 10_000,
          pausedAtMs: null,
          endedAtMs: null,
          pausedMs: 0,
          fallbackPositionMs: 1_500,
        },
        50_000,
      ),
    ).toEqual({ phase: "paused", countdownMs: 0, positionMs: 1_500 });

    expect(
      computeSynchronisedTimeline(
        {
          status: "ended",
          startsAtMs: 10_000,
          pausedAtMs: null,
          endedAtMs: null,
          pausedMs: 0,
          fallbackPositionMs: 2_200,
        },
        50_000,
      ),
    ).toEqual({ phase: "ended", countdownMs: 0, positionMs: 2_200 });
  });
});

describe("seek tolerance and clock formatting", () => {
  it("flags drift strictly above tolerance and formats whole seconds cleanly", () => {
    expect(needsPlaybackSeek(10.1, 10_000)).toBe(false);
    expect(needsPlaybackSeek(10.25, 10_000)).toBe(false);
    expect(needsPlaybackSeek(10.4, 10_000)).toBe(true);
    expect(needsPlaybackSeek(9.7, 10_000, 100)).toBe(true);
    expect(formatTogetherClock(-500)).toBe("0:00");
    expect(formatTogetherClock(5_999)).toBe("0:05");
    expect(formatTogetherClock(125_000)).toBe("2:05");
  });
});
