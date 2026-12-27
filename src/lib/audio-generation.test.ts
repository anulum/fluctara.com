// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — AudioGeneration client failure behaviour
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AudioGeneration } from "./audio-generation";
import { clearAudioIntents } from "./audio-intents";
import { HANGING_STEP_MS } from "../../config/test/limits";

// Native fixture provenance is in tests/fixtures/STUDIO.md; real HTTP coverage
// belongs to tests/e2e/audio-generation.real.spec.ts, not these transport doubles.
const wav = new Uint8Array(readFileSync("tests/fixtures/studio-binaural.wav"));
const body = { duration_s: 0.1, sample_rate: 44100 };

beforeEach(() => {
  vi.stubGlobal("crypto", webcrypto);
  sessionStorage.clear();
  clearAudioIntents();
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("refuses dispatch when persistent retry custody cannot be written", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const denied = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("Storage unavailable", "QuotaExceededError");
  });
  const generation = new AudioGeneration("owner");
  await expect(generation.generate("binaural", body)).rejects.toMatchObject({ name: "QuotaExceededError" });
  expect(fetch).not.toHaveBeenCalled();
  denied.mockRestore();
  fetch.mockResolvedValue(new Response(wav, { headers: { "Content-Type": "audio/wav" } }));
  await expect(generation.generate("binaural", body)).resolves.toBeDefined();
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("retains the exact request after storage acknowledgement fails following received audio", async () => {
  const fetch = vi.fn().mockImplementation(async () => new Response(wav, {
    headers: { "Content-Type": "audio/wav" },
  }));
  vi.stubGlobal("fetch", fetch);
  const denied = vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
    throw new DOMException("Storage unavailable", "SecurityError");
  });
  const generation = new AudioGeneration("owner");
  await expect(generation.generate("binaural", body)).rejects.toMatchObject({ name: "SecurityError" });
  expect(sessionStorage.getItem("fluctara_audio_intents_v1")).not.toBeNull();
  denied.mockRestore();
  const recovered = await generation.generate("binaural", body);
  expect(new Uint8Array(await recovered.arrayBuffer())).toEqual(wav);
  const first = fetch.mock.calls[0][1] as RequestInit;
  const second = fetch.mock.calls[1][1] as RequestInit;
  expect(new Headers(second.headers).get("Idempotency-Key")).toBe(new Headers(first.headers).get("Idempotency-Key"));
  expect(sessionStorage.getItem("fluctara_audio_intents_v1")).toBeNull();
});

it("sends an absolute generator path unchanged under the same retained identity", async () => {
  const fetch = vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch"))
    .mockImplementation(async () => new Response(wav, { headers: { "Content-Type": "audio/wav" } }));
  vi.stubGlobal("fetch", fetch);
  const generation = new AudioGeneration("owner");
  const vagus = { duration_s: 60, mode: "low_frequency", carrier_hz: 432, delivery: "binaural", intensity: 0.5 };
  await expect(generation.generate("/api/v1/protocols/vagus/generate", vagus)).rejects.toThrow("Failed to fetch");
  const recovered = await generation.generate("/api/v1/protocols/vagus/generate", vagus);
  expect(new Uint8Array(await recovered.arrayBuffer())).toEqual(wav);
  expect(String(fetch.mock.calls[1][0])).toMatch(/\/api\/v1\/protocols\/vagus\/generate$/);
  expect(new Headers((fetch.mock.calls[1][1] as RequestInit).headers).get("Idempotency-Key"))
    .toBe(new Headers((fetch.mock.calls[0][1] as RequestInit).headers).get("Idempotency-Key"));
});

it("refuses non-finite parameters before identity, storage or transport", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  await expect(new AudioGeneration("owner").generate("binaural", { ...body, beat_hz: Number.NaN })).rejects.toThrow("Audio parameters must be finite.");
  expect(fetch).not.toHaveBeenCalled();
  expect(sessionStorage.length).toBe(0);
});

/** Idempotency key sent by one recorded transport call. */
function intentOf(call: unknown[]): string | null {
  return new Headers((call[1] as RequestInit).headers).get("Idempotency-Key");
}

it("keeps an unacknowledged identity in memory without an account until a privacy clear", async () => {
  const fetch = vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch"))
    .mockRejectedValueOnce(new TypeError("Failed to fetch"))
    .mockResolvedValue(new Response(wav, { headers: { "Content-Type": "audio/wav" } }));
  vi.stubGlobal("fetch", fetch);
  const generation = new AudioGeneration();
  await expect(generation.generate("binaural", body)).rejects.toThrow("Failed to fetch");
  await expect(generation.generate("binaural", body)).rejects.toThrow("Failed to fetch");
  expect(intentOf(fetch.mock.calls[1])).toBe(intentOf(fetch.mock.calls[0]));
  expect(sessionStorage.length).toBe(0);
  clearAudioIntents();
  await generation.generate("binaural", body);
  expect(intentOf(fetch.mock.calls[2])).not.toBe(intentOf(fetch.mock.calls[0]));
});

it("forgets an identity without an account once the server confirms release", async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ detail: "Released resource intent requires a new deliberate operation" }, {
      status: 409, headers: { "X-Fluctara-Operation-State": "released" },
    }))
    .mockResolvedValue(new Response(wav, { headers: { "Content-Type": "audio/wav" } }));
  vi.stubGlobal("fetch", fetch);
  const generation = new AudioGeneration();
  await expect(generation.generate("binaural", body)).rejects.toMatchObject({ released: true, status: 409 });
  await generation.generate("binaural", body);
  expect(intentOf(fetch.mock.calls[1])).not.toBe(intentOf(fetch.mock.calls[0]));
});

it("bounds unresolved identities and refuses a further distinct render without transport", async () => {
  const fetch = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
  vi.stubGlobal("fetch", fetch);
  const generation = new AudioGeneration();
  for (let index = 0; index < 32; index += 1) {
    await expect(generation.generate("binaural", { ...body, carrier_hz: 200 + index })).rejects.toThrow("Failed to fetch");
  }
  await expect(generation.generate("binaural", { ...body, carrier_hz: 999 })).rejects.toThrow("Resolve pending renders before starting more.");
  expect(fetch).toHaveBeenCalledTimes(32);
  await expect(generation.generate("binaural", { ...body, carrier_hz: 200 })).rejects.toThrow("Failed to fetch");
  expect(fetch).toHaveBeenCalledTimes(33);
});

it("lets a stopped request be resumed at once without the stale attempt clearing the new one", async () => {
  const controller = new AbortController();
  let deliver!: (response: Response) => void;
  const fetch = vi.fn()
    .mockImplementationOnce((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
      init.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
    }))
    .mockImplementationOnce(() => new Promise<Response>((resolve) => { deliver = resolve; }));
  vi.stubGlobal("fetch", fetch);
  const generation = new AudioGeneration();
  const stopped = generation.generate("binaural", body, controller.signal);
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1), { timeout: HANGING_STEP_MS });
  controller.abort();
  const resumed = generation.generate("binaural", body);
  await expect(stopped).rejects.toMatchObject({ name: "AbortError" });
  await expect(generation.generate("binaural", body)).rejects.toThrow("This render is already in progress.");
  deliver(new Response(wav, { headers: { "Content-Type": "audio/wav" } }));
  await expect(resumed).resolves.toBeDefined();
  expect(intentOf(fetch.mock.calls[1])).toBe(intentOf(fetch.mock.calls[0]));
});

it("rejects an already stopped caller before transport or storage admission", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const controller = new AbortController();
  controller.abort();
  await expect(new AudioGeneration("owner").generate("binaural", body, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
  expect(fetch).not.toHaveBeenCalled();
  expect(sessionStorage.length).toBe(0);
});

it.each(["stop", "clear"])("refuses dispatch after %s during actual fingerprint computation", async (action) => {
  const nativeDigest = crypto.subtle.digest.bind(crypto.subtle);
  let resume!: () => void;
  const gate = new Promise<void>((resolve) => { resume = resolve; });
  vi.spyOn(crypto.subtle, "digest").mockImplementation(async (algorithm, data) => {
    const digest = await nativeDigest(algorithm, data);
    await gate;
    return digest;
  });
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const generation = new AudioGeneration("owner");
  const pending = generation.generate("binaural", body);
  const rejected = action === "stop"
    ? expect(pending).rejects.toMatchObject({ name: "AbortError" })
    : expect(pending).rejects.toThrow("Browser data was cleared");
  if (action === "stop") generation.cancel();
  else clearAudioIntents();
  resume();
  await rejected;
  expect(fetch).not.toHaveBeenCalled();
  expect(sessionStorage.getItem("fluctara_audio_intents_v1")).toBeNull();
});

it("sends the original settings when the caller mutates its draft during hashing", async () => {
  const nativeDigest = crypto.subtle.digest.bind(crypto.subtle);
  let resume!: () => void;
  const gate = new Promise<void>((resolve) => { resume = resolve; });
  vi.spyOn(crypto.subtle, "digest").mockImplementation(async (algorithm, data) => {
    const digest = await nativeDigest(algorithm, data);
    await gate;
    return digest;
  });
  const fetch = vi.fn().mockImplementation(async () => new Response(wav));
  vi.stubGlobal("fetch", fetch);
  const carrier = { type: "binaural", carrier_hz: 400, beat_hz: 10, amplitude: 0.5 };
  const draft = { ...body, carriers: [{ ...carrier }] };
  const generation = new AudioGeneration("owner");
  const pending = generation.generate("mix", draft);
  draft.duration_s = 5;
  draft.carriers[0].amplitude = 1;
  await expect(generation.generate("mix", { ...body, carriers: [{ ...carrier }] })).rejects.toThrow("already in progress");
  resume();
  await pending;
  const request = fetch.mock.calls[0][1] as RequestInit;
  expect(JSON.parse(request.body as string)).toEqual({ ...body, carriers: [{ ...carrier }] });
  expect(fetch).toHaveBeenCalledTimes(1);
});
