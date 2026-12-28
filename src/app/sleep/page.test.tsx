// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Reported journal

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { locks } from "node:worker_threads";
import { PathnameContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { setInterfaceLanguage } from "@/lib/i18n";
import { sleepMessages } from "@/lib/sleep/messages";
import { actualJson, selectAccount, startRuntime, stopRuntime } from "../../../tests/neuron-model-runtime";
import { SESSION_EPOCH_KEY } from "@/lib/session-transition";
import SleepPage from "./page";

/** Mount the actual Next pathname context around the public account page. */
function RoutedPage() { return <PathnameContext value="/sleep"><SleepPage /></PathnameContext>; }

const m = sleepMessages("en");
beforeAll(async () => {
  Object.defineProperty(navigator, "locks", { configurable: true, value: locks });
  await startRuntime();
  await actualJson("/api/v1/privacy/consent", JSON.stringify({ purpose: "PUR-BIOMETRIC", granted: true }));
  selectAccount(1);
  await actualJson("/api/v1/privacy/consent", JSON.stringify({ purpose: "PUR-BIOMETRIC", granted: true }));
  selectAccount(0);
});
afterAll(stopRuntime); afterEach(cleanup);
/** Change actual cookie identity and notify the shared session generation owner. */
async function switchAccount(index: number | null) {
  await act(async () => {
    selectAccount(index);
    const epoch = JSON.stringify({ id: crypto.randomUUID(), session: crypto.randomUUID(), kind: "session" });
    localStorage.setItem(SESSION_EPOCH_KEY, epoch);
    window.dispatchEvent(new StorageEvent("storage", { key: SESSION_EPOCH_KEY, newValue: epoch }));
  });
}
it("renders the static pending English page without accessing private browser state", () => {
  vi.stubGlobal("window", undefined);
  try { expect(renderToString(<RoutedPage />)).toContain(m.checking); }
  finally { vi.unstubAllGlobals(); setInterfaceLanguage("en"); }
});
it("uses actual authentication and navigation, switches language and destroys the previous account's draft", async () => {
  render(<RoutedPage />);
  expect(screen.getByText(m.checking)).toBeVisible();
  await screen.findByText(m.emptyDreams);
  expect(screen.getAllByRole("link").some((link) => link.getAttribute("href") === "/sleep")).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: m.startDream }));
  await waitFor(() => expect(screen.getByRole("button", { name: m.refresh })).toBeEnabled());
  fireEvent.change(screen.getByLabelText(m.narrative), { target: { value: "Private first account draft" } });
  await switchAccount(1);
  await screen.findByText(m.emptyDreams); expect(screen.queryByRole("textbox")).toBeNull();
  await act(async () => { setInterfaceLanguage("sk"); });
  const sk = sleepMessages("sk"); expect(screen.getByRole("heading", { name: sk.title })).toBeVisible();
  expect(screen.getByText(sk.emptyDreams)).toBeVisible();
  expect((await actualJson("/api/v1/sleep/dreams?limit=100") as { sessions: unknown[] }).sessions).toHaveLength(0);
  await switchAccount(null);
  await waitFor(() => expect(screen.getByRole("link", { name: sk.signIn })).toHaveAttribute("href", "/login"));
  expect(screen.queryByRole("region", { name: sk.dreams })).toBeNull();
  await act(async () => { setInterfaceLanguage("en"); });
});
