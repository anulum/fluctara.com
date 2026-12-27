// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Observation workspace with an isolated account and the real EDF replay

import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import type { ObservationReplay } from "@/lib/inspection/observation";
import { runtimeFetch, selectAccount, startRuntime, stopRuntime, waitForRuntimeRequests } from "../../../tests/neuron-model-runtime";
import { ObservationWorkspace } from "./ObservationWorkspace";

beforeAll(() => startRuntime());
afterAll(stopRuntime);
afterEach(async () => {
  cleanup();
  await waitForRuntimeRequests();
  globalThis.fetch = runtimeFetch;
  selectAccount(0);
});

it("switches between EDF channels and draws no measurements when all samples are marked missing", async () => {
  const user = userEvent.setup();
  render(<ObservationWorkspace />);
  await screen.findByText("No retained observations found.");
  await user.click(screen.getByRole("button", { name: "Load synthetic replay" }));
  const image = await screen.findByRole("img", { name: /Exact raw samples/ });
  const channel = screen.getByRole("combobox", { name: "Source channel" });
  expect(image.querySelectorAll("circle")).toHaveLength(8);
  const first = image.querySelector("circle")?.getAttribute("cy");
  await user.selectOptions(channel, "1");
  expect(channel).toHaveValue("1");
  expect(image.querySelector("circle")?.getAttribute("cy")).not.toBe(first);

  // The fixed EDF is complete. Mark each received frame as entirely missing
  // to exercise the client's gap handling without inventing measurements.
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init);
    if (!response.url.endsWith("/biometrics/observation/replay")) return response;
    const replay: ObservationReplay = await response.json();
    for (const frame of replay.frames) frame.missing_spans = [[0, frame.values[0].length]];
    return Response.json(replay);
  };
  await user.click(screen.getByRole("button", { name: "Restart synthetic replay" }));
  await screen.findByText(/2 explicit missing span/);
  const empty = screen.getByRole("img", { name: /Exact raw samples/ });
  expect(empty.querySelectorAll("circle")).toHaveLength(0);
  expect(empty.querySelectorAll("path")).toHaveLength(1);
  await user.click(screen.getByText("Frame timing and quality flags"));
  expect(screen.getAllByText("0+4")).toHaveLength(2);
});

it("does not announce a download after the account loses access", async () => {
  const user = userEvent.setup();
  render(<ObservationWorkspace />);
  await screen.findByText("No retained observations found.");
  selectAccount(null);
  await user.click(screen.getByRole("button", { name: "Download my account data" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("The export could not be downloaded. Your sign-in has ended. Sign in again.");
  expect(screen.queryByText(/Account data export downloaded/)).toBeNull();
});

it.each([true, false])("ignores the previous account's late private load (failure %s)", async (fail) => {
  const gate = Promise.withResolvers<void>();
  const held: string[] = [];
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init);
    held.push(response.url);
    await gate.promise;
    if (fail) throw new Error("Previous account disconnected");
    return response;
  };
  const view = render(<ObservationWorkspace key="previous" />);
  await waitFor(() => expect(held).toHaveLength(2));
  globalThis.fetch = runtimeFetch;
  selectAccount(1);
  view.rerender(<ObservationWorkspace key="current" />);
  await screen.findByText("No retained observations found.");
  await act(async () => gate.resolve());
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByText("No import consent recorded.")).toBeInTheDocument();
});

it("keeps a disconnected replay closed after late delivery fails", async () => {
  const user = userEvent.setup();
  render(<ObservationWorkspace />);
  await screen.findByText("No retained observations found.");
  const gate = Promise.withResolvers<void>();
  const received = Promise.withResolvers<number>();
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init);
    received.resolve(response.status);
    await gate.promise;
    throw new Error("Disconnected replay");
  };
  await user.click(screen.getByRole("button", { name: "Load synthetic replay" }));
  expect(await received.promise).toBe(200);
  await user.click(screen.getByRole("button", { name: "Disconnect replay" }));
  await act(async () => gate.resolve());
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByText(/Synthetic replay cleared/)).toBeInTheDocument();
});
