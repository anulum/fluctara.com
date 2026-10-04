// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual authentication and account transition in the progress page
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { DEFAULT_LANGUAGE, setInterfaceLanguage } from "@/lib/i18n";
import { runtimeFetch, selectAccount, startRuntime, stopRuntime } from "../../../tests/neuron-model-runtime";
import { SESSION_EPOCH_KEY } from "@/lib/session-transition";
vi.mock("next/navigation", () => ({ usePathname: () => "/progress" }));
import ProgressPage from "./page";

beforeAll(async () => {
  Object.defineProperty(navigator, "locks", { configurable: true, value: { request: async (_name: string, action: () => Promise<unknown>) => action() } });
  await startRuntime("tests/e2e/serve_progress_runtime.py");
}, 120_000);
afterAll(stopRuntime, 120_000); afterEach(cleanup);
it("renders the real static page with English server messages without browser storage", () => {
  vi.stubGlobal("window", undefined);
  try {
    expect(setInterfaceLanguage("sk")).toBe("sk");
    expect(renderToString(<ProgressPage />)).toContain("Your progress");
  } finally { vi.unstubAllGlobals(); setInterfaceLanguage(DEFAULT_LANGUAGE); }
});
async function switchAccount(index: number | null) {
  const previous = globalThis.fetch;
  let observed!: (status: number) => void;
  const accountResponse = new Promise<number>(resolve => { observed = resolve; });
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init);
    if (String(input).endsWith("/auth/me")) {
      await response.clone().arrayBuffer();
      observed(response.status);
    }
    return response;
  };
  try {
    await act(async () => {
      selectAccount(index);
      const epoch = JSON.stringify({ id: crypto.randomUUID(), session: crypto.randomUUID(), kind: "session" });
      localStorage.setItem(SESSION_EPOCH_KEY, epoch);
      window.dispatchEvent(new StorageEvent("storage", { key: SESSION_EPOCH_KEY, newValue: epoch }));
      expect(await accountResponse).toBe(index === null ? 401 : 200);
    });
  } finally { globalThis.fetch = previous; }
}
it("hydrates real authentication, discovers the route, destroys old personal data and signs out", async () => {
  render(<ProgressPage />);
  expect(screen.getByText("Checking account…")).toBeVisible();
  await waitFor(() => expect(screen.getByText("First Step")).toBeVisible(), { timeout: 10_000 });
  expect(screen.getByRole("heading", { name: "Your progress" })).toBeVisible();
  expect(screen.getAllByRole("link").some((link) => link.getAttribute("href") === "/progress")).toBe(true);
  expect(screen.getByRole("link", { name: "Open Rewards" })).toHaveAttribute("href", "/rewards");
  expect(screen.getByRole("link", { name: "Open Analytics" })).toHaveAttribute("href", "/analytics");
  await switchAccount(1);
  await waitFor(() => expect(screen.getByText("No earned catalogue achievements yet.")).toBeVisible(), { timeout: 10_000 });
  expect(screen.queryByText("Earned", { exact: true })).toBeNull();
  await switchAccount(null); await screen.findByRole("link", { name: "Sign in to view your progress" });
  expect(screen.queryByRole("region", { name: "Server-timed rewards" })).toBeNull();
}, 30_000);
