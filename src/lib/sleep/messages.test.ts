// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Reported journal

import { createElement } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { actualJson, startRuntime, stopRuntime } from "../../../tests/neuron-model-runtime";
import { Workspace } from "@/components/sleep/Workspace";
import { sleepMessages } from "./messages";
let account = "";
beforeAll(async () => {
  await startRuntime();
  await actualJson("/api/v1/privacy/consent", JSON.stringify({ purpose: "PUR-BIOMETRIC", granted: true }));
  account = (await actualJson("/api/v1/auth/me") as { id: string }).id;
});
afterAll(stopRuntime); afterEach(cleanup);
it("presents reported REM and unavailable values in Slovak through the actual journal", async () => {
  const m = sleepMessages("sk"); render(createElement(Workspace, { account, m }));
  await waitFor(() => expect(screen.getByRole("button", { name: m.startSleep })).toBeEnabled());
  fireEvent.change(screen.getByLabelText(m.target), { target: { value: "rem" } });
  fireEvent.click(screen.getByRole("button", { name: m.startSleep }));
  await waitFor(() => expect(screen.getByRole("button", { name: m.append })).toBeEnabled());
  expect(screen.getByText(m.score)).toBeVisible(); expect(screen.getByText(m.unavailable)).toBeVisible();
  expect(screen.getAllByRole("option", { name: "REM (nahlásené)" })).toHaveLength(2);
  expect(screen.getByRole("link", { name: m.privacy })).toHaveAttribute("href", "/privacy");
});
