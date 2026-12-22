// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Sign-in with a password and an authenticator code, on the real application
import { locks } from "node:worker_threads";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { api } from "@/lib/api";
import { authenticatorCode, freshStep } from "../../../tests/authenticator";
import {
  accountPassword, keepIssuedCookies, selectAccount, startRuntime, stopRuntime, waitForRuntimeRequests,
} from "../../../tests/neuron-model-runtime";
import { recordingRouter } from "../../../tests/recording-router";
import LoginPage from "./page";

const { router, visited } = recordingRouter();

beforeAll(async () => {
  Object.defineProperty(navigator, "locks", { configurable: true, value: locks });
  await startRuntime();
  keepIssuedCookies();
}, 120_000);
afterAll(stopRuntime, 120_000);
afterEach(async () => { await act(waitForRuntimeRequests); cleanup(); });

const heading = (name: string) => screen.findByRole("heading", { level: 2, name });
const fill = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });

async function press(name: string): Promise<void> {
  await waitFor(() => expect(screen.getByRole("button", { name })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name }));
}

it("asks for the password and then for a code, and lets the person go back in between", async () => {
  const { email } = await api.me();
  const password = accountPassword();
  const { secret, enrollment_id } = await api.mfaEnroll(password);
  const step = await freshStep();
  await api.mfaEnable(authenticatorCode(secret, step - 1), enrollment_id);
  selectAccount(null);
  await expect(api.me()).rejects.toThrow();

  render(<AppRouterContext value={router}><LoginPage /></AppRouterContext>);
  await act(waitForRuntimeRequests);
  fill(screen.getByPlaceholderText("Email"), email);
  fill(screen.getByPlaceholderText(/^Password/), "not-the-password");
  await press("Sign in");
  expect(await screen.findByText(/invalid|incorrect/i)).toBeVisible();

  fill(screen.getByPlaceholderText(/^Password/), password);
  await press("Sign in");
  await heading("Verify sign-in");
  fill(screen.getByLabelText("Authentication code"), "12");
  await press("Back to sign in");
  await heading("Sign in");
  expect(screen.getByPlaceholderText("Email")).toHaveValue(email);

  await press("Sign in");
  await heading("Verify sign-in");
  expect(screen.getByLabelText("Authentication code")).toHaveValue("");
  expect(visited).toEqual([]);
  fill(screen.getByLabelText("Authentication code"), authenticatorCode(secret, step));
  await press("Verify");
  await waitFor(() => expect(visited).toEqual(["/session"]));
  await waitFor(() => expect(screen.getByRole("button", { name: "Verify" })).toBeEnabled());
  // The page reads the account once more after the sign-in; that answer belongs to the page, not to the next call.
  await act(waitForRuntimeRequests);
  expect((await api.me()).email).toBe(email);
}, 120_000);
