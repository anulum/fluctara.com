// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Breath pacer vibration cue tests
import { describe, expect, it, vi } from "vitest";
import { isHapticCuesAllowed } from "./sensory-axes";
import { breathCue, canVibrate, sendBreathCue, stopVibration } from "./haptic-bridge";

describe("breath vibration cues", () => {
  it("marks breathing in with one pulse, breathing out with two and leaves holds still", () => {
    expect(breathCue("inhale")).toEqual([60]);
    expect(breathCue("exhale")).toEqual([40, 80, 40]);
    expect(breathCue("hold")).toBeNull();
  });

  it("knows whether the browser can vibrate", () => {
    expect(canVibrate({ vibrate: () => true })).toBe(true);
    expect(canVibrate({})).toBe(false);
  });

  it("sends a cue only for a moving phase on a visible page while haptic cues are allowed", () => {
    const vibrate = vi.fn(() => true);
    expect(sendBreathCue({ vibrate }, "inhale", true, true)).toBe(true);
    expect(vibrate).toHaveBeenLastCalledWith([60]);
    expect(sendBreathCue({ vibrate }, "hold", true, true)).toBe(false);
    expect(sendBreathCue({ vibrate }, "exhale", false, true)).toBe(false);
    expect(sendBreathCue({ vibrate }, "exhale", true, false)).toBe(false);
    expect(vibrate).toHaveBeenCalledOnce();
    expect(sendBreathCue({}, "inhale", true, true)).toBe(false);
  });

  it("keeps cueing with reduced motion on, until haptic cues themselves are switched off", () => {
    const vibrate = vi.fn(() => true);
    document.documentElement.dataset.reduceMotion = "true";
    try {
      expect(sendBreathCue({ vibrate }, "exhale", true, isHapticCuesAllowed(document))).toBe(true);
      document.documentElement.dataset.hapticCues = "off";
      expect(sendBreathCue({ vibrate }, "exhale", true, isHapticCuesAllowed(document))).toBe(false);
    } finally {
      delete document.documentElement.dataset.reduceMotion;
      delete document.documentElement.dataset.hapticCues;
    }
    expect(vibrate).toHaveBeenCalledOnce();
  });

  it("silences a vibration in progress where the browser can vibrate", () => {
    const vibrate = vi.fn(() => true);
    stopVibration({ vibrate });
    expect(vibrate).toHaveBeenCalledWith(0);
    expect(() => stopVibration({})).not.toThrow();
  });

  it("narrows vibration pulse durations under Gentle mode and further under concurrent audio load", async () => {
    const {
      resetSensoryChannelDemands,
      setSensoryChannelDemand,
    } = await import("./sensory-load-governor");
    const vibrate = vi.fn(() => true);
    document.documentElement.dataset.sensoryLoad = "gentle";
    try {
      expect(sendBreathCue({ vibrate }, "inhale", true, true)).toBe(true);
      expect(vibrate).toHaveBeenLastCalledWith([27]); // 60 * 0.45

      // Add concurrent full audio demand (audio 0.65 + haptic 0.45 = 1.10 > combined 0.90 -> 0.3682)
      setSensoryChannelDemand("audio", "test-player", 1);
      expect(sendBreathCue({ vibrate }, "inhale", true, true)).toBe(true);
      expect(vibrate).toHaveBeenLastCalledWith([22]); // Math.round(60 * 0.45 * (0.9 / 1.1))
    } finally {
      resetSensoryChannelDemands();
      delete document.documentElement.dataset.sensoryLoad;
    }
  });

  it("suppresses vibration when the supervisor scale rounds every pulse down to 0 ms", async () => {
    const { setSafetyHapticScale } = await import("./safety-actuator");
    const vibrate = vi.fn(() => true);
    setSafetyHapticScale(0.001);
    try {
      expect(sendBreathCue({ vibrate }, "inhale", true, true)).toBe(false);
      expect(sendBreathCue({ vibrate }, "exhale", true, true)).toBe(false);
      expect(vibrate).not.toHaveBeenCalled();
    } finally {
      setSafetyHapticScale(1);
    }
  });
});
