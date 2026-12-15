// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — DiscoveryIntelligencePanel component tests

import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BiometricChoiceRequired } from "@/lib/privacy-choice";
import * as discoveryClient from "@/lib/discovery-client";
import type { DiscoveryOverview } from "@/lib/discovery-client";
import { DiscoveryIntelligencePanel, parseMeasuredEvsScores } from "./DiscoveryIntelligencePanel";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** An overview with no measurements, adjusted by `change`. */
function overview(change: Partial<DiscoveryOverview> = {}): DiscoveryOverview {
  return {
    insights: [],
    dose: { session_count: 0, cumulative_dose: 0 },
    priorTiming: {
      population_prior_next_session_interval_hours: null,
      basis: "population_prior",
      uncertainty: "wide",
      personal_parameter_fit_available: false,
      claim_boundary: "Scheduling hypothesis only",
    },
    washout: { effect_remaining: 0 },
    ...change,
  };
}

describe("DiscoveryIntelligencePanel", () => {
  it("reports honest Insufficient data when no dose, washout, or insight measurements exist", async () => {
    vi.spyOn(discoveryClient, "loadDiscoveryOverview").mockResolvedValue({
      insights: [],
      dose: { session_count: 0, cumulative_dose: 0, current_response: null },
      priorTiming: {
        population_prior_next_session_interval_hours: null,
        basis: "population_prior",
        uncertainty: "wide",
        personal_parameter_fit_available: false,
        claim_boundary: "Scheduling hypothesis only; not a personalised optimum",
      },
      washout: { effect_remaining: 0 },
    });

    render(<DiscoveryIntelligencePanel account="u1" />);
    const insufficient = await screen.findAllByText("Insufficient data");
    expect(insufficient.length).toBeGreaterThanOrEqual(3);
    expect(
      screen.getByText(/Scheduling hypothesis only; not a personalised optimum/),
    ).toBeInTheDocument();
  });

  it("evaluates habituation rotation and enforces PUR-BIOMETRIC consent on polyvagal classification", async () => {
    vi.spyOn(discoveryClient, "loadDiscoveryOverview").mockResolvedValue({
      insights: [{ title: "Evening alpha preference" }],
      dose: { session_count: 5, cumulative_dose: 120.5, habituation_detected: true },
      priorTiming: {
        population_prior_next_session_interval_hours: 18,
        basis: "population_prior",
        uncertainty: "wide",
        personal_parameter_fit_available: false,
        claim_boundary: "Scheduling hypothesis only; not a personalised optimum",
      },
      washout: { effect_remaining: 0.42 },
    });
    vi.spyOn(discoveryClient, "checkProtocolReproducibility").mockResolvedValue({
      coefficient: 0.41,
      level: "low",
      should_rotate: true,
    });
    const polySpy = vi
      .spyOn(discoveryClient, "classifyPolyvagalState")
      .mockRejectedValueOnce(new BiometricChoiceRequired())
      .mockResolvedValueOnce({ state: "ventral_vagal", confidence: 0.84 });

    const user = userEvent.setup();
    render(<DiscoveryIntelligencePanel account="u2" />);

    expect(await screen.findByText(/Habituation watch/)).toBeInTheDocument();
    expect(screen.getByText(/Remaining effect: 0.42/)).toBeInTheDocument();
    expect(screen.getByText(/Evening alpha preference/)).toBeInTheDocument();

    // Refuse < 2 EVS scores honestly
    await user.click(screen.getByRole("button", { name: "Check habituation" }));
    expect(await screen.findByText(/Insufficient data: enter at least two/)).toBeInTheDocument();

    // Valid EVS scores trigger rotation advisory
    await user.type(screen.getByPlaceholderText("e.g. 72, 68, 61"), "78, 64, 52");
    await user.click(screen.getByRole("button", { name: "Check habituation" }));
    expect(await screen.findByText(/Washout \/ protocol rotation advised/)).toBeInTheDocument();

    // Empty polyvagal inputs refused honestly
    await user.click(screen.getByRole("button", { name: "Classify polyvagal state" }));
    expect(await screen.findByText(/Insufficient data: enter measured RMSSD/)).toBeInTheDocument();

    // Fill HRV inputs -> first call returns 403 PUR-BIOMETRIC refusal linking /privacy
    await user.type(screen.getByLabelText("RMSSD (ms)"), "55");
    await user.type(screen.getByLabelText("HF power"), "420");
    await user.type(screen.getByLabelText("Respiratory rate"), "12");
    await user.type(screen.getByLabelText("Heart rate"), "62");
    await user.click(screen.getByRole("button", { name: "Classify polyvagal state" }));
    expect(
      await screen.findByText(/requires the optional biometric processing choice/i),
    ).toBeInTheDocument();

    // Second call succeeds after consent granted
    await user.click(screen.getByRole("button", { name: "Classify polyvagal state" }));
    expect(await screen.findByText(/State: ventral_vagal \(84%\)/)).toBeInTheDocument();
    expect(polySpy).toHaveBeenCalledTimes(2);
  });

  it("renders caller-safe errors when overview, reproducibility, or polyvagal endpoints fail", async () => {
    vi.spyOn(discoveryClient, "loadDiscoveryOverview").mockRejectedValueOnce(new Error("down"));
    vi.spyOn(discoveryClient, "checkProtocolReproducibility").mockRejectedValueOnce(new Error("500"));
    vi.spyOn(discoveryClient, "classifyPolyvagalState").mockRejectedValueOnce(new Error("500"));

    const user = userEvent.setup();
    render(<DiscoveryIntelligencePanel account="u-err" />);
    expect(await screen.findByText(/Could not load discovery intelligence data/)).toBeInTheDocument();

    await user.type(screen.getByPlaceholderText("e.g. 72, 68, 61"), "70, 72");
    await user.click(screen.getByRole("button", { name: "Check habituation" }));
    expect(await screen.findByText(/Could not evaluate protocol reproducibility/)).toBeInTheDocument();

    await user.type(screen.getByLabelText("RMSSD (ms)"), "45");
    await user.type(screen.getByLabelText("HF power"), "300");
    await user.type(screen.getByLabelText("Respiratory rate"), "14");
    await user.type(screen.getByLabelText("Heart rate"), "68");
    await user.click(screen.getByRole("button", { name: "Classify polyvagal state" }));
    expect(await screen.findByText(/Could not classify polyvagal state/)).toBeInTheDocument();
  });

  it("renders non-habituated dose state, consistent protocol feedback, and polyvagal without confidence", async () => {
    vi.spyOn(discoveryClient, "loadDiscoveryOverview").mockResolvedValueOnce({
      insights: [{ description: "Morning focus stability" }],
      dose: { session_count: 2, cumulative_dose: 30, habituation_detected: false },
      priorTiming: {
        population_prior_next_session_interval_hours: 12,
        basis: "population_prior",
        uncertainty: "wide",
        personal_parameter_fit_available: false,
        claim_boundary: "Scheduling hypothesis only",
      },
      washout: { effect_remaining: 0 },
    });
    vi.spyOn(discoveryClient, "checkProtocolReproducibility").mockResolvedValueOnce({
      coefficient: 0.91,
      level: "high",
      should_rotate: false,
    });
    vi.spyOn(discoveryClient, "classifyPolyvagalState").mockResolvedValueOnce({
      state: "sympathetic",
    });

    const user = userEvent.setup();
    render(<DiscoveryIntelligencePanel account="u-cons" />);
    expect(await screen.findByText(/Within prior range/)).toBeInTheDocument();
    expect(screen.getByText(/Morning focus stability/)).toBeInTheDocument();

    await user.type(screen.getByPlaceholderText("e.g. 72, 68, 61"), "75, 76");
    await user.click(screen.getByRole("button", { name: "Check habituation" }));
    expect(await screen.findByText(/Protocol response remains consistent/)).toBeInTheDocument();

    await user.type(screen.getByLabelText("RMSSD (ms)"), "22");
    await user.type(screen.getByLabelText("HF power"), "95");
    await user.type(screen.getByLabelText("Respiratory rate"), "18");
    await user.type(screen.getByLabelText("Heart rate"), "88");
    await user.click(screen.getByRole("button", { name: "Classify polyvagal state" }));
    expect(await screen.findByText("State: sympathetic")).toBeInTheDocument();
  });

  it("rejects blank, comma-only, trailing-comma, and malformed EVS entries without calling the reproducibility API", async () => {
    vi.spyOn(discoveryClient, "loadDiscoveryOverview").mockResolvedValueOnce({
      insights: [],
      dose: { session_count: 0, cumulative_dose: 0, current_response: null },
      priorTiming: {
        population_prior_next_session_interval_hours: null,
        basis: "population_prior",
        uncertainty: "wide",
        personal_parameter_fit_available: false,
        claim_boundary: "Scheduling hypothesis only",
      },
      washout: { effect_remaining: 0 },
    });
    const reproSpy = vi.spyOn(discoveryClient, "checkProtocolReproducibility");

    expect(parseMeasuredEvsScores(",")).toEqual({
      scores: null,
      error: expect.stringMatching(/blank comma-separated/),
    });
    expect(parseMeasuredEvsScores("80, ")).toEqual({
      scores: null,
      error: expect.stringMatching(/blank comma-separated/),
    });
    expect(parseMeasuredEvsScores("80, abc")).toEqual({
      scores: null,
      error: expect.stringMatching(/Invalid EVS score/),
    });
    expect(parseMeasuredEvsScores("-5, 70")).toEqual({
      scores: null,
      error: expect.stringMatching(/Invalid EVS score/),
    });
    expect(parseMeasuredEvsScores("80, 105")).toEqual({
      scores: null,
      error: expect.stringMatching(/Out-of-range EVS score/),
    });
    expect(parseMeasuredEvsScores("0, 0")).toEqual({ scores: [0, 0], error: null });

    const user = userEvent.setup();
    render(<DiscoveryIntelligencePanel account="u-blank" />);
    await screen.findAllByText("Insufficient data");

    const input = screen.getByPlaceholderText("e.g. 72, 68, 61");
    for (const bad of [",", " , ", "80, ", ", 80", "80, , 75", "80, nan"]) {
      await user.clear(input);
      await user.type(input, bad);
      await user.click(screen.getByRole("button", { name: "Check habituation" }));
      expect(screen.queryByText(/Consistency 0\.00/)).not.toBeInTheDocument();
    }
    expect(reproSpy).not.toHaveBeenCalled();
  });
  it("asks for a second EVS score and refuses a zero HRV measurement without calling the API", async () => {
    vi.spyOn(discoveryClient, "loadDiscoveryOverview").mockResolvedValueOnce(overview());
    const reproSpy = vi.spyOn(discoveryClient, "checkProtocolReproducibility");
    const polyvagalSpy = vi.spyOn(discoveryClient, "classifyPolyvagalState");
    expect(parseMeasuredEvsScores("72")).toEqual({
      scores: null,
      error: expect.stringMatching(/at least two measured session EVS scores/),
    });

    const user = userEvent.setup();
    render(<DiscoveryIntelligencePanel account="u-one" />);
    await screen.findAllByText("Insufficient data");
    await user.type(screen.getByPlaceholderText("e.g. 72, 68, 61"), "72");
    await user.click(screen.getByRole("button", { name: "Check habituation" }));
    expect(await screen.findByText(/at least two measured session EVS scores/)).toBeInTheDocument();

    await user.type(screen.getByLabelText("RMSSD (ms)"), "0");
    await user.type(screen.getByLabelText("HF power"), "95");
    await user.type(screen.getByLabelText("Respiratory rate"), "18");
    await user.type(screen.getByLabelText("Heart rate"), "88");
    await user.click(screen.getByRole("button", { name: "Classify polyvagal state" }));
    expect(await screen.findByText(/Insufficient data: enter measured RMSSD/)).toBeInTheDocument();
    expect(reproSpy).not.toHaveBeenCalled();
    expect(polyvagalSpy).not.toHaveBeenCalled();
  });

  it("reads absent dose figures as zero and names an untitled pattern plainly", async () => {
    const load = vi.spyOn(discoveryClient, "loadDiscoveryOverview");
    load.mockResolvedValueOnce(overview({ dose: { session_count: 3 }, insights: [{}] }));
    const view = render(<DiscoveryIntelligencePanel account="u-sessions" />);
    expect(await screen.findByText(/Dose 0\.0/)).toBeInTheDocument();
    expect(screen.getByText("Pattern found")).toBeInTheDocument();
    view.unmount();

    load.mockResolvedValueOnce(overview({ dose: { cumulative_dose: 12 } }));
    const second = render(<DiscoveryIntelligencePanel account="u-dose" />);
    expect(await screen.findByText(/Dose 12\.0/)).toBeInTheDocument();
    second.unmount();

    for (const dose of [{ session_count: 0 }, {}]) {
      load.mockResolvedValueOnce(overview({ dose }));
      const none = render(<DiscoveryIntelligencePanel account="u-none" />);
      await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
      expect(screen.queryByText(/Dose /)).toBeNull();
      expect(screen.getAllByText("Insufficient data").length).toBeGreaterThanOrEqual(3);
      none.unmount();
    }
  });

  it("clears measured scores on refusal and resets the form across accounts", async () => {
    vi.spyOn(discoveryClient, "loadDiscoveryOverview").mockResolvedValue(overview());
    vi.spyOn(discoveryClient, "checkProtocolReproducibility")
      .mockResolvedValueOnce({ coefficient: 0.9, level: "high", should_rotate: false })
      .mockRejectedValueOnce(new Error(JSON.stringify({
        code: "privacy_choice_required", purpose: "PUR-BIOMETRIC",
      })));
    const user = userEvent.setup();
    const view = render(<DiscoveryIntelligencePanel account="first" />);
    const field = await screen.findByPlaceholderText("e.g. 72, 68, 61");
    const check = screen.getByRole("button", { name: "Check habituation" });
    await user.type(field, "61, 65");
    await user.click(check);
    expect(await screen.findByText(/Consistency 0.90/)).toBeInTheDocument();
    await user.click(check);
    expect(await screen.findByRole("alert")).toHaveTextContent("Checking EVS scores requires");
    expect(screen.getByRole("link", { name: "Review privacy choices" })).toHaveAttribute("href", "/privacy");
    expect(screen.queryByText(/Consistency 0.90/)).toBeNull();
    expect(field).toHaveValue("");
    await user.type(field, "62, 65");
    view.rerender(<DiscoveryIntelligencePanel account="second" />);
    expect(await screen.findByPlaceholderText("e.g. 72, 68, 61")).toHaveValue("");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps to the current account when an earlier account's load settles late", async () => {
    const pending: Array<{ resolve: (v: DiscoveryOverview) => void; reject: (e: Error) => void; signal?: AbortSignal }> = [];
    vi.spyOn(discoveryClient, "loadDiscoveryOverview").mockImplementation(
      (signal?: AbortSignal) =>
        new Promise<DiscoveryOverview>((resolve, reject) => {
          pending.push({ resolve, reject, signal });
        }),
    );
    const view = render(<DiscoveryIntelligencePanel account="u1" />);
    view.rerender(<DiscoveryIntelligencePanel account="u2" />);
    view.rerender(<DiscoveryIntelligencePanel account="u3" />);
    await waitFor(() => expect(pending).toHaveLength(3));
    expect(pending[0].signal?.aborted).toBe(true);
    expect(pending[1].signal?.aborted).toBe(true);

    await act(async () => {
      pending[0].resolve(overview({ insights: [{ title: "Earlier account pattern" }] }));
      pending[1].reject(new Error("earlier account failed"));
    });
    expect(screen.queryByText("Earlier account pattern")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Loading discovery intelligence");

    await act(async () => {
      pending[2].resolve(overview({ insights: [{ title: "Current account pattern" }] }));
    });
    expect(screen.getByText("Current account pattern")).toBeInTheDocument();
    expect(screen.queryByRole("status")).toBeNull();
  });
});
