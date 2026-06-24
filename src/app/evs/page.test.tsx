// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the EVS dashboard
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "1", email: "a@b.c", display_name: "T" } as { id: string } | null,
  hydrated: true,
}));
const apiMock = vi.hoisted(() => ({
  evsReset: vi.fn().mockResolvedValue({ status: "reset" }),
  evsSetTarget: vi.fn().mockResolvedValue({ target_hz: 10 }),
  evsBaselineStart: vi.fn().mockResolvedValue({ status: "collecting" }),
  evsBaselineSamples: vi.fn().mockResolvedValue({ samples_added: 512 }),
  evsBaselineFinalize: vi.fn().mockResolvedValue({ baseline: {} }),
  evsStartSession: vi.fn().mockResolvedValue({ target_hz: 10, status: "running" }),
  evsAddSamples: vi.fn().mockResolvedValue({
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
    samples_processed: 256,
  }),
  evsStopSession: vi.fn().mockResolvedValue({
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
    await waitFor(() => expect(apiMock.evsStartSession).toHaveBeenCalledWith(10));
    expect(apiMock.evsReset).toHaveBeenCalled();
    expect(apiMock.evsSetTarget).toHaveBeenCalledWith(10);
    expect(apiMock.evsBaselineFinalize).toHaveBeenCalled();
    // The tick fires (every 400 ms) and the live score appears.
    expect(await screen.findByText("88.0", {}, { timeout: 2000 })).toBeInTheDocument();
    expect(apiMock.evsAddSamples).toHaveBeenCalled();
  });

  it("grades the session on stop", async () => {
    const user = userEvent.setup();
    render(<EVSPage />);
    await user.click(screen.getByRole("button", { name: "Start measuring" }));
    const stopBtn = await screen.findByRole("button", { name: "Stop & grade session" });
    await user.click(stopBtn);
    expect(apiMock.evsStopSession).toHaveBeenCalled();
    expect(await screen.findByText("A")).toBeInTheDocument();
  });

  it("picks a target band and moves the actual-frequency slider", () => {
    render(<EVSPage />);
    fireEvent.click(screen.getByRole("button", { name: /Gamma 40Hz/ }));
    fireEvent.change(screen.getByLabelText("Actual brain frequency"), {
      target: { value: "40" },
    });
    expect(screen.getByText("40.0 Hz")).toBeInTheDocument();
  });

  it("surfaces a start error", async () => {
    apiMock.evsReset.mockRejectedValueOnce(new Error("Rust engine not available"));
    const user = userEvent.setup();
    render(<EVSPage />);
    await user.click(screen.getByRole("button", { name: "Start measuring" }));
    expect(await screen.findByText("Rust engine not available")).toBeInTheDocument();
  });
});
