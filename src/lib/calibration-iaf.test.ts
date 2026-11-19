// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for tuning a plan's alpha scenes to the passport's alpha frequency
import { describe, expect, it } from "vitest";
import { fullPassport } from "@/components/calibration/calibration-fixtures";
import {
  ALPHA_HIGH_HZ,
  ALPHA_LOW_HZ,
  alphaSceneCount,
  iafAnchor,
  iafRateField,
  iafStudioValue,
  withIafAlpha,
} from "./calibration-iaf";
import { parsePassport } from "./calibration-passport-contracts";
import { alphaFocusPlan, scene, type SessionPlan } from "./session-plans";

function withIaf(provenance: string): ReturnType<typeof parsePassport> {
  const base = fullPassport();
  const components = base.components as Record<string, Record<string, unknown>>;
  return parsePassport({
    ...base,
    calibrated_anchors: provenance === "measured_eeg",
    components: { ...components, iaf: { ...components.iaf, provenance, source_record_id: null } },
  });
}

describe("iafAnchor", () => {
  it("offers a measured or entered alpha frequency and nothing else", () => {
    expect(iafAnchor(parsePassport(fullPassport()))).toEqual({ hz: 10.2, provenance: "measured_eeg" });
    expect(iafAnchor(withIaf("user_entered"))).toEqual({ hz: 10.2, provenance: "user_entered" });
    expect(iafAnchor(withIaf("population_estimate"))).toBeNull();
    expect(iafAnchor(null)).toBeNull();
    const base = fullPassport();
    const empty = parsePassport({
      ...base,
      calibrated_anchors: false,
      components: { ...(base.components as Record<string, unknown>), iaf: null },
    });
    expect(iafAnchor(empty)).toBeNull();
  });
});

describe("withIafAlpha", () => {
  const mixed: SessionPlan = {
    ...alphaFocusPlan(),
    scenes: [
      scene("low", "Below alpha", { type: "binaural", carrierHz: 200, beatHz: ALPHA_LOW_HZ - 0.5, amplitude: 0.5 }),
      scene("edge", "Alpha edge", { type: "binaural", carrierHz: 200, beatHz: ALPHA_HIGH_HZ, amplitude: 0.5 }),
      scene("pulse", "Alpha pulse", { type: "isochronic", carrierHz: 300, pulseHz: ALPHA_LOW_HZ, amplitude: 0.5, dutyCycle: 0.5 }),
      scene("fast", "Fast pulse", { type: "isochronic", carrierHz: 300, pulseHz: 20, amplitude: 0.5, dutyCycle: 0.5 }),
      scene("tone", "Tone", { type: "solfeggio", frequencyHz: 528, amplitude: 0.4 }),
      scene("noise", "Noise", { type: "noise", color: "pink", amplitude: 0.3 }),
    ],
  };

  it("counts and retunes only binaural beats and isochronic pulses in the alpha band", () => {
    expect(alphaSceneCount(alphaFocusPlan())).toBe(3);
    expect(alphaSceneCount(mixed)).toBe(2);
    const tuned = withIafAlpha(mixed, 9.876);
    expect(tuned.scenes.map(({ body }) =>
      body.type === "binaural" ? body.beatHz : body.type === "isochronic" ? body.pulseHz : body.type,
    )).toEqual([ALPHA_LOW_HZ - 0.5, 9.88, 9.88, 20, "solfeggio", "noise"]);
    expect(tuned.scenes[1].body).toMatchObject({ carrierHz: 200, amplitude: 0.5 });
    expect(mixed.scenes[1].body).toMatchObject({ beatHz: ALPHA_HIGH_HZ });
  });
});

describe("studio fields", () => {
  it("names the beat or pulse field and rounds to its step", () => {
    expect(iafRateField("binaural")).toBe("beat_hz");
    expect(iafRateField("isochronic")).toBe("pulse_hz");
    expect(iafRateField("noise")).toBeNull();
    expect(iafStudioValue(10.24)).toBe(10.2);
    expect(iafStudioValue(9.96)).toBe(10);
  });
});
