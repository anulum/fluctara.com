// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for protocol render parameters, requests and details
import { afterEach, describe, expect, it, vi } from "vitest";

const apiMock = vi.hoisted(() => ({ authenticatedJson: vi.fn() }));
vi.mock("./api", () => apiMock);

import {
  MAX_PROTOCOL_RENDER_SECONDS,
  PROTOCOL_AUDIO_KINDS,
  PROTOCOL_AUDIO_SPECS,
  defaultProtocolValues,
  fetchProtocolInfo,
  fieldApplies,
  needsHeadphones,
  protocolFileName,
  protocolRenderRequest,
} from "./protocol-audio";

afterEach(() => apiMock.authenticatedJson.mockReset());

describe("protocol render specifications", () => {
  it("covers gamma, HRV and tinnitus with the server's generator paths", () => {
    expect(PROTOCOL_AUDIO_KINDS).toEqual(["gamma", "hrv", "tinnitus"]);
    for (const kind of PROTOCOL_AUDIO_KINDS) {
      expect(PROTOCOL_AUDIO_SPECS[kind].path).toBe(`/api/v1/protocols/${kind}/generate`);
    }
    expect(MAX_PROTOCOL_RENDER_SECONDS).toBe(3600);
  });

  it("starts each form on the server's defaults", () => {
    expect(defaultProtocolValues("gamma")).toEqual({ carrier_frequency: 250, modulation_depth: 0.8, include_binaural: true });
    expect(defaultProtocolValues("hrv")).toEqual({ breathing_rate: 6 });
    expect(defaultProtocolValues("tinnitus")).toEqual({ protocol: "notched_music", tinnitus_frequency: 4000, notch_width: 500 });
  });

  it("asks for headphones only with the gamma binaural layer", () => {
    expect(needsHeadphones("gamma", defaultProtocolValues("gamma"))).toBe(true);
    expect(needsHeadphones("gamma", { include_binaural: false })).toBe(false);
    expect(needsHeadphones("tinnitus", defaultProtocolValues("tinnitus"))).toBe(false);
  });

  it("applies the notch width only to notched noise", () => {
    expect(fieldApplies("tinnitus", "notch_width", { protocol: "notched_music" })).toBe(true);
    expect(fieldApplies("tinnitus", "notch_width", { protocol: "masking" })).toBe(false);
    expect(fieldApplies("tinnitus", "tinnitus_frequency", { protocol: "masking" })).toBe(true);
    expect(fieldApplies("gamma", "notch_width", {})).toBe(true);
  });
});

describe("protocolRenderRequest", () => {
  it("builds the request body from the form", () => {
    expect(protocolRenderRequest("gamma", defaultProtocolValues("gamma"), 600)).toEqual({
      duration_s: 600,
      carrier_frequency: 250,
      modulation_depth: 0.8,
      include_binaural: true,
    });
    expect(protocolRenderRequest("tinnitus", { protocol: "masking", tinnitus_frequency: 250, notch_width: 2000 }, 60)).toMatchObject({
      protocol: "masking",
      notch_width: 2000,
    });
  });

  it("refuses durations, numbers, choices and switches the server would refuse", () => {
    for (const duration of [0, 3601, Number.NaN]) {
      expect(() => protocolRenderRequest("hrv", { breathing_rate: 6 }, duration)).toThrow("Duration must be above 0 and at most 60 minutes");
    }
    expect(() => protocolRenderRequest("hrv", { breathing_rate: 13 }, 60)).toThrow("Breathing rate must be between 3 and 12 breaths/min");
    expect(() => protocolRenderRequest("hrv", { breathing_rate: Number.NaN }, 60)).toThrow(RangeError);
    expect(() => protocolRenderRequest("gamma", { ...defaultProtocolValues("gamma"), modulation_depth: 1.5 }, 60)).toThrow(
      "Modulation depth must be between 0 and 1",
    );
    expect(() => protocolRenderRequest("gamma", { ...defaultProtocolValues("gamma"), include_binaural: "yes" }, 60)).toThrow(
      "Binaural layer must be on or off",
    );
    expect(() => protocolRenderRequest("tinnitus", { ...defaultProtocolValues("tinnitus"), protocol: "silence" }, 60)).toThrow(
      "Sound is not one of the offered choices",
    );
  });

  it("refuses a notch that would reach 0 Hz, as the server does", () => {
    expect(() => protocolRenderRequest("tinnitus", { protocol: "notched_music", tinnitus_frequency: 250, notch_width: 500 }, 60)).toThrow(
      "The notch must stay above 0 Hz",
    );
    expect(protocolRenderRequest("tinnitus", { protocol: "notched_music", tinnitus_frequency: 250, notch_width: 490 }, 60)).toMatchObject({
      notch_width: 490,
    });
  });
});

describe("protocol results and details", () => {
  it("names files after the protocol, the tinnitus sound and the duration", () => {
    expect(protocolFileName("gamma", defaultProtocolValues("gamma"), 600)).toBe("protocol_gamma_600s.wav");
    expect(protocolFileName("tinnitus", { protocol: "masking" }, 60)).toBe("protocol_tinnitus_masking_60s.wav");
  });

  it("reads the server description and ignores fields of unexpected types", async () => {
    apiMock.authenticatedJson.mockResolvedValueOnce({
      name: "40Hz Gamma Stimulation",
      duration_minutes: 60,
      references: ["Iaccarino et al., Nature 2016", 7],
      contraindications: ["Photosensitive epilepsy"],
    });
    await expect(fetchProtocolInfo("gamma")).resolves.toEqual({
      name: "40Hz Gamma Stimulation",
      durationMinutes: 60,
      references: ["Iaccarino et al., Nature 2016"],
      contraindications: ["Photosensitive epilepsy"],
    });
    expect(apiMock.authenticatedJson).toHaveBeenCalledWith("/api/v1/protocols/info/gamma");
    apiMock.authenticatedJson.mockResolvedValueOnce({ name: 3, duration_minutes: "20", references: "none" });
    await expect(fetchProtocolInfo("hrv")).resolves.toEqual({ name: undefined, durationMinutes: undefined, references: [], contraindications: [] });
    apiMock.authenticatedJson.mockResolvedValueOnce(null);
    await expect(fetchProtocolInfo("tinnitus")).resolves.toEqual({ name: undefined, durationMinutes: undefined, references: [], contraindications: [] });
  });
});
