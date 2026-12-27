// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the audio generator catalogue + client
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GENERATORS, defaultParams, generateAudio, generateQueuedAudio } from "./generators";

function mockFetch(status: number) {
  const fn = vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(),
    blob: async () => new Blob(["wav"]),
  });
  global.fetch = fn as unknown as typeof fetch;
  return fn;
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("GENERATORS catalogue", () => {
  it("exposes the working generators, each with an endpoint and parameters", () => {
    const ids = GENERATORS.map((g) => g.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        "binaural",
        "isochronic",
        "noise",
        "chaos",
        "binaural-chaos",
        "isochronic-chaos",
      ]),
    );
    for (const g of GENERATORS) {
      expect(g.endpoint).toMatch(/^[a-z/]+$/);
      expect(g.params.length).toBeGreaterThan(0);
      expect(["wav", "zip"]).toContain(g.output);
    }
  });

  it("does not expose the broken generative endpoint", () => {
    expect(GENERATORS.some((g) => g.endpoint.includes("generative"))).toBe(false);
  });
});

describe("defaultParams", () => {
  it("maps every parameter to its declared default", () => {
    const binaural = GENERATORS.find((g) => g.id === "binaural");
    expect(binaural).toBeDefined();
    const d = defaultParams(binaural!);
    expect(d).toMatchObject({ carrier_hz: 400, beat_hz: 10, amplitude: 0.8, phase_offset: 0 });
  });

  it("includes select defaults as strings", () => {
    const noise = GENERATORS.find((g) => g.id === "noise");
    expect(defaultParams(noise!).color).toBe("pink");
  });
});

describe("generateAudio", () => {
  it("posts to the audio endpoint with credentials + CSRF header, returns a blob", async () => {
    document.cookie = "fl_csrf=csrf123";
    const fn = mockFetch(200);
    const blob = await generateAudio("binaural", { carrier_hz: 400, duration_s: 5 });
    expect(blob).toBeInstanceOf(Blob);
    expect(fn).toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/audio/binaural"),
      expect.objectContaining({ method: "POST", credentials: "include" }),
    );
    const init = fn.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>)["X-CSRF-Token"]).toBe("csrf123");
    expect(JSON.parse(init.body as string)).toMatchObject({ carrier_hz: 400, duration_s: 5 });
  });

  it("uses the stored CSRF token when the API cookie is not readable on the app domain", async () => {
    document.cookie = "fl_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT";
    localStorage.setItem("fluctara_csrf", "stored-audio-csrf");
    const fn = mockFetch(200);

    await generateAudio("isochronic", { pulse_hz: 40, duration_s: 5 });

    const init = fn.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>)["X-CSRF-Token"]).toBe("stored-audio-csrf");
  });

  it("sends cookies even without a CSRF token present", async () => {
    document.cookie = "fl_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT";
    const fn = mockFetch(200);
    await generateAudio("noise", {});
    const init = fn.mock.calls[0][1] as RequestInit;
    expect(init.credentials).toBe("include");
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it("throws when generation fails", async () => {
    mockFetch(500);
    await expect(generateAudio("chaos", {})).rejects.toThrow("The audio could not be generated. The server cannot answer at the moment.");
  });
  it("posts a queued generator outside the audio prefix to its own path", async () => {
    const fn = mockFetch(200);
    await generateQueuedAudio("/api/v1/protocols/vagus/generate", { carrier_hz: 432 }, undefined, "vagal-intent");
    expect(fn.mock.calls[0][0]).toMatch(/\/api\/v1\/protocols\/vagus\/generate$/);
    const init = fn.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>)["Idempotency-Key"]).toBe("vagal-intent");
  });
  it("keeps the carrier a direct render names in its headers", async () => {
    const fn = mockFetch(200);
    fn.mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: new Headers({ "X-Fluctara-Carrier-Hz": "432", "X-Fluctara-Carrier-Level-dBFS": "-6.02" }),
      blob: async () => new Blob(["wav"], { type: "audio/wav" }),
    });
    const audio = await generateQueuedAudio("/api/v1/protocols/vagus/generate", { carrier_hz: 432 }, undefined, "vagal-level");
    expect(audio).toMatchObject({ size: 3, type: "audio/wav", carrier: { carrierHz: 432, levelDbfs: -6.02 } });
  });
});
