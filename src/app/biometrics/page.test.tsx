// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the biometrics dashboard
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "1" } as { id: string } | null,
  hydrated: true,
}));
const apiMock = vi.hoisted(() => ({
  bioAddRr: vi.fn().mockResolvedValue({ buffer_len: 5 }),
  bioAnalyzeHrv: vi.fn().mockResolvedValue({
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
  }),
  bioEegBandPowers: vi.fn().mockResolvedValue({
    delta: 0.1,
    theta: 0.2,
    alpha: 1,
    beta: 0.3,
    gamma: 0.05,
    dominant: "Alpha",
  }),
  bioEegPeak: vi.fn().mockResolvedValue({ peak_hz: 10 }),
  bioEegArtifact: vi.fn().mockResolvedValue({ has_artifact: false }),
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
    await waitFor(() => expect(apiMock.bioAddRr).toHaveBeenCalled(), { timeout: 3000 });
    // The analysed HRV (RMSSD 48), its state and the EEG artifact flag appear.
    expect(await screen.findByText("48", {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByText("Balanced")).toBeInTheDocument();
    expect(apiMock.bioEegBandPowers).toHaveBeenCalled();
    expect(await screen.findByText("clean", {}, { timeout: 3000 })).toBeInTheDocument();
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

  it("surfaces an analysis error", async () => {
    apiMock.bioAddRr.mockRejectedValueOnce(new Error("Rust engine not available"));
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
});
