// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual cookie-account hydration and source findings page lifetime
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { DEFAULT_LANGUAGE, setInterfaceLanguage } from "@/lib/i18n";
import { selectAccount, startRuntime, stopRuntime } from "../../../../tests/neuron-model-runtime";
import { SESSION_EPOCH_KEY } from "@/lib/session-transition";
vi.mock("next/navigation", () => ({ usePathname: () => "/evidence/findings" }));
import EvidenceFindingsPage from "./page";

beforeAll(async () => {
  Object.defineProperty(navigator, "locks", { configurable: true, value: { request: async (_name: string, action: () => Promise<unknown>) => action() } });
  await startRuntime("tests/e2e/serve_evidence_findings_runtime.py");
}, 120_000);
afterAll(stopRuntime, 120_000); afterEach(cleanup);

it("renders an actual static English authentication state without browser storage", () => {
  vi.stubGlobal("window", undefined);
  try { setInterfaceLanguage("en"); expect(renderToString(<EvidenceFindingsPage />)).toContain("Evidence findings"); }
  finally { vi.unstubAllGlobals(); setInterfaceLanguage(DEFAULT_LANGUAGE); }
});

async function switchAccount(index: number | null) {
  await act(async () => {
    selectAccount(index);
    const epoch = JSON.stringify({ id: crypto.randomUUID(), session: crypto.randomUUID(), kind: "session" });
    localStorage.setItem(SESSION_EPOCH_KEY, epoch);
    window.dispatchEvent(new StorageEvent("storage", { key: SESSION_EPOCH_KEY, newValue: epoch }));
  });
}

it("hydrates actual authentication, discards foreign records and observes sign-out", async () => {
  render(<EvidenceFindingsPage />);
  expect(screen.getByText("Checking account…")).toBeVisible();
  await screen.findByRole("button", { name: "Open finding finding.alice.0" }, { timeout: 10_000 });
  expect(screen.getByRole("link", { name: "Open evidence inspector" })).toHaveAttribute("href", "/maps");
  expect(screen.getByRole("link", { name: "Open claims" })).toHaveAttribute("href", "/evidence/claims");
  await switchAccount(1);
  await waitFor(() => expect(screen.getByText("No findings match these filters.")).toBeVisible(), { timeout: 10_000 });
  expect(screen.queryByRole("button", { name: "Open finding finding.alice.0" })).toBeNull();
  await act(async () => { setInterfaceLanguage("sk"); });
  await screen.findByRole("heading", { name: "Evidencia nálezov" });
  await switchAccount(null);
  await screen.findByRole("link", { name: "Prihlás sa a zobraz svoje nálezy" });
  expect(screen.queryByRole("button", { name: "Nový nález" })).toBeNull();
}, 30_000);
