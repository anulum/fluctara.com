// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real account workbench acknowledgements and cancellation
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { runtimeFetch, selectAccount, startRuntime, stopRuntime } from "../../../tests/neuron-model-runtime";
import { ssgfApi } from "@/lib/ssgf/client";
import { defaultPreferences, type Preferences } from "@/lib/ssgf/contracts";
import { ssgfMessages } from "@/lib/ssgf/messages";
import { Workspace } from "./Workspace";

const m = ssgfMessages("en"), signal = () => new AbortController().signal;
const button = (name: string) => screen.getByRole("button", { name });
const restButton = (name: string) => within(screen.getByRole("region", { name: m.rest })).getByRole("button", { name });
const edit = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name, { exact: true }), { target: { value } });
beforeAll(() => startRuntime(), 120_000); afterAll(stopRuntime, 120_000);
beforeEach(async () => { selectAccount(0); await ssgfApi.reset(signal()); await ssgfApi.remove(signal()); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); globalThis.fetch = runtimeFetch; selectAccount(0); });

async function open() {
  const view = render(<Workspace messages={m} />);
  await waitFor(() => expect(button(m.save)).toBeEnabled(), { timeout: 5000 });
  return view;
}
async function init() {
  edit(m.micro, "1"); fireEvent.click(restButton(m.initialise));
  await waitFor(() => expect(within(screen.getByRole("region", { name: m.rest })).getByText(/Completed cycles: 0/)).toBeVisible());
}
function delay(path: string, method: string, refuseDelivery = false) {
  let release!: () => void, started = false, status: number | null = null;
  let attemptedDelivery = false;
  const held = new Promise<void>((done) => { release = done; });
  globalThis.fetch = async (input, options) => {
    const response = await runtimeFetch(input, options);
    if (String(input).split("?")[0].endsWith(path) && (options?.method ?? "GET") === method) {
      started = true; status = response.status; await held; attemptedDelivery = true;
      if (refuseDelivery) throw new Error("Lost actual held response");
    }
    return response;
  };
  return { ready: async () => { await waitFor(() => expect(started).toBe(true)); expect(status).toBe(200); },
    delivered: async () => { await waitFor(() => expect(attemptedDelivery).toBe(true)); },
    release: () => { globalThis.fetch = runtimeFetch; release(); } };
}
function fail(path: string, method = "GET", error: unknown = new Error("Lost actual receipt")) {
  globalThis.fetch = async (input, options) => {
    const response = await runtimeFetch(input, options);
    if (String(input).split("?")[0].endsWith(path) && (options?.method ?? "GET") === method) throw error;
    return response;
  };
}

it("admits complete settings, labels absence, saves, reloads and removes them without geometry effects", async () => {
  await open(); expect(screen.getByText(m.absent)).toBeVisible();
  fireEvent.click(button(m.remove)); await waitFor(() => expect(button(m.save)).toBeEnabled());
  expect(screen.getByRole("status")).toHaveTextContent(m.notices.ready);
  edit(m.seed, "9007199254740993"); expect(screen.getByText(m.unsaved)).toBeVisible();
  fireEvent.click(button(m.save)); await screen.findByText(m.notices.saved, { exact: true });
  expect(screen.getByText(m.saved, { exact: true })).toBeVisible();
  fireEvent.click(button(m.defaults));
  expect(screen.getByLabelText(m.seed)).toHaveValue("42");
  fireEvent.click(button(m.load)); await screen.findByText(m.notices.loaded, { exact: true });
  expect(screen.getByLabelText(m.seed)).toHaveValue("9007199254740993");
  fireEvent.click(button(m.remove)); await screen.findByText(m.notices.removed, { exact: true });
  expect(screen.getByText(m.unsaved)).toBeVisible();
  fireEvent.click(button(m.load)); await waitFor(() => expect(screen.getByLabelText(m.seed)).toHaveValue("42"));
});

it("names the plan when the server refuses the engine to an account without it", async () => {
  selectAccount(2);
  await open();
  fireEvent.click(restButton(m.initialise));
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(m.notices.planRequired));
  fireEvent.click(button(m.load));
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(m.notices.ready));
});

it("refuses incomplete drafts before save, initialisation or advancement", async () => {
  await open(); await init();
  for (const name of [m.save, m.initialise, m.step]) {
    edit(m.seed, "01");
    fireEvent.click(name === m.save ? button(name) : restButton(name));
    expect(screen.getByRole("status")).toHaveTextContent(m.notices.invalid);
  }
  edit(m.learning, "");
  expect(screen.getByText(m.unsaved)).toBeVisible();
  expect((await ssgfApi.state(signal())).step_count).toBe(0);
});

it("appends coherent native batches and discards history when another actual request changes the engine", async () => {
  await open(); await init();
  fireEvent.click(restButton(m.step)); await waitFor(() => expect(screen.getByRole("table")).toBeVisible());
  fireEvent.click(restButton(m.state)); await waitFor(() => expect(restButton(m.step)).toBeEnabled());
  fireEvent.click(restButton(m.step)); await waitFor(() => expect(screen.getByText(/Completed cycles: 2/)).toBeVisible());
  expect(screen.getAllByRole("row")).toHaveLength(3);
  await ssgfApi.initialise({ ...defaultPreferences(), n_micro: 1, seed_decimal: "0" }, signal());
  fireEvent.click(restButton(m.step)); await waitFor(() => expect(screen.getAllByRole("row")).toHaveLength(2));
  expect(within(screen.getByRole("region", { name: m.rest })).getByText(m.unknown)).toBeVisible();
  await ssgfApi.step(1, signal());
  fireEvent.click(restButton(m.state)); await waitFor(() => expect(screen.queryByRole("table")).toBeNull());
  expect(screen.getByText(/Completed cycles: 2/)).toBeVisible();
});

it("disables work beyond the actual two-hundred-cycle lifetime", async () => {
  await open(); await init(); edit(m.outer, "100");
  fireEvent.click(restButton(m.step)); await waitFor(() => expect(screen.getByText(/Completed cycles: 100/)).toBeVisible());
  fireEvent.click(restButton(m.step)); await waitFor(() => expect(screen.getByText(/Completed cycles: 200/)).toBeVisible());
  expect(restButton(m.step)).toBeDisabled();
  fireEvent.click(restButton(m.reset)); await waitFor(() => expect(screen.queryByRole("table")).toBeNull());
});

it("blocks a cancelled committed step until an explicit state read and never retries its work", async () => {
  await open(); await init();
  const held = delay("/ssgf/step", "POST");
  fireEvent.click(restButton(m.step)); await held.ready();
  fireEvent.click(button(m.cancel));
  expect(restButton(m.step)).toBeDisabled();
  expect(screen.queryByRole("table")).toBeNull();
  held.release();
  expect((await ssgfApi.state(signal())).step_count).toBe(1);
  fireEvent.click(restButton(m.state)); await waitFor(() => expect(restButton(m.step)).toBeEnabled());
  expect(screen.getByText(/Completed cycles: 1/)).toBeVisible();
});

it.each(["save", "remove"] as const)("marks cancelled actual settings %s unverified until a fresh read", async (operation) => {
  await open();
  if (operation === "remove") await ssgfApi.save(defaultPreferences(), signal());
  const held = delay("/ssgf/workspace", operation === "save" ? "PUT" : "DELETE");
  fireEvent.click(button(operation === "save" ? m.save : m.remove)); await held.ready();
  fireEvent.click(button(m.cancel));
  expect(screen.getByText(m.unverified)).toBeVisible();
  held.release();
  fireEvent.click(button(m.load)); await waitFor(() => expect(screen.queryByText(m.unverified)).toBeNull());
});

it.each(["PUT", "DELETE"] as const)("reports a lost actual %s settings acknowledgement with no fake confirmation", async (method) => {
  await open(); fail("/ssgf/workspace", method);
  fireEvent.click(button(method === "PUT" ? m.save : m.remove));
  await screen.findByText(m.notices.failed, { exact: true });
  expect(screen.getByText(m.unverified)).toBeVisible();
});

it("handles failed initial settings, actual anonymous state and non-Error transport faults", async () => {
  fail("/ssgf/workspace", "GET", "transport unavailable");
  await open(); expect(screen.getByRole("status")).toHaveTextContent(m.notices.failed);
  globalThis.fetch = runtimeFetch; fireEvent.click(button(m.load)); await waitFor(() => expect(button(m.save)).toBeEnabled());
  selectAccount(null); fireEvent.click(restButton(m.state));
  await screen.findByText(m.notices.ambiguous, { exact: true });
  expect(restButton(m.step)).toBeDisabled();
});

it("serialises duplicate public actions and ignores a late response after actual unmount", async () => {
  const view = await open(), held = delay("/ssgf/workspace", "GET");
  const load = button(m.load);
  act(() => { fireEvent.click(load); fireEvent.click(load); });
  await held.ready(); view.unmount(); held.release();
  await act(async () => { await Promise.resolve(); });
  expect(screen.queryByRole("button", { name: m.save })).toBeNull();
  const immediate = render(<Workspace messages={m} />); immediate.unmount();
});

it("can cancel initial admission before its scheduled read without locking the editor", () => {
  render(<Workspace messages={m} />); fireEvent.click(button(m.cancel));
  expect(button(m.save)).toBeEnabled();
  expect(screen.getByRole("status")).toHaveTextContent(m.notices.cancelled);
});

it("ignores a late transport refusal after cancelling an actual settings read", async () => {
  await open();
  const held = delay("/ssgf/workspace", "GET", true);
  fireEvent.click(button(m.load)); await held.ready();
  fireEvent.click(button(m.cancel));
  await act(async () => { held.release(); await held.delivered(); });
  expect(screen.getByRole("status")).toHaveTextContent(m.notices.cancelled);
  expect(button(m.save)).toBeEnabled();
});

it("keeps edited settings when a completed real read is delivered after cancellation", async () => {
  await ssgfApi.save({ ...defaultPreferences(), seed_decimal: "42" }, signal());
  await open();

  const loaded = Promise.withResolvers<Preferences | null>();
  const deliver = Promise.withResolvers<void>();
  const loadPreferences = ssgfApi.load;
  const load = vi.spyOn(ssgfApi, "load").mockImplementationOnce(async (requestSignal) => {
    const result = await loadPreferences(requestSignal).catch((error: unknown) => {
      loaded.reject(error);
      throw error;
    });
    loaded.resolve(result);
    await deliver.promise;
    return result;
  });
  fireEvent.click(button(m.load));
  try {
    expect((await loaded.promise)?.seed_decimal).toBe("42");
    fireEvent.click(button(m.cancel));
    expect(load.mock.calls[0][0].aborted).toBe(true);
    edit(m.seed, "99");
  } finally {
    await act(async () => {
      deliver.resolve();
      await load.mock.results[0]?.value;
    });
  }
  expect(screen.getByLabelText(m.seed, { exact: true })).toHaveValue("99");
  expect(screen.getByRole("status")).toHaveTextContent(m.notices.cancelled);
  expect(button(m.save)).toBeEnabled();
});

it("labels initialisation controls unknown when another actual request advances before its snapshot", async () => {
  await open();
  globalThis.fetch = async (input, options) => {
    const response = await runtimeFetch(input, options);
    if (String(input).split("?")[0].endsWith("/ssgf/init") && response.ok) await ssgfApi.step(1, signal());
    return response;
  };
  fireEvent.click(restButton(m.initialise));
  await waitFor(() => expect(screen.getByText(/Completed cycles: 1/)).toBeVisible());
  expect(within(screen.getByRole("region", { name: m.rest })).getByText(m.unknown)).toBeVisible();
});
