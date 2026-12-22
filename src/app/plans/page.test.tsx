// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the session plans screen
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { settlePage } from "../../../tests/settle-page";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanPosition } from "@/lib/session-timeline";
import { fullPassport } from "@/components/calibration/calibration-fixtures";
import { parsePassport, type CalibrationPassport } from "@/lib/calibration-passport-contracts";
import { announceWithdrawal } from "@/lib/privacy-choice";
import { planSessionState, selectPlan, stopPlanSession } from "@/lib/plan-session";
import { PLAN_CATALOGUE, type SessionPlan } from "@/lib/session-plans";
import { clearLocalPresentationLens } from "@/lib/presentation-lens";

// These tests drive the bed with procedural fixture sources; which sources a listener may
// hear is tested on its own, without this override, in the listening-approval tests.
vi.mock("@/lib/ambient/listening-approval", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ambient/listening-approval")>()),
  isApprovedForListening: () => true,
}));

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "1", email: "a@b.c", display_name: "Tester" } as
    | { id: string; email: string; display_name: string }
    | null,
  hydrated: true,
}));
const passportMock = vi.hoisted(() => ({ value: null as CalibrationPassport | null }));
const playerMock = vi.hoisted(() => ({
  start: vi.fn().mockResolvedValue(undefined),
  pause: vi.fn().mockResolvedValue(undefined),
  resume: vi.fn().mockResolvedValue(undefined),
  seek: vi.fn().mockResolvedValue(null),
  stop: vi.fn(),
  dispose: vi.fn(),
  setVolume: vi.fn(),
  setPan: vi.fn(),
  setAmbient: vi.fn(),
  setChannelRoute: vi.fn(),
  getChannelRoute: vi.fn(),
  getPosition: vi.fn(),
  getWaveform: vi.fn(),
  isPlaying: false,
  isPaused: false,
  isMonoDestination: false,
  volume: 0.8,
  transportEpoch: 0,
  deps: null as null | {
    onPosition?: (p: PlanPosition) => void;
    onEnded?: () => void;
  },
  created: 0,
  plan: null as SessionPlan | null,
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: authState.user, hydrated: authState.hydrated, logout: vi.fn() }),
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
const setPrefMock = vi.hoisted(() => vi.fn().mockResolvedValue({}));
const claimsMock = vi.hoisted(() => ({
  disclosures: vi.fn().mockResolvedValue({ schema: "fluctara.claim-disclosures.v1", items: [] }),
}));
vi.mock("@/lib/claims-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/claims-api")>();
  return { ...actual, claimsApi: { ...actual.claimsApi, disclosures: claimsMock.disclosures } };
});
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, api: { ...actual.api, setPreferenceProfile: setPrefMock } };
});
vi.mock("@/components/calibration/CalibrationStatus", async () => {
  const { useEffect } = await import("react");
  return {
    CalibrationStatus: ({ onPassport }: { onPassport?: (passport: CalibrationPassport | null) => void }) => {
      useEffect(() => { onPassport?.(passportMock.value); }, [onPassport]);
      return <p>Calibration passport status</p>;
    },
  };
});
vi.mock("@/lib/session-player", () => ({
  createSessionPlayer: (plan: SessionPlan, deps: typeof playerMock.deps) => {
    playerMock.plan = plan;
    playerMock.deps = deps;
    playerMock.created += 1;
    return playerMock;
  },
}));

import PlansPage from "./page";

function position(sceneIndex: number, totalElapsedMs: number): PlanPosition {
  return {
    planId: "alpha-focus-20",
    sceneIndex,
    sceneStartMs: 0,
    sceneElapsedMs: 0,
    totalElapsedMs,
    isInTransition: false,
    transitionProgress: 1,
  };
}

let accountNumber = 0;

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
    const path = String(_url);
    if (path.endsWith("/admissions") && init?.method === "POST") {
      return Response.json({ admission_id: "plan-admission" });
    }
    return Response.json({
      policy: { tier: "FREE", max_duration_s: 1200, sessions_per_week: 3,
        offline_allowed: false, valid_until: null },
      usage: { used: 0, limit: 3, remaining: 3, resets_at: "2026-09-07T00:00:00Z" },
    });
  }));
  router.replace.mockReset();
  // Each test is its own account, so the session store starts from the defaults.
  accountNumber += 1;
  authState.user = { id: `account-${accountNumber}`, email: "a@b.c", display_name: "Tester" };
  authState.hydrated = true;
  playerMock.start.mockReset().mockResolvedValue(undefined);
  playerMock.pause.mockReset().mockResolvedValue(undefined);
  playerMock.resume.mockReset().mockResolvedValue(undefined);
  playerMock.seek.mockReset().mockResolvedValue(null);
  playerMock.stop.mockReset();
  playerMock.dispose.mockReset();
  playerMock.setVolume.mockReset();
  playerMock.setPan.mockReset();
  playerMock.setAmbient.mockReset();
  playerMock.isMonoDestination = false;
  playerMock.deps = null;
  playerMock.created = 0;
  playerMock.plan = null;
  setPrefMock.mockReset().mockResolvedValue({});
  clearLocalPresentationLens();
  claimsMock.disclosures.mockReset().mockResolvedValue({ schema: "fluctara.claim-disclosures.v1", items: [] });
  passportMock.value = null;
});
afterEach(() => { cleanup(); stopPlanSession(); vi.unstubAllGlobals(); });

describe("PlansPage", () => {
  it("redirects to /login when there is no user", () => {
    authState.user = null;
    render(<PlansPage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("waits for hydration before redirecting", () => {
    authState.user = null;
    authState.hydrated = false;
    render(<PlansPage />);
    expect(router.replace).not.toHaveBeenCalled();
    expect(screen.getByText("Loading…")).toBeInTheDocument();
  });

  it("lists every built-in plan and shows the selected description", async () => {
    render(<PlansPage />);
    const select = screen.getByLabelText("Plan") as HTMLSelectElement;
    expect(select.options.length).toBe(4);
    expect(screen.getByText("Warmup → 10 Hz alpha peak → taper")).toBeInTheDocument();
    expect(screen.getByText("Calibration passport status")).toBeInTheDocument();
    await settlePage();
  });

  it("offers alpha tuning only with a measured alpha frequency and plays the tuned plan", async () => {
    const user = userEvent.setup();
    render(<PlansPage />);
    expect(screen.queryByRole("checkbox", { name: /alpha frequency/ })).not.toBeInTheDocument();
    cleanup();
    passportMock.value = parsePassport(fullPassport());
    render(<PlansPage />);
    const tune = await screen.findByRole("checkbox", {
      name: "Tune the 3 alpha scenes to my alpha frequency (10.20 Hz, measured from EEG by the server)",
    });
    await user.click(tune);
    await user.click(screen.getByRole("button", { name: "Start session" }));
    expect(playerMock.plan?.scenes.map((scene) => scene.body.type === "binaural" ? scene.body.beatHz : null))
      .toEqual([10.2, 10.2, 10.2]);
    expect(tune).toBeDisabled();
  });

  // C3 "Studio calibration privacy" covers real withdrawal, including the personal and
  // untuned plans. Reusing the passport fixture here forces an identical post-event
  // anchor and lets us inspect the exact beat frequencies given to the player.
  it("does not reapply a previous tuning choice when the same anchor is read again", async () => {
    const user = userEvent.setup();
    passportMock.value = parsePassport(fullPassport());
    render(<PlansPage />);
    await user.click(await screen.findByRole("checkbox", { name: /alpha frequency/ }));
    await user.click(screen.getByRole("button", { name: "Start session" }));
    const revision = planSessionState().calibrationRevision;
    act(() => announceWithdrawal("PUR-PERSONALISE"));
    await waitFor(() => expect(planSessionState().calibrationRevision).toBeGreaterThan(revision));
    expect(playerMock.dispose).toHaveBeenCalledOnce();
    expect(await screen.findByRole("checkbox", { name: /alpha frequency/ })).not.toBeChecked();
    await user.click(screen.getByRole("button", { name: "Start session" }));
    expect(playerMock.plan?.scenes.map((scene) => scene.body.type === "binaural" ? scene.body.beatHz : null))
      .toEqual([12, 10, 13]);
  });

  // The C3 account switch checks the real tuning control. Keep this local case for a
  // removed catalogue ID, which the live picker cannot select, while an anchor is set.
  it("cannot play a removed plan using a previous alpha choice", async () => {
    const user = userEvent.setup();
    passportMock.value = parsePassport(fullPassport());
    render(<PlansPage />);
    await user.click(await screen.findByRole("checkbox", { name: /alpha frequency/ }));
    act(() => selectPlan("retired-plan"));
    expect(screen.getByText("Unknown plan.")).toBeVisible();
    expect(screen.queryByRole("checkbox", { name: /alpha frequency/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start session" })).not.toBeInTheDocument();
    act(() => selectPlan("alpha-focus-20"));
    expect(await screen.findByRole("button", { name: "Start session" })).toBeEnabled();
  });

  it("plays the plan as authored when the alpha option stays off", async () => {
    const user = userEvent.setup();
    passportMock.value = parsePassport(fullPassport());
    render(<PlansPage />);
    await screen.findByRole("checkbox", { name: /alpha frequency/ });
    await user.click(screen.getByRole("button", { name: "Start session" }));
    expect(playerMock.plan?.scenes.map((scene) => scene.body.type === "binaural" ? scene.body.beatHz : null))
      .toEqual([12, 10, 13]);
  });

  it("starts a session and toggles the transport", async () => {
    const user = userEvent.setup();
    render(<PlansPage />);
    await user.click(screen.getByRole("button", { name: "Start session" }));
    expect(playerMock.created).toBe(1);
    expect(playerMock.setVolume).toHaveBeenCalled();
    expect(playerMock.start).toHaveBeenCalled();
    expect(await screen.findByRole("button", { name: "Stop session" })).toBeInTheDocument();
  });

  it("tracks the live scene, elapsed and next-scene status", async () => {
    const user = userEvent.setup();
    render(<PlansPage />);
    await user.click(screen.getByRole("button", { name: "Start session" }));
    act(() => playerMock.deps?.onPosition?.(position(1, 200_000)));
    // alpha-focus-20 scene 1 is "Alpha peak", followed by "Taper" (the latter
    // shows in both the next-scene card and the scene list).
    expect(screen.getAllByText("Alpha peak").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Taper").length).toBeGreaterThan(0);
    expect(screen.getAllByText("3:20 / 20:00")).toHaveLength(2);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "17");
  });

  it("stops the session and tears the player down", async () => {
    const user = userEvent.setup();
    render(<PlansPage />);
    await user.click(screen.getByRole("button", { name: "Start session" }));
    await user.click(screen.getByRole("button", { name: "Stop session" }));
    expect(playerMock.dispose).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Start session" })).toBeInTheDocument();
  });

  it("resets the transport when the plan ends on its own", async () => {
    const user = userEvent.setup();
    render(<PlansPage />);
    await user.click(screen.getByRole("button", { name: "Start session" }));
    act(() => playerMock.deps?.onEnded?.());
    expect(screen.getByRole("button", { name: "Start session" })).toBeInTheDocument();
  });

  it("switches the selected plan and updates the description", async () => {
    const user = userEvent.setup();
    render(<PlansPage />);
    // The plan picker is enabled while idle; switching it loads the new plan.
    await user.selectOptions(screen.getByLabelText("Plan"), "theta-meditation-40");
    expect(screen.getByText("Deep 6 Hz theta with solfeggio sub-layer")).toBeInTheDocument();
    expect(screen.getByText("528 Hz layer")).toBeInTheDocument();
  });

  it("forwards volume changes to the player", async () => {
    const user = userEvent.setup();
    render(<PlansPage />);
    await user.click(screen.getByRole("button", { name: "Start session" }));
    playerMock.setVolume.mockClear();
    fireEvent.change(screen.getByLabelText("Volume"), { target: { value: "0.5" } });
    // The slider's onChange flows through onVolume → player.setVolume.
    expect(playerMock.setVolume).toHaveBeenCalledWith(0.5);
    expect(screen.getByText("50%")).toBeInTheDocument();
  });

  it("pauses and resumes through accessible transport controls", async () => {
    const user = userEvent.setup();
    render(<PlansPage />);
    await user.click(screen.getByRole("button", { name: "Start session" }));
    await user.click(screen.getByRole("button", { name: "Pause session" }));
    expect(playerMock.pause).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: "Resume session" }));
    expect(playerMock.resume).toHaveBeenCalledTimes(1);
  });

  it("seeks the live engine and exposes a frame-resolution range", async () => {
    const user = userEvent.setup();
    render(<PlansPage />);
    const slider = screen.getByLabelText("Session position") as HTMLInputElement;
    expect(slider).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Start session" }));
    expect(slider).toBeEnabled();
    fireEvent.change(slider, { target: { value: "60000" } });
    expect(playerMock.seek).toHaveBeenCalledWith(60_000);
    expect(Number(slider.step)).toBeCloseTo(1000 / 48_000);
    await settlePage();
  });

  it("applies identity-preserving channel balance", async () => {
    const user = userEvent.setup();
    render(<PlansPage />);
    await user.click(screen.getByRole("button", { name: "Start session" }));
    playerMock.setPan.mockClear();
    fireEvent.change(screen.getByLabelText("Channel balance"), {
      target: { value: "0.5" },
    });
    expect(playerMock.setPan).toHaveBeenCalledWith(0.5);
    expect(screen.getByText("R50")).toBeInTheDocument();
    expect(screen.getByText(/never summed or swapped/)).toBeInTheDocument();
  });

  it("surfaces a start failure and resets", async () => {
    playerMock.start.mockRejectedValueOnce(new Error("Web Audio blocked"));
    const user = userEvent.setup();
    render(<PlansPage />);
    await user.click(screen.getByRole("button", { name: "Start session" }));
    expect(await screen.findByText("Web Audio blocked")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start session" })).toBeInTheDocument();
  });

  it("labels isochronic and noise scenes in the scene list", async () => {
    const user = userEvent.setup();
    render(<PlansPage />);
    await user.selectOptions(screen.getByLabelText("Plan"), "breath-pacer-5");
    expect(screen.getByText("Isochronic · 0.1 Hz")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Plan"), "gamma-focus-30");
    expect(screen.getByText("pink noise")).toBeInTheDocument();
  });

  it("keeps the session playing after the page is left and shows it again on return", async () => {
    const user = userEvent.setup();
    const first = render(<PlansPage />);
    await user.selectOptions(screen.getByLabelText("Plan"), "theta-meditation-40");
    await user.click(screen.getByRole("button", { name: "Start session" }));
    act(() => playerMock.deps?.onPosition?.(position(1, 200_000)));
    first.unmount();
    expect(playerMock.dispose).not.toHaveBeenCalled();
    render(<PlansPage />);
    expect(screen.getByRole("button", { name: "Stop session" })).toBeInTheDocument();
    expect(screen.getByLabelText("Plan")).toHaveValue("theta-meditation-40");
    expect(screen.getByLabelText("Plan")).toBeDisabled();
    expect(screen.getAllByText(/^3:20 \/ /)).toHaveLength(2);
    expect(playerMock.created).toBe(1);
    await user.click(screen.getByRole("button", { name: "Stop session" }));
    expect(playerMock.dispose).toHaveBeenCalledOnce();
  });

  it("keeps the session's background when the page is shown again", async () => {
    const user = userEvent.setup();
    const first = render(<PlansPage />);
    await user.selectOptions(screen.getByLabelText("Optional background"), "procedural-gentle-stream@1.0.0");
    await user.click(screen.getByRole("button", { name: "Start session" }));
    first.unmount();
    playerMock.setAmbient.mockClear();
    render(<PlansPage />);
    expect(screen.getByLabelText("Optional background")).toHaveValue("procedural-gentle-stream@1.0.0");
    expect(playerMock.setAmbient).not.toHaveBeenCalled();
    await settlePage();
  });

  it("stops the session and resets the choices when another account signs in", async () => {
    const user = userEvent.setup();
    const view = render(<PlansPage />);
    fireEvent.change(screen.getByLabelText("Volume"), { target: { value: "0.5" } });
    await user.click(screen.getByRole("button", { name: "Start session" }));
    authState.user = { id: "someone-else", email: "s@b.c", display_name: "Other" };
    view.rerender(<PlansPage />);
    expect(playerMock.dispose).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Start session" })).toBeInTheDocument();
    expect(screen.getByText("80%")).toBeInTheDocument();
    await settlePage();
  });

  it("shows and clears the mono-destination warning across session lifecycle", async () => {
    playerMock.isMonoDestination = true;
    const user = userEvent.setup();
    render(<PlansPage />);
    expect(screen.queryByTestId("mono-destination-warning")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Start session" }));
    expect(await screen.findByTestId("mono-destination-warning")).toHaveTextContent(
      "Mono audio output detected",
    );
    await user.click(screen.getByRole("button", { name: "Stop session" }));
    expect(screen.queryByTestId("mono-destination-warning")).toBeNull();
  });

  it("threads listening admission id and live optional background updates to the session player", async () => {
    const user = userEvent.setup();
    render(<PlansPage />);
    await user.selectOptions(
      screen.getByLabelText("Optional background"),
      "procedural-gentle-stream@1.0.0",
    );
    await user.click(screen.getByRole("button", { name: "Start session" }));
    expect(
      (playerMock.deps as unknown as { listeningAdmissionId?: string })?.listeningAdmissionId,
    ).toBe("plan-admission");
    await user.selectOptions(screen.getByLabelText("Optional background"), "off");
    expect(playerMock.setAmbient).toHaveBeenLastCalledWith(null);
    expect(screen.getByTestId("functional-claim-badge")).toBeInTheDocument();
  });

  it("lets the lock screen pause, resume, seek and stop the same session", async () => {
    type Handler = ((details: MediaSessionActionDetails) => void) | null;
    const handlers = new Map<string, Handler>();
    const session = {
      metadata: null as { init: MediaMetadataInit } | null,
      playbackState: "none" as MediaSessionPlaybackState,
      setActionHandler: (action: string, handler: Handler) => {
        handlers.set(action, handler);
      },
      setPositionState: vi.fn(),
    };
    const fire = (action: string, details: Partial<MediaSessionActionDetails> = {}) =>
      handlers.get(action)?.({ action, ...details } as MediaSessionActionDetails);
    Object.defineProperty(navigator, "mediaSession", { configurable: true, value: session });
    vi.stubGlobal("MediaMetadata", class { constructor(readonly init: MediaMetadataInit) {} });
    try {
      const user = userEvent.setup();
      render(<PlansPage />);
      expect(handlers.size).toBe(0);
      await user.click(screen.getByRole("button", { name: "Start session" }));
      expect(session.metadata?.init).toEqual({ title: PLAN_CATALOGUE[0].name, artist: "Fluctara" });
      expect(session.playbackState).toBe("playing");
      expect(session.setPositionState).toHaveBeenLastCalledWith({ duration: 1200, position: 0, playbackRate: 1 });
      await act(async () => fire("pause"));
      expect(playerMock.pause).toHaveBeenCalledOnce();
      expect(session.playbackState).toBe("paused");
      await act(async () => fire("pause"));
      expect(playerMock.pause).toHaveBeenCalledOnce();
      await act(async () => fire("play"));
      expect(playerMock.resume).toHaveBeenCalledOnce();
      await act(async () => fire("play"));
      expect(playerMock.resume).toHaveBeenCalledOnce();
      await act(async () => fire("seekto", { seekTime: 61.25 }));
      expect(playerMock.seek).toHaveBeenCalledWith(61250);
      act(() => fire("stop"));
      expect(playerMock.dispose).toHaveBeenCalled();
      expect(screen.getByRole("button", { name: "Start session" })).toBeInTheDocument();
      expect(session.metadata).toBeNull();
      expect(session.playbackState).toBe("none");
    } finally {
      Reflect.deleteProperty(navigator, "mediaSession");
    }
  });

  it("offers the secondary-sink tactile stem during active plan playback on setSinkId-capable browsers", async () => {
    const secondarySetSink = vi.fn().mockResolvedValue(undefined);
    class SinkAudioContext {
      state = "running";
      currentTime = 0;
      destination = { maxChannelCount: 2 };
      setSinkId(id: string) {
        return secondarySetSink(id);
      }
      resume() {
        return Promise.resolve();
      }
      close() {
        return Promise.resolve();
      }
      createOscillator() {
        return {
          type: "sine",
          frequency: { value: 50, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), cancelScheduledValues: vi.fn() },
          connect: vi.fn(),
          start: vi.fn(),
          stop: vi.fn(),
        };
      }
      createGain() {
        return {
          gain: { value: 0, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), cancelScheduledValues: vi.fn() },
          connect: vi.fn(),
        };
      }
      createBiquadFilter() {
        return {
          type: "lowpass",
          frequency: { value: 80 },
          Q: { value: 0.707 },
          connect: vi.fn(),
        };
      }
    }
    vi.stubGlobal("AudioContext", SinkAudioContext);
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        enumerateDevices: async () => [
          { kind: "audiooutput", deviceId: "shaker-plan", label: "Plan Tactile Transducer" },
        ],
      },
    });
    try {
      const user = userEvent.setup();
      render(<PlansPage />);
      expect(
        await screen.findByRole("option", { name: "Plan Tactile Transducer" }),
      ).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Start session" }));
      act(() => {
        playerMock.deps?.onPosition?.(position(0, 1000));
      });
      const panel = screen.getByRole("region", { name: /Body-worn tactile stem/ });
      for (const box of panel.querySelectorAll('input[type="checkbox"]')) {
        fireEvent.click(box);
      }
      await user.click(screen.getByRole("button", { name: "Start tactile stem" }));
      expect(secondarySetSink).toHaveBeenCalledWith("shaker-plan");
    } finally {
      Reflect.deleteProperty(navigator, "mediaDevices");
    }
  });

  it("gates instrumentation panel on lens, preserves EvidencePill, and keeps plan playing across lens switches", async () => {
    const user = userEvent.setup();
    render(<PlansPage />);

    // Contemplative default: EvidencePill visible, instrumentation panel hidden
    expect(document.querySelector("[data-evidence]")).toBeInTheDocument();
    expect(screen.queryByTestId("plans-instrumentation-panel")).not.toBeInTheDocument();

    // Start plan playback
    await user.click(screen.getByRole("button", { name: "Start session" }));
    act(() => {
      playerMock.deps?.onPosition?.(position(0, 1000));
    });

    // Switch to Instrumentation mid-playback
    await user.click(screen.getByRole("radio", { name: "Instrumentation" }));
    const panel = screen.getByTestId("plans-instrumentation-panel");
    expect(panel).toBeInTheDocument();
    expect(panel).toHaveTextContent("Uncalibrated");
    expect(panel).toHaveTextContent("Unmeasured");
    expect(panel).toHaveTextContent("None attached");
    expect(document.querySelector("[data-evidence]")).toBeInTheDocument();
    expect(playerMock.stop).not.toHaveBeenCalled();
    expect(playerMock.dispose).not.toHaveBeenCalled();
    expect(setPrefMock).toHaveBeenCalledWith({ presentation_lens: "instrumentation" });

    // Switch back to Contemplative
    await user.click(screen.getByRole("radio", { name: "Contemplative" }));
    expect(screen.queryByTestId("plans-instrumentation-panel")).not.toBeInTheDocument();
    expect(document.querySelector("[data-evidence]")).toBeInTheDocument();
    expect(playerMock.stop).not.toHaveBeenCalled();
  });

  it("displays today's 90-minute BRAC and solar timetable below the plan controls", async () => {
    const { api } = await import("@/lib/api");
    const spy = vi.spyOn(api, "scheduleWeek").mockResolvedValueOnce({
      week_start: "2026-06-15",
      time_zone: "Europe/Bratislava",
      reminder_delivery: "calendar_export",
      disclaimer: "Optional.",
      evaluation_route: "/experiments",
      slots: [],
      rules: [],
      signals: { hrv_declining: null, rhr_rising: null, high_activity: null },
      ultradian_days: [
        {
          day: "2026-06-15",
          solar_day: null,
          brac_blocks: [
            {
              cycle_index: 1,
              phase: "focus",
              start: "2026-06-15T07:00:00+02:00",
              end: "2026-06-15T08:30:00+02:00",
              duration_minutes: 90,
              solar_window: "morning_daylight",
            },
            {
              cycle_index: 0,
              phase: "wind_down",
              start: "2026-06-15T22:00:00+02:00",
              end: "2026-06-15T23:00:00+02:00",
              duration_minutes: 60,
              solar_window: "after_sunset",
            },
          ],
        },
      ],
    });
    try {
      render(<PlansPage />);
      const timetable = await screen.findByTestId("ultradian-timetable");
      expect(timetable).toHaveAttribute("data-mode", "today");
      expect(timetable.textContent).toContain("07:00–08:30");
      expect(timetable.textContent).toContain("22:00–23:00");
    } finally {
      spy.mockRestore();
    }
  });
});
