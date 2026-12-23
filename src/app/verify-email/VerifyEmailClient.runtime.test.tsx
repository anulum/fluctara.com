// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Verification and resend replies on a disposable server
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { runtimeFetch, startRuntime, stopRuntime, waitForRuntimeRequests } from "../../../tests/neuron-model-runtime";
import VerifyEmailClient from "./VerifyEmailClient";

const address = "unregistered@fluctara.test";
const resend = "Send verification email";
const acknowledgement = "If this account needs verification, a new email has been sent.";

beforeAll(async () => {
  await startRuntime();
}, 120_000);
afterAll(stopRuntime, 120_000);
afterEach(async () => {
  cleanup();
  globalThis.fetch = runtimeFetch;
  await act(waitForRuntimeRequests);
});

it("keeps a newer verification failure when a previous link is refused late", async () => {
  const release = Promise.withResolvers<void>();
  const replies: number[] = [];
  globalThis.fetch = async (...args) => {
    const reply = await runtimeFetch(...args);
    if (new URL(reply.url).pathname === "/api/v1/auth/email/verify") {
      replies.push(reply.status);
      if (replies.length === 1) await release.promise;
      else return Promise.reject("delivery interrupted");
    }
    return reply;
  };
  try {
    const page = render(<VerifyEmailClient initialEmail={address} initialToken="previous-expired-link" />);
    await waitFor(() => expect(replies).toEqual([400]));
    page.rerender(<VerifyEmailClient initialEmail={address} initialToken="current-expired-link" />);
    expect(await screen.findByText("Verification failed")).toBeVisible();
    expect(replies).toEqual([400, 400]);
    await act(async () => {
      release.resolve();
      await waitForRuntimeRequests();
    });
    expect(screen.getByText("Verification failed")).toBeVisible();
    expect(screen.getByRole("button", { name: resend })).toBeEnabled();
  } finally {
    release.resolve();
  }
}, 60_000);

it.each([
  [new TypeError("Connection interrupted"), "Connection interrupted"],
  ["delivery interrupted", "Could not request a new email"],
] as const)("allows a retry after losing a resend acknowledgement (%s)", async (reason, message) => {
  const statuses: number[] = [];
  globalThis.fetch = async (...args) => {
    const reply = await runtimeFetch(...args);
    if (new URL(reply.url).pathname === "/api/v1/auth/email/resend-verification") {
      statuses.push(reply.status);
      if (statuses.length === 1) return Promise.reject(reason);
    }
    return reply;
  };
  render(<VerifyEmailClient initialEmail={address} initialToken="" />);
  const send = screen.getByRole("button", { name: resend });
  fireEvent.click(send);
  expect(send).toBeDisabled();
  expect(await screen.findByText(message)).toBeVisible();
  expect(screen.queryByText(acknowledgement)).toBeNull();
  expect(send).toBeEnabled();
  fireEvent.click(send);
  expect(await screen.findByText(acknowledgement)).toBeVisible();
  expect(screen.queryByText(message)).toBeNull();
  expect(statuses).toEqual([202, 202]);
}, 60_000);
