// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Consumer output panel tests
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ConsumerOutputObservation, ConsumerOutputProfile } from "@/lib/api";

const apiMock = vi.hoisted(() => ({
  recordConsumerOutput: vi.fn(),
  createConsumerOutputFeedback: vi.fn(),
  correctConsumerOutputFeedback: vi.fn(),
  deleteConsumerOutputFeedback: vi.fn(),
}));
const observeMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/api", () => ({ api: apiMock }));
vi.mock("@/lib/outputCapability", () => ({
  observeConsumerOutput: observeMock,
  persistConsumerOutputProfile: vi.fn(),
}));

import { ConsumerOutputPanel } from "./ConsumerOutputPanel";

const observation: ConsumerOutputObservation = {
  observation_id: "obs.1",
  route_fingerprint: "a".repeat(64),
  build_id: "web.test",
  observed_at_ms: 123,
  route_state: "active",
  permission: "granted",
  route_kind: "browser",
  route_kind_authority: "platform_reported",
  sample_rate_hz: 48_000,
  max_channel_count: 2,
  output_latency_s: 0.01,
  platform_family: "linux",
  browser_family: "chrome",
};
const profile: ConsumerOutputProfile = {
  schema_version: "fluctara.consumer-output-profile.v1",
  profile_id: "output.aaaaaaaaaaaaaaaaaaaaaaaa",
  revision: 1,
  observation,
  adaptation_state: "adapted",
  playback_allowed: true,
  binaural_eligible: true,
  render_sample_rate_hz: 48_000,
  render_bit_depth: 24,
  render_channel_count: 2,
  reason_codes: ["runtime_facts.supported"],
  retest_after_ms: Date.now() + 300_000,
  physical_output_unverified: true,
  user_amplification_uncontrolled: true,
};
const stored = {
  feedback_id: "feedback.1",
  current_revision: 1,
  revisions: [],
};

beforeEach(() => {
  observeMock.mockReset().mockResolvedValue({ ...observation });
  apiMock.recordConsumerOutput.mockReset().mockResolvedValue(profile);
  apiMock.createConsumerOutputFeedback.mockReset().mockResolvedValue(stored);
  apiMock.correctConsumerOutputFeedback.mockReset().mockResolvedValue({
    ...stored,
    current_revision: 2,
  });
  apiMock.deleteConsumerOutputFeedback.mockReset().mockResolvedValue({ deleted: true });
  vi.spyOn(globalThis.crypto, "randomUUID").mockReturnValue("00000000-0000-4000-8000-000000000001");
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("ConsumerOutputPanel", () => {
  it("shows exact adaptation and the physical amplification boundary", async () => {
    render(<ConsumerOutputPanel />);
    expect(await screen.findByText(/Status:/)).toHaveTextContent("adapted");
    expect(screen.getByText(/48000 Hz/)).toBeInTheDocument();
    expect(screen.getByText(/cannot control your amplifier/)).toBeInTheDocument();
    expect(screen.getByText(/runtime_facts.supported/)).toBeInTheDocument();
  });

  it("records a user-reported future route on retest", async () => {
    const user = userEvent.setup();
    render(<ConsumerOutputPanel />);
    await screen.findByText(/Status:/);
    await user.selectOptions(screen.getByLabelText("Output route"), "other");
    await waitFor(() => expect(apiMock.recordConsumerOutput).toHaveBeenLastCalledWith(
      expect.objectContaining({ route_kind: "other", route_kind_authority: "user_reported" }),
    ));
  });

  it("requires explicit consent, then supports correction and deletion", async () => {
    const user = userEvent.setup();
    render(<ConsumerOutputPanel />);
    await screen.findByText(/Status:/);
    const submit = screen.getByRole("button", { name: "Submit feedback" });
    expect(submit).toBeDisabled();
    await user.selectOptions(screen.getByLabelText("Compatibility result"), "adverse");
    await user.type(screen.getByLabelText("Compatibility notes"), "Stopped immediately");
    await user.click(screen.getByRole("checkbox"));
    await user.click(submit);
    await screen.findByText(/Saved revision 1/);
    expect(apiMock.createConsumerOutputFeedback).toHaveBeenCalledWith(
      expect.objectContaining({
        outcome: "adverse",
        voluntary_consent: true,
        profile_id: profile.profile_id,
        profile_revision: 1,
        build_id: "web.test",
      }),
    );

    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Save correction" }));
    expect(await screen.findByText(/Saved revision 2/)).toBeInTheDocument();
    expect(apiMock.correctConsumerOutputFeedback).toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Delete my report" }));
    await waitFor(() => expect(apiMock.deleteConsumerOutputFeedback).toHaveBeenCalledWith(
      "feedback.1",
      2,
      expect.stringMatching(/^feedback\.delete\./),
    ));
    expect(screen.getByRole("button", { name: "Submit feedback" })).toBeInTheDocument();
  });

  it("clears stale profile facts and exposes detection failures", async () => {
    const user = userEvent.setup();
    render(<ConsumerOutputPanel />);
    await screen.findByText(/Status:/);
    observeMock.mockRejectedValueOnce(new Error("permission changed"));
    await user.click(screen.getByRole("button", { name: "Retest output" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("permission changed");
    expect(screen.queryByText(/Status:/)).not.toBeInTheDocument();
  });
});
