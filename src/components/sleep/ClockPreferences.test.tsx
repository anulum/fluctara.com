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

it("keeps an absent profile unsaved, exposes midnight/default rules and restores all declared preferences", async () => {
  const view = render(<Workspace account={account} m={m} />); await ready();
  const region = screen.getByRole("region", { name: m.clock });
  expect(within(region).getByText(m.unsaved)).toBeVisible();
  fireEvent.click(button(region, m.recommend)); await ready();
  expect(within(region).getByRole("article", { name: m.clockResult })).toHaveTextContent(m.editorial_default);
  expect(within(region).getByRole("article", { name: m.clockResult })).toHaveTextContent("0:00");
  fireEvent.change(within(region).getByLabelText(m.hour), { target: { value: "" } });
  fireEvent.submit(within(region).getByLabelText(m.hour).closest("form")!);
  expect(within(region).getByRole("alert")).toHaveTextContent(m.invalid);
  for (const hour of ["-1", "24", "0.5"]) {
    fireEvent.change(within(region).getByLabelText(m.hour), { target: { value: hour } });
    fireEvent.submit(within(region).getByLabelText(m.hour).closest("form")!);
    expect(within(region).getByRole("alert")).toHaveTextContent(m.invalid);
  }
  fireEvent.change(within(region).getByLabelText(m.bedtime), { target: { value: "07:00" } });
  fireEvent.click(button(region, m.saveClock));
  expect(within(region).getByRole("alert")).toHaveTextContent(m.invalid);
  for (const chronotype of ["early", "morning", "intermediate", "late", "evening"]) {
    fireEvent.change(within(region).getByLabelText(m.chronotype), { target: { value: chronotype } });
    fireEvent.change(within(region).getByLabelText(m.wake), { target: { value: "08:30" } });
    fireEvent.change(within(region).getByLabelText(m.bedtime), { target: { value: "00:30" } });
    fireEvent.click(button(region, m.saveClock)); await ready();
    expect(within(region).queryByText(m.unsaved)).toBeNull();
    expect(within(region).queryByRole("article")).toBeNull();
  }
  for (const hour of ["0", "8", "12", "15", "20", "23"]) {
    fireEvent.change(within(region).getByLabelText(m.hour), { target: { value: hour } });
    fireEvent.click(button(region, m.recommend)); await ready();
    expect(within(region).getByRole("article", { name: m.clockResult })).toHaveTextContent("reported_clock_segments_v1");
  }
  view.unmount(); render(<Workspace account={account} m={m} />); await ready();
  expect(screen.getByLabelText(m.chronotype)).toHaveValue("evening");
  expect(screen.getByLabelText(m.wake)).toHaveValue("08:30");
  expect(screen.getByLabelText(m.bedtime)).toHaveValue("00:30");
});
