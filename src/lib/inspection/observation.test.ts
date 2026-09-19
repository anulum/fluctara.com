// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Replay contract and gap-preserving projection tests

import { describe, expect, it } from "vitest";
import { parseObservationReplay, traceSegments } from "./observation";

const digest = `sha256:${"a".repeat(64)}`;

function fixture() {
  return {
    schema: "fluctara.observation-replay.v1", source_kind: "synthetic_edf", source_digest: digest,
    source_licence: "AGPL-3.0-or-later", sample_rate_hz: 8, acquisition_time_status: "unavailable",
    retention: "none", freshness: "replayed_on_request", source_uncertainty_ns: 0,
    arrival_uncertainty: "unmeasured", channels: [{ channel_id: "SIM-F3", unit_ucum: "uV" }],
    frames: [
      { sequence: 1, source_ticks_ns: 0, source_epoch_id: "synthetic-1", arrival_ticks_ns: 1,
        arrival_epoch_id: "host-1", state: "contiguous", quality_codes: [], missing_spans: [] as [number, number][], values: [[-1, 0, 1, 2]] },
      { sequence: 2, source_ticks_ns: 500_000_000, source_epoch_id: "synthetic-1", arrival_ticks_ns: 2,
        arrival_epoch_id: "host-1", state: "contiguous", quality_codes: [], missing_spans: [] as [number, number][], values: [[3, 4, 5, 6]] },
    ], private_subject: "must-not-enter-state",
  };
}

describe("synthetic observation replay", () => {
  it("copies only bounded public fields and plots exact source-relative samples", () => {
    const parsed = parseObservationReplay(fixture());
    expect(JSON.stringify(parsed)).not.toContain("must-not-enter-state");
    expect(traceSegments(parsed, 0)).toEqual([[
      { source_ms: 0, value: -1 }, { source_ms: 125, value: 0 },
      { source_ms: 250, value: 1 }, { source_ms: 375, value: 2 },
      { source_ms: 500, value: 3 }, { source_ms: 625, value: 4 },
      { source_ms: 750, value: 5 }, { source_ms: 875, value: 6 },
    ]]);
  });

  it("breaks the line for an explicit missing sample and a source clock discontinuity", () => {
    const missing = fixture();
    missing.frames[0].missing_spans = [[2, 1]];
    expect(traceSegments(parseObservationReplay(missing), 0).map((segment) => segment.length)).toEqual([2, 5]);
    const clock = fixture();
    clock.frames[1].source_ticks_ns = 900_000_000;
    expect(traceSegments(parseObservationReplay(clock), 0).map((segment) => segment.length)).toEqual([4, 4]);
  });

  it("refuses ambiguous live claims, nonfinite values and excess sample payload", () => {
    expect(() => parseObservationReplay({ ...fixture(), source_kind: "live" })).toThrow();
    const broken = fixture();
    broken.frames[0].values[0][1] = Infinity;
    expect(() => parseObservationReplay(broken)).toThrow("invalid frame");
    const excessive = fixture();
    excessive.frames[0].values[0] = Array(513).fill(0);
    expect(() => parseObservationReplay(excessive)).toThrow();
  });
});
