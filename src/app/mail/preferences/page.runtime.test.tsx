// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Lost acknowledgements for optional mail on a disposable account
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { api } from "@/lib/api";
import { runtimeFetch, startRuntime, stopRuntime, waitForRuntimeRequests } from "../../../../tests/neuron-model-runtime";
import { recordingRouter } from "../../../../tests/recording-router";
import MailPreferencesPage from "./page";

beforeAll(async () => {
  await startRuntime();
}, 120_000);
afterAll(stopRuntime, 120_000);
afterEach(async () => {
  cleanup();
  globalThis.fetch = runtimeFetch;
  await act(waitForRuntimeRequests);
});

function openPreferences() {
  const { router } = recordingRouter();
  return render(<AppRouterContext value={router}><MailPreferencesPage /></AppRouterContext>);
}

async function editableDigest() {
  const digest = await screen.findByLabelText("Digest summaries");
  await waitFor(() => expect(digest).toBeEnabled());
  return digest;
}

// The server processes the request normally. Only delivery to the page fails.
function interruptReply(method: string, path: string, message: string) {
  const received = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init);
    if (response.ok && (init?.method ?? "GET") === method && new URL(response.url).pathname === path) {
      received.resolve();
      await release.promise;
      throw new Error(message);
    }
    return response;
  };
  return { received, release };
}

it("discards a late load failure after reopening mail preferences", async () => {
  const { received, release } = interruptReply("GET", "/api/v1/mail/preferences", "Old read interrupted");
  const first = openPreferences();
  try {
    await screen.findByLabelText("Digest summaries");
    await act(async () => { await received.promise; });
    first.unmount();
    globalThis.fetch = runtimeFetch;
    openPreferences();
    const digest = await editableDigest();
    await act(async () => { release.resolve(); });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(digest).toBeEnabled();
  } finally {
    release.resolve();
  }
}, 60_000);

it.each([
  ["PATCH", "/api/v1/mail/preferences", "Save mail preferences", "Mail preferences saved."],
  ["POST", "/api/v1/mail/unsubscribe", "Unsubscribe from digest summaries", "Digest summaries unsubscribed."],
])("reports a lost %s reply and reads back the committed choice on reopening", async (method, path, action, success) => {
  const unsubscribe = method === "POST";
  await api.updateMailPreferences({ digest_enabled: unsubscribe });
  const page = openPreferences();
  const digest = await editableDigest();
  if (!unsubscribe) fireEvent.click(digest);
  expect(digest).toBeChecked();
  const message = "Reply interrupted after " + action;
  const { release } = interruptReply(method, path, message);
  release.resolve();
  fireEvent.click(screen.getByRole("button", { name: action }));
  expect(await screen.findByRole("alert")).toHaveTextContent(message);
  expect(screen.queryByText(success)).not.toBeInTheDocument();
  expect(digest).toBeEnabled();
  page.unmount();
  globalThis.fetch = runtimeFetch;
  openPreferences();
  const saved = await editableDigest();
  if (unsubscribe) expect(saved).not.toBeChecked();
  else expect(saved).toBeChecked();
  expect((await api.getMailPreferences()).consents.digest).toBe(!unsubscribe);
}, 60_000);
