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
  accountPassword, keepIssuedCookies, runtimeFetch, selectAccount, startRuntime, stopRuntime, waitForRuntimeRequests,
} from "../../../tests/neuron-model-runtime";
import { recordingRouter } from "../../../tests/recording-router";
import LoginPage from "./page";

const { router, visited } = recordingRouter();

beforeAll(async () => {
  Object.defineProperty(navigator, "locks", { configurable: true, value: locks });
  // All six account journeys share one loopback client, including enrolment
  // and retries. Give only this disposable child enough requests for the suite.
  const prior = process.env.FLUCTARA_AUTH_RATE_LIMIT_REQUESTS;
  process.env.FLUCTARA_AUTH_RATE_LIMIT_REQUESTS = "32";
  try {
    await startRuntime();
  } finally {
    if (prior === undefined) delete process.env.FLUCTARA_AUTH_RATE_LIMIT_REQUESTS;
    else process.env.FLUCTARA_AUTH_RATE_LIMIT_REQUESTS = prior;
  }
  keepIssuedCookies();
}, 120_000);
afterAll(stopRuntime, 120_000);
afterEach(async () => {
  await act(waitForRuntimeRequests);
  cleanup();
  visited.length = 0;
  history.replaceState(history.state, "", "/");
  sessionStorage.removeItem("fluctara.post-login-return.v1");
});

const heading = (name: string) => screen.findByRole("heading", { level: 2, name });
const fill = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });

async function press(name: string): Promise<void> {
  await waitFor(() => expect(screen.getByRole("button", { name })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name }));
}

it("asks for the password and then for a code, and lets the person go back in between", async () => {
  history.replaceState(history.state, "", "/login#structure/female/uterus");
  selectAccount(0);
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
  await waitFor(() => expect(visited).toEqual(["/devices#structure/female/uterus"]));
  await waitFor(() => expect(screen.getByRole("button", { name: "Verify" })).toBeEnabled());
  // The page reads the account once more after the sign-in; that answer belongs to the page, not to the next call.
  await act(waitForRuntimeRequests);
  expect((await api.me()).email).toBe(email);
}, 120_000);

it.each([
  ["#structure/male/kidneys", "/devices#structure/male/kidneys"],
  ["#structure/male/https://example.org", "/session"],
])("checks the structure fragment again after password sign-in for %s", async (fragment, target) => {
  history.replaceState(history.state, "", "/login" + fragment);
  selectAccount(1);
  const { email } = await api.me();
  const password = accountPassword();
  selectAccount(null);
  render(<AppRouterContext value={router}><LoginPage /></AppRouterContext>);
  await act(waitForRuntimeRequests);
  fill(screen.getByPlaceholderText("Email"), email);
  fill(screen.getByPlaceholderText(/^Password/), password);
  await press("Sign in");
  await waitFor(() => expect(visited).toEqual([target]));
  await act(waitForRuntimeRequests);
  expect((await api.me()).email).toBe(email);
}, 120_000);

it("keeps the security return after a refusal and consumes it on successful sign-in", async () => {
  selectAccount(1);
  const { email } = await api.me();
  const password = accountPassword();
  selectAccount(null);
  const key = "fluctara.post-login-return.v1";
  sessionStorage.setItem(key, "/security");

  render(<AppRouterContext value={router}><LoginPage /></AppRouterContext>);
  await act(waitForRuntimeRequests);
  fill(screen.getByPlaceholderText("Email"), email);
  fill(screen.getByPlaceholderText(/^Password/), "not-the-password");
  await press("Sign in");
  expect(await screen.findByText(/invalid|incorrect/i)).toBeVisible();
  expect(visited).toEqual([]);
  expect(sessionStorage.getItem(key)).toBe("/security");

  fill(screen.getByPlaceholderText(/^Password/), password);
  await press("Sign in");
  await waitFor(() => expect(visited).toEqual(["/security"]));
  expect(sessionStorage.getItem(key)).toBeNull();
  await act(waitForRuntimeRequests);
  expect((await api.me()).email).toBe(email);
}, 120_000);

// The session lock serialises writes. Submit again while the first response
// is in transit, then let the second request through and hold its answer too.
async function supersede(firstPath: string, firstAccepted: boolean, submitAgain: () => void) {
  const gates = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
  const replies: { path: string; accepted: boolean }[] = [];
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init);
    const path = new URL(response.url).pathname;
    if (path === firstPath || path === "/api/v1/auth/login") {
      const gate = gates[replies.length];
      replies.push({ path, accepted: response.ok });
      if (gate) await gate.promise;
    }
    return response;
  };
  try {
    const submit = document.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    fireEvent.click(submit);
    await waitFor(() => expect(replies).toHaveLength(1));
    expect(replies[0]).toEqual({ path: firstPath, accepted: firstAccepted });
    expect(submit).toBeDisabled();
    submitAgain();
    const next = screen.getByPlaceholderText(/^Password/).closest("form")!;
    act(() => { next.requestSubmit(); });
    gates[0].resolve();
    await waitFor(() => expect(replies).toHaveLength(2));
    expect(replies[1]).toEqual({ path: "/api/v1/auth/login", accepted: !firstAccepted });
    expect(visited).toEqual([]);
    expect(screen.queryByText(/invalid|incorrect|check your email/i)).toBeNull();
    expect(next.querySelector('button[type="submit"]')).toBeDisabled();
    gates[1].resolve();
    if (firstAccepted) {
      expect(await screen.findByText(/invalid|incorrect/i)).toBeVisible();
      expect(visited).toEqual([]);
    } else {
      await waitFor(() => expect(visited).toEqual(["/session"]));
    }
    await waitFor(() => expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled());
  } finally {
    for (const gate of gates) gate.resolve();
    globalThis.fetch = runtimeFetch;
  }
}

it.each([true, false])("ignores a delayed password result (accepted %s) after resubmission", async accepted => {
  selectAccount(2);
  const { email } = await api.me();
  const password = accountPassword();
  selectAccount(null);
  render(<AppRouterContext value={router}><LoginPage /></AppRouterContext>);
  await act(waitForRuntimeRequests);
  fill(screen.getByPlaceholderText("Email"), email);
  fill(screen.getByPlaceholderText(/^Password/), accepted ? password : "wrong-password");
  await supersede("/api/v1/auth/login", accepted, () => {
    fill(screen.getByPlaceholderText(/^Password/), accepted ? "wrong-password" : password);
  });
}, 120_000);

it("ignores a late registration notice after returning to password sign-in", async () => {
  selectAccount(3);
  const { email } = await api.me();
  const password = accountPassword();
  selectAccount(null);
  render(<AppRouterContext value={router}><LoginPage /></AppRouterContext>);
  await act(waitForRuntimeRequests);
  await press("Create one");
  fill(screen.getByPlaceholderText("Display name"), "Registration ordering");
  fill(screen.getByPlaceholderText("Email"), "ordering@example.test");
  fill(screen.getByPlaceholderText(/^Password/), password);
  await supersede("/api/v1/auth/register", true, () => {
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    fill(screen.getByPlaceholderText("Email"), email);
    fill(screen.getByPlaceholderText(/^Password/), "wrong-password");
  });
}, 120_000);

it("ignores a late verification after going back and submitting a password", async () => {
  selectAccount(4);
  const { email } = await api.me();
  const password = accountPassword();
  const { secret, enrollment_id } = await api.mfaEnroll(password);
  const step = await freshStep();
  await api.mfaEnable(authenticatorCode(secret, step - 1), enrollment_id);
  selectAccount(null);
  render(<AppRouterContext value={router}><LoginPage /></AppRouterContext>);
  await act(waitForRuntimeRequests);
  fill(screen.getByPlaceholderText("Email"), email);
  fill(screen.getByPlaceholderText(/^Password/), password);
  await press("Sign in");
  await heading("Verify sign-in");
  fill(screen.getByLabelText("Authentication code"), authenticatorCode(secret, step));
  await supersede("/api/v1/auth/mfa/verify", true, () => {
    fireEvent.click(screen.getByRole("button", { name: "Back to sign in" }));
    fill(screen.getByPlaceholderText(/^Password/), "wrong-password");
  });
}, 120_000);
