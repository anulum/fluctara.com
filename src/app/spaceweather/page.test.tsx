// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the space-weather screen
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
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

const NOT_MEASURED = {
  schumann_resonance: "No Schumann resonance measurement feed is connected.",
  cosmic_ray_flux: "No neutron-monitor or cosmic-ray feed is connected.",
};

const MEASURED: SpaceWeather = {
  data_source: "noaa_swpc",
  kp: { value: 1.33, timestamp: 1_789_478_280, storm_level: null, product: "planetary_k_index_1m estimated_kp" },
  solar_wind: {
    speed_km_s: 456.2,
    density_cm3: 1.32,
    temperature_k: 150_000,
    timestamp: 1_789_478_220,
    spacecraft: "SOLAR1",
  },
  geomagnetic_activity: "quiet",
  unavailable_reason: null,
  not_measured: NOT_MEASURED,
  basis: "NOAA SWPC",
};

const UNAVAILABLE: SpaceWeather = {
  data_source: "unavailable",
  kp: null,
  solar_wind: null,
  geomagnetic_activity: null,
  unavailable_reason: "The live NOAA SWPC feed is not enabled on this server.",
  not_measured: NOT_MEASURED,
  basis: "NOAA SWPC",
};

beforeEach(() => {
  router.replace.mockReset();
  authState.user = { id: "1", email: "a@b.c", display_name: "Tester" };
  authState.hydrated = true;
  apiMock.spaceWeatherCurrent.mockReset().mockResolvedValue(MEASURED);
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

  it("shows the measured Kp and solar wind with their spacecraft and observation time", async () => {
    render(<SpaceWeatherPage />);
    expect(await screen.findByText("1.33")).toBeInTheDocument();
    expect(screen.getByText("No geomagnetic storm")).toBeInTheDocument();
    expect(screen.getByText("456 km/s")).toBeInTheDocument();
    expect(screen.getByText(/1\.3 p\/cm³ · 150000 K · SOLAR1/)).toBeInTheDocument();
    expect(screen.getAllByText(/^Observed /)).toHaveLength(2);
    expect(screen.getByText("quiet").className).toContain("text-emerald-400");
    expect(screen.getByText(/schumann resonance — No Schumann/)).toBeInTheDocument();
    expect(screen.queryByText(/outlook|optimality|suggested/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("names the NOAA storm level and uses the storm tone", async () => {
    apiMock.spaceWeatherCurrent.mockResolvedValue({
      ...MEASURED,
      kp: { value: 6.33, timestamp: 1_789_478_280, storm_level: "G2", product: "planetary_k_index_1m estimated_kp" },
      geomagnetic_activity: "storm",
    });
    render(<SpaceWeatherPage />);
    expect(await screen.findByText("NOAA storm level G2")).toBeInTheDocument();
    expect(screen.getByText("storm").className).toContain("text-red-400");
  });

  it("uses the amber tone between quiet and storm", async () => {
    apiMock.spaceWeatherCurrent.mockResolvedValue({ ...MEASURED, geomagnetic_activity: "active" });
    render(<SpaceWeatherPage />);
    expect((await screen.findByText("active")).className).toContain("text-amber-400");
  });

  it("states that nothing is measured and why, with no values or badge", async () => {
    apiMock.spaceWeatherCurrent.mockResolvedValue(UNAVAILABLE);
    render(<SpaceWeatherPage />);
    expect(await screen.findByRole("status")).toHaveTextContent(
      "No current measurement. The live NOAA SWPC feed is not enabled on this server.",
    );
    expect(screen.queryByText(/km\/s/)).not.toBeInTheDocument();
    expect(screen.queryByText(/quiet|storm|active/)).not.toBeInTheDocument();
    expect(screen.getByText(/cosmic ray flux — No neutron-monitor/)).toBeInTheDocument();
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

  it("clears a prior error banner when a later load succeeds", async () => {
    apiMock.spaceWeatherCurrent.mockRejectedValueOnce(new Error("feed down"));
    const { rerender } = render(<SpaceWeatherPage />);
    expect(await screen.findByText("feed down")).toBeInTheDocument();

    authState.user = { id: "2", email: "second@b.c", display_name: "Second" };
    apiMock.spaceWeatherCurrent.mockResolvedValueOnce(MEASURED);
    rerender(<SpaceWeatherPage />);

    expect(await screen.findByText("1.33")).toBeInTheDocument();
    expect(screen.queryByText("feed down")).not.toBeInTheDocument();
  });

  it("discards a stale measurement that resolves after a newer load", async () => {
    let resolveFirst!: (value: SpaceWeather) => void;
    const first = new Promise<SpaceWeather>((resolve) => {
      resolveFirst = resolve;
    });
    apiMock.spaceWeatherCurrent.mockReturnValueOnce(first);

    const { rerender } = render(<SpaceWeatherPage />);
    await waitFor(() => expect(apiMock.spaceWeatherCurrent).toHaveBeenCalledTimes(1));

    authState.user = { id: "2", email: "second@b.c", display_name: "Second" };
    apiMock.spaceWeatherCurrent.mockResolvedValueOnce(MEASURED);
    rerender(<SpaceWeatherPage />);
    expect(await screen.findByText("1.33")).toBeInTheDocument();

    await act(async () => {
      resolveFirst(UNAVAILABLE);
      await first;
    });

    expect(screen.getByText("1.33")).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("discards a stale failure that rejects after a newer load", async () => {
    let rejectFirst!: (reason?: unknown) => void;
    const first = new Promise<SpaceWeather>((_, reject) => {
      rejectFirst = reject;
    });
    apiMock.spaceWeatherCurrent.mockReturnValueOnce(first);

    const { rerender } = render(<SpaceWeatherPage />);
    await waitFor(() => expect(apiMock.spaceWeatherCurrent).toHaveBeenCalledTimes(1));

    authState.user = { id: "2", email: "second@b.c", display_name: "Second" };
    apiMock.spaceWeatherCurrent.mockResolvedValueOnce(MEASURED);
    rerender(<SpaceWeatherPage />);
    expect(await screen.findByText("1.33")).toBeInTheDocument();

    await act(async () => {
      rejectFirst(new Error("stale outage"));
      await first.catch(() => undefined);
    });

    expect(screen.queryByText("stale outage")).not.toBeInTheDocument();
    expect(screen.getByText("1.33")).toBeInTheDocument();
  });
});
