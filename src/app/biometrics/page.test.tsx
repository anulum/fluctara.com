// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the biometrics dashboard
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "1" } as { id: string } | null,
  hydrated: true,
}));
const apiMock = vi.hoisted(() => ({
  bioDemoStep: vi.fn().mockResolvedValue({
    source: "synthetic",
    rr_ms: 1012,
    buffer_len: 5,
    hrv: {
    mean_rr_ms: 1000,
    mean_hr_bpm: 60,
    sdnn_ms: 59,
    rmssd_ms: 48,
    pnn50: 0.1,
    lf_power: 400,
    hf_power: 200,
    lf_hf_ratio: 2,
    stress_index: 40,
    recovery_index: 60,
    coherence_score: 44,
    state: "Balanced",
    },
    band_powers: {
      delta: 0.1,
      theta: 0.2,
      alpha: 1,
      beta: 0.3,
      gamma: 0.05,
      dominant: "Alpha",
    },
    peak_hz: 10,
    has_artifact: false,
  }),
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: authState.user, hydrated: authState.hydrated }),
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/components/biometrics/ObservationWorkspace", () => ({ ObservationWorkspace: () => <div>Private observation workspace</div> }));
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, api: apiMock };
});

import BiometricsPage from "./page";

beforeEach(() => {
  router.replace.mockReset();
  authState.user = { id: "1" };
  authState.hydrated = true;
  Object.values(apiMock).forEach((f) => {
    f.mockClear();
  });
});
afterEach(() => cleanup());

describe("BiometricsPage", () => {
  it("redirects to /login without a user", () => {
    authState.user = null;
    render(<BiometricsPage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("shows a loader until hydrated", () => {
    authState.user = null;
    authState.hydrated = false;
    render(<BiometricsPage />);
    expect(screen.getByText("Loading…")).toBeInTheDocument();
  });

  it("streams HRV + EEG analysis and renders both panels", async () => {
    const user = userEvent.setup();
    render(<BiometricsPage />);
    await user.click(screen.getByRole("button", { name: "Start synthetic analysis" }));
    // The analysis ticks every 1200 ms, so allow more than the 1000 ms default.
    await waitFor(() => expect(apiMock.bioDemoStep).toHaveBeenCalled(), { timeout: 3000 });
    // Only generator settings go to the server; the first step restarts the demonstration buffer.
    expect(apiMock.bioDemoStep).toHaveBeenNthCalledWith(1, { coherence: 0.65, step: 1, brain_hz: 10, restart: true });
    // The analysed HRV (RMSSD 48), its state and the EEG artifact flag appear.
    expect(await screen.findByText("48", {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByText("Balanced")).toBeInTheDocument();
    expect(await screen.findByText("clean", {}, { timeout: 3000 })).toBeInTheDocument();
    await waitFor(() => expect(apiMock.bioDemoStep).toHaveBeenCalledTimes(2), { timeout: 3000 });
    expect(apiMock.bioDemoStep).toHaveBeenLastCalledWith({ coherence: 0.65, step: 2, brain_hz: 10, restart: false });
  });

  it("stops the analysis", async () => {
    const user = userEvent.setup();
    render(<BiometricsPage />);
    await user.click(screen.getByRole("button", { name: "Start synthetic analysis" }));
    const stop = await screen.findByRole("button", { name: "Stop simulation" });
    await user.click(stop);
    expect(screen.getByRole("button", { name: "Start synthetic analysis" })).toBeInTheDocument();
  });

  it("adjusts the coherence and brain-frequency controls", () => {
    render(<BiometricsPage />);
    fireEvent.change(screen.getByLabelText("HRV coherence"), { target: { value: "0.9" } });
    expect(screen.getByText("90%")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("EEG brain frequency"), { target: { value: "20" } });
    expect(screen.getByText("20.0 Hz")).toBeInTheDocument();
  });

  it("restarts the demonstration buffer on the next step when the first one fails", async () => {
    apiMock.bioDemoStep.mockRejectedValueOnce(new Error("offline"));
    const user = userEvent.setup();
    render(<BiometricsPage />);
    await user.click(screen.getByRole("button", { name: "Start synthetic analysis" }));
    await waitFor(() => expect(apiMock.bioDemoStep).toHaveBeenCalledTimes(2), { timeout: 4000 });
    expect(apiMock.bioDemoStep).toHaveBeenNthCalledWith(1, { coherence: 0.65, step: 1, brain_hz: 10, restart: true });
    expect(apiMock.bioDemoStep).toHaveBeenNthCalledWith(2, { coherence: 0.65, step: 2, brain_hz: 10, restart: true });
    await waitFor(() => expect(apiMock.bioDemoStep).toHaveBeenCalledTimes(3), { timeout: 4000 });
    expect(apiMock.bioDemoStep).toHaveBeenNthCalledWith(3, { coherence: 0.65, step: 3, brain_hz: 10, restart: false });
  }, 15000);

  it("surfaces an analysis error", async () => {
    apiMock.bioDemoStep.mockRejectedValueOnce(new Error("Rust engine not available"));
    const user = userEvent.setup();
    render(<BiometricsPage />);
    await user.click(screen.getByRole("button", { name: "Start synthetic analysis" }));
    expect(
      await screen.findByText("Rust engine not available", {}, { timeout: 3000 }),
    ).toBeInTheDocument();
  });

  it("resets the synthetic analysis when the authenticated account changes", async () => {
    const user = userEvent.setup();
    const view = render(<BiometricsPage />);
    await user.click(screen.getByRole("button", { name: "Start synthetic analysis" }));
    expect(screen.getByRole("button", { name: "Stop simulation" })).toBeInTheDocument();
    authState.user = { id: "new-account" };
    view.rerender(<BiometricsPage />);
    expect(screen.getByRole("button", { name: "Start synthetic analysis" })).toBeInTheDocument();
    expect(screen.getByText("Start synthetic R-R analysis.")).toBeInTheDocument();
  });

  it("discards stale in-flight ticks across stop/restart and clears transient errors on recovery", async () => {
    vi.useFakeTimers();
    try {
      let resolveStale!: (value: unknown) => void;
      let rejectStale!: (reason?: unknown) => void;

      apiMock.bioDemoStep.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveStale = resolve;
          }),
      );

      render(<BiometricsPage />);
      fireEvent.click(screen.getByRole("button", { name: "Start synthetic analysis" }));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1200);
      });
      expect(apiMock.bioDemoStep).toHaveBeenCalledTimes(1);

      // Stop and immediately restart while run 1's request is still pending.
      fireEvent.click(screen.getByRole("button", { name: "Stop simulation" }));
      fireEvent.click(screen.getByRole("button", { name: "Start synthetic analysis" }));

      // Run 1's stale response resolves after restart: must NOT render metrics or clear restartRef.
      await act(async () => {
        resolveStale({
          source: "synthetic",
          rr_ms: 900,
          buffer_len: 9,
          hrv: {
            mean_rr_ms: 900,
            mean_hr_bpm: 99,
            sdnn_ms: 30,
            rmssd_ms: 99,
            pnn50: 0.1,
            lf_power: 100,
            hf_power: 100,
            lf_hf_ratio: 1,
            stress_index: 20,
            recovery_index: 80,
            coherence_score: 77,
            state: "Stress",
          },
          band_powers: {
            delta: 0.1,
            theta: 0.1,
            alpha: 0.8,
            beta: 0.1,
            gamma: 0.1,
            dominant: "Alpha",
          },
          peak_hz: 11.5,
          has_artifact: true,
        });
        await Promise.resolve();
      });
      expect(screen.queryByText("99")).not.toBeInTheDocument();

      // Run 2's first tick must still send restart: true and not be blocked by run 1's busyRef.
      apiMock.bioDemoStep.mockRejectedValueOnce(new Error("temporary drop"));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1200);
      });
      expect(apiMock.bioDemoStep).toHaveBeenNthCalledWith(2, {
        coherence: 0.65,
        step: 1,
        brain_hz: 10,
        restart: true,
      });
      expect(screen.getByText("temporary drop")).toBeInTheDocument();

      // Next successful tick must clear the transient error banner cleanly.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1200);
      });
      expect(screen.queryByText("temporary drop")).not.toBeInTheDocument();
      expect(screen.getByText("48")).toBeInTheDocument();

      // In-flight tick rejecting after stop must not flash a stale error banner.
      apiMock.bioDemoStep.mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            rejectStale = reject;
          }),
      );
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1200);
      });
      fireEvent.click(screen.getByRole("button", { name: "Stop simulation" }));
      await act(async () => {
        rejectStale(new Error("late failure after stop"));
        await Promise.resolve();
      });
      expect(screen.queryByText("late failure after stop")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("skips overlapping ticks while busy, renders artifact/fallback state badges, and handles non-Error failures", async () => {
    vi.useFakeTimers();
    try {
      let resolveFirst!: (value: unknown) => void;
      apiMock.bioDemoStep.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          }),
      );

      render(<BiometricsPage />);
      fireEvent.click(screen.getByRole("button", { name: "Start synthetic analysis" }));
      // Advance across two tick intervals while the first request is still pending.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2400);
      });
      expect(apiMock.bioDemoStep).toHaveBeenCalledTimes(1);

      await act(async () => {
        resolveFirst({
          source: "synthetic",
          rr_ms: 950,
          buffer_len: 6,
          hrv: {
            mean_rr_ms: 950,
            mean_hr_bpm: 63,
            sdnn_ms: 42,
            rmssd_ms: 35,
            pnn50: 0.1,
            lf_power: 200,
            hf_power: 150,
            lf_hf_ratio: 1.33,
            stress_index: 50,
            recovery_index: 55,
            coherence_score: 52,
            state: "UnmappedState",
          },
          band_powers: {
            delta: 0.2,
            theta: 0.3,
            alpha: 0.4,
            beta: 0.5,
            gamma: 0.1,
            dominant: "Beta",
          },
          peak_hz: 18.0,
          has_artifact: true,
        });
        await Promise.resolve();
      });
      expect(screen.getByText("Unmapped State")).toBeInTheDocument();
      expect(screen.getByText("artifact")).toBeInTheDocument();

      apiMock.bioDemoStep.mockRejectedValueOnce("non-error");
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1200);
      });
      expect(screen.getByText("Analysis failed")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
