// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual authenticated geometry HTTP client

import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { startRuntime, stopRuntime, runtimeFetch, selectAccount } from "../../../tests/neuron-model-runtime";
import { defaultPreferences, type Preferences } from "./contracts";
import { ssgfApi } from "./client";

const signal = () => new AbortController().signal;
const controls = (): Preferences => ({ ...defaultPreferences(), n_micro: 2, n_outer: 2, seed_decimal: "18446744073709551615" });
beforeAll(() => startRuntime(), 120_000);
afterAll(stopRuntime, 120_000);
beforeEach(async () => { selectAccount(0); await ssgfApi.reset(signal()); await ssgfApi.remove(signal()); });
afterEach(() => { globalThis.fetch = runtimeFetch; selectAccount(0); });

function damageReply(path: string, change: (reply: Record<string, unknown>) => unknown): void {
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init);
    if (!String(input).split("?")[0].endsWith(path) || !response.ok) return response;
    return new Response(JSON.stringify(change(await response.json() as Record<string, unknown>)), { status: response.status, headers: response.headers });
  };
}

it("uses all eight genuine operations, replaying exact native controls and saved settings", async () => {
  expect(await ssgfApi.load(signal())).toBeNull();
  const p = controls();
  await ssgfApi.initialise(p, signal());
  expect((await ssgfApi.state(signal())).step_count).toBe(0);
  const run = await ssgfApi.step(2, signal());
  expect(run.logs.map((row) => row.step)).toEqual([0, 1]);
  expect(await ssgfApi.audio(signal())).toEqual(run.audio_mapping);
  expect(await ssgfApi.save(p, signal())).toEqual(p);
  expect(await ssgfApi.load(signal())).toEqual(p);
  await ssgfApi.reset(signal());
  expect((await ssgfApi.state(signal())).step_count).toBe(0);
  await ssgfApi.initialise((await ssgfApi.load(signal()))!, signal());
  expect(await ssgfApi.step(2, signal())).toEqual(run);
  expect(await ssgfApi.remove(signal())).toBe(true);
  expect(await ssgfApi.remove(signal())).toBe(false);
  expect(await ssgfApi.load(signal())).toBeNull();
});

it("keeps actual account geometry and preferences separate across identities", async () => {
  const alice = controls(), bob = { ...controls(), seed_decimal: "0" };
  await ssgfApi.initialise(alice, signal()); await ssgfApi.step(2, signal()); await ssgfApi.save(alice, signal());
  selectAccount(1);
  expect(await ssgfApi.load(signal())).toBeNull();
  await ssgfApi.initialise(bob, signal()); await ssgfApi.step(3, signal()); await ssgfApi.save(bob, signal());
  selectAccount(0);
  expect(await ssgfApi.load(signal())).toEqual(alice);
  expect((await ssgfApi.state(signal())).step_count).toBe(2);
  await ssgfApi.reset(signal()); await ssgfApi.remove(signal());
  selectAccount(1);
  expect(await ssgfApi.load(signal())).toEqual(bob);
  expect((await ssgfApi.state(signal())).step_count).toBe(3);
});

it.each(["status", "has_rust"])("refuses a damaged actual initialisation receipt: %s", async (field) => {
  damageReply("/api/v1/ssgf/init", (reply) => ({ ...reply, [field]: false }));
  await expect(ssgfApi.initialise(controls(), signal())).rejects.toThrow("not confirmed");
});

it.each(["basis", "implementation", "physiological_measurement", "emitted_audio", "geometry_persisted"])("refuses changed provenance on an actual saved-state response: %s", async (field) => {
  damageReply("/api/v1/ssgf/workspace", (reply) => ({ ...reply, [field]: "unsupported" }));
  await expect(ssgfApi.load(signal())).rejects.toThrow("provenance");
});

it("refuses incomplete actual native batches and malformed audio intent", async () => {
  await ssgfApi.initialise(controls(), signal());
  damageReply("/api/v1/ssgf/step", (reply) => ({ ...reply, logs: [] }));
  await expect(ssgfApi.step(2, signal())).rejects.toThrow("Incomplete");
  globalThis.fetch = runtimeFetch;
  damageReply("/api/v1/ssgf/audio", (reply) => ({ ...reply, brainwave_band: null }));
  await expect(ssgfApi.audio(signal())).rejects.toThrow("band");
});

it("refuses unconfirmed reset and deletion receipts from real completed operations", async () => {
  damageReply("/api/v1/ssgf/reset", (reply) => ({ ...reply, status: "unverified" }));
  await expect(ssgfApi.reset(signal())).rejects.toThrow("not confirmed");
  globalThis.fetch = runtimeFetch;
  damageReply("/api/v1/ssgf/workspace", (reply) => ({ ...reply, deleted: null }));
  await expect(ssgfApi.remove(signal())).rejects.toThrow("not confirmed");
});

it.each(["absent", "changed"])("refuses a contradictory save echo (%s) after the actual commit", async (fault) => {
  damageReply("/api/v1/ssgf/workspace", (reply) => ({ ...reply, preferences: fault === "absent" ? null : { ...(reply.preferences as Preferences), seed_decimal: "1" } }));
  await expect(ssgfApi.save(controls(), signal())).rejects.toThrow("do not match");
  globalThis.fetch = runtimeFetch;
  expect(await ssgfApi.load(signal())).toEqual(controls());
});

it("rejects invalid work locally and actual anonymous or aborted requests", async () => {
  await expect(ssgfApi.step(101, signal())).rejects.toThrow("number");
  const cancelled = new AbortController(); cancelled.abort();
  await expect(ssgfApi.state(cancelled.signal)).rejects.toThrow();
  selectAccount(null);
  await expect(ssgfApi.state(signal())).rejects.toThrow();
});
