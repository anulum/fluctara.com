// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual account projections and component refresh lifetime
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { actualJson, runtimeFetch, selectAccount, startRuntime, stopRuntime } from "../../../tests/neuron-model-runtime";
import * as progressClient from "@/lib/progress/client";
import type { Overview } from "@/lib/progress/contracts";
import { progressMessages } from "@/lib/progress/messages";
import { Workspace } from "./Workspace";

const accounts: string[] = [];
const en = progressMessages("en"), sk = progressMessages("sk");
beforeAll(async () => {
  await startRuntime("tests/e2e/serve_progress_runtime.py");
  for (const index of [0, 1, 2]) { selectAccount(index); accounts.push((await actualJson("/api/v1/auth/me") as { id: string }).id); }
  selectAccount(0);
}, 120_000);
afterAll(stopRuntime, 120_000);
afterEach(() => { cleanup(); vi.restoreAllMocks(); globalThis.fetch = runtimeFetch; selectAccount(0); });

it("renders actual earned criteria and reported goals, then clears results while refreshing", async () => {
  render(<Workspace account={accounts[0]} messages={en} />);
  expect(screen.getByRole("status")).toHaveTextContent(en.loading);
  await screen.findByRole("region", { name: en.rewards });
  expect(screen.getByText(en.earned, { exact: true })).toBeVisible();
  expect(screen.getAllByText(en.available, { exact: true }).length).toBeGreaterThan(0);
  expect(screen.getAllByText(en.unavailable, { exact: true }).length).toBeGreaterThan(0);
  expect(screen.getByText(en.achieved, { exact: true })).toBeVisible();
  expect(screen.getByText(en.pending, { exact: true })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: en.refresh }));
  expect(screen.queryByRole("region", { name: en.rewards })).toBeNull();
  await screen.findByRole("region", { name: en.rewards });
});
it("renders actual empty-account and legacy top-level states in Slovak", async () => {
  selectAccount(1);
  const view = render(<Workspace key={accounts[1]} account={accounts[1]} messages={sk} />);
  await screen.findByText(sk.empty);
  expect(screen.getByText(sk.noGoals)).toBeVisible(); expect(screen.getByText(sk.noEarned)).toBeVisible();
  selectAccount(2); view.rerender(<Workspace key={accounts[2]} account={accounts[2]} messages={sk} />);
  await screen.findByText(sk.max);
  expect(screen.getByText("80000")).toBeVisible();
});
it("network refusal clears personal results and an explicit refresh recovers actual data", async () => {
  render(<Workspace account={accounts[0]} messages={en} />);
  await screen.findByRole("region", { name: en.rewards });
  globalThis.fetch = async () => { throw new TypeError("Transport unavailable"); };
  fireEvent.click(screen.getByRole("button", { name: en.refresh }));
  await screen.findByRole("alert"); expect(screen.queryByRole("region", { name: en.rewards })).toBeNull();
  expect(screen.getByRole("alert")).toHaveTextContent(en.failed);
  globalThis.fetch = runtimeFetch; fireEvent.click(screen.getByRole("button", { name: en.refresh }));
  await screen.findByRole("region", { name: en.rewards }); expect(screen.queryByRole("alert")).toBeNull();
});
it("aborts each actual progress read when the account view exits", async () => {
  const dispatched = Promise.withResolvers<void>();
  const pending: { request: Promise<Response>; signal: RequestInit["signal"] }[] = [];
  globalThis.fetch = (input, init) => {
    const request = runtimeFetch(input, init);
    pending.push({ request, signal: init?.signal });
    if (pending.length === 3) dispatched.resolve();
    return request;
  };
  const view = render(<Workspace account={accounts[0]} messages={en} />);
  await dispatched.promise;
  expect(pending.map(({ signal }) => signal?.aborted)).toEqual([false, false, false]);

  view.unmount();

  expect(pending.map(({ signal }) => signal?.aborted)).toEqual([true, true, true]);
  await Promise.allSettled(pending.map(({ request }) => request));
  expect(screen.queryByRole("alert")).toBeNull();
});

it("withholds an actual completed overview when the account view exits before delivery", async () => {
  const loaded = Promise.withResolvers<Overview>();
  const deliver = Promise.withResolvers<void>();
  const loadOverview = progressClient.loadOverview;
  const load = vi.spyOn(progressClient, "loadOverview").mockImplementationOnce(async (account, signal) => {
    const result = await loadOverview(account, signal).catch((error: unknown) => {
      loaded.reject(error);
      throw error;
    });
    loaded.resolve(result);
    await deliver.promise;
    return result;
  });
  const view = render(<Workspace account={accounts[0]} messages={en} />);
  try {
    expect((await loaded.promise).summary.user_id).toBe(accounts[0]);
    expect(screen.queryByRole("region", { name: en.rewards })).toBeNull();
    view.unmount();
    expect(load.mock.calls[0][1].aborted).toBe(true);
  } finally {
    await act(async () => {
      deliver.resolve();
      await load.mock.results[0]?.value;
    });
  }
  expect(screen.queryByRole("region", { name: en.rewards })).toBeNull();
});
