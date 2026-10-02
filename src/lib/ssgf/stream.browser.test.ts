// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real native socket admission and refusal in Chromium
import { afterEach, beforeEach, expect, it } from "vitest";
import { commands } from "vitest/browser";
import { defaultPreferences } from "./contracts";
import { COMMAND_TIMEOUT_MS, GeometryStream, geometryStreamUrl } from "./stream";

const owned = new Set<GeometryStream>();
const controls = () => ({ ...defaultPreferences(), n_micro: 1, seed_decimal: "18446744073709551615" });
const signal = () => new AbortController().signal;
beforeEach(async () => { await commands.selectCymaticsAccount(0); await commands.faultSsgfStream("none"); });
afterEach(async () => { for (const stream of owned) stream.close(); owned.clear(); await commands.faultSsgfStream("none"); });
async function connect(disconnect = () => {}): Promise<GeometryStream> {
  const stream = await GeometryStream.connect(signal(), disconnect); owned.add(stream); return stream;
}

it("admits every genuine native command and isolates a new connection", async () => {
  expect(geometryStreamUrl()).toBe(new URL("/ws/ssgf", location.origin).href.replace(/^http/, "ws"));
  const a = await connect(), b = await connect();
  expect((await a.initialise(controls(), signal())).step_count).toBe(0);
  const run = await a.step(2, signal());
  expect(run.logs.map((row) => row.step)).toEqual([0, 1]);
  expect(await a.audio(signal())).toEqual(run.audio_mapping);
  await expect(b.audio(signal())).rejects.toThrow("not initialised");
  expect((await b.initialise(controls(), signal())).step_count).toBe(0);
  expect(await b.step(2, signal())).toEqual(run);
  await a.reset(signal());
  await expect(a.step(1, signal())).rejects.toThrow("not initialised");
  await expect(a.audio(signal())).rejects.toThrow("not initialised");
});

it("rejects concurrent commands without replacing the first actual receipt", async () => {
  const a = await connect(); await a.initialise(controls(), signal());
  const first = a.step(2, signal());
  await expect(a.audio(signal())).rejects.toThrow("still pending");
  expect((await first).logs).toHaveLength(2);
  expect(() => a.step(101, signal())).toThrow("number");
});

it("enforces the native session limit, allowing explicit reset and reinitialisation", async () => {
  const a = await connect(); await a.initialise(controls(), signal());
  await a.step(100, signal()); await a.step(100, signal());
  await expect(a.step(1, signal())).rejects.toThrow("session limit");
  await a.reset(signal()); await a.initialise(controls(), signal());
  expect((await a.step(1, signal())).logs[0].step).toBe(0);
});

it("honours pre-aborted connection and command requests and idempotent explicit close", async () => {
  const cancelled = new AbortController(); cancelled.abort();
  await expect(GeometryStream.connect(cancelled.signal, () => {})).rejects.toMatchObject({ name: "AbortError" });
  let disconnected = 0;
  const a = await connect(() => { disconnected += 1; });
  await expect(a.audio(cancelled.signal)).rejects.toMatchObject({ name: "AbortError" });
  a.close(); a.close();
  expect(disconnected).toBe(1);
  await expect(a.audio(signal())).rejects.toThrow("disconnected");
});

it("cancels actual connection establishment and rejects an in-flight native command once", async () => {
  const controller = new AbortController();
  const establishing = GeometryStream.connect(controller.signal, () => {});
  controller.abort();
  await expect(establishing).rejects.toMatchObject({ name: "AbortError" });
  let disconnected = 0;
  const a = await connect(() => { disconnected += 1; });
  await a.initialise(controls(), signal());
  const request = new AbortController(), run = a.step(2, request.signal);
  request.abort();
  await expect(run).rejects.toMatchObject({ name: "AbortError" });
  expect(disconnected).toBe(1);
});

it.each(["json", "frame", "initial-count", "refusal"] as const)("closes a connection on a damaged actual init frame: %s", async (fault) => {
  let disconnected = 0;
  const a = await connect(() => { disconnected += 1; });
  await commands.faultSsgfStream(fault);
  await expect(a.initialise(controls(), signal())).rejects.toThrow("Invalid SSGF stream response");
  expect(disconnected).toBe(1);
});

it.each(["extra-log", "incomplete", "completion", "mid-batch-refusal"] as const)("refuses the entire damaged native batch: %s", async (fault) => {
  const a = await connect(); await a.initialise(controls(), signal());
  await commands.faultSsgfStream(fault);
  await expect(a.step(1, signal())).rejects.toThrow("Invalid SSGF stream response");
});

it("rejects corrupted actual audio and unsolicited duplicate receipts", async () => {
  const a = await connect(); await a.initialise(controls(), signal());
  await commands.faultSsgfStream("audio");
  await expect(a.audio(signal())).rejects.toThrow("Invalid SSGF stream response");
  await commands.faultSsgfStream("none");
  let disconnected = 0;
  const b = await connect(() => { disconnected += 1; }); await b.initialise(controls(), signal());
  await commands.faultSsgfStream("unsolicited");
  await b.audio(signal());
  await expect.poll(() => disconnected).toBe(1);
});

it("times out an actually completed backend command whose receipt was withheld", async () => {
  const a = await connect(); await a.initialise(controls(), signal());
  await commands.faultSsgfStream("timeout");
  const started = performance.now();
  await expect(a.audio(signal())).rejects.toThrow("command timed out");
  expect(performance.now() - started).toBeGreaterThanOrEqual(COMMAND_TIMEOUT_MS - 100);
  expect(await commands.observedSsgfFrames()).toBeGreaterThan(0);
}, 25_000);


it("rejects a command when its actual upstream connection disconnects", async () => {
  let disconnected = 0;
  const a = await connect(() => { disconnected += 1; });
  await a.initialise(controls(), signal());
  await commands.faultSsgfStream("disconnect");
  await expect(a.audio(signal())).rejects.toThrow("disconnected");
  expect(disconnected).toBe(1);
});
