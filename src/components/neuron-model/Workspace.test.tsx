// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Account workspace through actual model and SQL HTTP operations

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { startRuntime, stopRuntime, selectAccount, runtimeFetch } from "../../../tests/neuron-model-runtime";
import { neuronModelApi } from "@/lib/neuron-model-api";
import { defaultPreferences, type ModelPreferences } from "@/lib/neuron-model-contracts";
import { modelMessages } from "@/lib/neuron-model-messages";
import { Workspace } from "./Workspace";

const messages = modelMessages("en");
const signal = () => new AbortController().signal;
const button = (name: string) => screen.getByRole("button", { name });
const edit = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label, { exact: true }), { target: { value } });
const createUrl = vi.fn(() => "blob:model-artifact"); const revokeUrl = vi.fn();

beforeAll(async () => {
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: createUrl });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revokeUrl });
  await startRuntime();
}, 120_000);
afterAll(stopRuntime, 120_000);
beforeEach(async () => {
  selectAccount(0); await neuronModelApi.remove(signal());
  createUrl.mockClear(); revokeUrl.mockClear();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); globalThis.fetch = runtimeFetch; selectAccount(0); });

async function ready() {
  await waitFor(() => expect(button(messages.save)).toBeEnabled(), { timeout: 10_000 });
}

it("performs all real operations and exports the actual run before clearing personal results", async () => {
  render(<Workspace messages={messages} language="en" />); await ready();
  expect(button(messages.export)).toBeDisabled();
  edit(messages.seed, "18446744073709551615"); edit(messages.fields.duration_s, "0.1"); edit(messages.fields.noise_std, "0.3");
  fireEvent.click(button(messages.simulate));
  await screen.findByRole("heading", { name: messages.result });
  expect(screen.getByText("18446744073709551615", { exact: true })).toBeVisible();
  edit(messages.min, "2"); edit(messages.max, "20"); edit(messages.samples, "5");
  fireEvent.click(button(messages.runSweep)); await screen.findByRole("heading", { name: messages.gridResult });
  fireEvent.click(button(messages.runBands)); await screen.findByRole("heading", { name: messages.bandResult });
  fireEvent.click(button(messages.save)); await screen.findByText(messages.saved, { exact: true });
  expect((await neuronModelApi.load(signal()))!.simulation.seed).toBe("18446744073709551615");
  edit(messages.seed, "42"); expect(screen.getByText(messages.changed)).toBeVisible();
  fireEvent.click(button(messages.reload)); await screen.findByText(messages.loaded, { exact: true });
  expect(screen.getByLabelText(messages.seed, { exact: true })).toHaveValue("18446744073709551615");
  const clicked = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  fireEvent.click(button(messages.export));
  expect(createUrl.mock.calls).toHaveLength(1); expect(clicked).toHaveBeenCalledOnce();
  await waitFor(() => expect(revokeUrl).toHaveBeenCalledWith("blob:model-artifact"));
  createUrl.mockImplementationOnce(() => { throw new Error("Download fault"); });
  fireEvent.click(button(messages.export)); expect(screen.getByText(messages.exportFailed)).toBeVisible();
  fireEvent.click(button(messages.defaults)); expect(screen.getByText(messages.reset)).toBeVisible();
  expect(screen.queryByRole("heading", { name: messages.result })).toBeNull();
  expect((await neuronModelApi.load(signal()))!.simulation.seed).toBe("18446744073709551615");
  fireEvent.click(button(messages.remove)); await screen.findByText(messages.deleted, { exact: true });
  expect(await neuronModelApi.load(signal())).toBeNull(); expect(button(messages.export)).toBeDisabled();
  expect(screen.queryByText(messages.changed)).toBeNull();
  fireEvent.click(button(messages.remove)); await ready();
  expect(screen.getByRole("status")).toHaveTextContent(messages.absent);
});

it("rejects incomplete settings without persistence and recovers from transport failure", async () => {
  render(<Workspace messages={messages} language="en" />); await ready();
  edit(messages.fields.noise_std, ""); fireEvent.click(button(messages.save));
  expect(screen.getByText(messages.invalid)).toBeVisible(); expect(await neuronModelApi.load(signal())).toBeNull();
  edit(messages.fields.noise_std, "0.25");
  vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new TypeError("Offline fixture"));
  fireEvent.click(button(messages.save)); await screen.findByText(messages.failed, { exact: true });
  expect(screen.getByLabelText(messages.fields.noise_std, { exact: true })).toHaveValue(0.25);
  vi.restoreAllMocks(); globalThis.fetch = runtimeFetch;
  fireEvent.click(button(messages.save)); await screen.findByText(messages.saved, { exact: true });
  expect((await neuronModelApi.load(signal()))!.simulation.noise_std).toBe(0.25);
});

it("cancels the initial deferred load before it can overwrite local edits", () => {
  render(<Workspace messages={messages} language="en" />);
  expect(button(messages.save)).toBeDisabled(); fireEvent.click(button(messages.cancel));
  expect(button(messages.save)).toBeEnabled(); expect(screen.getByText(messages.unknown)).toBeVisible();
  edit(messages.seed, "99"); expect(screen.getByLabelText(messages.seed, { exact: true })).toHaveValue("99");
});

it("keeps local edits when a completed real load is delivered after cancellation", async () => {
  const stored = defaultPreferences();
  stored.simulation.seed = "42";
  await neuronModelApi.save(stored, signal());
  render(<Workspace messages={messages} language="en" />);
  await ready();

  const loaded = Promise.withResolvers<ModelPreferences | null>();
  const deliver = Promise.withResolvers<void>();
  const loadPreferences = neuronModelApi.load;
  const load = vi.spyOn(neuronModelApi, "load").mockImplementationOnce(async (requestSignal) => {
    const result = await loadPreferences(requestSignal).catch((error: unknown) => {
      loaded.reject(error);
      throw error;
    });
    loaded.resolve(result);
    await deliver.promise;
    return result;
  });

  fireEvent.click(button(messages.reload));
  try {
    expect((await loaded.promise)?.simulation.seed).toBe("42");
    fireEvent.click(button(messages.cancel));
    expect(load.mock.calls[0][0].aborted).toBe(true);
    edit(messages.seed, "99");
  } finally {
    await act(async () => {
      deliver.resolve();
      await load.mock.results[0]?.value;
    });
  }
  expect(screen.getByLabelText(messages.seed, { exact: true })).toHaveValue("99");
  expect(screen.getByText(messages.cancelled)).toBeVisible();

  load.mockRestore();
  fireEvent.click(button(messages.reload));
  await screen.findByText(messages.loaded, { exact: true });
  expect(screen.getByLabelText(messages.seed, { exact: true })).toHaveValue("42");
});

it("aborts the old account on unmount and admits only the newly selected owner's preferences", async () => {
  const stored = defaultPreferences(); stored.simulation.seed = "42"; await neuronModelApi.save(stored, signal());
  let pendingSignal: AbortSignal | null | undefined, release: (() => void) | undefined;
  vi.spyOn(globalThis, "fetch").mockImplementationOnce(async (input, init) => {
    pendingSignal = init?.signal;
    const response = await runtimeFetch(input, { ...init, signal: undefined });
    return new Promise<Response>((done) => { release = () => done(response); });
  });
  const view = render(<Workspace key="alice" messages={messages} language="en" />);
  await waitFor(() => expect(release).toBeDefined());
  selectAccount(1); view.rerender(<Workspace key="bob" messages={messages} language="en" />); await ready();
  expect(pendingSignal!.aborted).toBe(true);
  await act(async () => { release!(); await new Promise((done) => setTimeout(done, 0)); });
  expect(screen.getByLabelText(messages.seed, { exact: true })).toHaveValue("0");
  expect(screen.getByRole("status")).toHaveTextContent(messages.absent);
});

it("refuses invalid cross-field settings for both computations before making a request", async () => {
  render(<Workspace messages={messages} language="en" />); await ready();
  edit(messages.min, "50"); edit(messages.max, "1");
  const fetch = vi.spyOn(globalThis, "fetch");
  fireEvent.click(button(messages.simulate)); expect(screen.getByText(messages.invalid)).toBeVisible();
  fireEvent.click(button(messages.runSweep)); expect(screen.getByText(messages.invalid)).toBeVisible();
  expect(fetch).not.toHaveBeenCalled();
});

it("dispatches only one actual computation when submissions arrive in the same update", async () => {
  render(<Workspace messages={messages} language="en" />); await ready();
  const form = button(messages.simulate).closest("form")!;
  const fetch = vi.spyOn(globalThis, "fetch");
  act(() => {
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
  await screen.findByRole("heading", { name: messages.result });
  expect(fetch.mock.calls.filter(([input]) => String(input).includes("/lif/simulate-entrainment"))).toHaveLength(1);
});

it("keeps the cancellation notice when an older actual response fails late", async () => {
  render(<Workspace messages={messages} language="en" />); await ready();
  let reject: (() => void) | undefined;
  vi.spyOn(globalThis, "fetch").mockImplementationOnce(async (input, init) => {
    await runtimeFetch(input, { ...init, signal: undefined });
    return new Promise<Response>((_done, fail) => { reject = () => fail(new TypeError("Late delivery fault")); });
  });
  fireEvent.click(button(messages.reload)); await waitFor(() => expect(reject).toBeDefined());
  fireEvent.click(button(messages.cancel));
  await act(async () => { reject!(); await new Promise((done) => setTimeout(done, 0)); });
  expect(screen.getByText(messages.cancelled)).toBeVisible(); expect(screen.queryByText(messages.failed)).toBeNull();
});

it("prevents a deferred initial request when the route unmounts immediately", async () => {
  const fetch = vi.spyOn(globalThis, "fetch");
  const view = render(<Workspace messages={messages} language="en" />); view.unmount();
  await new Promise((done) => setTimeout(done, 0));
  expect(fetch).not.toHaveBeenCalled();
});
