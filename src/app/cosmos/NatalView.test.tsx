// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the COSMIC natal chart and transits view.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SkySnapshot, TransitsResult } from "@/lib/cosmic-sky-api";
import { PLACE, SNAPSHOT, deferred } from "./sky-fixtures";

const skyApi = vi.hoisted(() => ({ natal: vi.fn(), transits: vi.fn() }));
vi.mock("@/lib/cosmic-sky-api", () => ({ cosmicSkyApi: skyApi }));

import { NatalView } from "./NatalView";

const NATAL: SkySnapshot = {
  ...SNAPSHOT,
  moment: "1990-05-15T14:30:00Z",
  bodies: SNAPSHOT.bodies.map((body, index) => ({ ...body, house: index + 9 })),
  place: PLACE,
};

const TRANSITS: TransitsResult = {
  natal_moment: NATAL.moment,
  transit_moment: "2026-03-21T12:00:00Z",
  transits: [
    {
      transiting: "mars",
      natal: "sun",
      aspect: "square",
      orb: 2.5,
      applying: false,
      days_to_exact: 3.2,
      strength: 0.6,
      transit_longitude: 90,
      natal_longitude: 0.88,
    },
    {
      transiting: "moon",
      natal: "mars",
      aspect: "trine",
      orb: 0.4,
      applying: true,
      days_to_exact: 0.03,
      strength: 0.95,
      transit_longitude: 240,
      natal_longitude: 120.5,
    },
    {
      transiting: "sun",
      natal: "moon",
      aspect: "novile",
      orb: 1,
      applying: true,
      days_to_exact: 1,
      strength: 0.5,
      transit_longitude: 1,
      natal_longitude: 33,
    },
  ],
  natal_ephemeris: SNAPSHOT.ephemeris,
  transit_ephemeris: { source: "jpl_spk", kernel: "de421.bsp", extrapolated_bodies: [] },
  disclaimer: SNAPSHOT.disclaimer,
};

async function fillBirth(onLearn?: (id: string) => void) {
  const user = userEvent.setup();
  render(<NatalView onLearn={onLearn} />);
  await user.selectOptions(screen.getByLabelText("Time zone at birth"), "Europe/Bratislava");
  fireEvent.change(screen.getByLabelText("Birth date and time"), {
    target: { value: "1990-05-15T16:30" },
  });
  await user.type(screen.getByLabelText("Latitude"), "48.15");
  await user.type(screen.getByLabelText("Longitude (east positive)"), "17.11");
  return user;
}

beforeEach(() => {
  skyApi.natal.mockReset().mockResolvedValue(NATAL);
  skyApi.transits.mockReset().mockResolvedValue(TRANSITS);
});

afterEach(() => cleanup());

describe("NatalView", () => {
  it("casts a chart from local birth time in its historical time zone", async () => {
    const user = await fillBirth();
    expect(screen.getByText("Read as 1990-05-15T16:30:00+02:00")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("House system"), "equal");
    await user.click(screen.getByRole("button", { name: "Cast chart" }));
    await waitFor(() =>
      expect(skyApi.natal).toHaveBeenCalledWith({
        moment: "1990-05-15T16:30:00+02:00",
        latitude: 48.15,
        longitude: 17.11,
        house_system: "equal",
        include_minor: true,
      }),
    );
    expect(
      await screen.findByRole("img", { name: /Natal chart for Tue, 15 May 1990, 16:30 \(Europe\/Bratislava\)/ }),
    ).toBeInTheDocument();
    expect(screen.getByText("10°00′ Cancer")).toBeInTheDocument(); // Ascendant at 100°
    expect(screen.getByText("10°00′ Aries")).toBeInTheDocument(); // Midheaven at 10°
    expect(screen.getByRole("row", { name: /Part of Fortune/ })).toHaveTextContent("10°00′ Scorpio");
    expect(screen.getByText("Grand Trine: sun, mars, jupiter")).toBeInTheDocument();
    expect(screen.getByText(SNAPSHOT.disclaimer)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Mars, .*house 11/ }));
    expect(screen.getByRole("heading", { name: "Aspects of the selected body" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Mars, .*house 11/ }));
    expect(screen.getByRole("heading", { name: "Aspects" })).toBeInTheDocument();
  });

  it("links the selected natal body to its Learn entries, house included", async () => {
    const learn = vi.fn();
    const user = await fillBirth(learn);
    await user.click(screen.getByRole("button", { name: "Cast chart" }));
    await user.click(await screen.findByRole("button", { name: /^Mars, .*house 11/ }));
    const links = screen.getByRole("navigation", { name: "Learn about Mars" });
    await user.click(within(links).getByRole("button", { name: "House 11" }));
    expect(learn).toHaveBeenCalledWith("house:11");
    await user.click(screen.getByRole("button", { name: "Learn about this phase" }));
    expect(learn).toHaveBeenCalledWith(`lunar_phase:${SNAPSHOT.moon.phase_name}`);
  });

  it("calculates transits for the chart, tightest first", async () => {
    const user = await fillBirth();
    await user.click(screen.getByRole("button", { name: "Cast chart" }));
    fireEvent.change(await screen.findByLabelText("Transit date and time"), {
      target: { value: "2026-03-21T13:00" },
    });
    await user.selectOptions(screen.getByLabelText("Orbs"), "1.5");
    await user.click(screen.getByRole("button", { name: "Calculate transits" }));
    await waitFor(() =>
      expect(skyApi.transits).toHaveBeenCalledWith(NATAL.moment, "2026-03-21T13:00:00+01:00", 1.5),
    );
    const list = await screen.findByRole("list", { name: "Transit contacts" });
    const items = within(list).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Transiting Moon trine natal Mars");
    expect(items[0]).toHaveTextContent("applying, about 1 h to exact");
    expect(items[2]).toHaveTextContent("separating");
    expect(screen.getByText("novile")).toHaveClass("text-muted");
    expect(screen.getByText("JPL ephemeris de421.bsp · Chiron and lunar node use the approximate model")).toBeInTheDocument();
  });

  it("keeps the newest transit answer and notes polar houses", async () => {
    skyApi.natal.mockResolvedValueOnce({
      ...NATAL,
      place: { ...PLACE, house_system: "porphyry", requested_house_system: "placidus" },
    });
    const user = await fillBirth();
    await user.click(screen.getByRole("button", { name: "Cast chart" }));
    expect(await screen.findByRole("note")).toHaveTextContent("Porphyry houses are shown instead");
    const slow = deferred<TransitsResult>();
    const failing = deferred<TransitsResult>();
    skyApi.transits
      .mockReturnValueOnce(slow.promise)
      .mockResolvedValueOnce({ ...TRANSITS, transits: [] })
      .mockReturnValueOnce(failing.promise)
      .mockResolvedValueOnce({ ...TRANSITS, transits: [] });
    await user.click(screen.getByRole("button", { name: "Calculate transits" }));
    await user.click(screen.getByRole("button", { name: "Calculate transits" }));
    expect(await screen.findByText("No transit within orb at that moment.")).toBeInTheDocument();
    await act(async () => slow.resolve(TRANSITS));
    expect(screen.getByText("No transit within orb at that moment.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Calculate transits" }));
    await user.click(screen.getByRole("button", { name: "Calculate transits" }));
    await act(async () => failing.reject(new Error("late failure")));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("reports an empty transit result and transit failures", async () => {
    const user = await fillBirth();
    await user.click(screen.getByRole("button", { name: "Cast chart" }));
    skyApi.transits.mockResolvedValueOnce({ ...TRANSITS, transits: [] });
    await user.click(await screen.findByRole("button", { name: "Calculate transits" }));
    expect(await screen.findByText("No transit within orb at that moment.")).toBeInTheDocument();
    skyApi.transits.mockRejectedValueOnce(new Error("transit route down"));
    await user.click(screen.getByRole("button", { name: "Calculate transits" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("transit route down");
    skyApi.transits.mockRejectedValueOnce("opaque");
    await user.click(screen.getByRole("button", { name: "Calculate transits" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not calculate transits");
    fireEvent.change(screen.getByLabelText("Transit date and time"), { target: { value: "" } });
    await user.click(screen.getByRole("button", { name: "Calculate transits" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Enter the transit date and time");
  });

  it("validates birth data before calling the backend", async () => {
    const user = userEvent.setup();
    render(<NatalView />);
    fireEvent.submit(screen.getByRole("button", { name: "Cast chart" }).closest("form") as HTMLFormElement);
    expect(await screen.findByRole("alert")).toHaveTextContent("Enter the birth date and time");
    fireEvent.change(screen.getByLabelText("Birth date and time"), {
      target: { value: "1990-05-15T16:30" },
    });
    await user.type(screen.getByLabelText("Latitude"), "95");
    await user.type(screen.getByLabelText("Longitude (east positive)"), "17");
    fireEvent.submit(screen.getByRole("button", { name: "Cast chart" }).closest("form") as HTMLFormElement);
    expect(await screen.findByRole("alert")).toHaveTextContent("Enter the birthplace");
    expect(skyApi.natal).not.toHaveBeenCalled();
  });

  it("shows backend failures, the casting state and odd clock times", async () => {
    let reject: (reason: unknown) => void = () => undefined;
    skyApi.natal.mockReturnValueOnce(new Promise((_, fail) => (reject = fail)));
    const user = await fillBirth();
    await user.click(screen.getByRole("button", { name: "Cast chart" }));
    expect(screen.getByRole("button", { name: "Casting…" })).toBeDisabled();
    reject(new Error("natal route down"));
    expect(await screen.findByRole("alert")).toHaveTextContent("natal route down");
    skyApi.natal.mockRejectedValueOnce("opaque");
    await user.click(screen.getByRole("button", { name: "Cast chart" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not cast the chart");
    fireEvent.change(screen.getByLabelText("Birth date and time"), {
      target: { value: "2026-03-29T02:30" },
    });
    expect(screen.getByText(/that clock time was skipped/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Birth date and time"), {
      target: { value: "2026-10-25T02:30" },
    });
    expect(screen.getByText(/that clock time occurred twice/)).toBeInTheDocument();
  });

  it("renders nothing for a chart response without a place", async () => {
    skyApi.natal.mockResolvedValueOnce({ ...NATAL, place: null });
    const user = await fillBirth();
    await user.click(screen.getByRole("button", { name: "Cast chart" }));
    await waitFor(() => expect(skyApi.natal).toHaveBeenCalled());
    expect(screen.queryByRole("img", { name: /Natal chart/ })).toBeNull();
  });
});
