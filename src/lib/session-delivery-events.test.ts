// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the local delivery-checkpoint wire format
import { afterEach, describe, expect, it, vi } from "vitest";
import type { VisualDoseEvidence } from "@/lib/visual-dose";
import {
  deliveryEvent,
  deliveryTime,
  eventIdentity,
  visualMetadata,
} from "@/lib/session-delivery-events";

const EVIDENCE: VisualDoseEvidence = {
  profile_sha256: "a".repeat(64),
  calibration_id: "calibration.1",
  observed_refresh_hz: 59.94,
  frame_count: 3600,
  dropped_frames: 2,
  variable_refresh_observed: false,
  maximum_frame_interval_ms: 34.2,
  viewing_distance_m: 0.6,
  horizontal_field_deg: 42.5,
  vertical_field_deg: 24.1,
  ambient_illuminance_lx: 180,
  luminance_uncertainty_percent: 12.5,
  timing_uncertainty_ms: 1.5,
  physical_output_instrument_measured: true,
  browser_timing_host_observed: true,
  efficacy_unverified: true,
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("deliveryTime", () => {
  it("states its uncertainty instead of claiming an aligned clock", () => {
    const observed = deliveryTime(1_700_000_000_000);
    expect(observed).toEqual({
      schema: "fluctara.scientific-time.v1",
      role: "utc_wall",
      origin: "wall_clock_observed",
      domain_id: "browser.wall-clock.ms",
      epoch_id: "unix",
      ticks: 1_700_000_000_000,
      sequence: null,
      uncertainty_ns: 1_000_000,
    });
  });

  it("defaults to the current wall clock", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-06T00:00:00.000Z"));
    expect(deliveryTime().ticks).toBe(Date.parse("2026-09-06T00:00:00.000Z"));
  });
});

describe("eventIdentity", () => {
  it("uses a random UUID when the platform offers one", () => {
    vi.stubGlobal("crypto", { randomUUID: () => "11111111-2222-3333-4444-555555555555" });
    expect(eventIdentity("delivered-audio.main")).toBe(
      "delivered-audio.main-11111111-2222-3333-4444-555555555555",
    );
  });

  it("falls back to clock and entropy when randomUUID is unavailable", () => {
    vi.stubGlobal("crypto", {});
    const first = eventIdentity("stopped-audio.main");
    const second = eventIdentity("stopped-audio.main");
    expect(first).toMatch(/^stopped-audio\.main-\d+-0\.\d+$/);
    expect(first).not.toBe(second);
  });

  it("keeps the identity inside the receipt API's length limit", () => {
    vi.stubGlobal("crypto", { randomUUID: () => "z".repeat(60) });
    const identity = eventIdentity("p".repeat(200));
    expect(identity.length).toBe(128);
    expect(identity.startsWith("p".repeat(80))).toBe(true);
  });
});

describe("deliveryEvent", () => {
  it("attributes a compiled checkpoint to the compiler, not the browser", () => {
    const event = deliveryEvent("compiled", "audio.main", "device.1", "e-1", 1_000);
    expect(event.availability).toBe("declared");
    expect(event.observation_layer).toBe("compiler");
    expect(event.metadata).toEqual({ browser_local_executor: false });
    expect(event.delivery_fraction).toBeNull();
    expect(event.reason_code).toBeNull();
    expect(event.observed_at.ticks).toBe(1_000);
  });

  it("marks a delivered checkpoint as fully observed by the browser executor", () => {
    const event = deliveryEvent("delivered", "audio.main", "device.1", "e-2", 2_000);
    expect(event.availability).toBe("observed");
    expect(event.observation_layer).toBe("executor");
    expect(event.delivery_fraction).toBe(1);
    expect(event.metadata).toEqual({ browser_local_executor: true });
  });

  it("defaults a stop to a local user stop and keeps an explicit reason", () => {
    expect(deliveryEvent("stopped", "audio.main", "device.1", "e-3").reason_code).toBe(
      "user_local_stop",
    );
    expect(
      deliveryEvent("stopped", "audio.main", "device.1", "e-4", 3_000, {}, "visual.local_stop")
        .reason_code,
    ).toBe("visual.local_stop");
  });

  it("ignores a reason code on a checkpoint that is not a stop", () => {
    const event = deliveryEvent(
      "delivered",
      "audio.main",
      "device.1",
      "e-5",
      4_000,
      {},
      "visual.local_stop",
    );
    expect(event.reason_code).toBeNull();
  });

  it("uses the event identity as its own idempotency key", () => {
    const event = deliveryEvent("delivered", "audio.main", "device.1", "identity-1");
    expect(event.event_id).toBe("identity-1");
    expect(event.idempotency_key).toBe("identity-1");
  });

  it("lets caller metadata ride along without displacing the executor marker", () => {
    const event = deliveryEvent("delivered", "audio.main", "device.1", "e-6", 5_000, {
      visual_frame_count: 12,
    });
    expect(event.metadata).toEqual({ browser_local_executor: true, visual_frame_count: 12 });
  });

  it("reports an unaligned clock with a stated residual uncertainty", () => {
    const event = deliveryEvent("compiled", "audio.main", "device.1", "e-7", 6_000);
    expect(event.clock_alignment).toEqual({
      state: "unaligned",
      correction_ref: null,
      residual_uncertainty_ns: 1_000_000,
    });
  });
});

describe("visualMetadata", () => {
  it("carries observed timing and never claims an efficacy result", () => {
    const metadata = visualMetadata(EVIDENCE);
    expect(metadata.visual_observed_refresh_hz).toBe(59.94);
    expect(metadata.visual_dropped_frames).toBe(2);
    expect(metadata.visual_browser_timing_host_observed).toBe(true);
    expect(metadata.visual_efficacy_unverified).toBe(true);
    expect(metadata.visual_browser_timing_unavailable).toBeUndefined();
  });

  it("reports absent evidence as unavailable rather than as zero measurements", () => {
    expect(visualMetadata(null)).toEqual({ visual_browser_timing_unavailable: true });
  });
});
