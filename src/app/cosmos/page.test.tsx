// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the cosmic-map screen
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CosmicBody, CosmicStatistics, GalacticPosition } from "@/lib/api";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "1", email: "a@b.c", display_name: "Tester" } as
    | { id: string; email: string; display_name: string }
    | null,
  hydrated: true,
}));
const apiMock = vi.hoisted(() => ({
  cosmicStatistics: vi.fn(),
  cosmicGalacticPosition: vi.fn(),
  cosmicMetronome: vi.fn(),
  cosmicBodies: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: authState.user, hydrated: authState.hydrated, logout: vi.fn() }),
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/lib/api", () => ({ api: apiMock }));

import CosmosPage from "./page";

const STATS: CosmicStatistics = {
  total_bodies: 44,
  by_type: { star: 24, galaxy: 5, pulsar: 2 },
  by_scale: { stellar: 31, galactic: 6 },
  pulsars: 5,
  frequency_mappings: 44,
  royal_stars: 4,
};

const GALACTIC: GalacticPosition = {
  distance_from_center_ly: 26000,
  galactic_longitude: 0,
  galactic_latitude: 0,
  spiral_arm: "Orion-Cygnus Arm (Orion Spur)",
  local_environment: "Local Bubble",
  velocity_around_center_kms: 220,
  orbital_period_my: 225,
  position_in_supercluster: "Virgo Supercluster / Laniakea",
  movement_toward: "Great Attractor",
};

function body(over: Partial<CosmicBody>): CosmicBody {
  return {
    key: "sirius",
    name: "Sirius (Alpha Canis Majoris)",
    type: "star",
    scale: "stellar",
    equatorial: { ra_hours: 6.752, ra_degrees: 101.28, dec_degrees: -16.716 },
    ecliptic_longitude: 104.07,
    ecliptic_latitude: -39.6,
    zodiac_sign: "Cancer",
    degree_in_sign: 14.07,
    distance_ly: 8.6,
    magnitude: -1.46,
    frequency_hz: 50.0,
    description: "The Dog Star",
    properties: {},
    ...over,
  };
}

beforeEach(() => {
  router.replace.mockReset();
  authState.user = { id: "1", email: "a@b.c", display_name: "Tester" };
  authState.hydrated = true;
  apiMock.cosmicStatistics.mockReset().mockResolvedValue(STATS);
  apiMock.cosmicGalacticPosition.mockReset().mockResolvedValue(GALACTIC);
  apiMock.cosmicMetronome.mockReset().mockResolvedValue({ frequencies: [0.75, 30.23] });
  apiMock.cosmicBodies.mockReset().mockResolvedValue({
    count: 1,
    bodies: [body({})],
    disclaimer: "x",
  });
});
afterEach(() => cleanup());

describe("CosmosPage", () => {
  it("redirects to /login when there is no user", () => {
    authState.user = null;
    render(<CosmosPage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("waits for hydration", () => {
    authState.user = null;
    authState.hydrated = false;
    render(<CosmosPage />);
    expect(router.replace).not.toHaveBeenCalled();
    expect(screen.getByText("Loading…")).toBeInTheDocument();
  });

  it("renders the galactic position, statistics, metronome and body list", async () => {
    render(<CosmosPage />);
    expect(await screen.findByText("44 bodies")).toBeInTheDocument();
    expect(screen.getByText("26,000 ly")).toBeInTheDocument();
    expect(screen.getByText("220 km/s")).toBeInTheDocument();
    expect(screen.getByText(/Orion-Cygnus/)).toBeInTheDocument();
    expect(screen.getByText("30.23 Hz")).toBeInTheDocument();
    expect(screen.getByText("Sirius (Alpha Canis Majoris)")).toBeInTheDocument();
    expect(screen.getByText("14.1° Cancer")).toBeInTheDocument();
    expect(screen.getByText("50 Hz")).toBeInTheDocument();
  });

  it("filters the catalogue by body type", async () => {
    render(<CosmosPage />);
    await screen.findByText("44 bodies");
    // The type chips come from the statistics by_type keys.
    const galaxyChip = await screen.findByRole("button", { name: "galaxy" });
    apiMock.cosmicBodies.mockResolvedValueOnce({
      count: 1,
      bodies: [
        body({
          key: "andromeda",
          name: "Andromeda Galaxy (M31)",
          type: "galaxy",
          zodiac_sign: "Aries",
          degree_in_sign: 27.0,
          frequency_hz: 0.1,
        }),
      ],
      disclaimer: "x",
    });
    const user = userEvent.setup();
    await user.click(galaxyChip);
    await waitFor(() =>
      expect(apiMock.cosmicBodies).toHaveBeenLastCalledWith("galaxy"),
    );
    expect(await screen.findByText("Andromeda Galaxy (M31)")).toBeInTheDocument();
    expect(galaxyChip).toHaveAttribute("aria-pressed", "true");
  });

  it("requests the unfiltered catalogue for the All chip", async () => {
    render(<CosmosPage />);
    await screen.findByText("44 bodies");
    await waitFor(() =>
      expect(apiMock.cosmicBodies).toHaveBeenCalledWith(undefined),
    );
  });

  it("surfaces a load failure", async () => {
    apiMock.cosmicStatistics.mockRejectedValueOnce(new Error("catalogue down"));
    render(<CosmosPage />);
    expect(await screen.findByText("catalogue down")).toBeInTheDocument();
  });

  it("falls back to a generic message on a non-Error failure", async () => {
    apiMock.cosmicBodies.mockReset().mockRejectedValue("x");
    render(<CosmosPage />);
    expect(await screen.findByText("Could not load the cosmic map")).toBeInTheDocument();
  });
});
