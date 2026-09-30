// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the COSMIC "Sky" view.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SkyQuery } from "@/lib/cosmic-sky-api";
import type { CosmicRecord } from "@/lib/api";
import { SNAPSHOT, deferred } from "./sky-fixtures";

const skyApi = vi.hoisted(() => ({ sky: vi.fn() }));
vi.mock("@/lib/cosmic-sky-api", () => ({ cosmicSkyApi: skyApi }));

import { SkyView, availableTimeZones, browserTimeZone, utcMinute } from "./SkyView";

const NOW = Date.UTC(2026, 2, 21, 12, 0);

function lastQuery(): SkyQuery {
  return skyApi.sky.mock.lastCall?.[0] as SkyQuery;
}

async function renderInUtc(onLearn?: (id: string) => void) {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  render(<SkyView onLearn={onLearn} />);
  await user.selectOptions(screen.getByLabelText("Time zone"), "UTC");
  await waitFor(() => expect(lastQuery().at).toBe("2026-03-21T12:00:00+00:00"));
  return user;
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(NOW);
  skyApi.sky.mockReset().mockResolvedValue(SNAPSHOT);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("SkyView", () => {
  it("shows the selected body's actual coordinate scope and unknown uncertainty", async () => {
    const record: CosmicRecord = {
      schema_id: "fluctara.cosmic-record.v1",
      record_id: "ephemeris:sun:test",
      subject_id: "sun",
      layer: "computed_ephemeris",
      source_id: "fluctara.ephemeris.approximate.v1",
      time: {
        epoch: SNAPSHOT.moment,
        time_scale: "utc",
        observed_at: SNAPSHOT.moment,
        valid_from: null,
        valid_until: null,
      },
      coordinates: [{
        frame: "geocentric_apparent_ecliptic_of_date",
        kind: "ecliptic_longitude",
        epoch: SNAPSHOT.moment,
        right_ascension_hours: null,
        declination_degrees: null,
        longitude_degrees: 0.88,
        latitude_degrees: null,
        observer: null,
        uncertainty_status: "unknown",
        uncertainty_arcsec: null,
      }],
      transformations: [{
        algorithm: "JPL elements to geocentric apparent longitude of date",
        version: "fluctara-approximate-v1",
        input_frame: "heliocentric_mean_ecliptic_j2000",
        output_frame: "geocentric_apparent_ecliptic_of_date",
        parameters: { observer: "earth_geocentre" },
      }],
      astronomical_data: { observer: "earth_geocentre" },
      interpretive_data: null,
      freshness: {
        generated_at: SNAPSHOT.moment,
        valid_until: null,
        cache_status: "immutable_snapshot",
        availability: "available",
        offline_available: false,
        availability_reason: null,
        fallback_used: false,
        fallback_reason: null,
      },
      provenance_note: "Computed source-bound longitude; latitude and calibrated uncertainty absent.",
    };
    skyApi.sky.mockResolvedValue({
      ...SNAPSHOT,
      bodies: SNAPSHOT.bodies.map((body) => body.body === "sun" ? { ...body, record } : body),
    });
    const user = await renderInUtc();
    const table = await screen.findByRole("table", { name: "Positions of the chart bodies" });
    await user.click(within(table).getByRole("button", { name: /Sun/ }));
    const note = screen.getByRole("note");
    expect(note).toHaveTextContent("from Earth's centre");
    expect(note).toHaveTextContent("Latitude is not supplied");
    expect(note).toHaveTextContent("Per-body numerical uncertainty is not quantified");
    expect(note).toHaveTextContent("JPL elements to geocentric apparent longitude of date");
  });

  it("loads the sky for now and renders every panel", async () => {
    await renderInUtc();
    expect(lastQuery()).toEqual({ at: "2026-03-21T12:00:00+00:00", includeMinor: true });
    expect(await screen.findByRole("img", { name: /Sky at 2026-03-21 12:00 UTC/ })).toBeInTheDocument();
    expect(screen.getByText("Waxing crescent")).toBeInTheDocument();
    expect(screen.getByText(/Approximate ephemeris/)).toBeInTheDocument();
    expect(screen.getByText("Grand Trine: sun, mars, jupiter")).toBeInTheDocument();
    expect(screen.getByText("Regulus")).toBeInTheDocument();
    expect(screen.getByText(SNAPSHOT.disclaimer)).toBeInTheDocument();
  });

  it("selects and deselects a body from the wheel", async () => {
    const user = await renderInUtc();
    const mars = await screen.findByRole("button", { name: "Mars, 0°30′ Leo, retrograde" });
    await user.click(mars);
    expect(screen.getByRole("heading", { name: "Aspects of the selected body" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Mars, 0°30′ Leo, retrograde" }));
    expect(screen.getByRole("heading", { name: "Aspects" })).toBeInTheDocument();
    await user.click(within(screen.getByRole("table", { name: "Positions of the chart bodies" })).getByRole("button", { name: "Mars" }));
    expect(screen.getByRole("heading", { name: "Aspects of the selected body" })).toBeInTheDocument();
  });

  it("links the selected body and the phase to their Learn entries", async () => {
    const learn = vi.fn();
    const user = await renderInUtc(learn);
    await user.click(await screen.findByRole("button", { name: "Mars, 0°30′ Leo, retrograde" }));
    const links = screen.getByRole("navigation", { name: "Learn about Mars" });
    await user.click(within(links).getByRole("button", { name: "Leo" }));
    expect(learn).toHaveBeenCalledWith("sign:leo");
    await user.click(within(links).getByRole("button", { name: "Trine" }));
    expect(learn).toHaveBeenCalledWith("aspect:trine");
    await user.click(screen.getByRole("button", { name: "Learn about this phase" }));
    expect(learn).toHaveBeenCalledWith("lunar_phase:waxing_crescent");
  });

  it("steps through time and returns to now", async () => {
    const user = await renderInUtc();
    let finish: (value: typeof SNAPSHOT) => void = () => undefined;
    skyApi.sky.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await user.click(screen.getByRole("button", { name: "−1 hour" }));
    await waitFor(() => expect(lastQuery().at).toBe("2026-03-21T11:00:00+00:00"));
    // The previous snapshot stays visible, marked busy, until the new one arrives.
    expect(screen.getByRole("img", { name: /Sky at/ }).closest("[aria-busy]")).toHaveAttribute(
      "aria-busy",
      "true",
    );
    await act(async () => finish(SNAPSHOT));
    expect(screen.getByRole("button", { name: "Now" })).toHaveAttribute("aria-pressed", "false");
    await user.click(screen.getByRole("button", { name: "+1 day" }));
    await waitFor(() => expect(lastQuery().at).toBe("2026-03-22T11:00:00+00:00"));
    await user.click(screen.getByRole("button", { name: "Now" }));
    await waitFor(() => expect(lastQuery().at).toBe("2026-03-21T12:00:00+00:00"));
    expect(screen.getByRole("button", { name: "Now" })).toHaveAttribute("aria-pressed", "true");
  });

  it("keeps only the newest answer and says which moment is shown", async () => {
    const user = await renderInUtc();
    expect(await screen.findByText("Current: 2026-03-21 12:00 UTC")).toBeInTheDocument();
    const slow = deferred<typeof SNAPSHOT>();
    const fast = deferred<typeof SNAPSHOT>();
    skyApi.sky.mockReturnValueOnce(slow.promise).mockReturnValueOnce(fast.promise);
    await user.click(screen.getByRole("button", { name: "−1 hour" }));
    await waitFor(() => expect(lastQuery().at).toBe("2026-03-21T11:00:00+00:00"));
    expect(screen.getByText("Calculating 2026-03-21 11:00 UTC…")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "−1 hour" }));
    await waitFor(() => expect(lastQuery().at).toBe("2026-03-21T10:00:00+00:00"));
    await act(async () => fast.resolve({ ...SNAPSHOT, moment: "2026-03-21T10:00:00Z" }));
    expect(screen.getByRole("img", { name: /^Sky at 2026-03-21 10:00 UTC/ })).toBeInTheDocument();
    await act(async () => slow.resolve({ ...SNAPSHOT, moment: "2026-03-21T11:00:00Z" }));
    expect(screen.getByRole("img", { name: /^Sky at 2026-03-21 10:00 UTC/ })).toBeInTheDocument();
    expect(screen.getByText("Current: 2026-03-21 10:00 UTC")).toBeInTheDocument();

    const older = deferred<typeof SNAPSHOT>();
    skyApi.sky.mockReturnValueOnce(older.promise).mockRejectedValueOnce(new Error("backend down"));
    await user.click(screen.getByRole("button", { name: "−1 hour" }));
    await waitFor(() => expect(lastQuery().at).toBe("2026-03-21T09:00:00+00:00"));
    await user.click(screen.getByRole("button", { name: "−1 hour" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("backend down");
    expect(
      screen.getByText("Showing 2026-03-21 10:00 UTC: the latest request failed."),
    ).toBeInTheDocument();
    await act(async () => older.reject(new Error("late")));
    expect(screen.getByRole("alert")).toHaveTextContent("backend down");
    expect(utcMinute("2026-03-21T10:00:59Z")).toBe("2026-03-21 10:00 UTC");
  });

  it("keeps calculating the last valid moment while the entered one is invalid", async () => {
    const user = await renderInUtc();
    await screen.findByText("Current: 2026-03-21 12:00 UTC");
    const pending = deferred<typeof SNAPSHOT>();
    skyApi.sky.mockReturnValueOnce(pending.promise);
    await user.click(screen.getByRole("button", { name: "+1 hour" }));
    await waitFor(() => expect(lastQuery().at).toBe("2026-03-21T13:00:00+00:00"));
    fireEvent.change(screen.getByLabelText("Date and time"), { target: { value: "" } });
    expect(await screen.findByText("Calculating the sky…")).toBeInTheDocument();
    await act(async () => pending.resolve({ ...SNAPSHOT, moment: "2026-03-21T13:00:00Z" }));
    expect(screen.getByText("Showing 2026-03-21 13:00 UTC: the latest request failed.")).toBeInTheDocument();
  });

  it("follows the clock while live", async () => {
    await renderInUtc();
    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    await waitFor(() => expect(lastQuery().at).toBe("2026-03-21T12:01:00+00:00"));
  });

  it("casts for a valid place with the chosen house system", async () => {
    const user = await renderInUtc();
    expect(screen.getByLabelText("House system")).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: "Cast for a place" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Latitude must be between");
    await user.type(screen.getByLabelText("Latitude"), "48.15");
    await user.type(screen.getByLabelText("Longitude (east positive)"), "17.11");
    await waitFor(() =>
      expect(lastQuery()).toEqual({
        at: "2026-03-21T12:00:00+00:00",
        latitude: 48.15,
        longitude: 17.11,
        houseSystem: "placidus",
        includeMinor: true,
      }),
    );
    await user.selectOptions(screen.getByLabelText("House system"), "whole_sign");
    await waitFor(() => expect(lastQuery().houseSystem).toBe("whole_sign"));
    await user.clear(screen.getByLabelText("Latitude"));
    await user.type(screen.getByLabelText("Latitude"), "95");
    expect(await screen.findByRole("alert")).toHaveTextContent("Latitude must be between");
  });

  it("drops minor aspects on request", async () => {
    const user = await renderInUtc();
    await user.click(screen.getByRole("checkbox", { name: "Minor aspects" }));
    await waitFor(() => expect(lastQuery().includeMinor).toBe(false));
  });

  it("reports an invalid moment and recovers through retry", async () => {
    const user = await renderInUtc();
    const calls = skyApi.sky.mock.calls.length;
    fireEvent.change(screen.getByLabelText("Date and time"), { target: { value: "" } });
    expect(await screen.findByRole("alert")).toHaveTextContent("Enter a valid date and time");
    await user.click(screen.getByRole("button", { name: "−1 day" }));
    expect(skyApi.sky.mock.calls.length).toBe(calls);
    fireEvent.change(screen.getByLabelText("Date and time"), {
      target: { value: "2026-03-20T08:00" },
    });
    await waitFor(() => expect(lastQuery().at).toBe("2026-03-20T08:00:00+00:00"));
  });

  it("shows request failures and retries them", async () => {
    skyApi.sky.mockRejectedValueOnce(new Error("backend down"));
    render(<SkyView />);
    expect(await screen.findByRole("alert")).toHaveTextContent("backend down");
    skyApi.sky.mockRejectedValueOnce("opaque");
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(
      screen.getByRole("button", { name: "Retry" }),
    );
    expect(await screen.findByText("Could not load the sky")).toBeInTheDocument();
  });

  it("shows a loading placeholder before the first snapshot", async () => {
    skyApi.sky.mockReturnValue(new Promise(() => undefined));
    render(<SkyView />);
    expect(await screen.findByLabelText("Loading the sky")).toBeInTheDocument();
  });

  it("explains skipped and repeated clock times", async () => {
    const user = await renderInUtc();
    await user.selectOptions(screen.getByLabelText("Time zone"), "Europe/Bratislava");
    fireEvent.change(screen.getByLabelText("Date and time"), {
      target: { value: "2026-03-29T02:30" },
    });
    expect(await screen.findByText(/skipped by a daylight-saving change/)).toBeInTheDocument();
    await waitFor(() => expect(lastQuery().at).toBe("2026-03-29T03:30:00+02:00"));
    fireEvent.change(screen.getByLabelText("Date and time"), {
      target: { value: "2026-10-25T02:30" },
    });
    expect(await screen.findByText(/occurs twice/)).toBeInTheDocument();
    // Not live: a zone change keeps the entered clock time.
    await user.selectOptions(screen.getByLabelText("Time zone"), "UTC");
    await waitFor(() => expect(lastQuery().at).toBe("2026-10-25T02:30:00+00:00"));
  });

  it("uses the device location only when asked and reports failures", async () => {
    const user = await renderInUtc();
    vi.stubGlobal("navigator", { ...navigator, geolocation: undefined });
    await user.click(screen.getByRole("button", { name: "Use my location" }));
    expect(screen.getByText("Location is not available in this browser")).toBeInTheDocument();

    const getCurrentPosition = vi.fn(
      (success: (position: { coords: { latitude: number; longitude: number } }) => void) =>
        success({ coords: { latitude: 48.14816, longitude: 17.10674 } }),
    );
    vi.stubGlobal("navigator", { ...navigator, geolocation: { getCurrentPosition } });
    await user.click(screen.getByRole("button", { name: "Use my location" }));
    expect(screen.getByText(/not stored/)).toBeInTheDocument();
    await waitFor(() => expect(lastQuery()).toMatchObject({ latitude: 48.1482, longitude: 17.1067 }));

    vi.stubGlobal("navigator", {
      ...navigator,
      geolocation: { getCurrentPosition: (_: unknown, failure: () => void) => failure() },
    });
    await user.click(screen.getByRole("button", { name: "Use my location" }));
    expect(screen.getByText("Location permission was not granted")).toBeInTheDocument();
  });
});

describe("time-zone helpers", () => {
  it("always offers the current zone and UTC", () => {
    expect(availableTimeZones("Mars/Olympus").slice(0, 2)).toEqual(["Mars/Olympus", "UTC"]);
    expect(availableTimeZones("UTC").filter((zone) => zone === "UTC")).toHaveLength(1);
    vi.stubGlobal("Intl", { ...Intl, supportedValuesOf: undefined });
    expect(availableTimeZones("Europe/Bratislava")).toEqual(["Europe/Bratislava", "UTC"]);
    vi.unstubAllGlobals();
    expect(browserTimeZone()).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
  });
});
