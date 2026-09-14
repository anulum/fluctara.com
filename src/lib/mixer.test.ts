// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the multi-carrier mixer model
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  carrierPayload,
  downloadBlob,
  mixBody,
  newCarrier,
  type MixSettings,
} from "./mixer";

const SETTINGS: MixSettings = {
  master_amplitude: 0.85,
  ramp_seconds: 2,
  duration_s: 30,
  sample_rate: 48000,
  bit_depth: 24,
};

describe("newCarrier", () => {
  it("uses binaural engine defaults", () => {
    const c = newCarrier("binaural");
    expect(c.type).toBe("binaural");
    expect(c.carrier_hz).toBe(400);
    expect(c.beat_hz).toBe(10);
    expect(c.amplitude).toBe(0.8);
  });

  it("uses isochronic engine defaults", () => {
    const c = newCarrier("isochronic");
    expect(c.type).toBe("isochronic");
    expect(c.carrier_hz).toBe(340);
    expect(c.beat_hz).toBe(40);
    expect(c.amplitude).toBe(0.6);
  });

  it("defaults to binaural and yields unique ids", () => {
    const a = newCarrier();
    const b = newCarrier();
    expect(a.type).toBe("binaural");
    expect(a.id).not.toBe(b.id);
  });
});

describe("carrierPayload", () => {
  it("emits only the shared fields for binaural carriers", () => {
    const payload = carrierPayload(newCarrier("binaural"));
    expect(payload).toEqual({ type: "binaural", carrier_hz: 400, beat_hz: 10, amplitude: 0.8 });
    expect(payload).not.toHaveProperty("phase_offset");
    expect(payload).not.toHaveProperty("duty_cycle");
    expect(payload).not.toHaveProperty("edge_samples");
    expect(payload).not.toHaveProperty("id");
  });

  it("emits duty_cycle and edge_samples for isochronic carriers", () => {
    const payload = carrierPayload(newCarrier("isochronic"));
    expect(payload).toMatchObject({ type: "isochronic", duty_cycle: 0.5, edge_samples: 220 });
    expect(payload).not.toHaveProperty("phase_offset");
  });
});

describe("mixBody", () => {
  it("builds the MixRequest body with mapped carriers and settings", () => {
    const body = mixBody([newCarrier("binaural"), newCarrier("isochronic")], SETTINGS);
    expect(body).toMatchObject({
      master_amplitude: 0.85,
      ramp_seconds: 2,
      duration_s: 30,
      sample_rate: 48000,
      bit_depth: 24,
    });
    const carriers = body.carriers as Record<string, unknown>[];
    expect(carriers).toHaveLength(2);
    expect(carriers[0].type).toBe("binaural");
    expect(carriers[1].type).toBe("isochronic");
  });
});

describe("downloadBlob", () => {
  afterEach(() => vi.restoreAllMocks());

  it("anchors the blob, clicks it, and revokes the object URL", () => {
    const createUrl = vi.fn(() => "blob:mix");
    const revokeUrl = vi.fn();
    global.URL.createObjectURL = createUrl;
    global.URL.revokeObjectURL = revokeUrl;
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);

    downloadBlob(new Blob(["zip"]), "multichannel.zip");

    expect(createUrl).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
    expect(revokeUrl).toHaveBeenCalledWith("blob:mix");
    expect(document.querySelector("a[download]")).toBeNull();
  });
});
