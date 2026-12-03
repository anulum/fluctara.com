// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the closed-loop demonstration signal generator
import { describe, expect, it } from "vitest";
import { simulateRrInterval } from "./closedloop";
import { closedLoopDemoStep } from "./closedloop-demo-signals";
import { CLOSEDLOOP_PARADIGM_OPTIONS, closedLoopParadigmLabel } from "./closedloop-session-types";

describe("closedLoopDemoStep", () => {
  it("feeds SWS PLAS a 0.85 Hz slow wave on slot 0, ten samples at 250 Hz, scaled by coherence", () => {
    const step = closedLoopDemoStep("sws_plas", 0, 0.5);
    expect(step.cursor).toBe(10);
    expect(step.rrMs).toBeNull();
    expect(step.ingest).toMatchObject({ slotIdx: 0, sampleRateHz: 250, clockUncertaintyNs: 500_000 });
    const samples = Array.from(step.ingest?.samples ?? []);
    expect(samples).toHaveLength(10);
    expect(samples[0]).toBeCloseTo(30, 12);
    expect(samples[3]).toBeCloseTo(30 * Math.cos((2 * Math.PI * 0.85 * 3) / 250), 12);
  });

  it("feeds θ–γ PAC a 6 Hz theta wave on slot 1 that continues from the cursor", () => {
    const step = closedLoopDemoStep("theta_gamma_pac", 40, 1);
    expect(step.cursor).toBe(50);
    expect(step.ingest?.slotIdx).toBe(1);
    expect(step.ingest?.samples[0]).toBeCloseTo(35 * Math.cos((2 * Math.PI * 6 * 40) / 250), 12);
  });

  it("floors coherence at 0.1 so the demonstration never falls silent", () => {
    expect(closedLoopDemoStep("sws_plas", 0, 0).ingest?.samples[0]).toBeCloseTo(6, 12);
  });

  it("gives the RSA paradigm one simulated R-R interval on slot 2 every 25 ticks", () => {
    const quiet = closedLoopDemoStep("rsa_baroreflex", 1, 0.6);
    expect(quiet).toEqual({ ingest: null, rrMs: null, cursor: 2 });
    const beat = closedLoopDemoStep("rsa_baroreflex", 25, 0.6);
    const rr = simulateRrInterval(0.6, 26 / 25);
    expect(beat).toEqual({
      ingest: { slotIdx: 2, samples: [rr], sampleRateHz: 1, clockUncertaintyNs: 1_000_000 },
      rrMs: rr,
      cursor: 26,
    });
  });
});

describe("closed-loop paradigm labels", () => {
  it("lists every engine once, in display order, with the label the audio bar shows", () => {
    expect(CLOSEDLOOP_PARADIGM_OPTIONS.map((o) => o.id)).toEqual([
      "server_macro",
      "sws_plas",
      "theta_gamma_pac",
      "rsa_baroreflex",
    ]);
    for (const option of CLOSEDLOOP_PARADIGM_OPTIONS) {
      expect(closedLoopParadigmLabel(option.id)).toBe(option.label);
    }
    expect(closedLoopParadigmLabel("rsa_baroreflex")).toBe("0.1 Hz RSA");
  });
});
