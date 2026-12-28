// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Reported journal
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { actualJson, runtimeFetch, selectAccount, startRuntime, stopRuntime } from "../../../tests/neuron-model-runtime";
import { sleepMessages } from "@/lib/sleep/messages";
import { Workspace } from "./Workspace";

const m = sleepMessages("en");
let account = "";
beforeAll(async () => {
  await startRuntime();
  await actualJson("/api/v1/privacy/consent", JSON.stringify({ purpose: "PUR-BIOMETRIC", granted: true }));
  account = (await actualJson("/api/v1/auth/me") as { id: string }).id;
});
afterAll(stopRuntime);
afterEach(() => { cleanup(); globalThis.fetch = runtimeFetch; selectAccount(0); });
/** Wait for the actual four-route read or confirmed-write refresh to settle. */
async function ready() { await waitFor(() => expect(screen.getByRole("button", { name: m.refresh })).toBeEnabled()); }

it("preserves explicit loading/refusal and retries actual saved reads without a fabricated empty view", async () => {
  selectAccount(null);
  render(<Workspace account={account} m={m} />);
  expect(screen.getByText(m.loading)).toBeVisible();
  await screen.findByRole("alert"); await ready();
  expect(screen.queryByRole("region", { name: m.sleep })).toBeNull();
  expect(screen.getByRole("link", { name: m.privacy })).toHaveAttribute("href", "/privacy");
  selectAccount(0);
  fireEvent.click(screen.getByRole("button", { name: m.refresh })); await ready();
  expect(screen.getByText(m.emptySleep)).toBeVisible();
});

it("discards private selections on an account remount and aborts owned read lifetimes", async () => {
  const view = render(<Workspace key={account} account={account} m={m} />); await ready();
  fireEvent.click(screen.getByRole("button", { name: m.startDream })); await ready();
  fireEvent.change(screen.getByLabelText(m.narrative), { target: { value: "Old private draft" } });
  selectAccount(1);
  await actualJson("/api/v1/privacy/consent", JSON.stringify({ purpose: "PUR-BIOMETRIC", granted: true }));
  const other = (await actualJson("/api/v1/auth/me") as { id: string }).id;
  view.rerender(<Workspace key={other} account={other} m={m} />); await ready();
  expect(screen.queryByRole("textbox")).toBeNull(); expect(screen.getByText(m.emptyDreams)).toBeVisible();
  selectAccount(0);
  let requested: AbortSignal | null = null;
  globalThis.fetch = (input, init) => !String(input).includes("/sleep/sessions?") ? runtimeFetch(input, init) :
    new Promise<Response>((_resolve, reject) => { requested = init!.signal!; requested.addEventListener("abort", () => reject(requested!.reason), { once: true }); });
  fireEvent.click(screen.getByRole("button", { name: m.refresh }));
  await waitFor(() => expect(requested).not.toBeNull());
  view.unmount(); expect((requested as AbortSignal | null)?.aborted).toBe(true);
  const immediate = render(<Workspace account={account} m={m} />); immediate.unmount();
});
