// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the breathing pacer screen
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BreathPattern } from "@/lib/api";
import BreathePage from "./page";
import { fullPassport } from "@/components/calibration/calibration-fixtures";
import { parsePassport } from "@/lib/calibration-passport-contracts";
import { announceWithdrawal } from "@/lib/privacy-choice";
import { phasesOf } from "@/lib/breath-phases";
import { buildAcousticBreathSignalFrame, localAcousticBreathBus } from "@/lib/sensors/acoustic-breath";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "1", email: "a@b.c", display_name: "Tester" } as
    | { id: string; email: string; display_name: string }
    | null,
  hydrated: true,
}));
const apiMock = vi.hoisted(() => ({ breathPatterns: vi.fn() }));
const passportApi = vi.hoisted(() => ({ read: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: authState.user, hydrated: authState.hydrated, logout: vi.fn() }),
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/lib/api", () => ({ api: apiMock }));
vi.mock("@/lib/calibration-passport-api", () => ({ calibrationPassportApi: passportApi }));

function pattern(over: Partial<BreathPattern>): BreathPattern {
  return {
    id: "x",
    name: "X",
    description: "d",
    inhale: 4,
    hold_in: 0,
    exhale: 4,
    hold_out: 0,
    frequency_hz: 0.1,
    breaths_per_min: 6,
    benefits: [],
    recommended_for: [],
    ...over,
  };
}
const PATTERNS = {
  patterns: {
    coherence: pattern({
      id: "coherence",
      name: "Heart Coherence",
      inhale: 5,
      exhale: 5,
      breaths_per_min: 6,
      benefits: ["Heart-brain sync"],
    }),
    box: pattern({
      id: "box",
      name: "Box Breathing",
      inhale: 4,
      hold_in: 4,
      exhale: 4,
      hold_out: 4,
      citation: "Balban MY, et al. Cell Reports Medicine 2023;4(1):100895.",
      timing_source: "specified",
    }),
    physiological_sigh: pattern({
      id: "physiological_sigh",
      name: "Cyclic Sighing",
      inhale: 1.5,
      inhale2: 1.5,
      exhale: 6,
      citation: "Balban MY, et al. Cell Reports Medicine 2023;4(1):100895.",
      timing_source: "self_paced",
    }),
  },
};

const lockedTel = {
  frame: 48000,
  timestampSec: 2.0,
  envelopeRms: 0.08,
  breathRateBpm: 7.5,
  phaseRad: 0.8,
  snrDb: 12.4,
  quality: 0.92,
  valid: true,
  reason: "locked" as const,
  trustClass: "tier2_macro_control" as const,
};
const lockedFrame = buildAcousticBreathSignalFrame(lockedTel, { sequence: 1, epochId: "ep-test" });

beforeEach(() => {
  router.replace.mockReset();
  authState.user = { id: "1", email: "a@b.c", display_name: "Tester" };
  authState.hydrated = true;
  apiMock.breathPatterns.mockReset().mockResolvedValue(PATTERNS);
  passportApi.read.mockReset().mockResolvedValue(null);
});
afterEach(() => cleanup());

describe("phasesOf", () => {
  it("keeps only the non-zero phases in order", () => {
    expect(phasesOf(pattern({ inhale: 5, hold_in: 0, exhale: 5, hold_out: 0 }))).toEqual([
      { label: "Breathe in", secs: 5, target: 1, kind: "inhale" },
      { label: "Breathe out", secs: 5, target: 0, kind: "exhale" },
    ]);
    expect(phasesOf(pattern({ inhale: 4, hold_in: 4, exhale: 4, hold_out: 4 })).map((phase) => phase.kind)).toEqual([
      "inhale", "hold", "exhale", "hold",
    ]);
    expect(phasesOf(pattern({ inhale: 0, hold_in: 3, exhale: 0, hold_out: 0 }))).toEqual([
      { label: "Hold", secs: 3, target: 1, kind: "hold" },
    ]);
  });

  it("breathes in twice before the exhale when a pattern tops up (cyclic sighing)", () => {
    expect(phasesOf(pattern({ inhale: 1.5, inhale2: 1.5, exhale: 6, hold_in: 0, hold_out: 0 }))).toEqual([
      { label: "Breathe in", secs: 1.5, target: 0.8, kind: "inhale" },
      { label: "Breathe in again", secs: 1.5, target: 1, kind: "inhale" },
      { label: "Breathe out", secs: 6, target: 0, kind: "exhale" },
    ]);
  });
});

describe("BreathePage", () => {
  it("redirects to /login when there is no user", () => {
    authState.user = null;
    render(<BreathePage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("waits for hydration", () => {
    authState.user = null;
    authState.hydrated = false;
    render(<BreathePage />);
    expect(router.replace).not.toHaveBeenCalled();
    expect(screen.getByText("Loading…")).toBeInTheDocument();
  });

  it("loads patterns, selects the first and shows its details", async () => {
    render(<BreathePage />);
    expect(await screen.findByRole("button", { name: "Heart Coherence" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Box Breathing" })).toBeInTheDocument();
    expect(screen.getByText(/6 breaths\/min · in 5s · out 5s/)).toBeInTheDocument();
    expect(screen.getByText("Heart-brain sync")).toBeInTheDocument();
    expect(screen.getByText("Ready")).toBeInTheDocument();
  });

  it("lists the passport's resonance rate as its own pattern without selecting it", async () => {
    const user = userEvent.setup();
    passportApi.read.mockResolvedValueOnce(parsePassport(fullPassport()));
    render(<BreathePage />);
    const resonance = await screen.findByRole("button", { name: "Your resonance breathing" });
    expect(screen.getAllByRole("button").map((button) => button.textContent)).toContain("Heart Coherence");
    expect(resonance.getAttribute("aria-pressed")).toBe("false");
    await user.click(resonance);
    expect(screen.getByText(/6 breaths\/min · in 5s · out 5s/)).toBeInTheDocument();
    expect(screen.getByText("6.0 breaths per minute from your calibration passport (measured by a complete resonance test, 2026-11-19).")).toBeInTheDocument();
  });

  // C3 uses a real manually entered rate. These existing fixtures additionally exercise
  // measured HRV, an unavailable catalogue and delivery of an obsolete read after withdrawal.
  it("stops a measured run even when no catalogue pattern can replace it", async () => {
    apiMock.breathPatterns.mockResolvedValueOnce({ patterns: {} });
    const { components } = parsePassport(fullPassport());
    const breath = { ...components.breath_resonance, frequency_hz: 0.09 };
    passportApi.read.mockResolvedValueOnce(parsePassport(fullPassport({ components: { ...components, breath_resonance: breath } })));
    render(<BreathePage />);
    fireEvent.click(await screen.findByRole("button", { name: "Your resonance breathing" }));
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    act(() => localAcousticBreathBus.publish({ telemetry: lockedTel, frame: lockedFrame }));
    expect(screen.getByTestId("breathe-sensor-bus-consumer")).toHaveTextContent("target 5.4 bpm");
    announceWithdrawal("PUR-BIOMETRIC");
    await waitFor(() => expect(screen.queryByRole("button", { name: "Stop" })).toBeNull());
    expect(screen.queryByText(/measured by a complete resonance test/)).toBeNull();
    expect(screen.getByTestId("breathe-sensor-bus-consumer")).toHaveTextContent("target 6.0 bpm");
    expect(screen.queryByRole("button", { name: "Your resonance breathing" })).toBeNull();
  });

  it("ignores a delayed passport after a failed refresh and keeps ordinary pacing", async () => {
    const delayed = Promise.withResolvers<ReturnType<typeof parsePassport>>();
    passportApi.read.mockReturnValueOnce(delayed.promise).mockRejectedValueOnce(new Error("offline"));
    render(<BreathePage />);
    fireEvent.click(await screen.findByRole("button", { name: "Start" }));
    announceWithdrawal("PUR-PERSONALISE");
    await waitFor(() => expect(passportApi.read).toHaveBeenCalledTimes(2));
    await act(async () => delayed.resolve(parsePassport(fullPassport())));
    expect(screen.queryByRole("button", { name: "Your resonance breathing" })).toBeNull();
    expect(screen.getByRole("button", { name: "Stop" })).toBeInTheDocument();
  });

  // C3 covers the real sign-in transition. Use the existing account fixture and a virtual
  // clock here to observe device pulses across several phases without a physical vibrator.
  it("cancels cues on account change and never pulses for the retired run", async () => {
    const vibrate = vi.fn(() => true);
    Object.defineProperty(navigator, "vibrate", { configurable: true, value: vibrate });
    vi.useFakeTimers({ now: 0 });
    try {
      const view = render(<BreathePage />);
      await act(async () => {});
      fireEvent.click(screen.getByRole("checkbox", { name: /Vibrate at each breath/ }));
      fireEvent.click(screen.getByRole("button", { name: "Start" }));
      expect(vibrate).toHaveBeenLastCalledWith([60]);
      authState.user = { id: "2", email: "b@c.d", display_name: "Second" };
      await act(async () => view.rerender(<BreathePage />));
      expect(vibrate).toHaveBeenLastCalledWith(0);
      vibrate.mockClear();
      act(() => { vi.advanceTimersByTime(20000); });
      expect(vibrate).not.toHaveBeenCalled();
      expect(screen.getByText("Ready")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
      Reflect.deleteProperty(navigator, "vibrate");
    }
  });

  it("selects nothing when the server lists no pattern and the passport has no rate", async () => {
    apiMock.breathPatterns.mockResolvedValueOnce({ patterns: {} });
    render(<BreathePage />);
    await act(async () => {});
    expect(apiMock.breathPatterns).toHaveBeenCalled();
    expect(screen.queryByText("Ready")).toBeNull();
    expect(screen.queryByRole("button", { name: /Start/ })).toBeNull();
  });

  it("keeps the server patterns alone when the passport cannot be read", async () => {
    passportApi.read.mockRejectedValueOnce(new Error("offline"));
    render(<BreathePage />);
    expect(await screen.findByRole("button", { name: "Heart Coherence" })).toBeInTheDocument();
    await act(async () => {});
    expect(screen.queryByRole("button", { name: "Your resonance breathing" })).toBeNull();
  });

  it("switches the selected pattern", async () => {
    const user = userEvent.setup();
    render(<BreathePage />);
    await user.click(await screen.findByRole("button", { name: "Box Breathing" }));
    expect(screen.getByText(/in 4s · hold 4s · out 4s · hold 4s/)).toBeInTheDocument();
    expect(screen.getByText("Source: Balban MY, et al. Cell Reports Medicine 2023;4(1):100895.")).toBeInTheDocument();
  });

  it("shows cyclic sighing's second inhale and says its seconds are the app's pace", async () => {
    const user = userEvent.setup();
    render(<BreathePage />);
    await user.click(await screen.findByRole("button", { name: "Cyclic Sighing" }));
    expect(screen.getByText(/in 1.5s · in again 1.5s · out 6s/)).toBeInTheDocument();
    expect(
      screen.getByText(/The source sets the order of the phases, not their seconds; these are the app's default pace\./),
    ).toBeInTheDocument();
  });

  it("starts the pacer on the first inhale and stops back to ready", async () => {
    const user = userEvent.setup();
    render(<BreathePage />);
    await user.click(await screen.findByRole("button", { name: "Start" }));
    expect(screen.getByText("Breathe in")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Stop" }));
    expect(screen.getByText("Ready")).toBeInTheDocument();
  });

  it("advances through phases on the pattern's timings", async () => {
    vi.useFakeTimers();
    try {
      render(<BreathePage />);
      await act(async () => {
        await Promise.resolve();
      });
      fireEvent.click(screen.getByRole("button", { name: "Box Breathing" }));
      fireEvent.click(screen.getByRole("button", { name: "Start" }));
      expect(screen.getByText("Breathe in")).toBeInTheDocument();
      act(() => {
        vi.advanceTimersByTime(4000);
      });
      expect(screen.getByText("Hold")).toBeInTheDocument();
      act(() => {
        vi.advanceTimersByTime(4000);
      });
      expect(screen.getByText("Breathe out")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("surfaces a load failure", async () => {
    apiMock.breathPatterns.mockRejectedValueOnce(new Error("patterns down"));
    render(<BreathePage />);
    expect(await screen.findByText("patterns down")).toBeInTheDocument();
  });

  it("falls back to a generic message on a non-Error failure", async () => {
    apiMock.breathPatterns.mockRejectedValueOnce("x");
    render(<BreathePage />);
    expect(await screen.findByText("Could not load patterns")).toBeInTheDocument();
  });

  it("renders no vibration option on the server, where no browser can vibrate", () => {
    Object.defineProperty(navigator, "vibrate", { configurable: true, value: vi.fn(() => true) });
    try {
      expect(renderToString(<BreathePage />)).not.toContain("Vibrate at each breath");
    } finally {
      Reflect.deleteProperty(navigator, "vibrate");
    }
  });

  it("offers vibration cues only where the browser can vibrate", async () => {
    render(<BreathePage />);
    expect(await screen.findByRole("button", { name: "Heart Coherence" })).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: /Vibrate at each breath/ })).toBeNull();
  });

  it("vibrates at each breath for one session, also with reduced motion, never while hidden or with vibration cues off", async () => {
    const vibrate = vi.fn(() => true);
    Object.defineProperty(navigator, "vibrate", { configurable: true, value: vibrate });
    vi.useFakeTimers();
    try {
      render(<BreathePage />);
      await act(async () => {
        await Promise.resolve();
      });
      const choice = () => screen.getByRole("checkbox", { name: /Vibrate at each breath/ }) as HTMLInputElement;
      expect(screen.getByText(/keep the phone at least 15 cm away/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Start" }));
      expect(vibrate).not.toHaveBeenCalled();
      fireEvent.click(choice());
      expect(vibrate).toHaveBeenLastCalledWith([60]);
      act(() => {
        vi.advanceTimersByTime(5000);
      });
      expect(vibrate).toHaveBeenLastCalledWith([40, 80, 40]);
      Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
      act(() => {
        vi.advanceTimersByTime(5000);
      });
      Reflect.deleteProperty(document, "visibilityState");
      // Reduced motion governs visual motion only: the next cue still plays.
      document.documentElement.dataset.reduceMotion = "true";
      act(() => {
        vi.advanceTimersByTime(5000);
      });
      expect(vibrate).toHaveBeenCalledTimes(3);
      // Vibration cues switched off on their own axis: nothing more is sent.
      document.documentElement.dataset.hapticCues = "off";
      act(() => {
        vi.advanceTimersByTime(5000);
      });
      delete document.documentElement.dataset.reduceMotion;
      delete document.documentElement.dataset.hapticCues;
      expect(vibrate).toHaveBeenCalledTimes(3);
      fireEvent.click(screen.getByRole("button", { name: "Stop" }));
      expect(vibrate).toHaveBeenLastCalledWith(0);
      expect(choice().checked).toBe(false);
      fireEvent.click(choice());
      fireEvent.click(choice());
      expect(vibrate).toHaveBeenLastCalledWith(0);
      fireEvent.click(choice());
      fireEvent.click(screen.getByRole("button", { name: "Box Breathing" }));
      expect(choice().checked).toBe(false);
    } finally {
      vi.useRealTimers();
      Reflect.deleteProperty(navigator, "vibrate");
      Reflect.deleteProperty(document, "visibilityState");
    }
  });

  it("suppresses pacer visual pulse immediately when Gentle mode is enabled even with Calm Chrome and Reduced Motion off", async () => {
    const { applyAccessibilityPreferences, DEFAULT_ACCESSIBILITY_PREFERENCES } = await import(
      "@/lib/accessibility"
    );
    const user = userEvent.setup();
    applyAccessibilityPreferences(DEFAULT_ACCESSIBILITY_PREFERENCES);
    try {
      render(<BreathePage />);
      await user.click(await screen.findByRole("button", { name: "Start" }));
      const circle = screen.getByTestId("pacer-circle");
      expect(circle).toHaveAttribute("data-sensory-mode", "standard");
      expect(circle).toHaveAttribute("data-sensory-visual-suppressed", "false");
      expect(circle.style.transition).toContain("transform 5s linear");

      act(() => {
        applyAccessibilityPreferences({
          ...DEFAULT_ACCESSIBILITY_PREFERENCES,
          calmChrome: false,
          reducedMotion: false,
          sensoryLoadMode: "gentle",
        });
      });
      expect(circle).toHaveAttribute("data-sensory-mode", "gentle");
      expect(circle).toHaveAttribute("data-sensory-visual-suppressed", "true");
      expect(circle.style.transform).toBe("scale(1)");
      expect(circle.style.transition).toBe("none");
    } finally {
      act(() => applyAccessibilityPreferences(DEFAULT_ACCESSIBILITY_PREFERENCES));
    }
  });

  it("consumes local SensorBus breath frames with opt-in bounded Tier-2 macro tempo and Tier-3 fallback", async () => {
    const { unmount } = render(<BreathePage />);
    await screen.findByRole("button", { name: "Heart Coherence" });
    expect(screen.queryByTestId("breathe-sensor-bus-consumer")).not.toBeInTheDocument();

    act(() => {
      localAcousticBreathBus.publish({ telemetry: lockedTel, frame: lockedFrame });
    });

    const consumer = screen.getByTestId("breathe-sensor-bus-consumer");
    expect(consumer.dataset.trustTier).toBe("tier2_macro_control");
    expect(consumer.dataset.pacerScale).toBe("1.000");
    expect(consumer.textContent).toContain("browser:acoustic-breath:1");
    expect(consumer.textContent).toContain("7.5 bpm");

    const adaptCheckbox = screen.getByRole("checkbox", {
      name: /Adapt pacer tempo to acoustic cadence/i,
    });
    fireEvent.click(adaptCheckbox);
    expect(screen.getByTestId("pacer-circle").dataset.pacerScale).toBe("0.850");
    expect(consumer.dataset.pacerScale).toBe("0.850");

    const clippedTel = {
      ...lockedTel,
      breathRateBpm: 0,
      phaseRad: 0,
      valid: false,
      reason: "input_clipped" as const,
      trustClass: "tier3_observational" as const,
    };
    act(() => {
      localAcousticBreathBus.publish({
        telemetry: clippedTel,
        frame: buildAcousticBreathSignalFrame(clippedTel, { sequence: 2, epochId: "ep-test" }),
      });
    });
    expect(consumer.dataset.trustTier).toBe("tier3_observational");
    expect(screen.getByTestId("pacer-circle").dataset.pacerScale).toBe("1.000");

    act(() => {
      localAcousticBreathBus.clear();
    });
    expect(screen.queryByTestId("breathe-sensor-bus-consumer")).not.toBeInTheDocument();
    unmount();
    expect(localAcousticBreathBus.latest()).toBeNull();
  });

  it("preserves elapsed phase time and advances Breathe in to Breathe out under continuous cadence updates", async () => {
    vi.useFakeTimers();
    try {
      render(<BreathePage />);
      await act(async () => {
        await Promise.resolve();
      });
      expect(screen.getByRole("button", { name: "Heart Coherence" })).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Start" }));
      expect(screen.getByTestId("pacer-circle")).toHaveTextContent("Breathe in");

      const emit = (seq: number, bpm: number) => {
        const tel = {
          frame: seq * 2400,
          timestampSec: seq * 0.1,
          envelopeRms: 0.08,
          breathRateBpm: bpm,
          phaseRad: (seq * 0.1) % (2 * Math.PI),
          snrDb: 12.0,
          quality: 0.9,
          valid: true,
          reason: "locked" as const,
          trustClass: "tier2_macro_control" as const,
        };
        localAcousticBreathBus.publish({
          telemetry: tel,
          frame: buildAcousticBreathSignalFrame(tel, { sequence: seq, epochId: "ep-osc" }),
        });
      };

      act(() => emit(1, 6.12));
      fireEvent.click(
        screen.getByRole("checkbox", { name: /Adapt pacer tempo to acoustic cadence/i }),
      );

      for (let i = 2; i <= 56; i++) {
        act(() => {
          vi.advanceTimersByTime(100);
          emit(i, i % 2 === 0 ? 5.88 : 6.12);
        });
      }

      expect(screen.getByTestId("pacer-circle")).toHaveTextContent("Breathe out");
    } finally {
      vi.useRealTimers();
    }
  });

  it("opens the lazy Vocal Toning & Bhramari tab with the cultural_tradition 136.1 Hz badge", async () => {
    render(<BreathePage />);
    await screen.findByRole("button", { name: "Heart Coherence" });
    fireEvent.click(screen.getByRole("tab", { name: /Vocal Toning/i }));
    const heading = await screen.findByRole("heading", { name: /Vocal Toning & Bhramari/i });
    expect(heading).toBeInTheDocument();
    expect(screen.getByText("Cultural tradition").getAttribute("data-evidence")).toBe("cultural_tradition");
    fireEvent.click(screen.getByRole("tab", { name: "Paced Breathing" }));
    expect(screen.getByRole("button", { name: "Heart Coherence" })).toBeInTheDocument();
  });
});
