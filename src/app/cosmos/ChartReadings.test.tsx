// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Chart reading interaction, availability and late network replies.
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { SkyAspect } from "@/lib/cosmic-sky-api";
import { ChartReadings } from "./ChartReadings";
import { deferred, skyBody } from "./sky-fixtures";

// Captured from the current placement route for Mars in Leo, without a house.
const reading = {
  title: "Mars in Leo",
  paragraphs: [
    "Mars represents action, energy and desire. In Leo, a fire fixed sign, tradition colours these themes with creativity and leadership.",
    "Tradition counts Mars in Leo as peregrine: neither strengthened nor weakened by the sign.",
    "A reading reports tradition; it is not a description of a person.",
  ],
  evidence: "cultural_tradition",
  related: ["planet:mars", "sign:leo"],
  disclaimer: "Every statement carries its evidence class. Astrology and sacred geometry are reported as cultural and esoteric tradition for reflection and openly exploratory research, not as findings, and nothing here is medical advice.",
};
const body = skyBody({ body: "mars", longitude: 120, sign: "leo" });
const aspect: SkyAspect = { body1: "mars", body2: "venus", aspect: "conjunction", orb: 1, applying: true, strength: 0.8 };
const props = { context: "2026-03-21T12:00:00Z", bodies: [body], aspects: [aspect], selected: "mars" as const };
const fetcher = vi.fn();
const response = (value = reading) => new Response(JSON.stringify(value));
beforeEach(() => { vi.stubGlobal("fetch", fetcher); fetcher.mockReset().mockImplementation(() => Promise.resolve(response())); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("reads only on demand, shows the labelled prose and opens the actual related library id", async () => {
  const learn = vi.fn();
  render(<ChartReadings {...props} onLearn={learn} />);
  expect(fetcher).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole("button", { name: "Read Mars placement" }));
  const article = await screen.findByRole("article", { name: "Traditional reading" });
  expect(within(article).getByText("Cultural tradition")).toBeInTheDocument();
  for (const paragraph of reading.paragraphs) expect(within(article).getByText(paragraph)).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Learn: Leo" }));
  expect(learn).toHaveBeenCalledWith("sign:leo");
});

it("reads a chart aspect and uses functional source links when there is no parent handler", async () => {
  fetcher.mockResolvedValueOnce(response({ ...reading, title: "Mars conjunction Venus", related: ["planet:mars", "aspect:conjunction", "house:12", "invalid"] }));
  render(<ChartReadings {...props} selected={null} />);
  await userEvent.click(screen.getByRole("button", { name: "Read Mars conjunction Venus" }));
  expect(await screen.findByRole("heading", { name: "Mars conjunction Venus" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Learn: House 12" })).toHaveAttribute("href", "/cosmos?view=learn&entry=house%3A12");
  expect(screen.queryByRole("link", { name: /invalid/ })).toBeNull();
  expect(fetcher.mock.calls[0][0]).toContain("body1=mars&body2=venus&aspect=conjunction");
});

it("states the coverage gap rather than inventing a Chiron placement or a minor-aspect interpretation", () => {
  render(<ChartReadings {...props} bodies={[skyBody({ body: "chiron", longitude: 0 })]} selected="chiron" aspects={[{ ...aspect, body1: "chiron" }, { ...aspect, aspect: "semi_sextile" }]} />);
  expect(screen.getByText("A placement reading for Chiron is not available in the library.")).toBeInTheDocument();
  expect(screen.getByText("Reading unavailable for this contact")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /^Read/ })).toBeNull();
  expect(fetcher).not.toHaveBeenCalled();
});

it("provides loading, a safe error and a working retry without exposing caught details", async () => {
  const pending = deferred<Response>();
  fetcher.mockReturnValueOnce(pending.promise);
  render(<ChartReadings {...props} />);
  await userEvent.click(screen.getByRole("button", { name: "Read Mars placement" }));
  expect(screen.getByRole("status")).toHaveTextContent("Loading traditional reading");
  await act(async () => pending.reject(new Error("private filesystem diagnostic")));
  expect(screen.getByRole("alert")).toHaveTextContent("Could not load this traditional reading.");
  expect(screen.queryByText(/private filesystem/)).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Retry reading" }));
  expect(await screen.findByRole("heading", { name: "Mars in Leo" })).toBeInTheDocument();
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it.each(["resolve", "reject"] as const)("drops a late %s when the chart context is replaced", async (finish) => {
  const pending = deferred<Response>();
  fetcher.mockReturnValueOnce(pending.promise);
  const view = render(<ChartReadings {...props} />);
  await userEvent.click(screen.getByRole("button", { name: "Read Mars placement" }));
  const signal = fetcher.mock.calls[0][1].signal as AbortSignal;
  view.rerender(<ChartReadings {...props} context="2026-03-22T12:00:00Z" />);
  expect(signal.aborted).toBe(true);
  await act(async () => { if (finish === "resolve") pending.resolve(response()); else pending.reject(new Error("late fault")); });
  expect(screen.queryByRole("article")).toBeNull();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.queryByRole("status")).toBeNull();
});

it("clears prose when the place/house or body selection changes, including at the same moment", async () => {
  const view = render(<ChartReadings {...props} />);
  await userEvent.click(screen.getByRole("button", { name: "Read Mars placement" }));
  await screen.findByRole("article");
  view.rerender(<ChartReadings {...props} bodies={[{ ...body, house: 12 }]} />);
  expect(screen.queryByRole("article")).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Read Mars placement" }));
  await screen.findByRole("article");
  expect(fetcher.mock.calls[1][0]).toContain("house=12");
  view.rerender(<ChartReadings {...props} selected={null} />);
  expect(screen.queryByRole("article")).toBeNull();
});

it("withdraws controls and prose while the replacement snapshot is unavailable", async () => {
  const view = render(<ChartReadings {...props} />);
  await userEvent.click(screen.getByRole("button", { name: "Read Mars placement" }));
  await screen.findByRole("article");
  view.rerender(<ChartReadings {...props} unavailable />);
  expect(screen.getByRole("status")).toHaveTextContent("loaded successfully");
  expect(screen.queryByRole("article")).toBeNull();
  view.rerender(<ChartReadings {...props} />);
  expect(screen.queryByRole("article")).toBeNull();
  await waitFor(() => expect(screen.getByRole("button", { name: "Read Mars placement" })).toBeEnabled());
});
