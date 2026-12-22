// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Two-factor sign-in from set-up to removal, on the real application
import { locks } from "node:worker_threads";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import {
  accountPassword, keepIssuedCookies, startRuntime, stopRuntime, waitForRuntimeRequests,
} from "../../../tests/neuron-model-runtime";
import { authenticatorCode, freshStep } from "../../../tests/authenticator";
import { recordingRouter } from "../../../tests/recording-router";
import SecurityPage from "./page";

const { router, visited } = recordingRouter();

function openPage(): void {
  render(
    <AppRouterContext value={router}>
      <PathnameContext value="/security"><SecurityPage /></PathnameContext>
    </AppRouterContext>,
  );
}

const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
/** Press a button once the page offers it: it stays disabled while an earlier action is still running. */
async function press(name: string): Promise<void> {
  await waitFor(() => expect(screen.getByRole("button", { name })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name }));
}
const shownCodes = () => within(screen.getByRole("list")).getAllByRole("listitem").map((item) => item.textContent);

beforeAll(async () => {
  Object.defineProperty(navigator, "locks", { configurable: true, value: locks });
  await startRuntime();
  keepIssuedCookies();
}, 120_000);
afterAll(stopRuntime, 120_000);
afterEach(async () => { await act(waitForRuntimeRequests); cleanup(); });

it("turns two-factor on, replaces the recovery codes and turns it off with the codes of an authenticator", async () => {
  openPage();
  await press("Enable two-factor");
  fill("Confirm your password", "not-the-password");
  await press("Continue");
  expect(await screen.findByText(/password/i, { selector: ".text-red-400" })).toBeVisible();
  fill("Confirm your password", accountPassword());
  await press("Continue");

  const key = (await screen.findByText(/^[A-Z2-7]{32}$/)).textContent!;
  const step = await freshStep();
  // The server accepts one step either side and each step once, so three neighbours serve three actions.
  fill("Authentication code", authenticatorCode(key, step - 1));
  await press("Verify & enable");
  expect(await screen.findByText(/^Two-factor is on\./)).toBeVisible();
  const first = shownCodes();
  expect(new Set(first).size).toBeGreaterThan(1);
  await press("Done — I saved them");
  expect(await screen.findByText("On")).toBeVisible();

  await press("Regenerate recovery codes");
  fill("Current password to regenerate recovery codes", "typed by mistake");
  await press("Cancel");
  expect(screen.queryByLabelText("Current password to regenerate recovery codes")).toBeNull();
  await press("Regenerate recovery codes");
  expect(screen.getByLabelText("Current password to regenerate recovery codes")).toHaveValue("");
  fill("Current password to regenerate recovery codes", accountPassword());
  fill("Authenticator code to regenerate recovery codes", authenticatorCode(key, step));
  await press("Confirm regeneration");
  expect(await screen.findByText(/^Two-factor is on\./)).toBeVisible();
  const second = shownCodes();
  expect(second).toHaveLength(first.length);
  expect(second.filter((code) => first.includes(code))).toEqual([]);
  await press("Done — I saved them");

  fill("Authentication code", authenticatorCode(key, step + 1));
  await press("Disable two-factor");
  expect(await screen.findByRole("button", { name: "Enable two-factor" })).toBeEnabled();
  expect(screen.getByText("Off")).toBeVisible();
}, 120_000);

it("ends every session of the account and returns to the sign-in page", async () => {
  openPage();
  await press("Sign out all devices");
  await waitFor(() => expect(visited).toContain("/login"));
}, 60_000);
