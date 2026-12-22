// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — The coupling control measures its new value however it was moved, on the real application
import { locks } from "node:worker_threads";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { api } from "@/lib/api";
import { selectAccount, startRuntime, stopRuntime, waitForRuntimeRequests } from "../../../tests/neuron-model-runtime";
import { recordingRouter } from "../../../tests/recording-router";
import ThetaGammaPage from "./page";

const { router } = recordingRouter();
const rawStrength = () => screen.getByText("Raw MVL (Canolty)").previousElementSibling?.textContent;

beforeAll(async () => {
  Object.defineProperty(navigator, "locks", { configurable: true, value: locks });
  await startRuntime();
}, 120_000);
afterAll(stopRuntime, 120_000);
afterEach(async () => { await act(waitForRuntimeRequests); cleanup(); });

/** What the server measures for the first mode at each coupling, as the page writes it; all differ. */
async function measured(...couplings: number[]): Promise<string[]> {
  const [first] = Object.values((await api.thetaGammaModes()).modes);
  const answers = await Promise.all(couplings.map((c) => api.measureDemoPac(first.theta_hz, first.gamma_hz, c)));
  const values = answers.map((answer) => String(answer.raw_mvl?.toFixed(4)));
  expect(new Set(values).size).toBe(couplings.length);
  return values;
}

/** Open the page with the selected account and let its first measurement arrive. */
async function openPage(): Promise<HTMLElement> {
  render(
    <AppRouterContext value={router}>
      <PathnameContext value="/theta-gamma"><ThetaGammaPage /></PathnameContext>
    </AppRouterContext>,
  );
  await act(waitForRuntimeRequests);
  return screen.findByRole("slider", { name: "Coupling drive" });
}

it("measures the value a keyboard or assistive technology has set, without a pointer", async () => {
  selectAccount(0);
  const [initial, moved] = await measured(0.8, 0.2);
  const control = await openPage();
  await waitFor(() => expect(rawStrength()).toBe(initial));

  fireEvent.change(control, { target: { value: "0.5" } });
  fireEvent.change(control, { target: { value: "0.2" } });
  await waitFor(() => expect(rawStrength()).toBe(moved));
}, 60_000);

it("keeps the present setting when the answer to an earlier one comes late", async () => {
  selectAccount(0);
  const [initial, , present] = await measured(0.8, 0.4, 0.2);
  const control = await openPage();
  await waitFor(() => expect(rawStrength()).toBe(initial));
  const direct = globalThis.fetch;
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  let answers = 0;
  globalThis.fetch = async (...request) => {
    const answer = await direct(...request);
    if (String(request[0]).endsWith("/demo/pac") && ++answers === 1) await held;
    return answer;
  };
  try {
    const button = screen.getByRole("button", { name: "Measure coupling" });
    fireEvent.change(control, { target: { value: "0.4" } });
    fireEvent.click(button);
    await waitFor(() => expect(answers).toBe(1));
    fireEvent.change(control, { target: { value: "0.2" } });
    await waitFor(() => expect(rawStrength()).toBe(present));
    await act(async () => { release(); await waitForRuntimeRequests(); });
    expect(answers).toBe(2);
    expect(rawStrength()).toBe(present);
    expect(button).toBeEnabled();
  } finally {
    globalThis.fetch = direct;
  }
}, 60_000);

it("says why a measurement failed and clears it with the next answer", async () => {
  selectAccount(0);
  const [moved] = await measured(0.2);
  const control = await openPage();
  const direct = globalThis.fetch;
  try {
    globalThis.fetch = () => Promise.reject(new TypeError("Failed to fetch"));
    fireEvent.change(control, { target: { value: "0.3" } });
    expect(await screen.findByText("Failed to fetch")).toBeVisible();
    globalThis.fetch = () => Promise.reject("the connection ended without an error object");
    fireEvent.change(control, { target: { value: "0.4" } });
    expect(await screen.findByText("Measurement failed")).toBeVisible();
  } finally {
    globalThis.fetch = direct;
  }
  fireEvent.change(control, { target: { value: "0.2" } });
  await waitFor(() => expect(rawStrength()).toBe(moved));
  expect(screen.queryByText("Measurement failed")).toBeNull();
}, 60_000);
