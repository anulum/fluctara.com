// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual page hydration, private state and cookie account transitions
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { commands, page } from "vitest/browser";
import { SESSION_EPOCH_KEY } from "@/lib/session-transition";
import { arsisMessages } from "@/lib/arsis/messages";
import { setInterfaceLanguage } from "@/lib/i18n";
import ArsisPage from "./page";

afterEach(cleanup);
it("hydrates from the real cookie and discards the private workspace on a foreign account transition", async () => {
  await commands.selectCymaticsAccount(0); setInterfaceLanguage("en");
  const m = arsisMessages("en"); render(<ArsisPage />);
  expect(screen.getByText(m.loading)).toBeTruthy();
  await expect.element(page.getByRole("button", { name: m.save, exact: true })).toBeEnabled();
  await commands.clearArsisAccount();
  const next = JSON.stringify({ id: crypto.randomUUID(), session: crypto.randomUUID(), kind: "session" });
  localStorage.setItem(SESSION_EPOCH_KEY, next);
  window.dispatchEvent(new StorageEvent("storage", { key: SESSION_EPOCH_KEY, newValue: next }));
  await expect.element(page.getByRole("link", { name: m.signIn, exact: true })).toBeVisible();
  expect(screen.queryByRole("button", { name: m.save })).toBeNull();
  await commands.selectCymaticsAccount(1);
  localStorage.setItem(SESSION_EPOCH_KEY, JSON.stringify({ id: crypto.randomUUID(), session: crypto.randomUUID(), kind: "session" }));
  window.dispatchEvent(new StorageEvent("storage", { key: SESSION_EPOCH_KEY }));
  setInterfaceLanguage("sk");
  await expect.element(page.getByRole("button", { name: arsisMessages("sk").save, exact: true })).toBeEnabled();
  await expect.element(page.getByRole("heading", { name: arsisMessages("sk").title, exact: true })).toBeVisible();
});
