// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Interactive GENUS cognitive tasks tests
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const apiMock = vi.hoisted(() => ({ genusScore: vi.fn() }));
vi.mock("@/lib/api", () => ({ api: apiMock }));

import { CognitiveBatteryRunner } from "./CognitiveBatteryRunner";

const result = {
  result_id: "r1",
  test_type: "trail_making",
  raw_score: 21.5,
  normalized_score: 72.4,
  baseline_score: null,
  change_pct: null,
  interpretation: "Within your usual range.",
};

beforeEach(() => apiMock.genusScore.mockResolvedValue(result));
afterEach(() => {
  cleanup();
  apiMock.genusScore.mockReset();
});

/** Tap the trail in order: the runner's trail has twelve numbers. */
function completeTrail() {
  for (let value = 1; value <= 12; value += 1) {
    fireEvent.click(screen.getByRole("button", { name: String(value) }));
  }
}

describe("CognitiveBatteryRunner", () => {
  it("runs a task, keeps its result and shows the score", async () => {
    const user = userEvent.setup();
    render(<CognitiveBatteryRunner seed={21} />);
    expect(screen.getByText(/not a diagnosis or a screening/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Trail making A" }));
    expect(screen.queryByRole("button", { name: "Stroop colours" })).toBeNull();
    completeTrail();
    expect(apiMock.genusScore).toHaveBeenCalledWith(
      "trail-making",
      expect.objectContaining({ errors: 0, version: "A" }),
    );
    expect(await screen.findByText("72.4")).toBeInTheDocument();
    expect(screen.getByText("First result")).toBeInTheDocument();
    expect(screen.getByText("Within your usual range.")).toBeInTheDocument();
  });

  it("shows the change from the first result", async () => {
    apiMock.genusScore.mockResolvedValueOnce({ ...result, baseline_score: 70, change_pct: -3.25 });
    const user = userEvent.setup();
    render(<CognitiveBatteryRunner seed={21} />);
    await user.click(screen.getByRole("button", { name: "Trail making A" }));
    completeTrail();
    expect(await screen.findByText("-3.3 %")).toBeInTheDocument();
  });

  it("starts the memory and colour tasks", async () => {
    const user = userEvent.setup();
    render(<CognitiveBatteryRunner />);
    await user.click(screen.getByRole("button", { name: "2-back memory" }));
    expect(screen.getByRole("group", { name: "2-back task" })).toBeInTheDocument();
    cleanup();
    render(<CognitiveBatteryRunner seed={3} />);
    await user.click(screen.getByRole("button", { name: "Stroop colours" }));
    expect(screen.getByRole("group", { name: "Stroop task" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "red" }));
    expect(screen.getByRole("group", { name: "Stroop task" })).toBeInTheDocument();
  });

  it("asks for the cognitive choice when the result is refused", async () => {
    apiMock.genusScore.mockRejectedValueOnce(
      new Error(JSON.stringify({ code: "privacy_choice_required", purpose: "PUR-COGNITIVE", reason: "missing_grant" })),
    );
    const user = userEvent.setup();
    render(<CognitiveBatteryRunner seed={21} />);
    await user.click(screen.getByRole("button", { name: "Trail making A" }));
    completeTrail();
    const notice = await screen.findByRole("status");
    expect(notice).toHaveTextContent("To keep cognitive results, allow them in Privacy. Nothing was kept.");
    expect(screen.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it.each([
    [new Error("Server busy"), "Server busy"],
    ["offline", "Could not keep the result"],
  ])("reports any other failure", async (cause, message) => {
    apiMock.genusScore.mockRejectedValueOnce(cause);
    const user = userEvent.setup();
    render(<CognitiveBatteryRunner seed={21} />);
    await user.click(screen.getByRole("button", { name: "Trail making A" }));
    completeTrail();
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.getByRole("button", { name: "Trail making A" })).toBeEnabled();
  });
});
