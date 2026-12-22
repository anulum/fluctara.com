// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual HTTP and SQL editorial workspace journeys
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { actualJson, runtimeFetch, selectAccount, startRuntime, stopRuntime, waitForRuntimeRequests } from "../../../tests/neuron-model-runtime";
import { ArsisClient } from "@/lib/arsis/client";
import { object } from "@/lib/arsis/admission";
import { arsisMessages } from "@/lib/arsis/messages";
import { settlePage } from "../../../tests/settle-page";
import { Workspace } from "./Workspace";

const m = arsisMessages("en"); const signal = () => new AbortController().signal;
let api: ArsisClient;
const button = (name: string) => screen.getByRole("button", { name });
const edit = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name, { exact: true }), { target: { value } });
beforeAll(() => startRuntime(), 120000); afterAll(stopRuntime, 120000);
beforeEach(async () => {
  selectAccount(0); api = new ArsisClient(String(object(await actualJson("/api/v1/auth/me")).id));
  await api.save({ ...await api.load(signal()), preferred_goals: [] }, signal());
});
afterEach(() => { cleanup(); globalThis.fetch = runtimeFetch; selectAccount(0); });

async function open() {
  render(<Workspace account={api.account} m={m} />);
  await act(waitForRuntimeRequests);
  await waitFor(() => expect(button(m.save)).toBeEnabled());
}

/** A selected protocol shows the tone player, which reads the listening allowance by itself. */
async function reportReady() {
  await screen.findByRole("region", { name: m.report });
  await act(waitForRuntimeRequests);
  await waitFor(() => expect(screen.queryByText("Checking listening allowance…")).toBeNull());
  await settlePage();
}

async function choose() {
  fireEvent.click(button(m.choose));
  const region = screen.getByRole("region", { name: m.suggestions });
  await waitFor(() => expect(within(region).getAllByRole("button", { name: m.select })[0]).toBeEnabled());
  fireEvent.click(within(region).getAllByRole("button", { name: m.select })[0]);
  await reportReady();
}

it("saves ordered preferences, restores them and records explicit source-labelled personal feedback", async () => {
  await open();
  fireEvent.click(screen.getByRole("checkbox", { name: m.focus }));
  fireEvent.click(screen.getByRole("checkbox", { name: m.relaxation }));
  fireEvent.click(screen.getAllByRole("button", { name: m.up })[1]);
  edit(m.morning_goal, "focus");
  fireEvent.click(screen.getByText(m.scalars)); edit(m.key, "personal_setting"); edit(m.value, "0");
  fireEvent.click(button(m.add)); fireEvent.click(button(m.save)); await act(waitForRuntimeRequests); await screen.findByText(m.saved);
  // The workspace rereads its history after a write; it finishes before the test asks the server.
  await waitFor(() => expect(button(m.refresh)).toBeEnabled());
  const saved = await api.load(signal());
  expect(saved.preferred_goals).toEqual(["relaxation", "focus"]);
  expect(saved.circadian_preferences.morning_goal).toBe("focus"); expect(saved.sensitivity_profile.personal_setting).toBe(0);
  fireEvent.click(button(m.refresh)); await waitFor(() => expect(button(m.save)).toBeEnabled());
  expect(screen.getByRole("checkbox", { name: m.focus })).toBeChecked();
  const before = await api.statistics(signal());
  await choose(); const report = screen.getByRole("region", { name: m.report });
  fireEvent.click(within(report).getByRole("button", { name: m.record })); await act(waitForRuntimeRequests); await screen.findByText(m.recorded);
  await waitFor(() => expect(within(report).getByRole("button", { name: m.rate })).toBeEnabled());
  fireEvent.change(within(report).getByLabelText(m.rating), { target: { value: "0" } });
  fireEvent.click(within(report).getByRole("button", { name: m.rate })); await act(waitForRuntimeRequests); await screen.findByText(m.rated);
  await waitFor(() => expect(within(report).getByRole("button", { name: m.rate })).toBeEnabled());
  const history = await api.statistics(signal()); expect(history.total_sessions).toBe(before.total_sessions + 1);
  expect(history.score_summaries.user_rating.mean).toBe(0);
  expect(history.score_summaries.session_evs.mean).toBeNull();
  const stats = screen.getByRole("region", { name: m.statistics });
  await waitFor(() => expect(within(stats).getByRole("row", { name: `${m.user_rating} 1 0` })).toBeVisible());
});

it("requires a real read and informed acknowledgement after a committed response is cancelled", async () => {
  await open(); await choose(); const before = await api.statistics(signal());
  let release!: () => void; let received = false;
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init);
    if (String(input).endsWith("/arsis/session/record")) {
      expect(response.status).toBe(200); received = true;
      await new Promise<void>((done) => { release = done; });
    }
    return response;
  };
  const report = screen.getByRole("region", { name: m.report });
  fireEvent.click(within(report).getByRole("button", { name: m.record }));
  await act(waitForRuntimeRequests);
  await waitFor(() => expect(received).toBe(true)); fireEvent.click(button(m.cancel));
  expect(screen.getByText(m.uncertain)).toBeVisible();
  expect(within(report).getByRole("button", { name: m.record })).toBeDisabled();
  expect(screen.getByRole("checkbox", { name: m.acknowledge })).toBeDisabled();
  globalThis.fetch = runtimeFetch; release();
  expect((await api.statistics(signal())).total_sessions).toBe(before.total_sessions + 1);
  fireEvent.click(button(m.refresh)); await waitFor(() => expect(screen.getByRole("checkbox", { name: m.acknowledge })).toBeEnabled());
  expect(within(report).getByRole("button", { name: m.record })).toBeDisabled();
  fireEvent.click(screen.getByRole("checkbox", { name: m.acknowledge }));
  expect(within(report).getByRole("button", { name: m.record })).toBeEnabled();
  expect((await api.statistics(signal())).total_sessions).toBe(before.total_sessions + 1);
});

it("cancels a delayed actual read without accepting a later owner snapshot", async () => {
  await open(); let release!: () => void; let received = false;
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init);
    if (String(input).endsWith("/arsis/preferences")) {
      received = true; await new Promise<void>((done) => { release = done; });
    }
    return response;
  };
  fireEvent.click(button(m.refresh)); await waitFor(() => expect(received).toBe(true));
  fireEvent.click(button(m.cancel)); globalThis.fetch = runtimeFetch; release();
  await waitFor(() => expect(button(m.refresh)).toBeEnabled());
  expect(screen.queryByText(m.uncertain)).toBeNull(); expect(button(m.save)).toBeEnabled();
});

it("reports a failed actual catalogue read and recovers through an explicit reload", async () => {
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init);
    if (String(input).endsWith("/arsis/status")) throw new Error("Injected connection loss after actual read");
    return response;
  };
  render(<Workspace account={api.account} m={m} />); await screen.findByText(m.failed);
  expect(screen.queryByRole("button", { name: m.save })).toBeNull();
  globalThis.fetch = runtimeFetch; fireEvent.click(button(m.refresh));
  await waitFor(() => expect(button(m.save)).toBeEnabled());
});

it("keeps an acknowledged report confirmed when only the following statistics read fails", async () => {
  await open(); await choose(); let acknowledged = false;
  let failed!: () => void;
  const readFailed = new Promise<void>(resolve => { failed = resolve; });
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init);
    if (String(input).endsWith("/arsis/session/record")) acknowledged = response.ok;
    if (acknowledged && String(input).endsWith("/stats")) { failed(); throw new Error("Injected read failure"); }
    return response;
  };
  await act(async () => { fireEvent.click(button(m.record)); await readFailed; });
  await screen.findByText(m.refreshFailed);
  expect(screen.getByText(m.recorded)).toBeVisible(); expect(screen.queryByText(m.uncertain)).toBeNull();
});

it("shows an uncertain rating acknowledgement and never silently repeats its append", async () => {
  await open(); await choose(); const before = await api.statistics(signal());
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init);
    if (String(input).endsWith("/arsis/effectiveness")) throw new Error("Injected lost committed acknowledgement");
    return response;
  };
  edit(m.rating, "0"); fireEvent.click(button(m.rate)); await screen.findByText(m.uncertain);
  expect(screen.getByText(m.failed)).toBeVisible(); globalThis.fetch = runtimeFetch;
  expect((await api.statistics(signal())).score_summaries.user_rating.samples).toBe(before.score_summaries.user_rating.samples + 1);
});

it("ignores duplicate actions in one render batch and tears down an actual in-flight read", async () => {
  await open(); let release!: () => void; let received = false; let reads = 0;
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init);
    if (String(input).endsWith("/arsis/preferences")) {
      reads += 1; received = true; await new Promise<void>((done) => { release = done; });
    }
    return response;
  };
  const refresh = button(m.refresh);
  act(() => { fireEvent.click(refresh); fireEvent.click(refresh); });
  await waitFor(() => expect(received).toBe(true)); expect(reads).toBe(1);
  const cancel = button(m.cancel); act(() => { fireEvent.click(cancel); fireEvent.click(cancel); });
  cleanup(); globalThis.fetch = runtimeFetch; release();
  expect((await api.load(signal())).preferred_goals).toEqual([]);
  const view = render(<Workspace account={api.account} m={m} />); view.unmount();
  await Promise.resolve(); expect(screen.queryByText(m.refreshed)).toBeNull();
});

it("selects a catalogue entry explicitly without creating a recommendation or report", async () => {
  await open(); const before = await api.statistics(signal());
  fireEvent.click(screen.getByText(m.catalogue)); const details = screen.getByText(m.catalogue).closest("details")!;
  fireEvent.click(within(details).getAllByRole("button", { name: m.select })[0]);
  expect(screen.getByRole("region", { name: m.report })).toBeVisible();
  await reportReady();
  expect((await api.statistics(signal())).total_sessions).toBe(before.total_sessions);
});

it("asks for the biometric choice when supplied context is refused, and suggests once it is given", async () => {
  await open();
  fireEvent.click(screen.getByText(m.context)); edit(`${m.heart_rate} · BPM`, "61");
  fireEvent.click(button(m.choose)); await act(waitForRuntimeRequests);
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(m.needsChoice));
  expect(within(screen.getByRole("alert")).getByRole("link", { name: m.privacyLink })).toHaveAttribute("href", "/privacy");
  expect(screen.getByText(m.none)).toBeVisible();
  await actualJson("/api/v1/privacy/consent", JSON.stringify({ purpose: "PUR-BIOMETRIC", granted: true }));
  try {
    await waitFor(() => expect(button(m.choose)).toBeEnabled());
    fireEvent.click(button(m.choose)); await act(waitForRuntimeRequests);
    const region = screen.getByRole("region", { name: m.suggestions });
    await waitFor(() => expect(within(region).getAllByRole("button", { name: m.select }).length).toBeGreaterThan(0));
    expect(screen.queryByRole("alert")).toBeNull();
  } finally {
    await actualJson("/api/v1/privacy/consent/withdraw/PUR-BIOMETRIC", "");
  }
});
