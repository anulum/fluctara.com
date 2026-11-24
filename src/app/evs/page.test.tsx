// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the EVS dashboard
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "1", email: "a@b.c", display_name: "T" } as { id: string } | null,
  hydrated: true,
}));
const apiMock = vi.hoisted(() => ({
  evsDemoStart: vi.fn().mockResolvedValue({ source: "synthetic", target_hz: 10, baseline: {}, status: "running" }),
  evsDemoStep: vi.fn().mockResolvedValue({
    source: "synthetic",
    snapshot: {
      target_hz: 10,
      target_band: "Alpha",
      target_band_power: 1,
      baseline_band_power: 0.1,
      relative_increase: 2,
      spectral_peak_hz: 10,
      peak_alignment: 0.95,
      band_dominance: 0.8,
      temporal_consistency: 0.7,
      evs_score: 88,
      confidence: 0.9,
      is_verified: true,
      signal_quality: 0.95,
      band_powers_relative: { delta: 0.1, theta: 0.1, alpha: 0.6, beta: 0.1, gamma: 0.1 },
    },
  }),
  evsDemoStop: vi.fn().mockResolvedValue({
    source: "synthetic",
    summary: {
      total_duration_s: 12,
      avg_evs_score: 80,
      peak_evs_score: 90,
      time_verified_pct: 85,
      avg_confidence: 0.9,
      total_snapshots: 10,
      verified_snapshots: 8,
      artifact_count: 0,
      verification_grade: "A",
    },
  }),
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: authState.user, hydrated: authState.hydrated }),
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/lib/api", () => ({ api: apiMock }));

import EVSPage from "./page";

beforeEach(() => {
  router.replace.mockReset();
  authState.user = { id: "1" };
  authState.hydrated = true;
  Object.values(apiMock).forEach((f) => {
    f.mockClear();
  });
});
afterEach(() => cleanup());

describe("EVSPage", () => {
  it("redirects to /login without a user", () => {
    authState.user = null;
    render(<EVSPage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("shows a loader until hydrated", () => {
    authState.user = null;
    authState.hydrated = false;
    render(<EVSPage />);
    expect(screen.getByText("Loading…")).toBeInTheDocument();
  });

  it("runs the baseline + start sequence and renders the live score", async () => {
    const user = userEvent.setup();
    render(<EVSPage />);
    await user.click(screen.getByRole("button", { name: "Start measuring" }));
    await waitFor(() => expect(apiMock.evsDemoStart).toHaveBeenCalledWith(10));
    // The tick fires (every 400 ms) and the live score appears; only the frequency and step are sent.
    expect(await screen.findByText("88.0", {}, { timeout: 2000 })).toBeInTheDocument();
    expect(apiMock.evsDemoStep).toHaveBeenNthCalledWith(1, 10, 1);
    await waitFor(() => expect(apiMock.evsDemoStep).toHaveBeenCalledTimes(2), { timeout: 2000 });
    expect(apiMock.evsDemoStep).toHaveBeenNthCalledWith(2, 10, 2);
  });

  it("grades the session on stop", async () => {
    const user = userEvent.setup();
    render(<EVSPage />);
    await user.click(screen.getByRole("button", { name: "Start measuring" }));
    const stopBtn = await screen.findByRole("button", { name: "Stop & grade session" });
    await user.click(stopBtn);
    expect(apiMock.evsDemoStop).toHaveBeenCalled();
    expect(await screen.findByText("A")).toBeInTheDocument();
  });

  it("picks a target band and moves the actual-frequency slider", () => {
    render(<EVSPage />);
    fireEvent.click(screen.getByRole("button", { name: /Gamma 40Hz/ }));
    expect(screen.getByText("40.0 Hz")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Actual brain frequency"), {
      target: { value: "36.5" },
    });
    expect(screen.getByText("36.5 Hz")).toBeInTheDocument();
  });

  it("surfaces a start error", async () => {
    apiMock.evsDemoStart.mockRejectedValueOnce(new Error("Rust engine not available"));
    const user = userEvent.setup();
    render(<EVSPage />);
    await user.click(screen.getByRole("button", { name: "Start measuring" }));
    expect(await screen.findByText("Rust engine not available")).toBeInTheDocument();
  });

  it("isolates account state, prevents leaked start intervals, and discards stale step/stop responses", async () => {
    vi.useFakeTimers();
    try {
      let resolveStartA!: (value: unknown) => void;
      let rejectStartB!: (reason?: unknown) => void;
      let resolveStepA!: (value: unknown) => void;
      let rejectStepB!: (reason?: unknown) => void;
      let resolveStopA!: (value: unknown) => void;
      let rejectStopB!: (reason?: unknown) => void;

      // 1. User A starts, then switches to User B before evsDemoStart resolves: no leaked timer or running UI.
      apiMock.evsDemoStart.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveStartA = resolve;
          }),
      );
      const { rerender } = render(<EVSPage />);
      fireEvent.click(screen.getByRole("button", { name: "Start measuring" }));
      expect(screen.getByRole("button", { name: "Starting…" })).toBeDisabled();

      authState.user = { id: "2" };
      rerender(<EVSPage />);
      expect(screen.getByRole("button", { name: "Start measuring" })).not.toBeDisabled();

      await act(async () => {
        resolveStartA({ source: "synthetic", target_hz: 10, baseline: {}, status: "running" });
        await Promise.resolve();
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(800);
      });
      expect(apiMock.evsDemoStep).not.toHaveBeenCalled();

      // 2. Late evsDemoStart rejection after account switch must not flash an error on User C.
      apiMock.evsDemoStart.mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            rejectStartB = reject;
          }),
      );
      fireEvent.click(screen.getByRole("button", { name: "Start measuring" }));
      authState.user = { id: "3" };
      rerender(<EVSPage />);
      await act(async () => {
        rejectStartB(new Error("late start failure"));
        await Promise.resolve();
      });
      expect(screen.queryByText("late start failure")).not.toBeInTheDocument();

      // 3. Stale evsDemoStep resolution & rejection across stop, plus stale evsDemoStop settlement after restart.
      fireEvent.click(screen.getByRole("button", { name: "Start measuring" }));
      await act(async () => {
        await Promise.resolve();
      });
      apiMock.evsDemoStep.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveStepA = resolve;
          }),
      );
      // Advance 2 intervals so the busy guard skips the second overlapping tick.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(800);
      });
      expect(apiMock.evsDemoStep).toHaveBeenCalledTimes(1);

      // Stop with a pending evsDemoStop: controls stay disabled while stopping, then account switches to User 4.
      apiMock.evsDemoStop.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveStopA = resolve;
          }),
      );
      fireEvent.click(screen.getByRole("button", { name: "Stop & grade session" }));
      expect(screen.getByRole("button", { name: "Stopping…" })).toBeDisabled();
      expect(screen.getByRole("button", { name: /Gamma 40Hz/ })).toBeDisabled();

      authState.user = { id: "4" };
      rerender(<EVSPage />);
      expect(screen.getByRole("button", { name: "Start measuring" })).not.toBeDisabled();
      expect(screen.getByRole("button", { name: /Gamma 40Hz/ })).not.toBeDisabled();

      fireEvent.click(screen.getByRole("button", { name: "Start measuring" }));
      await act(async () => {
        await Promise.resolve();
      });

      // Resolve stale step and stale stop from previous account: neither may overwrite the active session.
      await act(async () => {
        resolveStepA({
          source: "synthetic",
          snapshot: {
            target_hz: 10,
            target_band: "Alpha",
            target_band_power: 1,
            baseline_band_power: 0.1,
            relative_increase: 1,
            spectral_peak_hz: 10,
            peak_alignment: 0.5,
            band_dominance: 0.5,
            temporal_consistency: 0.5,
            evs_score: 45,
            confidence: 0.5,
            is_verified: false,
            signal_quality: 0.5,
            band_powers_relative: { delta: 0.2, theta: 0.2, alpha: 0.2, beta: 0.2, gamma: 0.2 },
          },
        });
        resolveStopA({
          source: "synthetic",
          summary: {
            total_duration_s: 5,
            avg_evs_score: 50,
            peak_evs_score: 55,
            time_verified_pct: 20,
            avg_confidence: 0.5,
            total_snapshots: 2,
            verified_snapshots: 0,
            artifact_count: 0,
            verification_grade: "C",
          },
        });
        await Promise.resolve();
      });
      expect(screen.queryByText("45.0")).not.toBeInTheDocument();
      expect(screen.queryByText("Session grade")).not.toBeInTheDocument();

      // 4. Stale evsDemoStep rejection and evsDemoStop rejection across account switch are ignored.
      apiMock.evsDemoStep.mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            rejectStepB = reject;
          }),
      );
      await act(async () => {
        await vi.advanceTimersByTimeAsync(400);
      });
      apiMock.evsDemoStop.mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            rejectStopB = reject;
          }),
      );
      fireEvent.click(screen.getByRole("button", { name: "Stop & grade session" }));
      expect(screen.getByRole("button", { name: "Stopping…" })).toBeDisabled();

      authState.user = { id: "5" };
      rerender(<EVSPage />);
      expect(screen.getByRole("button", { name: "Start measuring" })).not.toBeDisabled();

      await act(async () => {
        rejectStepB(new Error("late step failure"));
        rejectStopB(new Error("late stop failure"));
        await Promise.resolve();
      });
      expect(screen.queryByText("late step failure")).not.toBeInTheDocument();
      expect(screen.queryByText("late stop failure")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("disables Start and target-band controls while stop is pending and re-enables after settlement or failure", async () => {
    vi.useFakeTimers();
    try {
      let resolveStop!: (value: unknown) => void;
      let rejectStop!: (reason?: unknown) => void;

      render(<EVSPage />);
      fireEvent.click(screen.getByRole("button", { name: "Start measuring" }));
      await act(async () => {
        await Promise.resolve();
      });
      expect(apiMock.evsDemoStart).toHaveBeenCalledTimes(1);

      apiMock.evsDemoStop.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveStop = resolve;
          }),
      );
      fireEvent.click(screen.getByRole("button", { name: "Stop & grade session" }));

      const stoppingBtn = screen.getByRole("button", { name: "Stopping…" });
      expect(stoppingBtn).toBeDisabled();
      expect(screen.getByRole("button", { name: /Delta 2Hz/ })).toBeDisabled();
      expect(screen.getByRole("button", { name: /Gamma 40Hz/ })).toBeDisabled();

      // Clicking the disabled button while stop is pending must not trigger a premature start.
      fireEvent.click(stoppingBtn);
      expect(apiMock.evsDemoStart).toHaveBeenCalledTimes(1);

      await act(async () => {
        resolveStop({
          source: "synthetic",
          summary: {
            total_duration_s: 12,
            avg_evs_score: 80,
            peak_evs_score: 90,
            time_verified_pct: 85,
            avg_confidence: 0.9,
            total_snapshots: 10,
            verified_snapshots: 8,
            artifact_count: 0,
            verification_grade: "B",
          },
        });
        await Promise.resolve();
      });

      const restartBtn = screen.getByRole("button", { name: "Start measuring" });
      expect(restartBtn).not.toBeDisabled();
      expect(screen.getByRole("button", { name: /Delta 2Hz/ })).not.toBeDisabled();
      expect(screen.getByText("B")).toBeInTheDocument();

      // Starting again succeeds only after the previous stop finished, and a stop failure also re-enables controls.
      fireEvent.click(restartBtn);
      await act(async () => {
        await Promise.resolve();
      });
      expect(apiMock.evsDemoStart).toHaveBeenCalledTimes(2);

      apiMock.evsDemoStop.mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            rejectStop = reject;
          }),
      );
      fireEvent.click(screen.getByRole("button", { name: "Stop & grade session" }));
      expect(screen.getByRole("button", { name: "Stopping…" })).toBeDisabled();

      await act(async () => {
        rejectStop(new Error("stop request failed"));
        await Promise.resolve();
      });
      expect(screen.getByText("stop request failed")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Start measuring" })).not.toBeDisabled();
      expect(screen.getByRole("button", { name: /Gamma 40Hz/ })).not.toBeDisabled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("handles transient sample errors, amber/red scores and grades, null snapshots, and stop/start non-Error fallbacks", async () => {
    vi.useFakeTimers();
    try {
      render(<EVSPage />);
      apiMock.evsDemoStart.mockRejectedValueOnce("raw-start-fail");
      fireEvent.click(screen.getByRole("button", { name: "Start measuring" }));
      await act(async () => {
        await Promise.resolve();
      });
      expect(screen.getByText("Could not start session")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Start measuring" }));
      await act(async () => {
        await Promise.resolve();
      });
      // Transient Error failure then non-Error failure then null snapshot then amber (45) then red (30) score.
      apiMock.evsDemoStep
        .mockRejectedValueOnce(new Error("sensor glitch"))
        .mockRejectedValueOnce("raw-step-fail")
        .mockResolvedValueOnce({ source: "synthetic", snapshot: null })
        .mockResolvedValueOnce({
          source: "synthetic",
          snapshot: {
            target_hz: 10,
            target_band: "Alpha",
            target_band_power: 1,
            baseline_band_power: 0.5,
            relative_increase: 0.5,
            spectral_peak_hz: 10,
            peak_alignment: 0.6,
            band_dominance: 0.5,
            temporal_consistency: 0.5,
            evs_score: 45,
            confidence: 0.6,
            is_verified: false,
            signal_quality: 0.7,
            band_powers_relative: { delta: 0.2, theta: 0.2, alpha: 0.2, beta: 0.2, gamma: 0.2 },
          },
        });

      await act(async () => {
        await vi.advanceTimersByTimeAsync(400);
      });
      expect(screen.getByText("sensor glitch")).toBeInTheDocument();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(400);
      });
      expect(screen.getByText("Sample failed")).toBeInTheDocument();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(400);
      });
      expect(screen.queryByText("Sample failed")).not.toBeInTheDocument();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(400);
      });
      expect(screen.getByText("45.0")).toBeInTheDocument();

      // Stop with C grade, restart, stop with F grade, restart, stop with Error and non-Error failures.
      apiMock.evsDemoStop.mockResolvedValueOnce({
        source: "synthetic",
        summary: {
          total_duration_s: 8,
          avg_evs_score: 50,
          peak_evs_score: 55,
          time_verified_pct: 40,
          avg_confidence: 0.6,
          total_snapshots: 3,
          verified_snapshots: 1,
          artifact_count: 0,
          verification_grade: "C",
        },
      });
      fireEvent.click(screen.getByRole("button", { name: "Stop & grade session" }));
      await act(async () => {
        await Promise.resolve();
      });
      expect(screen.getByText("C")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Start measuring" }));
      await act(async () => {
        await Promise.resolve();
      });
      apiMock.evsDemoStop.mockResolvedValueOnce({
        source: "synthetic",
        summary: {
          total_duration_s: 4,
          avg_evs_score: 20,
          peak_evs_score: 25,
          time_verified_pct: 0,
          avg_confidence: 0.4,
          total_snapshots: 1,
          verified_snapshots: 0,
          artifact_count: 1,
          verification_grade: "F",
        },
      });
      fireEvent.click(screen.getByRole("button", { name: "Stop & grade session" }));
      await act(async () => {
        await Promise.resolve();
      });
      expect(screen.getByText("F")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Start measuring" }));
      await act(async () => {
        await Promise.resolve();
      });
      apiMock.evsDemoStop.mockRejectedValueOnce(new Error("stop timeout"));
      fireEvent.click(screen.getByRole("button", { name: "Stop & grade session" }));
      await act(async () => {
        await Promise.resolve();
      });
      expect(screen.getByText("stop timeout")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Start measuring" }));
      await act(async () => {
        await Promise.resolve();
      });
      apiMock.evsDemoStop.mockRejectedValueOnce("raw-stop-fail");
      fireEvent.click(screen.getByRole("button", { name: "Stop & grade session" }));
      await act(async () => {
        await Promise.resolve();
      });
      expect(screen.getByText("Could not stop session")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
