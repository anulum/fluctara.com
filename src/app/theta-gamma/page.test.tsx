// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the theta–gamma coupling dashboard
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "1" } as { id: string } | null,
  hydrated: true,
}));
const apiMock = vi.hoisted(() => ({
  thetaGammaModes: vi.fn().mockResolvedValue({
    modes: {
      memory_encoding: { theta_hz: 6, gamma_hz: 40, strength: 0.8, carrier_hz: 250, duration_min: 30 },
      attention: { theta_hz: 7, gamma_hz: 40, strength: 0.6, carrier_hz: 250, duration_min: 20 },
    },
  }),
  measureDemoPac: vi.fn().mockResolvedValue({
    source: "synthetic",
    modulation_index: 0.006053,
    preferred_phase: 0,
    coupling_strength: 0.006053,
    theta_power: 1,
    gamma_power: 0.33,
    raw_mvl: 0.1125,
  }),
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: authState.user, hydrated: authState.hydrated }),
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, api: apiMock };
});

import ThetaGammaPage from "./page";

beforeEach(() => {
  router.replace.mockReset();
  authState.user = { id: "1" };
  authState.hydrated = true;
  Object.values(apiMock).forEach((f) => {
    f.mockClear();
  });
});
afterEach(() => cleanup());

describe("ThetaGammaPage", () => {
  it("redirects to /login without a user", () => {
    authState.user = null;
    render(<ThetaGammaPage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("shows a loader until hydrated", () => {
    authState.user = null;
    authState.hydrated = false;
    render(<ThetaGammaPage />);
    expect(screen.getByText("Loading…")).toBeInTheDocument();
  });

  it("loads the modes and measures coupling on mount", async () => {
    render(<ThetaGammaPage />);
    await waitFor(() => expect(apiMock.thetaGammaModes).toHaveBeenCalled());
    expect(await screen.findByText("Memory Encoding")).toBeInTheDocument();
    // Renders the Tort MI on its own [0, 1] scale (4 sig figs) in emerald for strong demo coupling,
    // alongside Canolty raw MVL rather than a legacy percentage.
    const miEl = await screen.findByText("0.006053");
    expect(miEl).toHaveClass("text-emerald-400");
    expect(screen.getByText("Strong (above noise floor)")).toBeInTheDocument();
    expect(screen.getByText("0.1125")).toBeInTheDocument();
    // Only the mode's frequencies and the coupling drive are sent; the server makes the signal.
    expect(apiMock.measureDemoPac.mock.calls[0]).toEqual([6, 40, expect.any(Number)]);
  });

  it("classifies moderate and noise-floor Tort MI values with calibrated bands", async () => {
    apiMock.measureDemoPac.mockResolvedValueOnce({
      source: "synthetic",
      modulation_index: 0.002901,
      preferred_phase: 0.1,
      coupling_strength: 0.002901,
      theta_power: 1,
      gamma_power: 0.33,
      raw_mvl: 0.0642,
    });
    render(<ThetaGammaPage />);
    const moderateEl = await screen.findByText("0.002901");
    expect(moderateEl).toHaveClass("text-amber-400");
    expect(screen.getByText("Moderate (near/above p95 noise)")).toBeInTheDocument();

    apiMock.measureDemoPac.mockResolvedValueOnce({
      source: "synthetic",
      modulation_index: 0.000877,
      preferred_phase: -0.2,
      coupling_strength: 0.000877,
      theta_power: 1,
      gamma_power: 0.33,
      raw_mvl: 0.0211,
    });
    fireEvent.click(screen.getByRole("button", { name: "Measure coupling" }));
    const lowEl = await screen.findByText("0.0008770");
    expect(lowEl).toHaveClass("text-muted");
    expect(screen.getByText("Near noise floor")).toBeInTheDocument();
  });

  it("re-measures when another mode is selected", async () => {
    const user = userEvent.setup();
    render(<ThetaGammaPage />);
    await screen.findByText("Attention");
    apiMock.measureDemoPac.mockClear();
    await user.click(screen.getByText("Attention"));
    await waitFor(() => expect(apiMock.measureDemoPac).toHaveBeenCalled());
    // Selecting Attention measures at its 7 Hz theta.
    expect(apiMock.measureDemoPac.mock.calls[0][0]).toBe(7);
  });

  it("re-measures from the button after moving the coupling slider", async () => {
    const user = userEvent.setup();
    render(<ThetaGammaPage />);
    await screen.findByText("0.006053");
    apiMock.measureDemoPac.mockClear();
    fireEvent.change(screen.getByLabelText("Coupling drive"), { target: { value: "0.5" } });
    expect(screen.getByText("50%")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Measure coupling" }));
    await waitFor(() => expect(apiMock.measureDemoPac).toHaveBeenCalledWith(6, 40, 0.5));
  });

  it("surfaces a modes-load error", async () => {
    apiMock.thetaGammaModes.mockRejectedValueOnce(new Error("offline"));
    render(<ThetaGammaPage />);
    expect(await screen.findByText("offline")).toBeInTheDocument();
  });
});
