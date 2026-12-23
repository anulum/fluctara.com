// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Evidence map request ordering against the running application
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { api } from "@/lib/api";
import { evidence } from "../../../tests/claim-runtime";
import { actualJson, runtimeFetch, startRuntime, stopRuntime, waitForRuntimeRequests } from "../../../tests/neuron-model-runtime";
import { recordingRouter } from "../../../tests/recording-router";
import MapsPage from "./page";

async function revisedGraph(name: string) {
  const { graph_id } = await evidence(name);
  const { graph } = await api.evidenceGraphForInspection(graph_id);
  await actualJson(`/api/v1/evidence-graphs/${graph_id}/revisions`, JSON.stringify({
    expected_revision: 1, correction_reason: "measure-version-correction",
    objects: graph.objects.map(object => ({ ...object, version: "2" })),
    relations: graph.relations,
  }));
  return graph_id;
}

let first: string;
let second: string;
beforeAll(async () => {
  await startRuntime();
  first = await revisedGraph("map-first");
  second = await revisedGraph("map-second");
}, 120_000);
afterAll(stopRuntime, 120_000);
afterEach(async () => {
  cleanup();
  globalThis.fetch = runtimeFetch;
  await act(waitForRuntimeRequests);
});

async function inspect(id: string) {
  fireEvent.change(await screen.findByLabelText("Graph ID"), { target: { value: id } });
  fireEvent.click(screen.getByRole("button", { name: "Inspect current revision" }));
  await screen.findByLabelText("Choose evidence revisions");
  return screen.getByRole("button", { name: "Compare revisions" });
}

type Action = "comparison" | "export";

function responsePath(action: Action) {
  return `/api/v1/evidence-graphs/${first}/comparison${action === "export" ? "/export" : ""}`;
}

async function startAction(action: Action) {
  const { router } = recordingRouter();
  render(<AppRouterContext value={router}><MapsPage /></AppRouterContext>);
  const compare = await inspect(first);
  if (action === "comparison") return compare;
  await act(async () => {
    fireEvent.click(compare);
    await waitForRuntimeRequests();
  });
  return screen.findByRole("button", { name: "Download redacted JSON diff" });
}

// Forward every request to the application. Control only delivery of the
// selected response so the next inspection can finish before it arrives.
function holdResponse(path: string, delivery: "delivered" | "interrupted") {
  const received = Promise.withResolvers<number>();
  const release = Promise.withResolvers<void>();
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init);
    if (new URL(response.url).pathname === path) {
      received.resolve(response.status);
      await release.promise;
      if (delivery === "interrupted") return Promise.reject("delivery interrupted");
    }
    return response;
  };
  return { received, release };
}

it("ignores a late refusal for a graph that the account cannot inspect", async () => {
  const { router } = recordingRouter();
  render(<AppRouterContext value={router}><MapsPage /></AppRouterContext>);
  const field = await screen.findByLabelText("Graph ID");
  const { received, release } = holdResponse("/api/v1/evidence-graphs/missing-graph", "delivered");
  try {
    fireEvent.change(field, { target: { value: "missing-graph" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Inspect current revision" }));
      expect(await received.promise).toBe(404);
    });
    fireEvent.change(field, { target: { value: second } });
    act(() => { field.closest("form")!.requestSubmit(); });
    const inspector = await screen.findByLabelText("Evidence relation inspector");
    expect(inspector).toHaveTextContent(second);
    await act(async () => {
      release.resolve();
      await waitForRuntimeRequests();
    });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(inspector).toBeVisible();
  } finally {
    release.resolve();
  }
}, 30_000);

it.each([
  ["comparison", "delivered"], ["comparison", "interrupted"],
  ["export", "delivered"], ["export", "interrupted"],
] as const)("allows a new comparison after a previous %s is %s late", async (action, delivery) => {
  const head = await api.evidenceGraphForInspection(second);
  const button = await startAction(action);
  const { received, release } = holdResponse(responsePath(action), delivery);
  try {
    await act(async () => {
      fireEvent.click(button);
      expect(await received.promise).toBe(200);
    });
    expect(button).toBeDisabled();
    const next = await inspect(second);
    expect(next).toBeEnabled();
    await act(async () => {
      release.resolve();
      await waitForRuntimeRequests();
    });
    expect(screen.queryByLabelText("Evidence revision comparison")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(next).toBeEnabled();
    await act(async () => {
      fireEvent.click(next);
      await waitForRuntimeRequests();
    });
    const comparison = await screen.findByLabelText("Evidence revision comparison");
    expect(comparison).toHaveTextContent(head.revision_digest);
  } finally {
    release.resolve();
  }
}, 30_000);

it.each([
  ["comparison", "Evidence comparison is unavailable"],
  ["export", "Evidence export is unavailable"],
] as const)("reports interrupted %s delivery on the active graph", async (action, message) => {
  const button = await startAction(action);
  const path = responsePath(action);
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init);
    if (new URL(response.url).pathname === path && response.ok) return Promise.reject("delivery interrupted");
    return response;
  };
  fireEvent.click(button);
  expect(await screen.findByRole("alert")).toHaveTextContent(message);
  expect(button).toBeEnabled();
}, 30_000);
