// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Breath pacer vibration cue tests
import { describe, expect, it, vi } from "vitest";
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

  it("sends a cue only for a moving phase on a visible page without reduced motion", () => {
    const vibrate = vi.fn(() => true);
    expect(sendBreathCue({ vibrate }, "inhale", true, false)).toBe(true);
    expect(vibrate).toHaveBeenLastCalledWith([60]);
    expect(sendBreathCue({ vibrate }, "hold", true, false)).toBe(false);
    expect(sendBreathCue({ vibrate }, "exhale", false, false)).toBe(false);
    expect(sendBreathCue({ vibrate }, "exhale", true, true)).toBe(false);
    expect(vibrate).toHaveBeenCalledOnce();
    expect(sendBreathCue({}, "inhale", true, false)).toBe(false);
  });

  it("silences a vibration in progress where the browser can vibrate", () => {
    const vibrate = vi.fn(() => true);
    stopVibration({ vibrate });
    expect(vibrate).toHaveBeenCalledWith(0);
    expect(() => stopVibration({})).not.toThrow();
  });
});
