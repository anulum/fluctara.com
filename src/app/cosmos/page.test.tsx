// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the interactive COSMIC observatory screen.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  CosmicBody,
  CosmicRecord,
  CosmicSource,
  CosmicStatistics,
  GalacticPosition,
} from "@/lib/api";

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
  cosmicProvenanceSources: vi.fn(),
  cosmicProvenanceRecords: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: authState.user, hydrated: authState.hydrated, logout: vi.fn() }),
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/lib/api", () => ({ api: apiMock }));
vi.mock("./SkyView", () => ({
  SkyView: ({ onLearn }: { onLearn: (id: string) => void }) => (
    <div>
      <p>Sky view stub</p>
      <button type="button" onClick={() => onLearn("sign:leo")}>
        Learn from the sky
      </button>
    </div>
  ),
}));
vi.mock("./LearnView", () => ({
  LearnView: ({ entryId, onSelect }: { entryId: string | null; onSelect: (id: string | null) => void }) => (
    <div>
      <p>Learn view stub {entryId ?? "overview"}</p>
      <button type="button" onClick={() => onSelect(null)}>
        Learn overview
      </button>
    </div>
  ),
}));
vi.mock("./NatalView", () => ({ NatalView: () => <p>Natal view stub</p> }));
vi.mock("./MoonView", () => ({ MoonView: () => <p>Moon view stub</p> }));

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

const SOURCE: CosmicSource = {
  schema_id: "fluctara.cosmic-source.v1",
  source_id: "fluctara.extended-catalogue.v1",
  layer: "astronomical_catalogue",
  kind: "catalogue",
  label: "Fluctara extended offline cosmic catalogue",
  version: "1",
  source_uri: "urn:fluctara:test",
  licence: "unknown",
  attribution: "test",
  provenance_status: "unverified",
  retrieved_at: null,
  offline_snapshot: true,
  notes: "test",
};

function body(over: Partial<CosmicBody> = {}): CosmicBody {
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
    frequency_hz: 50,
    description: "The Dog Star",
    properties: {},
    provenance_record_refs: { astronomical_catalogue: "catalogue:sirius:j2000" },
    ...over,
  };
}

function record(over: Partial<CosmicRecord> = {}): CosmicRecord {
  return {
    schema_id: "fluctara.cosmic-record.v1",
    record_id: "catalogue:sirius:j2000",
    subject_id: "sirius",
    layer: "astronomical_catalogue",
    source_id: SOURCE.source_id,
    time: {
      epoch: "J2000.0",
      time_scale: "tt",
      observed_at: null,
      valid_from: null,
      valid_until: null,
    },
    coordinates: [],
    transformations: [],
    astronomical_data: { name: "Sirius" },
    interpretive_data: null,
    freshness: {
      generated_at: "2026-07-30T00:00:00Z",
      valid_until: null,
      cache_status: "immutable_snapshot",
      availability: "cached_offline",
      offline_available: true,
      availability_reason: null,
      fallback_used: false,
      fallback_reason: null,
    },
    provenance_note: "Offline J2000 snapshot.",
    ...over,
  };
}

const WEATHER_UNAVAILABLE = record({
  record_id: "availability:space-weather:unconfigured:v1",
  subject_id: "space-weather-provider",
  layer: "space_weather_measurement",
  source_id: "fluctara.space-weather.unconfigured.v1",
  freshness: {
    ...record().freshness,
    availability: "unavailable",
    offline_available: false,
    availability_reason: "No licensed provider is configured.",
  },
  provenance_note: "No provider.",
});

beforeEach(() => {
  router.replace.mockReset();
  authState.user = { id: "1", email: "a@b.c", display_name: "Tester" };
  authState.hydrated = true;
  window.history.replaceState(null, "", "/cosmos?view=deep-sky");
  Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
  });
  apiMock.cosmicStatistics.mockReset().mockResolvedValue(STATS);
  apiMock.cosmicGalacticPosition.mockReset().mockResolvedValue(GALACTIC);
  apiMock.cosmicMetronome.mockReset().mockResolvedValue({ frequencies: [0.75, 30.23] });
  apiMock.cosmicBodies.mockReset().mockResolvedValue({
    count: 1,
    bodies: [body()],
    disclaimer: "x",
  });
  apiMock.cosmicProvenanceSources.mockReset().mockResolvedValue({
    count: 1,
    sources: [SOURCE],
  });
  apiMock.cosmicProvenanceRecords.mockReset().mockImplementation(
    (layer?: string, subject?: string) => {
      if (layer === "space_weather_measurement") {
        return Promise.resolve({ count: 1, records: [WEATHER_UNAVAILABLE] });
      }
      if (layer === "computed_ephemeris") return Promise.resolve({ count: 0, records: [] });
      if (subject === "sirius") return Promise.resolve({ count: 1, records: [record()] });
      return Promise.resolve({ count: 0, records: [] });
    },
  );
});

afterEach(() => cleanup());

describe("CosmosPage", () => {
  it("redirects to login when there is no confirmed user", () => {
    authState.user = null;
    render(<CosmosPage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("waits for authentication hydration", () => {
    authState.user = null;
    authState.hydrated = false;
    render(<CosmosPage />);
    expect(router.replace).not.toHaveBeenCalled();
    expect(screen.getByText("Loading…")).toBeInTheDocument();
  });

  it("renders the wheel, provider truth, source custody, and table alternative", async () => {
    render(<CosmosPage />);
    expect(await screen.findByRole("heading", { name: "COSMIC observatory" })).toBeInTheDocument();
    expect(await screen.findByText("1 visible · 44 total")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /Interactive ecliptic sky wheel/ })).toBeInTheDocument();
    expect(screen.getByText("No licensed provider is configured.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Accessible catalogue table" })).toBeInTheDocument();
    expect(screen.getByText("26,000 ly")).toBeInTheDocument();
    expect(await screen.findByText("Offline J2000 snapshot.")).toBeInTheDocument();
  });

  it("filters by type and writes the selection into a shareable URL", async () => {
    apiMock.cosmicBodies.mockResolvedValueOnce({
      count: 1,
      bodies: [body({ key: "andromeda", name: "Andromeda Galaxy (M31)", type: "galaxy" })],
      disclaimer: "x",
    });
    render(<CosmosPage />);
    await screen.findByText("1 visible · 44 total");
    await userEvent.selectOptions(screen.getByLabelText("Body type"), "galaxy");
    await waitFor(() => expect(apiMock.cosmicBodies).toHaveBeenLastCalledWith("galaxy"));
    await waitFor(() => expect(window.location.search).toContain("type=galaxy"));
  });

  it("toggles cultural labels and preserves layers in the URL", async () => {
    render(<CosmosPage />);
    const cultural = await screen.findByRole("checkbox", { name: /Cultural interpretation/ });
    await userEvent.click(cultural);
    expect(cultural).toBeChecked();
    expect(screen.getByText("Ari")).toBeInTheDocument();
    await waitFor(() => expect(window.location.search).toContain("cultural_interpretation"));
  });

  it("copies the exact shareable view URL", async () => {
    render(<CosmosPage />);
    await screen.findByText("1 visible · 44 total");
    await userEvent.click(screen.getByRole("button", { name: "Copy view link" }));
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(window.location.href);
    expect(screen.getByText("View link copied")).toBeInTheDocument();
  });

  it("announces offline fallback without hiding the cached map", async () => {
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
    render(<CosmosPage />);
    expect(await screen.findByText(/Offline. The currently loaded J2000 snapshot/)).toBeInTheDocument();
    expect(await screen.findByRole("img", { name: /Interactive ecliptic sky wheel/ })).toBeInTheDocument();
  });

  it("opens on the Sky view without loading the catalogue, and switches tabs", async () => {
    window.history.replaceState(null, "", "/cosmos");
    render(<CosmosPage />);
    expect(await screen.findByText("Sky view stub")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sky" })).toHaveAttribute("aria-current", "page");
    expect(apiMock.cosmicStatistics).not.toHaveBeenCalled();
    expect(apiMock.cosmicBodies).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Deep sky" }));
    expect(await screen.findByText("1 visible · 44 total")).toBeInTheDocument();
    expect(screen.queryByText("Sky view stub")).toBeNull();
    await waitFor(() => expect(window.location.search).toContain("view=deep-sky"));
    await userEvent.click(screen.getByRole("button", { name: "Natal chart" }));
    expect(await screen.findByText("Natal view stub")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Moon" }));
    expect(await screen.findByText("Moon view stub")).toBeInTheDocument();
    await waitFor(() => expect(window.location.search).toContain("view=moon"));
    await userEvent.click(screen.getByRole("button", { name: "Sky" }));
    await waitFor(() => expect(window.location.search).not.toContain("view="));
  });

  it("opens a Learn entry from another view and returns to the overview", async () => {
    window.history.replaceState(null, "", "/cosmos");
    const scrollTo = vi.fn();
    vi.stubGlobal("scrollTo", scrollTo);
    render(<CosmosPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Learn from the sky" }));
    expect(await screen.findByText("Learn view stub sign:leo")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Learn" })).toHaveAttribute("aria-current", "page");
    expect(scrollTo).toHaveBeenCalledWith({ top: 0 });
    await waitFor(() => expect(window.location.search).toBe("?view=learn&entry=sign%3Aleo"));
    await userEvent.click(screen.getByRole("button", { name: "Learn overview" }));
    expect(await screen.findByText("Learn view stub overview")).toBeInTheDocument();
    await waitFor(() => expect(window.location.search).toBe("?view=learn"));
    vi.unstubAllGlobals();
  });

  it("marks stale and simulated records and falls back to the provenance note", async () => {
    apiMock.cosmicProvenanceRecords.mockImplementation((layer?: string, subject?: string) => {
      if (layer === "space_weather_measurement") {
        return Promise.resolve({
          count: 1,
          records: [
            {
              ...WEATHER_UNAVAILABLE,
              freshness: { ...WEATHER_UNAVAILABLE.freshness, availability_reason: null },
            },
          ],
        });
      }
      if (subject === "sirius") {
        return Promise.resolve({
          count: 2,
          records: [
            record({ freshness: { ...record().freshness, availability: "stale" } }),
            record({
              record_id: "synthetic:sirius",
              freshness: { ...record().freshness, availability: "simulated" },
            }),
          ],
        });
      }
      return Promise.resolve({ count: 0, records: [] });
    });
    render(<CosmosPage />);
    expect(await screen.findByText("stale")).toHaveClass("text-amber-300");
    expect(screen.getByText("simulated")).toHaveClass("text-violet-300");
    expect(screen.getByText("No provider.")).toBeInTheDocument();
  });

  it("keeps the view controls in the shareable URL and selects from wheel and table", async () => {
    render(<CosmosPage />);
    await screen.findByText("1 visible · 44 total");
    fireEvent.change(screen.getByLabelText("Exploration date"), { target: { value: "2026-01-02" } });
    fireEvent.change(screen.getByLabelText("Observer latitude"), { target: { value: "48.15" } });
    fireEvent.change(screen.getByLabelText("Observer longitude"), { target: { value: "17.11" } });
    fireEvent.change(screen.getByLabelText(/Wheel rotation/), { target: { value: "30" } });
    await waitFor(() => {
      expect(window.location.search).toContain("at=2026-01-02");
      expect(window.location.search).toContain("lat=48.15");
      expect(window.location.search).toContain("lon=17.11");
      expect(window.location.search).toContain("rotation=30");
    });
    await userEvent.click(screen.getByRole("button", { name: /Sirius.*degrees/ }));
    await userEvent.click(screen.getByRole("button", { name: "Sirius (Alpha Canis Majoris)" }));
    expect(screen.getByRole("button", { name: "Sirius (Alpha Canis Majoris)" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("restores the default layer when every layer is switched off", async () => {
    render(<CosmosPage />);
    const catalogue = await screen.findByRole("checkbox", { name: /Astronomical catalogue/ });
    await userEvent.click(catalogue);
    expect(catalogue).toBeChecked();
  });

  it("explains an empty body type and a failed copy", async () => {
    apiMock.cosmicBodies.mockResolvedValue({ count: 0, bodies: [], disclaimer: "x" });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error("denied")) },
    });
    render(<CosmosPage />);
    expect(await screen.findByText(/No catalogue bodies match this view/)).toBeInTheDocument();
    expect(screen.getByText("Select a plotted body or table row.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Copy view link" }));
    expect(await screen.findByText(/Copy unavailable/)).toBeInTheDocument();
  });

  it("tracks connectivity and reports non-error failures", async () => {
    apiMock.cosmicStatistics.mockRejectedValueOnce("opaque");
    render(<CosmosPage />);
    expect(await screen.findByText(/Could not load COSMIC data/)).toBeInTheDocument();
    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    expect(await screen.findByText(/Offline. The currently loaded/)).toBeInTheDocument();
    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    await waitFor(() => expect(screen.queryByText(/Offline. The currently loaded/)).toBeNull());
  });

  it("describes the selected body with physical facts but not cultural annotations", async () => {
    apiMock.cosmicBodies.mockResolvedValue({
      count: 1,
      bodies: [
        body({
          key: "vela_pulsar",
          name: "Vela Pulsar",
          type: "pulsar",
          magnitude: null,
          distance_ly: 936,
          description: "",
          properties: { period_ms: 89.328, zodiac_tradition: "4° Virgo" },
        }),
      ],
      disclaimer: "x",
    });
    render(<CosmosPage />);
    expect(await screen.findByText("Rotation period")).toBeInTheDocument();
    expect(screen.getByText("89.328 ms")).toBeInTheDocument();
    expect(screen.getByText("936 ly")).toBeInTheDocument();
    expect(screen.getByText("Not applicable")).toBeInTheDocument();
    expect(screen.queryByText("4° Virgo")).toBeNull();
    expect(screen.getByText("Local Bubble")).toBeInTheDocument();
    expect(screen.getByText("225 million years")).toBeInTheDocument();
    expect(
      screen.getByRole("list", { name: "Pulsar timing reference frequencies" }),
    ).toHaveTextContent("30.23 Hz");
  });

  it("shows a recoverable load error and retries", async () => {
    apiMock.cosmicStatistics.mockRejectedValueOnce(new Error("catalogue down"));
    render(<CosmosPage />);
    expect(await screen.findByText(/catalogue down/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(apiMock.cosmicStatistics).toHaveBeenCalledTimes(2));
  });

  it("discards stale body provenance resolutions and rejections when switching bodies", async () => {
    const sirius = body({ key: "sirius", name: "Sirius (Alpha Canis Majoris)" });
    const andromeda = body({ key: "andromeda", name: "Andromeda Galaxy (M31)", type: "galaxy" });
    apiMock.cosmicBodies.mockResolvedValue({
      count: 2,
      bodies: [sirius, andromeda],
      disclaimer: "x",
    });

    let resolveSirius!: (v: { count: number; records: CosmicRecord[] }) => void;
    let rejectAndromeda!: (reason: unknown) => void;
    let andromedaCalls = 0;
    apiMock.cosmicProvenanceRecords.mockImplementation((layer?: string, subject?: string) => {
      if (layer === "space_weather_measurement") {
        return Promise.resolve({ count: 1, records: [WEATHER_UNAVAILABLE] });
      }
      if (layer === "computed_ephemeris") return Promise.resolve({ count: 0, records: [] });
      if (subject === "sirius") {
        return new Promise((res) => {
          resolveSirius = res;
        });
      }
      if (subject === "andromeda") {
        andromedaCalls += 1;
        if (andromedaCalls === 1) {
          return Promise.resolve({
            count: 1,
            records: [
              record({
                record_id: "catalogue:andromeda:j2000",
                subject_id: "andromeda",
                provenance_note: "Andromeda J2000 snapshot.",
              }),
            ],
          });
        }
        return new Promise((_res, rej) => {
          rejectAndromeda = rej;
        });
      }
      return Promise.resolve({ count: 0, records: [] });
    });

    const user = userEvent.setup();
    render(<CosmosPage />);
    await screen.findByText("2 visible · 44 total");

    // Switch to Andromeda while Sirius's provenance request is still in flight.
    await user.click(screen.getByRole("button", { name: "Andromeda Galaxy (M31)" }));
    expect(await screen.findByText("Andromeda J2000 snapshot.")).toBeInTheDocument();

    // Stale Sirius provenance resolves late — must not overwrite Andromeda's provenance.
    await act(async () => {
      resolveSirius({
        count: 1,
        records: [record({ provenance_note: "Stale Sirius provenance." })],
      });
      await Promise.resolve();
    });
    expect(screen.getByText("Andromeda J2000 snapshot.")).toBeInTheDocument();
    expect(screen.queryByText("Stale Sirius provenance.")).not.toBeInTheDocument();

    // Switch back to Sirius (triggers fresh Sirius request), then re-trigger Andromeda rejection
    // and switch away before Andromeda rejects.
    await user.click(screen.getByRole("button", { name: "Sirius (Alpha Canis Majoris)" }));
    // Frame-0 clearing: Andromeda's provenance is immediately hidden under Sirius.
    expect(screen.queryByText("Andromeda J2000 snapshot.")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Andromeda Galaxy (M31)" }));
    await waitFor(() => expect(andromedaCalls).toBe(2));
    await user.click(screen.getByRole("button", { name: "Sirius (Alpha Canis Majoris)" }));
    await act(async () => {
      rejectAndromeda(new Error("stale provenance error"));
      await Promise.resolve();
    });
    expect(screen.queryByText(/stale provenance error/)).not.toBeInTheDocument();
  });

  it("discards stale body-type filter and overview settlements across rapid switches and unmount", async () => {
    let resolveStar!: (v: { count: number; bodies: CosmicBody[]; disclaimer: string }) => void;
    let rejectPulsar!: (reason: unknown) => void;
    apiMock.cosmicBodies.mockImplementation((type?: string) => {
      if (type === "star") {
        return new Promise((res) => {
          resolveStar = res;
        });
      }
      if (type === "pulsar") {
        return new Promise((_res, rej) => {
          rejectPulsar = rej;
        });
      }
      if (type === "galaxy") {
        return Promise.resolve({
          count: 1,
          bodies: [body({ key: "andromeda", name: "Andromeda Galaxy (M31)", type: "galaxy" })],
          disclaimer: "x",
        });
      }
      return Promise.resolve({ count: 1, bodies: [body()], disclaimer: "x" });
    });

    const user = userEvent.setup();
    render(<CosmosPage />);
    await screen.findByText("1 visible · 44 total");

    await user.selectOptions(screen.getByLabelText("Body type"), "star");
    await user.selectOptions(screen.getByLabelText("Body type"), "galaxy");
    expect(await screen.findByRole("button", { name: "Andromeda Galaxy (M31)" })).toBeInTheDocument();

    await act(async () => {
      resolveStar({
        count: 1,
        bodies: [body({ key: "vega", name: "Vega (Alpha Lyrae)", type: "star" })],
        disclaimer: "x",
      });
      await Promise.resolve();
    });
    expect(screen.getByRole("button", { name: "Andromeda Galaxy (M31)" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Vega (Alpha Lyrae)" })).not.toBeInTheDocument();

    // Stale body-type rejection after switching back to galaxy is ignored.
    await user.selectOptions(screen.getByLabelText("Body type"), "pulsar");
    await user.selectOptions(screen.getByLabelText("Body type"), "galaxy");
    await act(async () => {
      rejectPulsar(new Error("stale pulsar failure"));
      await Promise.resolve();
    });
    expect(screen.queryByText(/stale pulsar failure/)).not.toBeInTheDocument();

    // Stale overview resolve and reject after unmounting are ignored.
    cleanup();
    apiMock.cosmicStatistics.mockClear();
    let resolveStats!: (v: CosmicStatistics) => void;
    apiMock.cosmicStatistics.mockImplementationOnce(
      () =>
        new Promise((res) => {
          resolveStats = res;
        }),
    );
    const first = render(<CosmosPage />);
    await waitFor(() => expect(apiMock.cosmicStatistics).toHaveBeenCalledTimes(1));
    first.unmount();
    await act(async () => {
      resolveStats(STATS);
      await Promise.resolve();
    });

    let rejectStats!: (reason: unknown) => void;
    apiMock.cosmicStatistics.mockImplementationOnce(
      () =>
        new Promise((_res, rej) => {
          rejectStats = rej;
        }),
    );
    const second = render(<CosmosPage />);
    await waitFor(() => expect(apiMock.cosmicStatistics).toHaveBeenCalledTimes(2));
    second.unmount();
    await act(async () => {
      rejectStats(new Error("late overview error"));
      await Promise.resolve();
    });

    // Active body-list and provenance rejections surface cleanly in the error banner.
    apiMock.cosmicBodies.mockRejectedValueOnce(new Error("bodies down"));
    const third = render(<CosmosPage />);
    expect(await screen.findByText(/bodies down/)).toBeInTheDocument();
    third.unmount();

    apiMock.cosmicBodies.mockResolvedValueOnce({ count: 1, bodies: [body()], disclaimer: "x" });
    apiMock.cosmicProvenanceRecords.mockImplementation((layer?: string, subject?: string) => {
      if (layer === "space_weather_measurement") {
        return Promise.resolve({ count: 1, records: [WEATHER_UNAVAILABLE] });
      }
      if (layer === "computed_ephemeris") return Promise.resolve({ count: 0, records: [] });
      if (subject === "sirius") return Promise.reject(new Error("provenance down"));
      return Promise.resolve({ count: 0, records: [] });
    });
    render(<CosmosPage />);
    expect(await screen.findByText(/provenance down/)).toBeInTheDocument();
  });
});
