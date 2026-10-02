// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real authenticated geometry page and private account transitions
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { locks } from "node:worker_threads";
import { runtimeFetch, startRuntime, stopRuntime, selectAccount } from "../../../tests/neuron-model-runtime";
import { SESSION_EPOCH_KEY } from "@/lib/session-transition";
import { setInterfaceLanguage } from "@/lib/i18n";
import { defaultPreferences } from "@/lib/ssgf/contracts";
import { ssgfApi } from "@/lib/ssgf/client";
import { ssgfMessages } from "@/lib/ssgf/messages";
vi.mock("next/navigation", () => ({ usePathname: () => "/ssgf" }));
import SsgfPage from "./page";

const m = ssgfMessages("en"), signal = () => new AbortController().signal;
beforeAll(async () => {
  Object.defineProperty(navigator, "locks", { configurable: true, value: locks });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  await startRuntime();
}, 120_000);
afterAll(async () => { await stopRuntime(); vi.unstubAllGlobals(); }, 120_000);
afterEach(() => { cleanup(); globalThis.fetch = runtimeFetch; setInterfaceLanguage("en"); });
async function account(index: number | null) {
  await act(async () => {
    selectAccount(index);
    const epoch = JSON.stringify({ id: crypto.randomUUID(), session: crypto.randomUUID(), kind: "session" });
    localStorage.setItem(SESSION_EPOCH_KEY, epoch);
    window.dispatchEvent(new StorageEvent("storage", { key: SESSION_EPOCH_KEY, newValue: epoch }));
  });
}

it("waits for actual account confirmation, mounts EN/SK navigation and destroys previous private drafts", async () => {
  await ssgfApi.save({ ...defaultPreferences(), seed_decimal: "18446744073709551615" }, signal());
  render(<SsgfPage />);
  expect(screen.getByText(m.waitAuth)).toBeVisible();
  await waitFor(() => expect(screen.getByLabelText(m.seed)).toHaveValue("18446744073709551615"), { timeout: 10_000 });
  expect(screen.getByRole("heading", { name: m.title })).toBeVisible();
  expect(screen.getAllByRole("link").some((link) => link.getAttribute("href") === "/ssgf")).toBe(true);
  fireEvent.change(screen.getByLabelText(m.seed), { target: { value: "9007199254740993" } });
  await account(1);
  await waitFor(() => expect(screen.getByLabelText(m.seed)).toHaveValue("42"), { timeout: 10_000 });
  await account(0);
  await waitFor(() => expect(screen.getByLabelText(m.seed)).toHaveValue("18446744073709551615"), { timeout: 10_000 });
  act(() => { setInterfaceLanguage("sk"); });
  const sk = ssgfMessages("sk");
  expect(screen.getByRole("heading", { name: sk.title })).toBeVisible();
  expect(screen.getByLabelText(sk.seed)).toHaveValue("18446744073709551615");
  await account(null);
  await screen.findByRole("link", { name: sk.signIn });
  expect(screen.queryByLabelText(sk.seed)).toBeNull();
}, 30_000);
