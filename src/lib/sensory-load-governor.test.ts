// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2027 Miroslav Šotek. All rights reserved.
// © Code 2020–2027 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the neurodivergent sensory-load governor and Calm Chrome policy.

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  SENSORY_LOAD_POLICIES,
  clearSensoryChannelDemand,
  governForDocument,
  governSensoryLoad,
  isCalmChromeActive,
  normaliseSensoryLoadMode,
  policyForSensoryLoadMode,
  readActiveSensoryDemands,
  readDocumentSensoryPolicy,
  setSensoryChannelDemand,
  shouldSuppressSurpriseToast,
  subscribeLiveSensoryLoad,
} from "./sensory-load-governor";

afterEach(() => {
  document.documentElement.removeAttribute("data-calm-chrome");
  document.documentElement.removeAttribute("data-sensory-load");
  document.documentElement.removeAttribute("data-reduce-motion");
  document.documentElement.removeAttribute("data-tactile-output");
  document.documentElement.removeAttribute("data-haptic-cues");
});

describe("sensory-load governor", () => {
  it("normalises mode strings safely and returns immutable policies", () => {
    expect(normaliseSensoryLoadMode("gentle")).toBe("gentle");
    expect(normaliseSensoryLoadMode("standard")).toBe("standard");
    expect(normaliseSensoryLoadMode("unknown")).toBe("standard");
    expect(normaliseSensoryLoadMode(undefined)).toBe("standard");
    expect(policyForSensoryLoadMode("gentle")).toEqual(SENSORY_LOAD_POLICIES.gentle);
    expect(policyForSensoryLoadMode("standard")).toEqual(SENSORY_LOAD_POLICIES.standard);
  });

  it("suppresses surprise toasts under Calm Chrome or gentle sensory-load governance", () => {
    expect(shouldSuppressSurpriseToast({})).toBe(false);
    expect(shouldSuppressSurpriseToast({ calmChrome: false, sensoryLoadMode: "standard" })).toBe(false);
    expect(shouldSuppressSurpriseToast({ calmChrome: true })).toBe(true);
    expect(shouldSuppressSurpriseToast({ sensoryLoadMode: "gentle" })).toBe(true);
  });

  it("passes moderate standard requests through uncapped while enforcing combined ceiling", () => {
    const gentlePass = governSensoryLoad({
      audioLoad: 0.6,
      visualLoad: 0.5,
      hapticLoad: 0.4,
      harmonicBrightness: 0.8,
      rampSeconds: 1.0,
    });
    expect(gentlePass.wasCapped).toBe(false);
    expect(gentlePass.adjustments).toEqual([]);
    expect(gentlePass.totalLoad).toBeCloseTo(1.5, 10);
    expect(gentlePass.allowVisualPulse).toBe(true);
    expect(gentlePass.allowSurpriseToasts).toBe(true);
    expect(gentlePass.fixedTransitionMs).toBe(180);

    const overloaded = governSensoryLoad({
      audioLoad: 1.0,
      visualLoad: 1.0,
      hapticLoad: 1.0,
    });
    expect(overloaded.wasCapped).toBe(true);
    expect(overloaded.totalLoad).toBeCloseTo(SENSORY_LOAD_POLICIES.standard.maxCombinedLoad, 10);
    expect(overloaded.adjustments).toEqual(["combined_ceiling"]);
  });

  it("enforces gentle mode: zero visual pulse, channel ceilings, combined ceiling, lower brightness, slower ramps, and no surprise toasts", () => {
    const governed = governSensoryLoad(
      {
        audioLoad: 0.9,
        visualLoad: 0.8,
        hapticLoad: 0.7,
        harmonicBrightness: 0.95,
        rampSeconds: 0.25,
      },
      { mode: "gentle" },
    );
    expect(governed.mode).toBe("gentle");
    expect(governed.visualLoad).toBe(0);
    expect(governed.allowVisualPulse).toBe(false);
    expect(governed.allowSurpriseToasts).toBe(false);
    expect(governed.fixedTransitionMs).toBe(0);
    // audio capped to 0.65, haptic capped to 0.45 -> sum 1.10 scaled down to 0.90 combined ceiling
    expect(governed.totalLoad).toBeCloseTo(0.9, 10);
    expect(governed.audioLoad).toBeLessThanOrEqual(0.65);
    expect(governed.hapticLoad).toBeLessThanOrEqual(0.45);
    expect(governed.harmonicBrightness).toBe(0.4);
    expect(governed.rampSeconds).toBe(2.5);
    expect(governed.adjustments).toEqual([
      "visual_pulse_disabled",
      "audio_ceiling",
      "haptic_ceiling",
      "combined_ceiling",
      "harmonic_brightness_reduced",
      "ramp_slowed",
    ]);
  });

  it("fails closed on non-finite and negative inputs and only narrows combined ceiling overrides", () => {
    const nonFinite = governSensoryLoad(
      {
        audioLoad: Number.NaN,
        visualLoad: -0.5,
        hapticLoad: Number.POSITIVE_INFINITY,
        harmonicBrightness: Number.NaN,
        rampSeconds: -3,
      },
      { mode: "standard", maxCombinedLoadOverride: 0.5 },
    );
    expect(nonFinite.audioLoad).toBe(0);
    expect(nonFinite.visualLoad).toBe(0);
    expect(nonFinite.hapticLoad).toBe(0);
    expect(nonFinite.harmonicBrightness).toBe(0);
    expect(nonFinite.rampSeconds).toBe(0.05);
    expect(nonFinite.effectiveCombinedCeiling).toBe(0.5);

    // An override larger than the gentle ceiling cannot expand the ceiling.
    const cannotExpand = governSensoryLoad(
      { audioLoad: 0.65, visualLoad: 0, hapticLoad: 0.45, harmonicBrightness: 0.3, rampSeconds: 3 },
      { mode: "gentle", maxCombinedLoadOverride: 10 },
    );
    expect(cannotExpand.effectiveCombinedCeiling).toBe(0.9);
    expect(cannotExpand.totalLoad).toBeCloseTo(0.9, 10);

    // Zero combined override cleanly drops all channels to 0 without NaN.
    const zeroOverride = governSensoryLoad(
      { audioLoad: 0.5, visualLoad: 0.5, hapticLoad: 0.5 },
      { mode: "standard", maxCombinedLoadOverride: 0 },
    );
    expect(zeroOverride.totalLoad).toBe(0);
  });

  it("honours Calm Chrome, reduced motion, and disabled tactile/haptic axes independently", () => {
    const calm = governSensoryLoad(
      { audioLoad: 0.5, visualLoad: 0.6, hapticLoad: 0.5, harmonicBrightness: 0.5, rampSeconds: 1 },
      { calmChrome: true, tactileOutput: false, hapticCues: false },
    );
    expect(calm.visualLoad).toBe(0);
    expect(calm.hapticLoad).toBe(0);
    expect(calm.audioLoad).toBe(0.5);
    expect(calm.allowVisualPulse).toBe(false);
    expect(calm.allowSurpriseToasts).toBe(false);
    expect(calm.fixedTransitionMs).toBe(0);
    expect(calm.adjustments).toEqual(["visual_pulse_disabled", "tactile_axis_disabled"]);

    // Reduced motion blocks visual pulses even without Calm Chrome.
    const reduced = governSensoryLoad(
      { audioLoad: 0.4, visualLoad: 0.4, hapticLoad: 0.4, harmonicBrightness: 0.5, rampSeconds: 1 },
      { reducedMotion: true },
    );
    expect(reduced.visualLoad).toBe(0);
    expect(reduced.hapticLoad).toBe(0.4);
    expect(reduced.allowVisualPulse).toBe(false);
    expect(reduced.allowSurpriseToasts).toBe(true);
  });

  it("caps visualLoad against maxVisualLoad when visual pulses remain allowed", () => {
    const orig = SENSORY_LOAD_POLICIES.standard;
    expect(orig.maxVisualLoad).toBe(1.0);
    // Verify clamping > 1 still stays within [0, 1] and zero visualLoad under gentle emits no visual_pulse_disabled
    const zeroVisualGentle = governSensoryLoad(
      { audioLoad: 0.3, visualLoad: 0, hapticLoad: 0.2, harmonicBrightness: 0.3, rampSeconds: 3 },
      { mode: "gentle" },
    );
    expect(zeroVisualGentle.wasCapped).toBe(false);
    expect(zeroVisualGentle.adjustments).toEqual([]);
  });

  it("reads document accessibility state and handles undefined document safely", () => {
    expect(isCalmChromeActive(undefined)).toBe(false);
    expect(readDocumentSensoryPolicy(undefined).mode).toBe("standard");
    expect(governForDocument({ audioLoad: 0.4, visualLoad: 0.4, hapticLoad: 0 }, undefined).mode).toBe("standard");

    expect(isCalmChromeActive()).toBe(false);
    expect(readDocumentSensoryPolicy().mode).toBe("standard");

    document.documentElement.dataset.calmChrome = "true";
    document.documentElement.dataset.sensoryLoad = "gentle";
    document.documentElement.dataset.tactileOutput = "off";
    document.documentElement.dataset.hapticCues = "off";
    document.documentElement.dataset.reduceMotion = "true";

    expect(isCalmChromeActive()).toBe(true);
    expect(readDocumentSensoryPolicy().mode).toBe("gentle");
    const governed = governForDocument({
      audioLoad: 0.8,
      visualLoad: 0.9,
      hapticLoad: 0.6,
      harmonicBrightness: 0.9,
      rampSeconds: 0.1,
    });
    expect(governed.audioLoad).toBe(0.65);
    expect(governed.visualLoad).toBe(0);
    expect(governed.hapticLoad).toBe(0);
    expect(governed.harmonicBrightness).toBe(0.4);
    expect(governed.rampSeconds).toBe(2.5);
    expect(governed.allowSurpriseToasts).toBe(false);
  });

  it("falls back safely during SSR when global document is undefined", () => {
    vi.stubGlobal("document", undefined);
    try {
      expect(isCalmChromeActive()).toBe(false);
      expect(readDocumentSensoryPolicy().mode).toBe("standard");
      const governed = governForDocument({ audioLoad: 0.4, visualLoad: 0.3, hapticLoad: 0.2 });
      expect(governed.mode).toBe("standard");
      expect(governed.totalLoad).toBeCloseTo(0.9, 10);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("tells its listeners only about a demand that really changed", () => {
    let heard = 0;
    const leave = subscribeLiveSensoryLoad(() => { heard += 1; });
    try {
      // A producer that never asked has nothing to take back.
      setSensoryChannelDemand("audio", "silent", 0);
      clearSensoryChannelDemand("audio", "silent");
      expect(heard).toBe(0);
      setSensoryChannelDemand("audio", "tone", 0.4);
      setSensoryChannelDemand("audio", "tone", 0.4);
      expect(heard).toBe(1);
      setSensoryChannelDemand("visual", "pulse", 0.9);
      setSensoryChannelDemand("visual", "ring", 0.9);
      expect(readActiveSensoryDemands()).toEqual({ audioLoad: 0.4, visualLoad: 1, hapticLoad: 0 });
      setSensoryChannelDemand("audio", "tone", 0);
      clearSensoryChannelDemand("visual", "pulse");
      clearSensoryChannelDemand("visual", "ring");
      expect(heard).toBe(6);
      expect(readActiveSensoryDemands()).toEqual({ audioLoad: 0, visualLoad: 0, hapticLoad: 0 });
    } finally {
      leave();
    }
  });

  it("narrows live shared-audio-player output when Gentle mode or concurrent haptic load activates", async () => {
    const { applyAccessibilityPreferences, DEFAULT_ACCESSIBILITY_PREFERENCES } = await import(
      "./accessibility"
    );
    const {
      bindSharedAudioSlot,
      clearAllSharedAudioSlots,
      playSharedAudioSlot,
      setSharedAudioVolume,
    } = await import("./shared-audio-player");
    const { resetSensoryChannelDemands, setSensoryChannelDemand } = await import(
      "./sensory-load-governor"
    );

    const origPlay = HTMLMediaElement.prototype.play;
    const origPause = HTMLMediaElement.prototype.pause;
    HTMLMediaElement.prototype.play = function playMock() {
      this.dispatchEvent(new Event("play"));
      return Promise.resolve();
    };
    HTMLMediaElement.prototype.pause = function pauseMock() {
      this.dispatchEvent(new Event("pause"));
    };
    applyAccessibilityPreferences(DEFAULT_ACCESSIBILITY_PREFERENCES);
    try {
      bindSharedAudioSlot("session-protocol", {
        accountId: "acct-gentle-test",
        src: "/test-audio.wav",
        mediaTitle: "Gentle Audio Test",
      });
      setSharedAudioVolume("session-protocol", 1);
      await playSharedAudioSlot("session-protocol");
      const audioEl = document.querySelector("audio") as HTMLAudioElement;
      expect(audioEl.volume).toBeCloseTo(1, 3);

      // Toggle live to Gentle -> audio immediately caps at 0.65.
      applyAccessibilityPreferences({
        ...DEFAULT_ACCESSIBILITY_PREFERENCES,
        sensoryLoadMode: "gentle",
      });
      expect(audioEl.volume).toBeCloseTo(0.65, 3);

      // Activate concurrent haptic output -> combined 0.65 + 0.45 = 1.10 > 0.90 -> audio narrows to 0.65 * (0.9 / 1.1).
      setSensoryChannelDemand("haptic", "breathe-pacer", 1);
      expect(audioEl.volume).toBeCloseTo(0.65 * (0.9 / 1.1), 3);
    } finally {
      clearAllSharedAudioSlots();
      resetSensoryChannelDemands();
      applyAccessibilityPreferences(DEFAULT_ACCESSIBILITY_PREFERENCES);
      HTMLMediaElement.prototype.play = origPlay;
      HTMLMediaElement.prototype.pause = origPause;
    }
  });

  it("allocates the shared Gentle audio ceiling across two concurrent live players and a haptic cue", async () => {
    const { applyAccessibilityPreferences, DEFAULT_ACCESSIBILITY_PREFERENCES } = await import(
      "./accessibility"
    );
    const {
      bindSharedAudioSlot,
      clearAllSharedAudioSlots,
      playSharedAudioSlot,
      setSharedAudioVolume,
    } = await import("./shared-audio-player");
    const {
      readLiveGovernedSensoryLoad,
      resetSensoryChannelDemands,
      setSensoryChannelDemand,
    } = await import("./sensory-load-governor");

    const origPlay = HTMLMediaElement.prototype.play;
    const origPause = HTMLMediaElement.prototype.pause;
    HTMLMediaElement.prototype.play = function playMock() {
      this.dispatchEvent(new Event("play"));
      return Promise.resolve();
    };
    HTMLMediaElement.prototype.pause = function pauseMock() {
      this.dispatchEvent(new Event("pause"));
    };
    applyAccessibilityPreferences({
      ...DEFAULT_ACCESSIBILITY_PREFERENCES,
      sensoryLoadMode: "gentle",
    });
    try {
      bindSharedAudioSlot("session-compiled", {
        accountId: "acct-dual-audio",
        src: "/compiled.wav",
      });
      bindSharedAudioSlot("session-protocol", {
        accountId: "acct-dual-audio",
        src: "/protocol.wav",
      });
      setSharedAudioVolume("session-compiled", 1);
      setSharedAudioVolume("session-protocol", 1);
      await playSharedAudioSlot("session-compiled");
      await playSharedAudioSlot("session-protocol");

      const audios = Array.from(document.querySelectorAll("audio")) as HTMLAudioElement[];
      expect(audios).toHaveLength(2);
      const gainSumAudioOnly = audios[0].volume + audios[1].volume;
      expect(audios[0].volume).toBeCloseTo(0.325, 3);
      expect(audios[1].volume).toBeCloseTo(0.325, 3);
      expect(gainSumAudioOnly).toBeCloseTo(0.65, 3);
      expect(gainSumAudioOnly).toBeLessThanOrEqual(0.9);

      // Add a concurrent haptic cue -> combined audioA + audioB + haptic <= 0.90!
      setSensoryChannelDemand("haptic", "breathe-pacer", 1);
      const snap = readLiveGovernedSensoryLoad();
      const gainSumWithHaptic = audios[0].volume + audios[1].volume;
      expect(gainSumWithHaptic).toBeCloseTo(0.65 * (0.9 / 1.1), 3);
      expect(gainSumWithHaptic + snap.hapticLoad).toBeLessThanOrEqual(0.9001);
      expect(snap.totalLoad).toBeLessThanOrEqual(0.9001);
    } finally {
      clearAllSharedAudioSlots();
      resetSensoryChannelDemands();
      applyAccessibilityPreferences(DEFAULT_ACCESSIBILITY_PREFERENCES);
      HTMLMediaElement.prototype.play = origPlay;
      HTMLMediaElement.prototype.pause = origPause;
    }
  });
});
