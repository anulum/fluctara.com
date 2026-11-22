// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual authenticated editorial listening HTTP
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { actualJson, runtimeFetch, selectAccount, startRuntime, stopRuntime } from "../../../tests/neuron-model-runtime";
import { ArsisClient } from "./client";
import { object, selection } from "./admission";
import { arsisMessages, label } from "./messages";
import { tonePlan } from "./tone";
import { BiometricChoiceRequired } from "../privacy-choice";
import { SESSION_EPOCH_KEY } from "../session-transition";

const signal = () => new AbortController().signal;
beforeAll(() => startRuntime(), 120000); afterAll(stopRuntime, 120000);
afterEach(() => { globalThis.fetch = runtimeFetch; selectAccount(0); localStorage.removeItem(SESSION_EPOCH_KEY); });

async function client() { return new ArsisClient(String(object(await actualJson("/api/v1/auth/me")).id)); }

it("uses every standalone operation with actual owner SQL, zero rating and declared controls", async () => {
  const api = await client(); const catalogue = await api.catalogue(signal());
  expect(catalogue.goals).toHaveLength(9); expect(catalogue.protocols).toHaveLength(12);
  const old = await api.load(signal());
  const input = { ...old, preferred_goals: ["focus", "relaxation"], circadian_preferences: {
    ...old.circadian_preferences, morning_goal: "focus", preserved_future: { values: [null, false, 0, "retained"] },
  }, sensitivity_profile: { ...old.sensitivity_profile, stored_scalar: 0 } };
  expect(await api.save(input, signal())).toEqual(input);
  expect(await api.load(signal())).toEqual(input);
  const submitted = selection("focus", "3", { recovery_score: "0", hrv_rmssd: "" }, catalogue.goals);
  expect(submitted.biometrics).toEqual({ recovery_score: 0 });
  await actualJson("/api/v1/privacy/consent", JSON.stringify({ purpose: "PUR-BIOMETRIC", granted: true })); // a supplied value is a body reading
  const choices = await api.recommend(submitted, catalogue.protocols, signal());
  expect(choices).toHaveLength(3); expect(choices[0].supplied).toEqual(["recovery_score"]);
  const protocol = choices[0].protocol; const before = await api.statistics(signal());
  const id = await api.record({ protocol, duration_minutes: 1, completed: false }, signal());
  expect(id.length).toBeGreaterThan(0);
  const samples = await api.rate(protocol, 0, signal()); expect(samples).toBeGreaterThan(0);
  const history = await api.statistics(signal());
  expect(history.total_sessions).toBe(before.total_sessions + 1);
  expect(history.score_summaries.user_rating.mean).toBe(0);
  expect(history.score_summaries.session_evs.mean).toBeNull();
  expect(history.score_summaries.legacy_unknown.mean).toBeNull();
  expect(tonePlan(protocol, 1, "binaural").scenes[0].body).toMatchObject({ beatHz: protocol.frequency_hz, carrierHz: 200 });
  expect(tonePlan(protocol, 2, "isochronic").scenes[0].body).toMatchObject({ pulseHz: protocol.frequency_hz, carrierHz: 200 });
});

it("rejects another actual authenticated owner's response instead of reattributing it", async () => {
  const alice = await client(); selectAccount(1);
  await expect(alice.load(signal())).rejects.toThrow("account changed");
  const bob = await client(); expect((await bob.load(signal())).preferred_goals).toEqual([]);
  expect((await bob.statistics(signal())).total_sessions).toBe(0);
});

it("refuses a pre-aborted public call before issuing a write", async () => {
  const api = await client(); const before = await api.load(signal());
  const aborted = new AbortController(); aborted.abort();
  await expect(api.save(before, aborted.signal)).rejects.toThrow();
  expect(await api.load(signal())).toEqual(before);
});

it("does not accept a late successful read after its actual caller cancels", async () => {
  const api = await client(); const controller = new AbortController();
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init); controller.abort(); return response;
  };
  await expect(api.load(controller.signal)).rejects.toThrow();
});

it("refuses a changed editorial source on an otherwise actual HTTP recommendation", async () => {
  const api = await client(); const catalogue = await api.catalogue(signal());
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init);
    if (!String(input).endsWith("/arsis/recommendations")) return response;
    const fault = await response.json(); fault.recommendations[0].confidence_kind = "clinical_probability";
    return new Response(JSON.stringify(fault), { status: response.status, headers: response.headers });
  };
  await expect(api.recommend(selection("focus", "1", {}, catalogue.goals), catalogue.protocols, signal())).rejects.toThrow("source");
});

it("keeps both language labels honest and retains readable future catalogue text", () => {
  const en = arsisMessages("en"); const sk = arsisMessages("sk");
  for (const key of Object.keys(en)) expect(sk[key as keyof typeof sk].trim()).not.toBe("");
  expect(arsisMessages("unrecognised")).toBe(en);
  expect(label(sk, "focus")).toBe("Sústredenie"); expect(label(en, "future_goal")).toBe("future goal");
  expect(label(en, "toString")).toBe("toString");
});

it("refuses the real service if readiness or declared catalogue counts are changed", async () => {
  const api = await client();
  for (const change of [{ initialized: false }, { available_protocols: -1 }]) {
    globalThis.fetch = async (input, init) => {
      const response = await runtimeFetch(input, init);
      if (!String(input).endsWith("/arsis/status")) return response;
      return new Response(JSON.stringify({ ...await response.json(), ...change }), { status: response.status, headers: response.headers });
    };
    await expect(api.catalogue(signal())).rejects.toThrow();
  }
});

it("does not claim that silently normalised preferences were saved exactly", async () => {
  const api = await client(); const saved = await api.load(signal());
  await expect(api.save({ ...saved, preferred_goals: ["unknown_removed_by_server"] }, signal())).rejects.toThrow("differ");
  expect((await api.load(signal())).preferred_goals).toEqual([]);
});

it("refuses an actual read overtaken by a different cookie generation", async () => {
  const api = await client();
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init); localStorage.setItem(SESSION_EPOCH_KEY, "new-account-generation"); return response;
  };
  await expect(api.load(signal())).rejects.toThrow("Session changed");
});

it("admits the real rounded subjective score and rejects a clinical or altered append acknowledgement", async () => {
  const api = await client(); const catalogue = await api.catalogue(signal()); const protocol = catalogue.protocols[0];
  expect(await api.rate(protocol, 0.5555, signal())).toBeGreaterThan(0);
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init);
    if (!String(input).endsWith("/arsis/effectiveness")) return response;
    return new Response(JSON.stringify({ ...await response.json(), observation_source: "clinical_measurement" }), { status: response.status, headers: response.headers });
  };
  await expect(api.rate(protocol, 0, signal())).rejects.toThrow("source");
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init);
    if (!String(input).endsWith("/arsis/session/record")) return response;
    return new Response(JSON.stringify({ ...await response.json(), completed: true }), { status: response.status, headers: response.headers });
  };
  await expect(api.record({ protocol, duration_minutes: 1, completed: false }, signal())).rejects.toThrow("unconfirmed");
});

it("turns the actual refusal of supplied context into the biometric-choice error until the choice is given", async () => {
  selectAccount(1); const api = await client(); const catalogue = await api.catalogue(signal());
  const supplied = selection("focus", "1", { heart_rate: "61" }, catalogue.goals);
  await expect(api.recommend(supplied, catalogue.protocols, signal())).rejects.toBeInstanceOf(BiometricChoiceRequired);
  expect(await api.recommend(selection("focus", "1", {}, catalogue.goals), catalogue.protocols, signal())).toHaveLength(1);
  await actualJson("/api/v1/privacy/consent", JSON.stringify({ purpose: "PUR-BIOMETRIC", granted: true }));
  expect((await api.recommend(supplied, catalogue.protocols, signal()))[0].supplied).toEqual(["heart_rate"]);
});
