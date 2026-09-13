// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for scene-to-loop-chunk rendering
import { beforeEach, describe, expect, it, vi } from "vitest";

const generators = vi.hoisted(() => ({ generateAudio: vi.fn() }));
vi.mock("./generators", () => ({ generateAudio: generators.generateAudio }));

import type { SceneBody } from "./session-plans";
import {
  NOISE_LOOP_S,
  SOLFEGGIO_BEAT_HZ,
  loopFrequencies,
  loopableDurationS,
  renderScene,
  sceneRenderRequest,
} from "./scene-render";

const binaural: SceneBody = { type: "binaural", carrierHz: 200, beatHz: 10, amplitude: 0.6 };
const isochronic: SceneBody = { type: "isochronic", carrierHz: 300, pulseHz: 0.1, amplitude: 0.5, dutyCycle: 0.5 };
const solfeggio: SceneBody = { type: "solfeggio", frequencyHz: 528, amplitude: 0.4 };
const noise: SceneBody = { type: "noise", color: "pink", amplitude: 0.3 };

describe("loopFrequencies", () => {
  it("lists both binaural ear frequencies", () => {
    expect(loopFrequencies(binaural)).toEqual([200, 210]);
  });
  it("lists carrier + pulse for isochronic", () => {
    expect(loopFrequencies(isochronic)).toEqual([300, 0.1]);
  });
  it("voices solfeggio as a carrier + slow beat pair", () => {
    expect(loopFrequencies(solfeggio)).toEqual([528, 528 + SOLFEGGIO_BEAT_HZ]);
  });
  it("has no period for noise", () => {
    expect(loopFrequencies(noise)).toEqual([]);
  });
});

describe("loopableDurationS", () => {
  it("loops integer-Hz binaural in a single second", () => {
    expect(loopableDurationS(binaural)).toBe(1);
  });
  it("extends to 10 s so a 0.1 Hz pulse completes a whole cycle", () => {
    expect(loopableDurationS(isochronic)).toBe(10);
  });
  it("extends to 10 s for the solfeggio 0.1 Hz shimmer", () => {
    expect(loopableDurationS(solfeggio)).toBe(10);
  });
  it("uses the fixed noise window when there is no period", () => {
    expect(loopableDurationS(noise)).toBe(NOISE_LOOP_S);
  });
  it("every aligning length yields whole cycles for all components", () => {
    for (const body of [binaural, isochronic, solfeggio]) {
      const d = loopableDurationS(body);
      for (const f of loopFrequencies(body)) {
        expect(Math.abs(f * d - Math.round(f * d))).toBeLessThan(1e-6);
      }
    }
  });
});

describe("sceneRenderRequest", () => {
  it("maps binaural to the binaural endpoint with a zero phase offset", () => {
    const { endpoint, body } = sceneRenderRequest(binaural);
    expect(endpoint).toBe("binaural");
    expect(body).toMatchObject({ carrier_hz: 200, beat_hz: 10, amplitude: 0.6, phase_offset: 0, duration_s: 1 });
  });
  it("maps isochronic with duty cycle + edge ramp", () => {
    const { endpoint, body } = sceneRenderRequest(isochronic);
    expect(endpoint).toBe("isochronic");
    expect(body).toMatchObject({ carrier_hz: 300, pulse_hz: 0.1, duty_cycle: 0.5, edge_samples: 220, duration_s: 10 });
  });
  it("voices solfeggio through the binaural endpoint at the solfeggio pitch", () => {
    const { endpoint, body } = sceneRenderRequest(solfeggio);
    expect(endpoint).toBe("binaural");
    expect(body).toMatchObject({ carrier_hz: 528, beat_hz: SOLFEGGIO_BEAT_HZ, amplitude: 0.4 });
  });
  it("maps noise with a fixed seed", () => {
    const { endpoint, body } = sceneRenderRequest(noise);
    expect(endpoint).toBe("noise");
    expect(body).toMatchObject({ color: "pink", amplitude: 0.3, seed: 42, duration_s: NOISE_LOOP_S });
  });
  it("threads the requested render quality into the body", () => {
    const { body } = sceneRenderRequest(binaural, { sample_rate: 48000, bit_depth: 24 });
    expect(body).toMatchObject({ sample_rate: 48000, bit_depth: 24 });
  });
});

describe("renderScene", () => {
  beforeEach(() => generators.generateAudio.mockReset());

  it("renders a scene through the mapped endpoint and returns the blob", async () => {
    const blob = new Blob(["wav"]);
    generators.generateAudio.mockResolvedValue(blob);
    const result = await renderScene(binaural, undefined, "scene-request");
    expect(result).toBe(blob);
    expect(generators.generateAudio).toHaveBeenCalledWith(
      "binaural",
      expect.objectContaining({ carrier_hz: 200, beat_hz: 10 }),
      undefined,
      "scene-request",
    );
  });
});
