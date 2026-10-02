// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual account projections and component refresh lifetime
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { actualJson, runtimeFetch, selectAccount, startRuntime, stopRuntime } from "../../../tests/neuron-model-runtime";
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
afterEach(() => { cleanup(); globalThis.fetch = runtimeFetch; selectAccount(0); });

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
it("aborts a real in-flight HTTP read on exit and does not publish a late error", async () => {
  const pending: Promise<Response>[] = [];
  globalThis.fetch = (input, init) => { const request = runtimeFetch(input, init); pending.push(request); return request; };
  const view = render(<Workspace account={accounts[0]} messages={en} />);
  view.unmount(); await Promise.allSettled(pending);
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
});

it("withdraws after actual HTTP materialisation before the consumer settles", async () => {
  const depth = 4;
  let parsed = 0;
  let leave: () => void = () => {};
  let exited!: () => void;
  const exit = new Promise<void>((resolve) => { exited = resolve; });
  const schedule = (remaining: number) => queueMicrotask(() => {
    if (remaining === 0) { leave(); exited(); } else schedule(remaining - 1);
  });
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init);
    const json = response.json.bind(response);
    response.json = async () => {
      const body = await json();
      if (++parsed === 3) schedule(depth);
      return body;
    };
    return response;
  };
  const view = render(<Workspace account={accounts[0]} messages={en} />);
  leave = view.unmount; await exit;
  await waitFor(() => expect(screen.queryByRole("region", { name: en.rewards })).toBeNull());
});
