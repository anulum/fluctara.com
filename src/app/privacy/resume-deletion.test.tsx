// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — An interrupted account deletion whose retry session has ended, on the real application
import { locks } from "node:worker_threads";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { api } from "@/lib/api";
import { selectAccount, startRuntime, stopRuntime, waitForRuntimeRequests } from "../../../tests/neuron-model-runtime";
import { recordingRouter } from "../../../tests/recording-router";
import PrivacyPage from "./page";

const KEPT = "fluctara.privacy-pending-erasure.v1";
const RETRY = "Retry incomplete deletion";
const { router, visited } = recordingRouter();

beforeAll(async () => {
  Object.defineProperty(navigator, "locks", { configurable: true, value: locks });
  await startRuntime();
});
afterAll(stopRuntime);
afterEach(async () => { await act(waitForRuntimeRequests); cleanup(); });

/** Open the page of a signed-out person whose browser still holds the key of an interrupted deletion. */
async function openResumed(key: string): Promise<void> {
  selectAccount(null);
  visited.length = 0;
  window.sessionStorage.setItem(KEPT, key);
  render(
    <AppRouterContext value={router}>
      <PathnameContext value="/privacy"><PrivacyPage /></PathnameContext>
    </AppRouterContext>,
  );
  await screen.findByRole("button", { name: RETRY });
}

it("says why an ended deletion cannot be resumed, and leaves for sign-in only when asked", async () => {
  await openResumed("erase-account-of-an-ended-session");
  fireEvent.click(screen.getByRole("button", { name: RETRY }));

  expect(await screen.findByText(/^The scoped deletion retry session has expired/)).toBeVisible();
  expect(window.sessionStorage.getItem(KEPT)).toBeNull();
  await waitFor(() => expect(screen.queryByRole("button", { name: /^Retry/ })).toBeNull());
  expect(visited).toEqual([]);

  fireEvent.click(screen.getByRole("button", { name: "Finish: return to sign in" }));
  await waitFor(() => expect(visited).toContain("/login"));
});

it("offers the retry again after another refusal, and shows the receipt once the deletion is complete", async () => {
  await openResumed("k".repeat(400));
  selectAccount(0);
  fireEvent.click(screen.getByRole("button", { name: RETRY }));
  expect(await screen.findByText("Could not resume the account deletion")).toBeVisible();
  expect(screen.queryByText(/idempotency_key/)).toBeNull();
  await waitFor(() => expect(screen.getByRole("button", { name: RETRY })).toBeEnabled());
  expect(window.sessionStorage.getItem(KEPT)).not.toBeNull();
  cleanup();

  await openResumed("erase-account-resumed-by-its-session");
  selectAccount(0);
  fireEvent.click(screen.getByRole("button", { name: RETRY }));
  expect(await screen.findByText("Receipt status: completed")).toBeVisible();
  expect(screen.getByText(/^The active-store deletion request completed/)).toBeVisible();
  expect(screen.queryByRole("button", { name: RETRY })).toBeNull();
  expect(window.sessionStorage.getItem(KEPT)).toBeNull();
  await act(waitForRuntimeRequests);
  selectAccount(0);
  await expect(api.me()).rejects.toThrow("Invalid or expired token");
});
