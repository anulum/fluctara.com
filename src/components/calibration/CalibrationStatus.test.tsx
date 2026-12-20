// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Compact calibration passport state tests
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { calibrationPassportApi } from "@/lib/calibration-passport-api";
import { parsePassport, type CalibrationPassport } from "@/lib/calibration-passport-contracts";
import { audioLoopbackFixture, fullPassport } from "./calibration-fixtures";
import { calibrationSummary, CalibrationStatus } from "./CalibrationStatus";

afterEach(cleanup);

describe("calibrationSummary", () => {
  it("names every measured part and what is still missing", () => {
    expect(calibrationSummary(parsePassport(fullPassport()))).toEqual([
      "Measured alpha frequency and breathing rate on file.",
      "Hearing thresholds: 2 tones on studio headphones.",
      "Headphone check: both channels and phase heard.",
      "Resonance breathing: 6.0 breaths per minute.",
      "Display profile linked.",
    ]);
    const base = fullPassport({ calibrated_anchors: false });
    const components = base.components as Record<string, Record<string, unknown>>;
    const sparse = parsePassport({ ...base, components: {
      ...components, iaf: null, breath_resonance: null, hearing: null, display: null,
      headphones: { ...components.headphones, phase_check_passed: false, mono_downmix_detected: true },
    } });
    expect(calibrationSummary(sparse)).toEqual([
      "Measured anchors: not yet (alpha frequency and breathing rate).",
      "Hearing thresholds: not measured.",
      "Headphone check: mono downmix found — binaural layers cannot work.",
    ]);
    const bare = parsePassport({ ...base, components: {
      iaf: null, breath_resonance: null, hearing: null, headphones: null, tinnitus: null, display: null,
    } });
    expect(calibrationSummary(bare)).toEqual([
      "Measured anchors: not yet (alpha frequency and breathing rate).",
      "Hearing thresholds: not measured.",
    ]);
    const withLoopback = parsePassport({
      ...fullPassport(),
      components: { ...components, audio_loopback: audioLoopbackFixture() },
    });
    expect(calibrationSummary(withLoopback)).toContain(
      "Audio loopback: 14.5 ms round-trip upper bound on Wired Studio Headphones.",
    );
    const withRefusedLoopback = parsePassport({
      ...fullPassport(),
      components: {
        ...components,
        audio_loopback: audioLoopbackFixture({
          round_trip_latency_ms: 185,
          max_round_trip_latency_ms: 185.2,
          upper_bound_admitted: false,
          refusal_reason: "round_trip_exceeded_40ms",
        }),
      },
    });
    expect(calibrationSummary(withRefusedLoopback)).toContain(
      "Audio loopback: Wired Studio Headphones did not qualify under 40 ms (round_trip_exceeded_40ms).",
    );
  });
});

describe("CalibrationStatus", () => {
  it("shows the passport, an empty passport, or that it cannot be read, always with a link", async () => {
    const view = render(<CalibrationStatus read={vi.fn().mockResolvedValue(parsePassport(fullPassport()))} />);
    expect(screen.getByRole("status").textContent).toBe("Reading your calibration…");
    expect(await screen.findByText("Display profile linked.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open the calibration passport" }).getAttribute("href")).toBe("/calibration");
    view.unmount();
    render(<CalibrationStatus read={vi.fn().mockResolvedValue(null)} />);
    expect(await screen.findByText(/Not started/)).toBeTruthy();
    cleanup();
    render(<CalibrationStatus read={vi.fn().mockRejectedValue(new Error("offline"))} />);
    expect(await screen.findByText("Your calibration passport cannot be read right now.")).toBeTruthy();
  });

  it("tells the page the passport it read, or that there is none", async () => {
    const passport = parsePassport(fullPassport());
    const onPassport = vi.fn();
    render(<CalibrationStatus read={async () => passport} onPassport={onPassport} />);
    await act(async () => {});
    expect(onPassport).toHaveBeenCalledWith(passport);
    cleanup();
    const none = vi.fn();
    render(<CalibrationStatus read={async () => null} onPassport={none} />);
    await act(async () => {});
    expect(none).toHaveBeenCalledWith(null);
  });

  it("reads the signed-in account's passport by default", async () => {
    const read = vi.spyOn(calibrationPassportApi, "read").mockResolvedValue(null);
    render(<CalibrationStatus />);
    expect(await screen.findByText(/Not started/)).toBeTruthy();
    expect(read).toHaveBeenCalledWith(expect.any(AbortSignal));
    read.mockRestore();
  });

  it("does not deliver a passport that resolves after the owner leaves", async () => {
    const received: CalibrationPassport[] = [];
    const passport = parsePassport(fullPassport());
    const view = render(<CalibrationStatus read={async () => passport}
      onPassport={(value) => { if (value) received.push(value); }} />);
    view.unmount();
    await act(async () => {});
    expect(received).toEqual([]);
  });

  it("ignores a failure that arrives after the page closed", async () => {
    let fail!: (reason: Error) => void;
    const read = vi.fn(() => new Promise<null>((_resolve, reject) => { fail = reject; }));
    const view = render(<CalibrationStatus read={read} />);
    view.unmount();
    await act(async () => { fail(new Error("aborted")); });
    expect(read).toHaveBeenCalledTimes(1);
  });
});
