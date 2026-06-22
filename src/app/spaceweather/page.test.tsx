// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the space-weather screen
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SpaceWeather } from "@/lib/api";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "1", email: "a@b.c", display_name: "Tester" } as
    | { id: string; email: string; display_name: string }
    | null,
  hydrated: true,
}));
const apiMock = vi.hoisted(() => ({ spaceWeatherCurrent: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: authState.user, hydrated: authState.hydrated, logout: vi.fn() }),
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/lib/api", () => ({ api: apiMock }));

import SpaceWeatherPage from "./page";

const DATA: SpaceWeather = {
  kp: { value: 1.4, timestamp: 1 },
  solar_wind: { speed_km_s: 384.1, density_cm3: 5.1, temperature_k: 151434 },
  schumann: { primary_hz: 7.837, amplitude: 0.937, quality: 0.86 },
  cosmic_ray_flux: 0.93,
  geomagnetic_activity: "quiet",
  recommendations: {
    optimal_score: 0.934,
    recommended_frequencies: [7.83, 14.1],
    schumann_quality: 0.986,
    notes: ["Optimal conditions for deep entrainment"],
    confidence: 0.855,
  },
};

beforeEach(() => {
  router.replace.mockReset();
  authState.user = { id: "1", email: "a@b.c", display_name: "Tester" };
  authState.hydrated = true;
  apiMock.spaceWeatherCurrent.mockReset().mockResolvedValue(DATA);
});
afterEach(() => cleanup());

describe("SpaceWeatherPage", () => {
  it("redirects to /login when there is no user", () => {
    authState.user = null;
    render(<SpaceWeatherPage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("waits for hydration", () => {
    authState.user = null;
    authState.hydrated = false;
    render(<SpaceWeatherPage />);
    expect(router.replace).not.toHaveBeenCalled();
    expect(screen.getByText("Loading…")).toBeInTheDocument();
  });

  it("renders the conditions, activity badge and recommendation", async () => {
    render(<SpaceWeatherPage />);
    expect(await screen.findByText("1.4")).toBeInTheDocument(); // Kp
    expect(screen.getByText("7.84 Hz")).toBeInTheDocument(); // Schumann
    expect(screen.getByText("384 km/s")).toBeInTheDocument(); // solar wind
    expect(screen.getByText("quiet")).toBeInTheDocument();
    expect(screen.getByText("93%")).toBeInTheDocument(); // optimality
    expect(screen.getByText("86% confidence")).toBeInTheDocument();
    expect(screen.getByText("7.83 Hz")).toBeInTheDocument(); // suggested freq
    expect(screen.getByText(/Optimal conditions for deep entrainment/)).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "93");
  });

  it("tones the badge for an active field", async () => {
    apiMock.spaceWeatherCurrent.mockResolvedValue({ ...DATA, geomagnetic_activity: "storm" });
    render(<SpaceWeatherPage />);
    const badge = await screen.findByText("storm");
    expect(badge.className).toContain("text-red-400");
  });

  it("uses the amber tone for an unsettled field", async () => {
    apiMock.spaceWeatherCurrent.mockResolvedValue({ ...DATA, geomagnetic_activity: "active" });
    render(<SpaceWeatherPage />);
    const badge = await screen.findByText("active");
    expect(badge.className).toContain("text-amber-400");
  });

  it("surfaces a load failure", async () => {
    apiMock.spaceWeatherCurrent.mockRejectedValueOnce(new Error("feed down"));
    render(<SpaceWeatherPage />);
    expect(await screen.findByText("feed down")).toBeInTheDocument();
  });

  it("falls back to a generic message on a non-Error failure", async () => {
    apiMock.spaceWeatherCurrent.mockRejectedValueOnce("x");
    render(<SpaceWeatherPage />);
    expect(await screen.findByText("Could not load space weather")).toBeInTheDocument();
  });
});
