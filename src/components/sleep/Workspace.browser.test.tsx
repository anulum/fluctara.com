// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Reported journal

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { commands } from "vitest/browser";
import { HANGING_STEP_MS } from "../../../config/test/limits";
import { api, authenticatedJson } from "@/lib/api";
import { SleepClient } from "@/lib/sleep/client";
import { sleepMessages } from "@/lib/sleep/messages";
import { Workspace } from "./Workspace";

const m = sleepMessages("en"); let account = "";
const wait = { timeout: HANGING_STEP_MS };
/** Record a real decision independently of this tab's notification channel. */
async function decide(granted: boolean) {
  await authenticatedJson("/api/v1/privacy/consent", {
    method: "POST", body: JSON.stringify({ purpose: "PUR-BIOMETRIC", granted }),
  });
}
beforeEach(async () => {
  account = (await commands.selectCymaticsAccount(0)).id;
  await decide(true);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
/** Await the actual four-route load in native Chromium. */
async function ready() { await waitFor(() => expect(screen.getByRole("button", { name: m.refresh })).toBeEnabled()); }
it("downloads actual loaded account data through a native Blob URL, then recovers from browser refusals", async () => {
  const client = new SleepClient(account), signal = new AbortController().signal;
  const sleep = await client.startSleep("n3", signal); await client.stage(sleep.session_id, "n3", 0, signal);
  const dream = await client.startDream("dream_recall", signal); await client.stopDream(dream.session_id, "Private actual dream. 🌙", signal);
  render(<Workspace account={account} m={m} />); await ready();
  await commands.prepareSsgfDownload(); fireEvent.click(screen.getByRole("button", { name: m.export }));
  const downloaded = await commands.readSsgfDownload();
  expect(downloaded.receipt).not.toHaveProperty("reportsAllowed");
  expect(downloaded.filename).toBe("fluctara-sleep-journal.json");
  expect(downloaded.receipt).toMatchObject({ schema_version: "reported-sleep-journal.v1", account, record_limit: 100,
    sleep: [expect.objectContaining({ session_id: sleep.session_id, sleep_score: null })],
    dreams: [expect.objectContaining({ session_id: dream.session_id, dream_report: "Private actual dream. 🌙", output_emitted: false })] });
  const allocate = vi.spyOn(URL, "createObjectURL").mockImplementationOnce(() => { throw new Error("Object URL denied"); });
  fireEvent.click(screen.getByRole("button", { name: m.export })); expect(screen.getByRole("alert")).toHaveTextContent(m.exportFailed);
  allocate.mockRestore();
  const revoke = vi.spyOn(URL, "revokeObjectURL");
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementationOnce(() => { throw new Error("Download denied"); });
  fireEvent.click(screen.getByRole("button", { name: m.export })); expect(revoke).toHaveBeenCalledTimes(1);
  click.mockRestore();
  await commands.prepareSsgfDownload(); fireEvent.click(screen.getByRole("button", { name: m.export }));
  expect((await commands.readSsgfDownload()).receipt).toMatchObject({ account });
  expect(screen.queryByRole("alert")).toBeNull(); expect(document.querySelector("a[download]")).toBeNull();
});

/** Load a retained plan through the same controls after each change of consent. */
async function choosePlan(planId: string) {
  fireEvent.click(screen.getByRole("button", { name: m.tmrLoadPlans }));
  const select = await screen.findByLabelText(m.tmrChoosePlan, {}, wait);
  fireEvent.change(select, { target: { value: planId } });
}

/** Create a learning plan independent of any morning observations. */
async function learningPlan() {
  return new SleepClient(account).createTmrPlan({
    cue_id: "soft_chime_c4", learning_label: "Vocabulary", mode: "gated_eeg",
    open_loop_opt_in: false, open_loop_warning_acknowledged: false,
  }, new AbortController().signal);
}

it("forgets journal and recall drafts on withdrawal while keeping the clock, plan and audio", async () => {
  const client = new SleepClient(account), signal = new AbortController().signal;
  const plan = await learningPlan();
  await client.logTmrRecall(plan.plan_id, "Morning observation", 4, false, signal);
  render(<Workspace account={account} m={m} />); await ready();
  fireEvent.click(screen.getByRole("button", { name: m.startDream })); await ready();
  fireEvent.change(screen.getByLabelText(m.narrative), { target: { value: "Unsubmitted report" } });
  fireEvent.change(screen.getByLabelText(m.wake), { target: { value: "06:12" } });
  await choosePlan(plan.plan_id);
  expect(screen.getByText(/Morning observation/)).toBeVisible();
  fireEvent.change(screen.getByLabelText(m.tmrRecallNotes), { target: { value: "Recall draft" } });
  fireEvent.change(screen.getByLabelText(m.tmrConfidence), { target: { value: "5" } });
  fireEvent.click(screen.getByLabelText(m.tmrDisrupted));
  fireEvent.click(screen.getByRole("button", { name: m.tmrAuditionCue }));
  await waitFor(() => expect(document.querySelector("audio")).toHaveAttribute("src"), wait);
  const audio = document.querySelector("audio"), source = audio?.src;

  await api.withdrawPrivacyConsent("PUR-BIOMETRIC");
  expect(await screen.findByText(m.consent, {}, wait)).toHaveAttribute("lang", "en");
  await ready();
  expect(screen.queryByLabelText(m.narrative)).toBeNull();
  expect(screen.queryByText(/Morning observation/)).toBeNull();
  expect(screen.queryByRole("button", { name: m.export })).toBeNull();
  expect(screen.getByLabelText(m.wake)).toHaveValue("06:12");
  expect(document.querySelector("audio")).toBe(audio);
  expect(audio?.src).toEqual(source);
  await choosePlan(plan.plan_id);
  expect(screen.getByRole("button", { name: m.tmrDeletePlan })).toBeEnabled();
  expect(screen.queryByLabelText(m.tmrRecallNotes)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: m.saveClock })); await ready();
  expect((await client.load(signal)).profile?.wake_time).toBe("06:12");

  await decide(true);
  fireEvent.click(screen.getByRole("button", { name: m.refresh })); await ready();
  expect(screen.getByText(m.emptyDreams)).toBeVisible();
  await choosePlan(plan.plan_id);
  expect(screen.getByText(m.tmrRecallEmpty)).toBeVisible();
  expect(screen.getByLabelText(m.tmrRecallNotes)).toHaveValue("");
  expect(screen.getByLabelText(m.tmrConfidence)).toHaveValue("3");
  expect(screen.getByLabelText(m.tmrDisrupted)).not.toBeChecked();
  await client.deleteTmrPlan(plan.plan_id, signal);
});

it("discards the open dream if a different device declines before submission", async () => {
  render(<Workspace account={account} m={m} />); await ready();
  fireEvent.click(screen.getByRole("button", { name: m.startDream })); await ready();
  fireEvent.change(screen.getByLabelText(m.narrative), { target: { value: "Do not send" } });
  await decide(false);
  fireEvent.click(screen.getByRole("button", { name: m.finishDream }));
  await screen.findByText(m.consent, {}, wait);
  expect(screen.queryByLabelText(m.narrative)).toBeNull();
  expect(screen.queryByText(m.uncertain)).toBeNull();
  expect(screen.getByRole("button", { name: m.saveClock })).toBeEnabled();
});

it("closes the journal on a refused morning report even without a tab notification", async () => {
  const plan = await learningPlan();
  render(<Workspace account={account} m={m} />); await ready();
  await choosePlan(plan.plan_id);
  fireEvent.change(screen.getByLabelText(m.tmrRecallNotes), { target: { value: "Do not send" } });
  await decide(false);
  fireEvent.click(screen.getByRole("button", { name: m.tmrLogRecall }));
  await screen.findByText(m.consent, {}, wait);
  expect(screen.queryByLabelText(m.tmrRecallNotes)).toBeNull();
  expect(screen.queryByRole("button", { name: m.startDream })).toBeNull();
  await choosePlan(plan.plan_id);
  fireEvent.click(screen.getByRole("button", { name: m.tmrDeletePlan }));
  await screen.findByText(m.tmrEmpty, {}, wait);
});

it("keeps an unfinished morning report out of a different plan even with the same label", async () => {
  const first = await learningPlan(), second = await learningPlan();
  const client = new SleepClient(account), signal = new AbortController().signal;
  render(<Workspace account={account} m={m} />); await ready();
  await choosePlan(first.plan_id);
  fireEvent.change(screen.getByLabelText(m.tmrRecallNotes), { target: { value: "First plan only" } });
  fireEvent.change(screen.getByLabelText(m.tmrConfidence), { target: { value: "1" } });
  fireEvent.click(screen.getByLabelText(m.tmrDisrupted));
  fireEvent.change(screen.getByLabelText(m.tmrChoosePlan), { target: { value: second.plan_id } });
  expect(screen.getByLabelText(m.tmrRecallNotes)).toHaveValue("");
  expect(screen.getByLabelText(m.tmrConfidence)).toHaveValue("3");
  expect(screen.getByLabelText(m.tmrDisrupted)).not.toBeChecked();
  fireEvent.change(screen.getByLabelText(m.tmrRecallNotes), { target: { value: "Second plan only" } });
  fireEvent.click(screen.getByRole("button", { name: m.tmrLogRecall }));
  // The textarea also contains the draft while the server is still saving it.
  await screen.findByText("3/5 · Second plan only", { selector: "li" }, wait);
  expect(screen.getByLabelText(m.tmrRecallNotes)).toHaveValue("");
  const { plans } = await client.loadTmr(signal);
  expect(plans.find(plan => plan.plan_id === first.plan_id)?.recall_logs).toEqual([]);
  expect(plans.find(plan => plan.plan_id === second.plan_id)?.recall_logs).toMatchObject([
    { recall_notes: "Second plan only", confidence_rating: 3, sleep_disrupted: false },
  ]);
  await client.deleteTmrPlan(first.plan_id, signal);
  await client.deleteTmrPlan(second.plan_id, signal);
});
