// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real account observations and private page lifetime

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { startRuntime, stopRuntime, selectAccount, waitForRuntimeRequests } from "../../../tests/neuron-model-runtime";
import { SESSION_EPOCH_KEY } from "@/lib/session-transition";

vi.mock("next/navigation", () => ({ usePathname: () => "/neuron-model" }));
import NeuronModelPage from "./page";

beforeAll(async () => {
  Object.defineProperty(navigator, "locks", { configurable: true, value: {
    request: async (_name: string, action: () => Promise<unknown>) => action(),
  } });
  await startRuntime();
}, 120_000);
afterAll(stopRuntime, 120_000); afterEach(cleanup);

async function observeAccount(index: number | null): Promise<void> {
  await act(async () => {
    selectAccount(index);
    const epoch = JSON.stringify({ id: crypto.randomUUID(), session: crypto.randomUUID(), kind: "session" });
    localStorage.setItem(SESSION_EPOCH_KEY, epoch);
    window.dispatchEvent(new StorageEvent("storage", { key: SESSION_EPOCH_KEY, newValue: epoch }));
  });
}

it("waits for actual authentication, discovers the workspace and destroys personal state across real accounts", async () => {
  render(<NeuronModelPage />);
  expect(screen.getByText("Checking account…")).toBeVisible();
  await waitFor(() => expect(screen.getByRole("button", { name: "Save settings" })).toBeEnabled(), { timeout: 10_000 });
  expect(screen.getByRole("heading", { name: "Single-neuron model" })).toBeVisible();
  expect(screen.getAllByRole("link").some((link) => link.getAttribute("href") === "/neuron-model")).toBe(true);
  fireEvent.change(screen.getByLabelText("Replay seed", { exact: true }), { target: { value: "42" } });
  fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
  await act(waitForRuntimeRequests);
  await screen.findByText("Settings saved to your account.");
  fireEvent.click(screen.getByRole("button", { name: "Run simulation" }));
  await act(waitForRuntimeRequests);
  await screen.findByRole("heading", { name: "Single-run result" });
  await observeAccount(1);
  await waitFor(() => expect(screen.getByRole("button", { name: "Save settings" })).toBeEnabled(), { timeout: 10_000 });
  expect(screen.getByLabelText("Replay seed", { exact: true })).toHaveValue("0");
  expect(screen.queryByRole("heading", { name: "Single-run result" })).toBeNull();
  fireEvent.change(screen.getByLabelText("Replay seed", { exact: true }), { target: { value: "43" } });
  fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
  await act(waitForRuntimeRequests);
  await screen.findByText("Settings saved to your account.");
  await observeAccount(0);
  await waitFor(() => expect(screen.getByLabelText("Replay seed", { exact: true })).toHaveValue("42"), { timeout: 10_000 });
  await observeAccount(null);
  await screen.findByRole("link", { name: "Sign in to open your workspace" });
  expect(screen.queryByLabelText("Replay seed", { exact: true })).toBeNull();
  expect(screen.queryByRole("heading", { name: "Single-run result" })).toBeNull();
}, 30_000);
