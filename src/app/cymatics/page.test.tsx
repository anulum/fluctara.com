// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual account-scoped cymatics page transitions
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { startRuntime, stopRuntime, selectAccount } from "../../../tests/neuron-model-runtime";
import { SESSION_EPOCH_KEY } from "@/lib/session-transition";
import { cymaticsApi } from "@/lib/cymatics/client";
import { cymaticsMessages } from "@/lib/cymatics/messages";
import { defaultControls } from "@/lib/cymatics/contracts";
vi.mock("next/navigation", () => ({ usePathname: () => "/cymatics" }));
import CymaticsPage from "./page";

const m = cymaticsMessages("en");
beforeAll(async () => {
  Object.defineProperty(navigator, "locks", { configurable: true, value: { request: async (_name: string, action: () => Promise<unknown>) => action() } });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  await startRuntime();
}, 120_000);
afterAll(async () => { await stopRuntime(); vi.unstubAllGlobals(); }, 120_000);
afterEach(cleanup);

async function account(index: number | null) {
  await act(async () => {
    selectAccount(index);
    const epoch = JSON.stringify({ id: crypto.randomUUID(), session: crypto.randomUUID(), kind: "session" });
    localStorage.setItem(SESSION_EPOCH_KEY, epoch);
    window.dispatchEvent(new StorageEvent("storage", { key: SESSION_EPOCH_KEY, newValue: epoch }));
  });
}

it("routes through actual account confirmation and destroys the previous private workspace on each account switch", async () => {
  const image = defaultControls(); image.study = { kind: "chladni", resolution: 128, m: 7, n: 4, frequency: 396 };
  await cymaticsApi.save(image, new AbortController().signal);
  render(<CymaticsPage />);
  expect(screen.getByText(m.loading)).toBeVisible();
  await waitFor(() => expect(screen.getByLabelText("m", { exact: true })).toHaveValue(7), { timeout: 10_000 });
  expect(screen.getByRole("heading", { name: m.title })).toBeVisible();
  expect(screen.getAllByRole("link").some((link) => link.getAttribute("href") === "/cymatics")).toBe(true);
  fireEvent.change(screen.getByLabelText("m", { exact: true }), { target: { value: "12" } });
  await account(1);
  await waitFor(() => expect(screen.getByLabelText("m", { exact: true })).toHaveValue(3), { timeout: 10_000 });
  await account(0);
  await waitFor(() => expect(screen.getByLabelText("m", { exact: true })).toHaveValue(7), { timeout: 10_000 });
  await account(null); await screen.findByRole("link", { name: m.signIn });
  expect(screen.queryByLabelText("m", { exact: true })).toBeNull();
}, 30_000);
