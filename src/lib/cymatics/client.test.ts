// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real cymatics HTTP, account and replay tests
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { actualJson, startRuntime, stopRuntime, selectAccount, runtimeFetch } from "../../../tests/neuron-model-runtime";
import { cymaticsApi, imageExport, importImage, spectrumPeak } from "./client";
import { defaultControls, defaultStudy, KINDS, WORKSPACE_VERSION } from "./contracts";
import { PRESETS } from "./catalogue";
import { authenticatedJson } from "../api";
import { SESSION_EPOCH_KEY } from "../session-transition";

const signal = () => new AbortController().signal;
beforeAll(() => startRuntime(), 120_000); afterAll(stopRuntime, 120_000);
afterEach(() => { vi.restoreAllMocks(); globalThis.fetch = runtimeFetch; selectAccount(0); localStorage.removeItem(SESSION_EPOCH_KEY); });

describe("actual cymatics client", () => {
  it("renders all six actual studies, preserves rectangular output, and replays the exported result", async () => {
    const catalogue = await cymaticsApi.catalogue(signal());
    expect(catalogue.presets.map((preset) => [preset.id, preset.frequency_hz])).toEqual(Object.entries(PRESETS));
    expect(catalogue.media.map((medium) => medium.availability)).toEqual(["mathematical_study", "mathematical_study", "gallery_only", "unavailable", "unavailable"]);
    for (const kind of KINDS) {
      const controls = { ...defaultControls(), study: defaultStudy(kind), width: 97, height: 49 };
      const result = await cymaticsApi.render(controls, signal());
      expect(result.controls).toEqual(controls);
      expect(new DataView(result.bytes.buffer).getUint32(16)).toBe(97);
      expect(new DataView(result.bytes.buffer).getUint32(20)).toBe(49);
      const text = imageExport(result);
      expect(importImage(text)).toEqual(controls);
      expect(await cymaticsApi.render(importImage(text), signal())).toEqual(result);
      expect(JSON.parse(text).qualified_visual_output).toBe(false);
    }
  });

  it("saves, reloads and deletes actual sealed SQL settings with distinct token-attributed accounts", async () => {
    await cymaticsApi.remove(signal());
    expect(await cymaticsApi.load(signal())).toBeNull();
    const controls = { ...defaultControls(), width: 16, height: 8, study: defaultStudy("faraday") };
    const saved = await cymaticsApi.save(controls, signal());
    expect(saved.schema_version).toBe(WORKSPACE_VERSION);
    expect(await cymaticsApi.load(signal())).toEqual(saved);
    selectAccount(1);
    expect(await cymaticsApi.load(signal())).toBeNull();
    expect(await cymaticsApi.remove(signal())).toBe(false);
    selectAccount(0);
    expect(await cymaticsApi.load(signal())).toEqual(saved);
    expect(importImage(JSON.stringify(saved))).toEqual(controls);
    expect(await cymaticsApi.remove(signal())).toBe(true);
    expect(await cymaticsApi.remove(signal())).toBe(false);
    selectAccount(null);
    await expect(cymaticsApi.render(controls, signal())).rejects.toThrow();
  });

  it("uses the existing real spectrum operation for actual supplied signal and silence", async () => {
    const frame = { kind: "spectrum", signal: Array.from({ length: 1024 }, (_, index) => Math.sin(2 * Math.PI * 64 * index / 1024)), frequencies: null, sample_rate: 1024 } as const;
    expect(await cymaticsApi.peak(frame, signal())).toBe(64);
    expect(await cymaticsApi.peak({ ...frame, signal: Array(1024).fill(0) }, signal())).toBeNull();
    await expect(cymaticsApi.peak({ ...frame, signal: null, frequencies: [64] }, signal())).rejects.toThrow("supplied PCM");
  });

  it("refuses an aborted or stale-account result rather than accepting private data after a transition", async () => {
    const controller = new AbortController(); controller.abort();
    await expect(cymaticsApi.load(controller.signal)).rejects.toThrow();
    globalThis.fetch = async (input, init) => {
      const response = await runtimeFetch(input, init);
      localStorage.setItem(SESSION_EPOCH_KEY, "new-account");
      return response;
    };
    await expect(cymaticsApi.load(signal())).rejects.toThrow("Session changed");
  });

  it("rejects contradictory save and deletion replies derived from actual API state", async () => {
    const image = defaultControls(); await cymaticsApi.save(image, signal());
    const actual = await authenticatedJson<unknown>("/api/v1/cymatics/workspace", { signal: signal() });
    const bad = structuredClone(actual) as { preferences: { image: { width: number } } };
    bad.preferences.image.width = 8;
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response(JSON.stringify(bad), { status: 200 }));
    await expect(cymaticsApi.save(image, signal())).rejects.toThrow("do not match");
    vi.restoreAllMocks(); globalThis.fetch = runtimeFetch;
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response('{"deleted":"true"}', { status: 200 }));
    await expect(cymaticsApi.remove(signal())).rejects.toThrow("deletion");
  });

  it("refuses version, origin and qualification drift in actual saved responses", async () => {
    await cymaticsApi.save(defaultControls(), signal());
    const actual = await actualJson("/api/v1/cymatics/workspace") as Record<string, unknown>;
    for (const drift of [
      { schema_version: "obsolete" }, { model_version: "obsolete" }, { basis: "physical_measurement" }, { qualified_visual_output: true },
    ]) {
      globalThis.fetch = async () => new Response(JSON.stringify({ ...actual, ...drift }), { status: 200 });
      await expect(cymaticsApi.load(signal())).rejects.toThrow("Unsupported saved");
    }
    globalThis.fetch = async () => new Response(JSON.stringify({ ...actual, preferences: null }), { status: 200 });
    await expect(cymaticsApi.save(defaultControls(), signal())).rejects.toThrow("do not match");
  });

  it("refuses contradictory source, sample clock, bins, magnitudes and peaks from actual spectral replies", async () => {
    const frame = { kind: "spectrum", signal: Array.from({ length: 256 }, (_, i) => Math.sin(2 * Math.PI * 32 * i / 256)), frequencies: null, sample_rate: 256 } as const;
    const actual = await actualJson("/api/v1/cymatics/spectrum", JSON.stringify({ signal: frame.signal, frequencies: null, sample_rate: frame.sample_rate })) as Record<string, unknown>;
    expect(spectrumPeak(actual, frame)).toBe(32);
    for (const drift of [
      { type: "oscilloscope" }, { source: "generated_tones" }, { sample_rate: 512 }, { model_version: "obsolete" },
      { implementation: "rust" }, { frequency_bins: (actual.frequency_bins as number[]).slice(1) },
      { magnitude_db: (actual.magnitude_db as number[]).slice(1) },
      { frequency_bins: (actual.frequency_bins as number[]).map((value, i) => i === 1 ? value + 0.1 : value) },
      { peak_frequency: 32.5 }, { peak_magnitude_db: -1 },
    ]) expect(() => spectrumPeak({ ...actual, ...drift }, frame)).toThrow();
    expect(() => spectrumPeak(actual, { ...frame, signal: null, frequencies: [32] })).toThrow("source");
    const silentFrame = { ...frame, signal: Array<number>(256).fill(0) };
    const silence = await actualJson("/api/v1/cymatics/spectrum", JSON.stringify({ signal: silentFrame.signal, frequencies: null, sample_rate: silentFrame.sample_rate })) as Record<string, unknown>;
    expect(spectrumPeak(silence, silentFrame)).toBeNull();
    expect(() => spectrumPeak({ ...silence, peak_magnitude_db: 0 }, silentFrame)).toThrow("silence");
    const magnitude = [...silence.magnitude_db as number[]]; magnitude[0] = 0;
    expect(() => spectrumPeak({ ...silence, magnitude_db: magnitude }, silentFrame)).toThrow("silence");
  });

  it("refuses replay files with changed provenance or extra consent and preserves the actual output", async () => {
    const output = await cymaticsApi.render({ ...defaultControls(), width: 16, height: 8 }, signal());
    const exported = imageExport(output);
    const actual = JSON.parse(exported) as Record<string, unknown>;
    for (const drift of [
      { schema_version: "obsolete" }, { model_version: "obsolete" }, { implementation: "unknown" },
      { basis: "physical_measurement" }, { qualified_visual_output: true }, { consent: true },
    ]) expect(() => importImage(JSON.stringify({ ...actual, ...drift }))).toThrow();
    expect(() => importImage(exported.padEnd(8 * 1024 * 1024 + 1, " "))).toThrow("too large");
    expect(() => importImage("[" )).toThrow();
    expect(importImage(exported)).toEqual(output.controls);
  });
});
