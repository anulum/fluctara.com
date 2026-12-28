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

it("records all four real intents, visible non-delivery and complete Unicode narratives", async () => {
  render(<Workspace account={account} m={m} />); await ready();
  const region = screen.getByRole("region", { name: m.dreams });
  expect(within(region).getByText(m.emptyDreams)).toBeVisible();
  let first = "";
  for (const intent of ["lucid_induction", "dream_recall", "nightmare_relief", "creative_incubation"]) {
    fireEvent.change(within(region).getByLabelText(m.intent, { exact: true }), { target: { value: intent } });
    fireEvent.click(button(region, m.startDream)); await ready();
    first ||= (within(region).getByLabelText(m.chooseDream) as HTMLSelectElement).value;
    fireEvent.click(button(region, m.cue)); await ready();
    expect(within(region).getByRole("status")).toHaveTextContent(m.noOutput);
    expect(within(region).getByText(m.unavailable)).toBeVisible();
    fireEvent.change(within(region).getByLabelText(m.narrative), { target: { value: "🌙".repeat(8001) } });
    fireEvent.submit(within(region).getByLabelText(m.narrative).closest("form")!);
    expect(within(region).getByRole("alert")).toHaveTextContent(m.invalid);
    const narrative = intent === "creative_incubation" ? "🌙".repeat(8000) : "A private lake. 🌙\n" + intent;
    fireEvent.change(within(region).getByLabelText(m.narrative), { target: { value: narrative } });
    fireEvent.click(button(region, m.finishDream)); await ready();
    expect(within(region).getByText(narrative, { normalizer: (value) => value })).toBeVisible();
    expect(within(region).queryByRole("textbox")).toBeNull();
  }
  fireEvent.change(within(region).getByLabelText(m.chooseDream), { target: { value: "" } });
  fireEvent.change(within(region).getByLabelText(m.chooseDream), { target: { value: first } });
  expect(within(region).getByText("A private lake. 🌙\nlucid_induction", { normalizer: (value) => value })).toBeVisible();
  expect(within(region).queryByRole("status")).toBeNull();
});
