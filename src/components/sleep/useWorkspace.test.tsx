// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Reported journal
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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

import { renderHook } from "@testing-library/react";
import { useWorkspace } from "./useWorkspace";

it("treats cancellation after a real saved append as uncertain until readback and explicit acknowledgement", async () => {
  render(<Workspace account={account} m={m} />); await ready();
  let materialised = false, waiting: AbortSignal | null = null;
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init);
    if (!String(input).includes("/sleep/sessions/start")) return response;
    materialised = true; waiting = init!.signal!;
    return new Promise<Response>((_resolve, reject) => waiting!.addEventListener("abort", () => reject(waiting!.reason), { once: true }));
  };
  fireEvent.click(screen.getByRole("button", { name: m.startSleep }));
  await waitFor(() => expect(materialised).toBe(true));
  expect(screen.getByRole("button", { name: m.startDream })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: m.cancel }));
  expect(screen.getByText(m.cancelled)).toBeVisible();
  expect(screen.getByRole("checkbox")).toBeDisabled(); expect(screen.getByRole("button", { name: m.startSleep })).toBeDisabled();
  globalThis.fetch = runtimeFetch;
  fireEvent.click(screen.getByRole("button", { name: m.refresh })); await ready();
  expect(screen.getByRole("checkbox")).toBeEnabled(); expect(screen.getByRole("button", { name: m.startSleep })).toBeDisabled();
  const rows = screen.getByLabelText(m.chooseSleep).querySelectorAll("option"); expect(rows.length).toBe(2);
  fireEvent.click(screen.getByRole("checkbox"));
  expect(screen.getByRole("button", { name: m.startSleep })).toBeEnabled();
  fireEvent.click(screen.getByRole("checkbox")); expect(screen.getByRole("button", { name: m.startDream })).toBeDisabled();
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: m.startDream })); await ready();
  expect(screen.queryByRole("checkbox")).toBeNull();
});

it("distinguishes confirmed writes from failed refresh and preserves a confirmed saved clock", async () => {
  render(<Workspace account={account} m={m} />); await ready();
  let saved = false;
  globalThis.fetch = async (input, init) => {
    if (saved && String(input).includes("/sleep/sessions?")) throw new TypeError("Actual read transport unavailable");
    const response = await runtimeFetch(input, init);
    if (String(input).endsWith("/sleep/circadian/profile")) saved = true;
    return response;
  };
  fireEvent.change(screen.getByLabelText(m.wake), { target: { value: "06:30" } });
  fireEvent.click(screen.getByRole("button", { name: m.saveClock })); await ready();
  expect(screen.getByRole("alert")).toHaveTextContent(m.refreshFailed);
  expect(screen.getByText(m.saved)).toBeVisible(); expect(screen.queryByRole("checkbox")).toBeNull();
  expect(screen.getByLabelText(m.wake)).toHaveValue("06:30");
  expect(screen.queryByText(m.unsaved)).toBeNull();
  expect(screen.getByRole("button", { name: m.export })).toBeDisabled();
  globalThis.fetch = runtimeFetch; fireEvent.click(screen.getByRole("button", { name: m.refresh })); await ready();
});

it("refuses a genuinely failed write without retry and serialises already pending public intents", async () => {
  const view = renderHook(() => useWorkspace(account));
  await waitFor(() => expect(view.result.current.busy).toBeNull());
  act(() => view.result.current.cancel());
  selectAccount(null);
  await act(async () => { await view.result.current.run({ kind: "startSleep", stage: "n3" }); });
  expect(view.result.current.uncertain).toBe(true); expect(view.result.current.error).toBe("failed");
  selectAccount(0); let began = false;
  globalThis.fetch = (input, init) => !String(input).includes("/sleep/sessions?") ? runtimeFetch(input, init) :
    new Promise<Response>((_resolve, reject) => { began = true; init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason), { once: true }); });
  let pending: Promise<void> | undefined;
  act(() => { pending = view.result.current.run({ kind: "load" }); });
  await waitFor(() => expect(began).toBe(true));
  await act(async () => { await view.result.current.run({ kind: "startDream", intent: "dream_recall" }); });
  expect(view.result.current.busy).toBe("load");
  await act(async () => { view.result.current.cancel(); await pending; });
  expect(view.result.current.notice).toBe("cancelled");
  view.unmount();
});

it("keeps an actually confirmed write confirmed when only its subsequent read is cancelled", async () => {
  render(<Workspace account={account} m={m} />); await ready();
  let confirmed = false, reading = false, writes = 0;
  globalThis.fetch = async (input, init) => {
    if (confirmed && String(input).includes("/sleep/sessions?")) {
      reading = true;
      return new Promise<Response>((_resolve, reject) => init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason), { once: true }));
    }
    const response = await runtimeFetch(input, init);
    if (String(input).endsWith("/sleep/circadian/profile")) { confirmed = response.ok; writes++; }
    return response;
  };
  fireEvent.change(screen.getByLabelText(m.wake), { target: { value: "05:30" } });
  fireEvent.click(screen.getByRole("button", { name: m.saveClock }));
  await waitFor(() => expect(reading).toBe(true));
  expect(screen.getByText(m.saved)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: m.cancel }));
  expect(screen.getByRole("alert")).toHaveTextContent(m.refreshFailed);
  expect(screen.getByText(m.saved)).toBeVisible();
  expect(screen.queryByRole("checkbox")).toBeNull();
  expect(screen.getByLabelText(m.wake)).toHaveValue("05:30");
  expect(screen.getByRole("button", { name: m.export })).toBeDisabled();
  expect(writes).toBe(1);
  globalThis.fetch = runtimeFetch;
  fireEvent.click(screen.getByRole("button", { name: m.refresh })); await ready();
  expect(screen.getByLabelText(m.wake)).toHaveValue("05:30");
  expect(writes).toBe(1);
});

/** Record the choice as another device would, without a notice to this tab. */
const choose = (granted: boolean) =>
  actualJson("/api/v1/privacy/consent", JSON.stringify({ purpose: "PUR-BIOMETRIC", granted }));
/** Fail one route in transport and let the server answer every other request. */
function failRoute(route: string) {
  globalThis.fetch = async (input, init) => {
    if (String(input).endsWith(route)) throw new TypeError("Actual read transport unavailable");
    return runtimeFetch(input, init);
  };
}

it.each([
  { step: "refresh", notice: null, error: m.failed },
  { step: "saveClock", notice: m.saved, error: m.refreshFailed },
] as const)("hides refused reports after $step even if the catalogue fails as well", async ({ step, notice, error }) => {
  await choose(true);
  render(<Workspace account={account} m={m} />); await ready();
  expect(screen.getByRole("button", { name: m.startDream })).toBeEnabled();
  await choose(false); failRoute("/sleep/stages");
  if (step === "saveClock") fireEvent.change(screen.getByLabelText(m.wake), { target: { value: "06:45" } });
  fireEvent.click(screen.getByRole("button", { name: m[step] })); await ready();
  expect(screen.getByText(m.consent)).toBeVisible();
  expect(screen.queryByRole("button", { name: m.startDream })).toBeNull();
  expect(screen.queryByRole("button", { name: m.export })).toBeNull();
  expect(screen.getByRole("alert")).toHaveTextContent(error);
  if (notice) expect(screen.getByText(notice)).toBeVisible();
});

it("reports a failed first load of an account that keeps its reports private", async () => {
  await choose(false); failRoute("/sleep/stages");
  const view = renderHook(() => useWorkspace(account));
  await waitFor(() => expect(view.result.current.busy).toBeNull());
  expect(view.result.current.error).toBe("failed"); expect(view.result.current.data).toBeNull();
  globalThis.fetch = runtimeFetch;
  await act(async () => { await view.result.current.run({ kind: "load" }); });
  expect(view.result.current.error).toBeNull(); expect(view.result.current.data?.reportsAllowed).toBe(false);
  view.unmount();
});

it("hides refused reports at once and keeps them hidden when the rest of the read is cancelled", async () => {
  await choose(true);
  render(<Workspace account={account} m={m} />); await ready();
  await choose(false);
  globalThis.fetch = (input, init) => !String(input).endsWith("/sleep/stages") ? runtimeFetch(input, init) :
    new Promise<Response>((_resolve, reject) => init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason), { once: true }));
  fireEvent.click(screen.getByRole("button", { name: m.refresh }));
  expect(await screen.findByText(m.consent)).toBeVisible();
  expect(screen.getByRole("button", { name: m.refresh })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: m.cancel })); await ready();
  expect(screen.getByText(m.cancelled)).toBeVisible();
  expect(screen.getByText(m.consent)).toBeVisible();
  expect(screen.queryByRole("button", { name: m.startDream })).toBeNull();
  expect(screen.queryByRole("button", { name: m.export })).toBeNull();
  expect(screen.getByRole("button", { name: m.saveClock })).toBeEnabled();
});
