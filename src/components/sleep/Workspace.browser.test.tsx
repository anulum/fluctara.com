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
import { SleepClient } from "@/lib/sleep/client";
import { sleepMessages } from "@/lib/sleep/messages";
import { Workspace } from "./Workspace";

const m = sleepMessages("en"); let account = "";
beforeEach(async () => { account = (await commands.selectCymaticsAccount(0)).id; });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
/** Await the actual four-route load in native Chromium. */
async function ready() { await waitFor(() => expect(screen.getByRole("button", { name: m.refresh })).toBeEnabled(), { timeout: 10_000 }); }
it("downloads actual loaded account data through a native Blob URL, then recovers from browser refusals", async () => {
  const client = new SleepClient(account), signal = new AbortController().signal;
  const sleep = await client.startSleep("n3", signal); await client.stage(sleep.session_id, "n3", 0, signal);
  const dream = await client.startDream("dream_recall", signal); await client.stopDream(dream.session_id, "Private actual dream. 🌙", signal);
  render(<Workspace account={account} m={m} />); await ready();
  await commands.prepareSsgfDownload(); fireEvent.click(screen.getByRole("button", { name: m.export }));
  const downloaded = await commands.readSsgfDownload();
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
}, 30_000);
