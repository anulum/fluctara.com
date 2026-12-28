// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Reported journal
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { actualJson, runtimeFetch, selectAccount, startRuntime, stopRuntime } from "../../../tests/neuron-model-runtime";
import { sleepMessages } from "@/lib/sleep/messages";
import { Workspace } from "./Workspace";

const m = sleepMessages("en");
let account = "";
beforeAll(async () => {
  await startRuntime();
  await actualJson("/api/v1/privacy/consent", JSON.stringify({ purpose: "PUR-BIOMETRIC", granted: true }));
  account = (await actualJson("/api/v1/auth/me") as { id: string }).id;
});
afterAll(stopRuntime);
afterEach(() => { cleanup(); globalThis.fetch = runtimeFetch; selectAccount(0); });
/** Wait for the actual four-route read or confirmed-write refresh to settle. */
async function ready() { await waitFor(() => expect(screen.getByRole("button", { name: m.refresh })).toBeEnabled()); }
/** Find a deliberately scoped journal control. */
const button = (region: HTMLElement, name: string) => within(region).getByRole("button", { name });

it("creates, reads, appends every declared stage including zero, and restores a closed owner record", async () => {
  const view = render(<Workspace account={account} m={m} />); await ready();
  const region = screen.getByRole("region", { name: m.sleep });
  expect(within(region).getByText(m.emptySleep)).toBeVisible();
  fireEvent.change(within(region).getByLabelText(m.target), { target: { value: "n3" } });
  fireEvent.click(button(region, m.startSleep)); await ready();
  for (const stage of ["awake", "n1", "n2", "n3", "rem"]) {
    fireEvent.change(within(region).getByLabelText(m.stage), { target: { value: stage } });
    fireEvent.change(within(region).getByLabelText(m.minutes), { target: { value: stage === "n3" ? "12.5" : "0" } });
    fireEvent.click(button(region, m.append)); await ready();
  }
  expect(within(region).getAllByRole("listitem").filter((row) => row.textContent?.includes("Reported by you"))).toHaveLength(5);
  expect(within(region).getByText("12.5 min", { exact: true })).toBeVisible();
  expect(within(region).getByText("0 min", { exact: true })).toBeVisible();
  const id = (within(region).getByLabelText(m.chooseSleep) as HTMLSelectElement).value;
  fireEvent.change(within(region).getByLabelText(m.minutes), { target: { value: "-1" } });
  fireEvent.submit(within(region).getByLabelText(m.minutes).closest("form")!);
  expect(within(region).getByRole("alert")).toHaveTextContent(m.invalid);
  fireEvent.change(within(region).getByLabelText(m.minutes), { target: { value: "" } });
  fireEvent.submit(within(region).getByLabelText(m.minutes).closest("form")!);
  expect(within(region).getByRole("alert")).toHaveTextContent(m.invalid);
  fireEvent.change(within(region).getByLabelText(m.chooseSleep), { target: { value: "" } });
  fireEvent.change(within(region).getByLabelText(m.chooseSleep), { target: { value: id } }); await ready();
  expect(within(region).queryByRole("alert")).toBeNull();
  fireEvent.click(button(region, m.finishSleep)); await ready();
  expect(within(region).queryByRole("button", { name: m.append })).toBeNull();
  expect(within(region).getByText(m.unavailable)).toBeVisible();
  view.unmount(); render(<Workspace account={account} m={m} />); await ready();
  fireEvent.change(screen.getByLabelText(m.chooseSleep), { target: { value: id } }); await ready();
  expect(screen.queryByRole("button", { name: m.finishSleep })).toBeNull();
  expect(screen.getByText(m.history + " (5)")).toBeVisible();
});

it("renders historical unknown origin without promoting an absent event source", async () => {
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init);
    if (!String(input).includes("/sleep/sessions")) return response;
    const value = await response.json();
    const row = value.sessions ? value.sessions[0] : value;
    row.measurement_source = "legacy_unknown"; delete row.stages_history[0].measurement_source;
    return new Response(JSON.stringify(value), { status: response.status });
  };
  render(<Workspace account={account} m={m} />); await ready();
  const option = screen.getByLabelText(m.chooseSleep).querySelectorAll("option")[1] as HTMLOptionElement;
  fireEvent.change(screen.getByLabelText(m.chooseSleep), { target: { value: option.value } }); await ready();
  expect(screen.getAllByText(/Legacy data with unknown origin/).length).toBeGreaterThan(0);
});
