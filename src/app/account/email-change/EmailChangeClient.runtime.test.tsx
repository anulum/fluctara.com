// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Email change refusals on a disposable account
import { locks } from "node:worker_threads";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { api } from "@/lib/api";
import { runtimeFetch, startRuntime, stopRuntime, waitForRuntimeRequests } from "../../../../tests/neuron-model-runtime";
import { recordingRouter } from "../../../../tests/recording-router";
import EmailChangeClient from "./EmailChangeClient";

const previousLocks = Object.getOwnPropertyDescriptor(navigator, "locks");
beforeAll(async () => {
  Object.defineProperty(navigator, "locks", { configurable: true, value: locks });
  await startRuntime();
}, 120_000);
afterAll(async () => {
  if (previousLocks) Object.defineProperty(navigator, "locks", previousLocks);
  else Reflect.deleteProperty(navigator, "locks");
  await stopRuntime();
}, 120_000);
afterEach(async () => {
  cleanup();
  globalThis.fetch = runtimeFetch;
  await act(waitForRuntimeRequests);
});

// Interrupt only delivery of the selected reply after the application has
// handled the form. Keep authentication and all other requests unchanged.
function observeReply(action: "request" | "confirm", delivery: string) {
  const statuses: number[] = [];
  globalThis.fetch = async (input, init) => {
    const reply = await runtimeFetch(input, init);
    if (new URL(reply.url).pathname === "/api/v1/auth/email/change/" + action) {
      statuses.push(reply.status);
      if (delivery === "interrupted") return Promise.reject("delivery interrupted");
    }
    return reply;
  };
  return statuses;
}

function openForm(initialToken = "") {
  const { router } = recordingRouter();
  render(
    <AppRouterContext value={router}>
      <EmailChangeClient initialEmail="new@example.com" initialToken={initialToken} />
    </AppRouterContext>,
  );
}

it.each([
  ["received", "Invalid account proof"],
  ["interrupted", "The request could not be completed."],
])("clears the password and permits retry when the request refusal is %s", async (delivery, message) => {
  const account = await api.me();
  openForm();
  const password = await screen.findByLabelText("Current password");
  const send = screen.getByRole("button", { name: "Send confirmation link" });
  const statuses = observeReply("request", delivery);
  fireEvent.change(password, { target: { value: "incorrect" } });
  fireEvent.click(send);
  expect(send).toBeDisabled();
  expect(await screen.findByText(message)).toBeVisible();
  expect(password).toHaveValue("");
  expect(send).toBeEnabled();
  expect(statuses).toEqual([401]);
  expect((await api.me()).id).toBe(account.id);
}, 60_000);

it.each([
  ["received", "Invalid or expired email-change proof"],
  ["interrupted", "The confirmation link could not be used."],
])("keeps the original address when the confirmation refusal is %s", async (delivery, message) => {
  const account = await api.me();
  openForm("expired-confirmation-link");
  const confirm = await screen.findByRole("button", { name: "Confirm email change" });
  const statuses = observeReply("confirm", delivery);
  fireEvent.click(confirm);
  expect(confirm).toBeDisabled();
  expect(await screen.findByText(message)).toBeVisible();
  await act(waitForRuntimeRequests);
  expect(confirm).toBeEnabled();
  expect(statuses).toEqual([400]);
  // Confirmation also triggers a fresh session observation in the header.
  await act(async () => {
    expect((await api.me()).email).toBe(account.email);
    await waitForRuntimeRequests();
  });
}, 60_000);
