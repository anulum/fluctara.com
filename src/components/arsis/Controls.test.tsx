// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Explicit preference, selection and self-report input behaviour
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { actualJson, startRuntime, stopRuntime } from "../../../tests/neuron-model-runtime";
import { ArsisClient } from "@/lib/arsis/client";
import { object } from "@/lib/arsis/admission";
import { arsisMessages } from "@/lib/arsis/messages";
import { Preferences } from "./Preferences";
import { Selection } from "./Selection";
import { Observation } from "./Observation";

const m = arsisMessages("en"), signal = () => new AbortController().signal;
let api: ArsisClient;
beforeAll(async () => { await startRuntime(); api = new ArsisClient(String(object(await actualJson("/api/v1/auth/me")).id)); }, 120000);
afterAll(stopRuntime, 120000); afterEach(cleanup);
const edit = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name, { exact: true }), { target: { value } });
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

it("edits ordered goals, clears scheduling explicitly and preserves opaque values in a real saved echo", async () => {
  const catalogue = await api.catalogue(signal());
  const initial = await api.save({ preferred_goals: ["focus", "relaxation"], circadian_preferences: { morning_goal: { retained: true }, future: [0, false] }, sensitivity_profile: { personal: 0 } }, signal());
  let committed = false;
  render(<Preferences value={initial} goals={catalogue.goals} m={m} disabled={false} save={(input) => { void api.save(input, signal()).then(() => { committed = true; }); }} />);
  expect(screen.getByLabelText(m.morning_goal)).toHaveValue("retained");
  edit(m.morning_goal, "");
  fireEvent.click(screen.getByRole("checkbox", { name: m.focus }));
  fireEvent.click(screen.getByRole("checkbox", { name: m.sleep }));
  fireEvent.click(screen.getAllByRole("button", { name: m.remove })[0]);
  fireEvent.click(screen.getByText(m.scalars)); edit("personal", "1");
  click(m.save); await waitFor(() => expect(committed).toBe(true));
  const saved = await api.load(signal()); expect(saved.preferred_goals).toEqual(["sleep"]);
  expect(saved.circadian_preferences).toEqual({ morning_goal: null, future: [0, false] });
  expect(saved.sensitivity_profile.personal).toBe(1);
});

it("shows validation failures without silently adding a scalar or saving an empty numeric value", async () => {
  const catalogue = await api.catalogue(signal()); const initial = await api.load(signal());
  render(<Preferences value={initial} goals={catalogue.goals} m={m} disabled={false} save={() => { throw new Error("Unexpected save"); }} />);
  fireEvent.click(screen.getByText(m.scalars)); click(m.add); expect(screen.getByRole("alert")).toHaveTextContent(m.invalid);
  edit(m.key, "personal"); edit(m.value, "0"); click(m.add); expect(screen.getByRole("alert")).toBeVisible();
  edit("personal", ""); click(m.save); expect(screen.getByRole("alert")).toBeVisible();
  expect((await api.load(signal())).sensitivity_profile.personal).toBe(1);
});

it("submits a chosen goal and explicit zero context to the actual recommendation service", async () => {
  const catalogue = await api.catalogue(signal()); let count = 0;
  await actualJson("/api/v1/privacy/consent", JSON.stringify({ purpose: "PUR-BIOMETRIC", granted: true })); // a supplied value is a body reading
  render(<Selection goals={catalogue.goals} m={m} disabled={false} choose={(input) => { void api.recommend(input, catalogue.protocols, signal()).then((result) => { expect(result[0].supplied).toEqual(["heart_rate"]); count = result.length; }); }} />);
  edit(m.goal, "focus"); edit(m.count, "1"); fireEvent.click(screen.getByText(m.context));
  edit(`${m.heart_rate} · BPM`, "0"); click(m.choose); await waitFor(() => expect(count).toBe(1));
});

it("refuses an empty count before sending a recommendation", async () => {
  const catalogue = await api.catalogue(signal());
  const view = render(<Selection goals={catalogue.goals} m={m} disabled={false} choose={() => { throw new Error("Unexpected recommendation"); }} />);
  edit(m.count, ""); fireEvent.submit(view.container.querySelector("form")!);
  expect(screen.getByRole("alert")).toHaveTextContent(m.invalid);
});

it("requires separate input, then records completion and a subjective nonzero rating through real HTTP", async () => {
  const protocol = (await api.catalogue(signal())).protocols[0]; const before = await api.statistics(signal()); let recorded = false, rated = false;
  const view = render(<Observation protocol={protocol} m={m} disabled={false}
    record={(input) => { void api.record(input, signal()).then(() => { recorded = true; }); }}
    rate={(score) => { void api.rate(protocol, score, signal()).then(() => { rated = true; }); }} />);
  const forms = view.container.querySelectorAll("form");
  edit(m.minutes, ""); fireEvent.submit(forms[0]); expect(screen.getByRole("alert")).toBeVisible();
  edit(m.minutes, "2"); fireEvent.click(screen.getByRole("checkbox", { name: m.reportedComplete })); click(m.record);
  await waitFor(() => expect(recorded).toBe(true));
  fireEvent.submit(forms[1]); expect(screen.getByRole("alert")).toBeVisible(); edit(m.rating, "0.75"); click(m.rate);
  await waitFor(() => expect(rated).toBe(true));
  const history = await api.statistics(signal()); expect(history.total_sessions).toBe(before.total_sessions + 1);
  expect(history.completion_rate).toBeGreaterThan(0); expect(history.score_summaries.user_rating.mean).toBe(0.75);
});
