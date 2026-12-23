// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Consumer output panel with the real server
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { actualJson, runtimeFetch, selectAccount, startRuntime, stopRuntime } from "../../tests/neuron-model-runtime";
import type { ConsumerOutputObservation, ConsumerOutputProfile } from "@/lib/api";
import { CONSUMER_OUTPUT_PROFILE_KEY, readConsumerOutputProfile } from "@/lib/outputCapability";
import { ConsumerOutputPanel } from "./ConsumerOutputPanel";

const PROFILES = "/api/v1/capabilities/consumer-output/profiles";
/** What a browser with a granted permission and a stereo engine reports; this test page has neither. */
const STEREO = { route_state: "active", permission: "granted", sample_rate_hz: 48_000, max_channel_count: 2, output_latency_s: 0.01 } as const;

/** Send every request to the real server, but let the page report these facts about its output. */
function outputReports(...facts: Partial<ConsumerOutputObservation>[]): void {
  globalThis.fetch = (input, init = {}) => {
    const next = String(input).endsWith(PROFILES) ? facts.shift() : undefined;
    return runtimeFetch(input, next ? { ...init, body: JSON.stringify({ ...JSON.parse(init.body as string), ...next }) } : init);
  };
}
/** Let the real server answer each request at once, but hold its answer until the test hands it over. */
function heldAnswers(): ((error?: Error) => void)[] {
  const held: ((error?: Error) => void)[] = [];
  globalThis.fetch = async (input, init) => {
    const answer = await runtimeFetch(input, init);
    return new Promise<Response>((deliver, lose) => { held.push((error) => { if (error) lose(error); else deliver(answer); }); });
  };
  return held;
}
/** Hand one held answer over and give the page time to act on it. */
const handOver = (answer: (error?: Error) => void, error?: Error) => act(async () => {
  answer(error);
  await new Promise((done) => setTimeout(done, 250));
});
/** The profile that the server keeps for this page's route. */
async function storedProfile(): Promise<ConsumerOutputProfile> {
  const list = await actualJson(PROFILES) as ConsumerOutputProfile[];
  expect(list).toHaveLength(1);
  return list[0];
}
const status = () => screen.findByText(/^Status:/);

beforeAll(async () => { await startRuntime(); }, 120_000);
afterAll(stopRuntime, 120_000);
afterEach(() => { cleanup(); globalThis.fetch = runtimeFetch; localStorage.removeItem(CONSUMER_OUTPUT_PROFILE_KEY); selectAccount(0); });

describe("ConsumerOutputPanel", () => {
  it("shows the careful profile that the server gives to a page without audio facts", async () => {
    selectAccount(0);
    render(<ConsumerOutputPanel />);
    const profile = await status().then(storedProfile);
    expect(await status()).toHaveTextContent(`Status: conservative · profile ${profile.profile_id} revision 1`);
    expect(screen.getByText("44100 Hz · 16-bit · 2 channel")).toBeVisible();
    expect(screen.getByText(/disabled pending compatible stereo facts/)).toBeVisible();
    expect(profile.reason_codes).toContain("permission.unavailable");
    expect(screen.getByText(profile.reason_codes.join(" · "))).toBeVisible();
    expect(screen.getByText(/cannot control your amplifier/)).toBeVisible();
    expect(readConsumerOutputProfile()).toEqual(profile);
  });

  it("shows the exact adaptation of a stereo output and blocks a disconnected one", async () => {
    const user = userEvent.setup();
    selectAccount(1);
    outputReports(STEREO, { route_state: "disconnected" });
    render(<ConsumerOutputPanel />);
    expect(await status()).toHaveTextContent("Status: adapted");
    expect(screen.getByText("48000 Hz · 24-bit · 2 channel")).toBeVisible();
    expect(screen.getByText(/eligible from current runtime facts/)).toBeVisible();
    expect(screen.getByText("runtime_facts.supported")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Retest output" }));
    expect(await screen.findByText("Playback blocked until an active route is detected.")).toBeVisible();
    expect(await status()).toHaveTextContent("Status: blocked");
  });

  it.each([
    { late: "arrives", account: 2, error: undefined },
    { late: "is lost", account: 4, error: new TypeError("Failed to fetch") },
  ])("keeps the route that the person names when the answer to the former one $late later", async ({ account, error }) => {
    const user = userEvent.setup();
    selectAccount(account);
    const answers = heldAnswers();
    render(<ConsumerOutputPanel />);
    await waitFor(() => expect(answers).toHaveLength(1));
    await user.selectOptions(screen.getByLabelText("Output route"), "headphones");
    await waitFor(() => expect(answers).toHaveLength(2));
    await handOver(answers[1]);
    expect(await status()).toHaveTextContent("revision 2");
    await handOver(answers[0], error);
    expect(await status()).toHaveTextContent("revision 2");
    expect(screen.queryByRole("alert")).toBeNull();
    const { observation } = readConsumerOutputProfile()!;
    expect(observation).toMatchObject({ route_kind: "headphones", route_kind_authority: "user_reported" });
    expect((await storedProfile()).observation).toEqual(observation);
  });

  it("waits for the newest answer when the former one arrives first", async () => {
    const user = userEvent.setup();
    selectAccount(2);
    const answers = heldAnswers();
    render(<ConsumerOutputPanel />);
    await waitFor(() => expect(answers).toHaveLength(1));
    await user.selectOptions(screen.getByLabelText("Output route"), "speakers");
    await waitFor(() => expect(answers).toHaveLength(2));
    await handOver(answers[0]);
    expect(screen.getByRole("button", { name: "Checking…" })).toBeDisabled();
    expect(screen.queryByText(/^Status:/)).toBeNull();
    await handOver(answers[1]);
    await status();
    expect(screen.getByRole("button", { name: "Retest output" })).toBeEnabled();
    expect(readConsumerOutputProfile()!.observation.route_kind).toBe("speakers");
  });

  it("observes the output again when the profile runs out", async () => {
    selectAccount(3);
    outputReports({ observed_at_ms: Date.now() - 299_000 });
    render(<ConsumerOutputPanel />);
    await status();
    const { revision } = readConsumerOutputProfile(0)!;
    await waitFor(() => expect(screen.getByText(/^Status:/)).toHaveTextContent(`revision ${revision + 1}`));
  });

  it("stores a report only with consent, corrects it and erases it", async () => {
    const user = userEvent.setup();
    const answers: { path: string; body: { current_revision?: number; revisions?: { feedback: unknown }[] } }[] = [];
    selectAccount(3);
    globalThis.fetch = async (input, init) => {
      const response = await runtimeFetch(input, init);
      answers.push({ path: String(input), body: await response.clone().json() });
      return response;
    };
    render(<ConsumerOutputPanel />);
    await status();
    expect(screen.getByRole("button", { name: "Submit feedback" })).toBeDisabled();
    await user.selectOptions(screen.getByLabelText("Compatibility result"), "adverse");
    await user.type(screen.getByLabelText("Compatibility notes"), "  Stopped immediately ");
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Submit feedback" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Saved revision 1");
    expect(screen.getByRole("checkbox")).not.toBeChecked();
    const profile = readConsumerOutputProfile()!;
    const report = {
      outcome: "adverse", summary: "Stopped immediately", voluntary_consent: true, stage: "playback",
      profile_id: profile.profile_id, profile_revision: profile.revision, build_id: profile.observation.build_id,
    };
    expect(answers.at(-1)!.body.revisions).toEqual([expect.objectContaining({ feedback: expect.objectContaining(report) })]);

    await user.clear(screen.getByLabelText("Compatibility notes"));
    await user.selectOptions(screen.getByLabelText("Compatibility result"), "degraded");
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Save correction" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Saved revision 2"));
    expect(answers.at(-1)!.body.revisions!.map((revision) => revision.feedback)).toEqual([
      expect.objectContaining(report), expect.objectContaining({ ...report, outcome: "degraded", summary: null }),
    ]);

    await user.click(screen.getByRole("button", { name: "Delete my report" }));
    expect(await screen.findByRole("button", { name: "Submit feedback" })).toBeVisible();
    expect(screen.queryByRole("status")).toBeNull();
    expect(answers.at(-1)!.body).toMatchObject({ deleted: true, deleted_revision: 2 });
  });

  it("keeps what is saved and says why when the server refuses", async () => {
    const user = userEvent.setup();
    selectAccount(0);
    render(<ConsumerOutputPanel />);
    await status();
    await user.click(screen.getByRole("checkbox"));
    selectAccount(null);
    await user.click(screen.getByRole("button", { name: "Submit feedback" }));
    expect(await screen.findByRole("alert")).not.toBeEmptyDOMElement();
    expect(screen.queryByRole("status")).toBeNull();
    selectAccount(0);
    await user.click(screen.getByRole("button", { name: "Submit feedback" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Saved revision 1");
    expect(screen.queryByRole("alert")).toBeNull();
    selectAccount(null);
    await user.click(screen.getByRole("button", { name: "Delete my report" }));
    expect(await screen.findByRole("alert")).not.toBeEmptyDOMElement();
    expect(screen.getByRole("status")).toHaveTextContent("Saved revision 1");
    await user.click(screen.getByRole("button", { name: "Retest output" }));
    await waitFor(() => expect(screen.queryByText(/^Status:/)).toBeNull());
    expect(screen.getByRole("alert")).not.toBeEmptyDOMElement();
  });

  it("names the failed step when the connection ends without a reason", async () => {
    const user = userEvent.setup();
    const cut = () => { globalThis.fetch = () => Promise.reject("the connection ended without an error object"); };
    const failed = async (text: string) => { await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(text)); };
    selectAccount(1);
    render(<ConsumerOutputPanel />);
    await status();
    await user.click(screen.getByRole("checkbox"));
    cut();
    await user.click(screen.getByRole("button", { name: "Submit feedback" }));
    await failed("Could not save feedback");
    globalThis.fetch = runtimeFetch;
    await user.click(screen.getByRole("button", { name: "Submit feedback" }));
    await screen.findByRole("status");
    cut();
    await user.click(screen.getByRole("button", { name: "Delete my report" }));
    await failed("Could not delete feedback");
    await user.click(screen.getByRole("button", { name: "Retest output" }));
    await failed("Output detection failed");
  });
});
