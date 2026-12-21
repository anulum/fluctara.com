// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the /plans session that outlives its page
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { announceWithdrawal } from "./privacy-choice";
import { activeAudioSession, commandAudioSession } from "./audio-session-bus";
import type { AmbientPlanConfigV1 } from "./ambient/bed-adapter";
import type { ListeningClient, ListeningLease } from "./listening-client";
import { getBuiltInPlan, PLAN_CATALOGUE, type SessionPlan } from "./session-plans";
import type { PlanPosition } from "./session-timeline";

interface PlayerDeps {
  listeningAdmissionId?: string;
  onPosition: (position: PlanPosition) => void;
  onAmbientStatus: (status: unknown) => void;
  onAmbientAdmission: (admission: unknown) => void;
  onEnded: () => void;
}

const players = vi.hoisted(() => ({
  made: [] as { plan: unknown; deps: unknown; player: Record<string, unknown> }[],
  next: null as null | ((deps: unknown) => Record<string, unknown>),
}));

vi.mock("./session-player", () => ({
  createSessionPlayer: (plan: unknown, deps: unknown) => {
    const player = players.next ? players.next(deps) : {};
    players.made.push({ plan, deps, player });
    return player;
  },
}));

import {
  adoptPlanSession,
  planSessionState,
  PLAN_SESSION_HREF,
  seekPlanSession,
  selectPlan,
  setPlanAlphaTuning,
  setPlanAmbient,
  setPlanBalance,
  setPlanVolume,
  startPlanSession,
  stopPlanSession,
  subscribePlanSession,
  togglePlanPause,
  usePlanSession,
} from "./plan-session";

function fakePlayer(overrides: Record<string, unknown> = {}) {
  return {
    start: vi.fn().mockResolvedValue(undefined),
    pause: vi.fn().mockResolvedValue(undefined),
    resume: vi.fn().mockResolvedValue(undefined),
    seek: vi.fn().mockResolvedValue(null),
    dispose: vi.fn(),
    setVolume: vi.fn(),
    setPan: vi.fn(),
    setAmbient: vi.fn(),
    isMonoDestination: false,
    ...overrides,
  };
}

function fakeLease(overrides: Partial<Record<"cancel" | "started", () => Promise<void>>> = {}) {
  return {
    admissionId: "admission-1",
    cancel: vi.fn(overrides.cancel ?? (async () => undefined)),
    started: vi.fn(overrides.started ?? (async () => undefined)),
  };
}

function client(local: (intent: string, planId: string, durationS: number) => Promise<unknown>) {
  const fn = vi.fn(local);
  return { local: fn, listening: { local: fn } as unknown as ListeningClient };
}

const plan = getBuiltInPlan(PLAN_CATALOGUE[0].id) as SessionPlan;
const AMBIENT = { version: 1, source: { source_id: "gentle-stream", source_version: "1.0.0" }, gainDb: -18 } as unknown as AmbientPlanConfigV1;
let account = 0;

function latest() {
  const made = players.made.at(-1);
  return { player: made?.player as ReturnType<typeof fakePlayer>, deps: made?.deps as PlayerDeps, plan: made?.plan as SessionPlan };
}

const position = (totalElapsedMs: number): PlanPosition => ({
  planId: plan.id, sceneIndex: 0, sceneStartMs: 0, sceneElapsedMs: totalElapsedMs, totalElapsedMs,
  isInTransition: false, transitionProgress: 1,
});

beforeEach(() => {
  account += 1;
  players.made = [];
  players.next = () => fakePlayer();
  adoptPlanSession(`account-${account}`);
});
afterEach(() => {
  cleanup();
  stopPlanSession();
  Reflect.deleteProperty(navigator, "mediaSession");
});

describe("plan session choices", () => {
  it("starts from the defaults for each account and keeps choices while it stays", () => {
    expect(planSessionState()).toMatchObject({
      accountId: `account-${account}`, planId: PLAN_CATALOGUE[0].id, tuneAlpha: false, volume: 0.8, balance: 0,
      ambient: null, running: false, error: null,
    });
    selectPlan(PLAN_CATALOGUE[1].id);
    setPlanAlphaTuning(true);
    setPlanVolume(0.4);
    setPlanBalance(-0.2);
    setPlanAmbient(AMBIENT);
    const kept = planSessionState();
    adoptPlanSession(`account-${account}`);
    expect(planSessionState()).toBe(kept);
    expect(kept).toMatchObject({ planId: PLAN_CATALOGUE[1].id, tuneAlpha: true, volume: 0.4, balance: -0.2, ambient: AMBIENT });
    adoptPlanSession("someone-else");
    expect(planSessionState()).toMatchObject({ accountId: "someone-else", planId: PLAN_CATALOGUE[0].id, volume: 0.8, ambient: null });
  });

  it("tells listeners of each change until they stop listening", () => {
    const listener = vi.fn();
    const unsubscribe = subscribePlanSession(listener);
    setPlanVolume(0.5);
    expect(listener).toHaveBeenCalledOnce();
    unsubscribe();
    setPlanVolume(0.6);
    expect(listener).toHaveBeenCalledOnce();
  });
});

describe("a plan session", () => {
  // C3 "Studio calibration privacy" verifies a real delayed admission and server cancellation.
  // Use the existing controllable lease here to replay the stale start with the same revision
  // after reselecting tuning, and to check that no player is even constructed.
  it("cancels a late tuned admission after personalisation withdrawal and rejects stale restarts", async () => {
    setPlanAlphaTuning(true);
    const revision = planSessionState().calibrationRevision;
    let admit: (lease: unknown) => void = () => undefined;
    const late = fakeLease();
    const pending = startPlanSession(
      client(() => new Promise((resolve) => { admit = resolve; })).listening, plan, revision,
    );
    announceWithdrawal("PUR-PERSONALISE");
    await waitFor(() => expect(planSessionState().tuneAlpha).toBe(false));
    expect(planSessionState().running).toBe(false);
    admit(late);
    await pending;
    expect(late.cancel).toHaveBeenCalledOnce();
    setPlanAlphaTuning(true);
    await startPlanSession(client(async () => fakeLease()).listening, plan, revision);
    expect(players.made).toHaveLength(0);
  });

  // C3 also keeps an actual untuned session playing. The player double distinguishes
  // uninterrupted playback from disposal and recreation behind an unchanged transport bar.
  it("preserves an untuned plan when tuning was selected for an earlier plan", async () => {
    setPlanAlphaTuning(true);
    await startPlanSession(client(async () => fakeLease()).listening, plan);
    announceWithdrawal("PUR-BIOMETRIC");
    await waitFor(() => expect(planSessionState().tuneAlpha).toBe(false));
    expect(planSessionState().running).toBe(true);
    expect(latest().player.dispose).not.toHaveBeenCalled();
  });

  it("plays the given plan with the chosen sound and holds the shared controls with a way back", async () => {
    const lease = fakeLease();
    const { listening, local } = client(async () => lease);
    setPlanVolume(0.5);
    setPlanBalance(0.25);
    setPlanAmbient(AMBIENT);
    players.next = () => fakePlayer({ isMonoDestination: true });
    await startPlanSession(listening, plan);
    expect(local).toHaveBeenCalledWith(expect.any(String), plan.id, 1200);
    const { player, deps, plan: played } = latest();
    expect(played).toEqual({ ...plan, ambient: AMBIENT });
    expect(deps.listeningAdmissionId).toBe("admission-1");
    expect(player.setVolume).toHaveBeenCalledWith(0.5);
    expect(player.setPan).toHaveBeenCalledWith(0.25);
    expect(player.start).toHaveBeenCalledOnce();
    expect(lease.started).toHaveBeenCalledOnce();
    expect(planSessionState()).toMatchObject({ running: true, paused: false, monoDestination: true });
    expect(activeAudioSession()).toMatchObject({
      view: { title: plan.name, playing: true, positionS: 0, durationS: 1200 }, canPlay: true, canSeek: true, href: PLAN_SESSION_HREF,
    });
    deps.onPosition(position(65_400));
    deps.onAmbientStatus({ state: "playing" });
    deps.onAmbientAdmission({ outcome: "admitted" });
    expect(planSessionState()).toMatchObject({ ambientStatus: { state: "playing" }, ambientAdmission: { outcome: "admitted" } });
    expect(activeAudioSession()?.view.positionS).toBe(65);
    setPlanAmbient(null);
    expect(player.setAmbient).toHaveBeenLastCalledWith(null);
    expect(planSessionState()).toMatchObject({ ambient: null, ambientStatus: null, ambientAdmission: null });
    deps.onEnded();
    expect(player.dispose).toHaveBeenCalledOnce();
    expect(lease.cancel).toHaveBeenCalledOnce();
    expect(planSessionState()).toMatchObject({ running: false, position: null, monoDestination: false, volume: 0.5 });
    expect(activeAudioSession()).toBeNull();
  });

  it("ignores a second start while one starts or plays, and a start receipt that fails", async () => {
    let admit: (lease: ListeningLease) => void = () => undefined;
    const { listening, local } = client(() => new Promise((resolve) => { admit = resolve as typeof admit; }));
    const first = startPlanSession(listening, plan);
    await startPlanSession(listening, plan);
    expect(local).toHaveBeenCalledOnce();
    const lease = fakeLease({ started: async () => { throw new Error("receipt offline"); } });
    admit(lease as unknown as ListeningLease);
    await first;
    expect(lease.started).toHaveBeenCalledOnce();
    await waitFor(() => expect(planSessionState()).toMatchObject({ running: true, error: null }));
    await startPlanSession(listening, plan);
    expect(players.made).toHaveLength(1);
  });

  it("drives the session from the bar and the lock screen", async () => {
    type Handler = ((details: MediaSessionActionDetails) => void) | null;
    const handlers = new Map<string, Handler>();
    Object.defineProperty(navigator, "mediaSession", {
      configurable: true,
      value: { metadata: null, playbackState: "none", setActionHandler: (a: string, h: Handler) => handlers.set(a, h), setPositionState: vi.fn() },
    });
    await startPlanSession(client(async () => fakeLease()).listening, plan);
    const { player } = latest();
    const id = activeAudioSession()?.id ?? -1;
    commandAudioSession(id, "play");
    expect(player.resume).not.toHaveBeenCalled();
    commandAudioSession(id, "pause");
    expect(player.pause).toHaveBeenCalledOnce();
    await waitFor(() => expect(planSessionState().paused).toBe(true));
    commandAudioSession(id, "pause");
    expect(player.pause).toHaveBeenCalledOnce();
    commandAudioSession(id, "play");
    expect(player.resume).toHaveBeenCalledOnce();
    await waitFor(() => expect(planSessionState().paused).toBe(false));
    handlers.get("seekto")?.({ action: "seekto", seekTime: 61.25 } as MediaSessionActionDetails);
    expect(player.seek).toHaveBeenCalledWith(61_250);
    await waitFor(() => expect(planSessionState().seeking).toBe(false));
    commandAudioSession(id, "stop");
    expect(player.dispose).toHaveBeenCalledOnce();
    expect(planSessionState().running).toBe(false);
  });

  it("keeps the listening intent after a failure before admission and reports it", async () => {
    const { listening, local } = client(vi.fn()
      .mockRejectedValueOnce(new Error("Weekly sessions used"))
      .mockRejectedValueOnce("offline")
      .mockResolvedValueOnce(fakeLease()));
    await startPlanSession(listening, plan);
    expect(planSessionState()).toMatchObject({ running: false, error: "Weekly sessions used" });
    expect(activeAudioSession()).toBeNull();
    await startPlanSession(listening, plan);
    expect(planSessionState().error).toBe("Could not start the session");
    await startPlanSession(listening, plan);
    expect(planSessionState()).toMatchObject({ running: true, error: null });
    const intents = local.mock.calls.map(([intent]) => intent);
    expect(new Set(intents).size).toBe(1);
  });

  it("stops and releases the admission when the player cannot start", async () => {
    const lease = fakeLease({ cancel: async () => { throw new Error("cancel failed"); }, started: async () => { throw new Error("late"); } });
    players.next = () => fakePlayer({ start: vi.fn().mockRejectedValue(new Error("Web Audio blocked")) });
    await startPlanSession(client(async () => lease).listening, plan);
    expect(planSessionState()).toMatchObject({ running: false, error: "Web Audio blocked" });
    expect(lease.cancel).toHaveBeenCalledOnce();
    expect(lease.started).not.toHaveBeenCalled();
    expect(latest().player.dispose).toHaveBeenCalledOnce();
  });

  it("releases an admission that arrives after Stop and ignores a start that finishes after it", async () => {
    let admit: (lease: unknown) => void = () => undefined;
    const late = fakeLease({ cancel: async () => { throw new Error("gone"); } });
    const pending = startPlanSession(client(() => new Promise((resolve) => { admit = resolve; })).listening, plan);
    stopPlanSession();
    admit(late);
    await pending;
    expect(late.cancel).toHaveBeenCalledOnce();
    expect(players.made).toHaveLength(0);

    let begin: () => void = () => undefined;
    const lease = fakeLease();
    players.next = () => fakePlayer({ start: vi.fn(() => new Promise<void>((resolve) => { begin = resolve; })), isMonoDestination: true });
    const starting = startPlanSession(client(async () => lease).listening, plan);
    await waitFor(() => expect(players.made).toHaveLength(1));
    stopPlanSession();
    begin();
    await starting;
    expect(lease.started).not.toHaveBeenCalled();
    expect(planSessionState().monoDestination).toBe(false);

    let refuse: (error: unknown) => void = () => undefined;
    const doomed = startPlanSession(client(() => new Promise((_, reject) => { refuse = reject; })).listening, plan);
    stopPlanSession();
    refuse(new Error("too late"));
    await doomed;
    expect(planSessionState()).toMatchObject({ running: false, error: null });
  });

  it("disposes a player whose construction stopped the start, and never starts it", async () => {
    // A report made while the player is built reaches listeners before the session
    // owns the player; a listener that stops the session must stop this start too.
    const lease = fakeLease();
    const built = fakePlayer();
    players.next = (deps) => {
      (deps as PlayerDeps).onAmbientStatus({ state: "error", message: "refused while built" });
      return built;
    };
    const stopOnReport = subscribePlanSession(() => {
      const status = planSessionState().ambientStatus as { message?: string } | null;
      if (status?.message === "refused while built") stopPlanSession();
    });
    await startPlanSession(client(async () => lease).listening, plan);
    stopOnReport();
    expect(built.dispose).toHaveBeenCalledOnce();
    expect(built.start).not.toHaveBeenCalled();
    expect(built.setVolume).not.toHaveBeenCalled();
    expect(lease.cancel).toHaveBeenCalledOnce();
    expect(lease.started).not.toHaveBeenCalled();
    expect(planSessionState().running).toBe(false);
  });

  it("reports transport failures and leaves the pause state of a session stopped meanwhile", async () => {
    await togglePlanPause();
    await seekPlanSession(1000);
    setPlanVolume(0.3);
    setPlanAmbient(AMBIENT);
    expect(players.made).toHaveLength(0);
    let release: () => void = () => undefined;
    players.next = () => fakePlayer({
      pause: vi.fn()
        .mockRejectedValueOnce(new Error("Context lost"))
        .mockRejectedValueOnce("odd")
        .mockImplementationOnce(() => new Promise<void>((resolve) => { release = resolve; })),
      seek: vi.fn().mockRejectedValueOnce(new Error("Seek refused")).mockRejectedValueOnce(42),
      setAmbient: undefined,
    });
    await startPlanSession(client(async () => fakeLease()).listening, plan);
    await togglePlanPause();
    expect(planSessionState()).toMatchObject({ paused: false, error: "Context lost" });
    await togglePlanPause();
    expect(planSessionState().error).toBe("Could not change playback state");
    const seeking = seekPlanSession(5000);
    expect(planSessionState().seeking).toBe(true);
    await seeking;
    expect(planSessionState()).toMatchObject({ seeking: false, error: "Seek refused" });
    await seekPlanSession(5000);
    expect(planSessionState().error).toBe("Could not seek the session");
    vi.mocked(latest().player.setPan).mockImplementationOnce(() => { throw new Error("Balance refused"); });
    setPlanBalance(0.5);
    expect(planSessionState()).toMatchObject({ balance: 0.5, error: "Balance refused" });
    vi.mocked(latest().player.setPan).mockImplementationOnce(() => { throw "odd"; });
    setPlanBalance(0.6);
    expect(planSessionState().error).toBe("Could not change channel balance");
    setPlanAmbient(AMBIENT);
    expect(planSessionState().ambient).toBe(AMBIENT);
    const pausing = togglePlanPause();
    stopPlanSession();
    release();
    await pausing;
    expect(planSessionState()).toMatchObject({ running: false, paused: false });
  });
});

describe("usePlanSession", () => {
  it("shows the defaults until the store belongs to the account, then follows it", () => {
    setPlanVolume(0.2);
    const hook = renderHook(({ id }) => usePlanSession(id), { initialProps: { id: null as string | null } });
    expect(hook.result.current.volume).toBe(0.8);
    expect(planSessionState().volume).toBe(0.2);
    hook.rerender({ id: `account-${account}` });
    expect(hook.result.current.volume).toBe(0.2);
    act(() => setPlanVolume(0.7));
    expect(hook.result.current.volume).toBe(0.7);
    hook.rerender({ id: "next-account" });
    expect(hook.result.current).toMatchObject({ accountId: "next-account", volume: 0.8 });
    function Probe() {
      return createElement("span", null, String(usePlanSession("next-account").accountId));
    }
    expect(renderToString(createElement(Probe))).toBe("<span>null</span>");
  });
});
