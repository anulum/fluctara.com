// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Discovery intelligence API client unit tests

import { afterEach, describe, expect, it, vi } from "vitest";
import * as api from "./api";
import {
  checkProtocolReproducibility,
  classifyPolyvagalState,
  isBiometricConsentError,
  loadDiscoveryOverview,
} from "./discovery-client";
import { BiometricChoiceRequired } from "./privacy-choice";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("discovery-client", () => {
  it("loads discovery overview endpoints and normalises missing insights list", async () => {
    const spy = vi.spyOn(api, "authenticatedJson").mockImplementation(async (path: string) => {
      if (path === "/api/v1/discovery/insights") return { insights: [{ title: "Alpha trend" }] };
      if (path === "/api/v1/discovery/dose") return { session_count: 3, cumulative_dose: 45 };
      if (path === "/api/v1/discovery/dose/prior-timing") {
        return {
          population_prior_next_session_interval_hours: 24,
          basis: "population_prior",
          uncertainty: "wide",
          personal_parameter_fit_available: false,
          claim_boundary: "Scheduling hypothesis only; not a personalised optimum",
        };
      }
      if (path === "/api/v1/discovery/washout/remaining") return { effect_remaining: 0.25 };
      throw new Error(`unexpected ${path}`);
    });
    const res = await loadDiscoveryOverview();
    expect(res.insights).toHaveLength(1);
    expect(res.dose.session_count).toBe(3);
    expect(res.washout.effect_remaining).toBe(0.25);
    expect(spy).toHaveBeenCalledTimes(4);

    vi.spyOn(api, "authenticatedJson").mockResolvedValueOnce({ insights: "invalid" });
    vi.spyOn(api, "authenticatedJson").mockResolvedValueOnce({});
    vi.spyOn(api, "authenticatedJson").mockResolvedValueOnce({
      population_prior_next_session_interval_hours: null,
      basis: "population_prior",
      uncertainty: "wide",
      personal_parameter_fit_available: false,
      claim_boundary: "Scheduling hypothesis only",
    });
    vi.spyOn(api, "authenticatedJson").mockResolvedValueOnce({ effect_remaining: 0 });
    const res2 = await loadDiscoveryOverview();
    expect(res2.insights).toEqual([]);
  });

  it("validates reproducibility input length, calls polyvagal endpoint, and detects PUR-BIOMETRIC refusals", async () => {
    await expect(checkProtocolReproducibility([70])).rejects.toThrow("At least two");
    const spy = vi.spyOn(api, "authenticatedJson").mockResolvedValueOnce({
      coefficient: 0.72,
      level: "high",
      should_rotate: false,
    });
    const rep = await checkProtocolReproducibility([72, 74, 73]);
    expect(rep.should_rotate).toBe(false);
    expect(spy).toHaveBeenCalledWith(
      "/api/v1/discovery/reproducibility",
      expect.objectContaining({ method: "POST" }),
    );

    vi.spyOn(api, "authenticatedJson").mockResolvedValueOnce({
      state: "ventral_vagal",
      confidence: 0.88,
    });
    const poly = await classifyPolyvagalState({
      rmssd_ms: 52,
      hf_power: 410,
      respiratory_rate: 12,
      heart_rate_bpm: 64,
    });
    expect(poly.state).toBe("ventral_vagal");

    expect(isBiometricConsentError(new BiometricChoiceRequired())).toBe(true);
    expect(
      isBiometricConsentError(
        new Error(JSON.stringify({ code: "privacy_choice_required", purpose: "PUR-BIOMETRIC" })),
      ),
    ).toBe(true);
    expect(isBiometricConsentError(new Error("network failure"))).toBe(false);
  });
});
