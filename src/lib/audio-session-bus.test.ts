// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the shared listening-session controls
import { act, cleanup, renderHook } from "@testing-library/react";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  activeAudioSession,
  claimAudioSession,
  commandAudioSession,
  endEveryAudioSession,
  onAudioSessionsEnded,
  pauseEveryAudioSession,
  subscribeAudioSession,
  useActiveAudioSession,
  useAudioSession,
  type AudioSessionClaim,
} from "./audio-session-bus";
import type { MediaSessionActions, MediaSessionView } from "./media-session";

type Handler = ((details: MediaSessionActionDetails) => void) | null;

class FakeSession {
  metadata: { init: MediaMetadataInit } | null = null;
  playbackState: MediaSessionPlaybackState = "none";
  handlers = new Map<string, Handler>();
  positions: MediaPositionState[] = [];
  unsupported = new Set<string>(["stop"]);
  setActionHandler(action: string, handler: Handler): void {
    if (this.unsupported.has(action)) throw new TypeError(`${action} is not supported`);
    this.handlers.set(action, handler);
  }
  setPositionState(state: MediaPositionState): void {
    this.positions.push(state);
  }
  fire(action: string, details: Partial<MediaSessionActionDetails> = {}): void {
    this.handlers.get(action)?.({ action, ...details } as MediaSessionActionDetails);
  }
}

class FakeMetadata {
  constructor(readonly init: MediaMetadataInit) {}
}

function actions() {
  return { play: vi.fn(), pause: vi.fn(), stop: vi.fn(), seekTo: vi.fn() } satisfies MediaSessionActions;
}

const view = (overrides: Partial<MediaSessionView> = {}): MediaSessionView => ({
  title: "Deep focus", playing: true, positionS: 12.7, durationS: 600, ...overrides,
});

function installSession(stopSupported = false): FakeSession {
  const session = new FakeSession();
  if (stopSupported) session.unsupported.clear();
  Object.defineProperty(navigator, "mediaSession", { configurable: true, value: session });
  return session;
}

const held: AudioSessionClaim[] = [];
function claim(state: MediaSessionView, act: MediaSessionActions, href: string | null = null): AudioSessionClaim {
  const claimed = claimAudioSession(state, act, href);
  held.push(claimed);
  return claimed;
}

beforeEach(() => vi.stubGlobal("MediaMetadata", FakeMetadata));
afterEach(() => {
  cleanup();
  for (const claimed of held.splice(0)) claimed.release();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "mediaSession");
});

describe("shared session controls", () => {
  it("publishes the holder in whole seconds and withdraws everything on release", () => {
    const session = installSession();
    expect(activeAudioSession()).toBeNull();
    const first = claim(view(), actions());
    expect(activeAudioSession()).toMatchObject({
      view: { title: "Deep focus", playing: true, positionS: 12, durationS: 600 },
      canPlay: true,
      canSeek: true,
    });
    expect(session.metadata?.init.title).toBe("Deep focus");
    expect(session.positions).toEqual([{ duration: 600, position: 12, playbackRate: 1 }]);
    first.release();
    expect(activeAudioSession()).toBeNull();
    expect(session.metadata).toBeNull();
    expect(session.playbackState).toBe("none");
    expect(session.handlers.get("play")).toBeNull();
  });

  it("tells listeners once per elapsed second and stops telling after unsubscribing", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeAudioSession(listener);
    const act = actions();
    const claimed = claim(view(), act);
    expect(listener).toHaveBeenCalledTimes(1);
    claimed.update(view({ positionS: 12.95 }), act);
    expect(listener).toHaveBeenCalledTimes(1);
    claimed.update(view({ positionS: 13.01 }), act);
    expect(listener).toHaveBeenCalledTimes(2);
    claimed.update(view({ positionS: 13.5, playing: false }), act);
    expect(listener).toHaveBeenCalledTimes(3);
    claimed.update(view({ positionS: 13.5, playing: false, durationS: 900 }), act);
    expect(listener).toHaveBeenCalledTimes(4);
    const night = view({ positionS: 13.5, playing: false, durationS: 900, title: "Night" });
    claimed.update(night, act);
    expect(listener).toHaveBeenCalledTimes(5);
    claimed.update(night, { pause: act.pause, stop: act.stop });
    expect(listener).toHaveBeenCalledTimes(6);
    claimed.update(night, { pause: act.pause, stop: act.stop, seekTo: act.seekTo });
    expect(listener).toHaveBeenCalledTimes(7);
    expect(activeAudioSession()).toMatchObject({ canPlay: false, canSeek: true, view: { title: "Night", playing: false } });
    unsubscribe();
    claimed.release();
    expect(listener).toHaveBeenCalledTimes(7);
  });

  it("gives the controls to the newest claim and back to the one before when it ends", () => {
    const session = installSession(true);
    const older = actions();
    const newer = actions();
    const first = claim(view({ title: "Morning plan", playing: false }), older);
    const stalePause = session.handlers.get("pause");
    const second = claim(view({ title: "Tone", playing: false }), newer);
    expect(session.metadata?.init.title).toBe("Tone");
    stalePause?.({ action: "pause" } as MediaSessionActionDetails);
    expect(older.pause).not.toHaveBeenCalled();
    session.fire("stop");
    expect(newer.stop).toHaveBeenCalledOnce();
    first.update(view({ title: "Morning plan", playing: false, positionS: 40 }), older);
    expect(activeAudioSession()?.view.title).toBe("Tone");
    second.release();
    expect(session.metadata?.init.title).toBe("Morning plan");
    expect(activeAudioSession()?.view.positionS).toBe(40);
    session.fire("pause");
    expect(older.pause).toHaveBeenCalledOnce();
    const third = claim(view({ title: "Preview", playing: false }), newer);
    first.release();
    expect(activeAudioSession()?.view.title).toBe("Preview");
    third.release();
    expect(activeAudioSession()).toBeNull();
  });

  it("plays one session at a time: a session that starts or resumes pauses the others and holds the controls", () => {
    const plan = actions();
    const tone = actions();
    const live = { pause: vi.fn(() => { throw new Error("already fading"); }), stop: vi.fn() };
    const planClaim = claim(view({ title: "Morning plan" }), plan);
    const liveClaim = claim(view({ title: "Vagal rhythm" }), live);
    expect(plan.pause).toHaveBeenCalledOnce();
    liveClaim.release();
    planClaim.update(view({ title: "Morning plan", playing: false }), plan);
    const toneClaim = claim(view({ title: "Tone" }), tone);
    expect(plan.pause).toHaveBeenCalledOnce();
    planClaim.update(view({ title: "Morning plan", playing: true }), plan);
    expect(tone.pause).toHaveBeenCalledOnce();
    expect(activeAudioSession()?.view.title).toBe("Morning plan");
    toneClaim.update(view({ title: "Tone", playing: false }), tone);
    planClaim.update(view({ title: "Morning plan", playing: true, positionS: 20 }), plan);
    expect(tone.pause).toHaveBeenCalledOnce();
    expect(live.pause).not.toHaveBeenCalled();
  });

  it("pauses every playing session for a measurement and says whether one played", () => {
    expect(pauseEveryAudioSession()).toBe(false);
    const quiet = actions();
    const failing = { pause: vi.fn(() => { throw new Error("gone"); }), stop: vi.fn() };
    const playing = actions();
    claim(view({ title: "Paused plan", playing: false }), quiet);
    claim(view({ title: "Broken" }), failing);
    claim(view({ title: "Playing" }), playing);
    failing.pause.mockClear();
    expect(pauseEveryAudioSession()).toBe(true);
    expect(failing.pause).toHaveBeenCalledOnce();
    expect(playing.pause).toHaveBeenCalledOnce();
    expect(quiet.pause).not.toHaveBeenCalled();
  });

  it("ignores updates and releases from a claim that has already ended", () => {
    const act = actions();
    const ended = claim(view({ title: "Ended" }), act);
    ended.release();
    const current = claim(view({ title: "Current" }), act);
    ended.update(view({ title: "Ended again" }), act);
    ended.release();
    expect(activeAudioSession()?.view.title).toBe("Current");
    current.release();
  });

  it("carries out bar commands only for the session that holds the controls", () => {
    const live = { pause: vi.fn(), stop: vi.fn() };
    const full = actions();
    const first = claim(view(), full);
    const firstId = activeAudioSession()?.id ?? -1;
    commandAudioSession(firstId, "pause");
    commandAudioSession(firstId, "play");
    commandAudioSession(firstId, "stop");
    expect(full.pause).toHaveBeenCalledOnce();
    expect(full.play).toHaveBeenCalledOnce();
    expect(full.stop).toHaveBeenCalledOnce();
    const second = claim(view({ title: "Vagal rhythm" }), live);
    const secondId = activeAudioSession()?.id ?? -1;
    commandAudioSession(firstId, "stop");
    expect(full.stop).toHaveBeenCalledOnce();
    commandAudioSession(secondId, "play");
    commandAudioSession(secondId, "pause");
    expect(live.pause).toHaveBeenCalledOnce();
    second.release();
    first.release();
    commandAudioSession(firstId, "stop");
    expect(full.stop).toHaveBeenCalledOnce();
  });

  it("names the page a session returns to and ends every session newest first", () => {
    const order: string[] = [];
    const offRemoved = onAudioSessionsEnded(() => order.push("removed"));
    offRemoved();
    const offThrowing = onAudioSessionsEnded(() => {
      order.push("throwing-store");
      throw new Error("store cleanup boom");
    });
    const offStore = onAudioSessionsEnded(() => order.push("store"));
    const bar = claim(view({ title: "Bar only" }), { pause: vi.fn(), stop: () => order.push("bar") });
    claim(view({ title: "Plan" }), { pause: vi.fn(), stop: () => order.push("plan") }, "/plans");
    expect(activeAudioSession()?.href).toBe("/plans");
    claim(view({ title: "Broken" }), { pause: vi.fn(), stop: () => { order.push("broken"); throw new Error("already gone"); } });
    expect(activeAudioSession()?.href).toBeNull();
    endEveryAudioSession();
    offThrowing();
    offStore();
    expect(order).toEqual(["broken", "plan", "bar", "throwing-store", "store"]);
    bar.release();
    expect(activeAudioSession()?.view.title).toBe("Broken");
  });

  it("keeps the bar's session without a Media Session API", () => {
    const claimed = claim(view(), actions());
    expect(activeAudioSession()?.view.title).toBe("Deep focus");
    claimed.update(view({ positionS: 20 }), actions());
    expect(activeAudioSession()?.view.positionS).toBe(20);
  });

  it("forwards lock-screen seeks to the holder only while it can seek", () => {
    const session = installSession();
    const act = actions();
    const claimed = claim(view(), act);
    session.fire("seekto", { seekTime: 30 });
    session.fire("play");
    expect(act.seekTo).toHaveBeenCalledWith(30);
    expect(act.play).toHaveBeenCalledOnce();
    const staleSeek = session.handlers.get("seekto");
    const stalePlay = session.handlers.get("play");
    claimed.update(view(), { pause: act.pause, stop: act.stop });
    expect(session.handlers.get("seekto")).toBeNull();
    expect(session.handlers.get("play")).toBeNull();
    staleSeek?.({ action: "seekto", seekTime: 5 } as MediaSessionActionDetails);
    stalePlay?.({ action: "play" } as MediaSessionActionDetails);
    expect(act.seekTo).toHaveBeenCalledOnce();
    expect(act.play).toHaveBeenCalledOnce();
  });
});

describe("useActiveAudioSession", () => {
  it("follows the holder in a component and renders nothing on the server", () => {
    const hook = renderHook(() => useActiveAudioSession());
    expect(hook.result.current).toBeNull();
    let claimed: AudioSessionClaim | undefined;
    act(() => {
      claimed = claim(view(), actions());
    });
    expect(hook.result.current?.view.title).toBe("Deep focus");
    act(() => claimed?.release());
    expect(hook.result.current).toBeNull();
    hook.unmount();
    function Probe() {
      return createElement("span", null, useActiveAudioSession() === null ? "none" : "some");
    }
    const kept = claim(view(), actions());
    expect(renderToString(createElement(Probe))).toBe("<span>none</span>");
    kept.release();
  });
});

describe("useAudioSession", () => {
  it("does nothing to the lock screen without a media session", () => {
    const act = actions();
    const hook = renderHook(() => useAudioSession(view(), act));
    expect(activeAudioSession()?.view.title).toBe("Deep focus");
    hook.unmount();
    expect(activeAudioSession()).toBeNull();
  });

  it("binds once per title, follows the latest actions and position, and withdraws on null", () => {
    const session = installSession();
    const first = actions();
    const hook = renderHook(({ state, act }) => useAudioSession(state, act), {
      initialProps: { state: null as MediaSessionView | null, act: first },
    });
    expect(session.metadata).toBeNull();
    expect(activeAudioSession()).toBeNull();
    hook.rerender({ state: view(), act: first });
    expect(session.metadata?.init.title).toBe("Deep focus");
    expect(session.positions.at(-1)).toEqual({ duration: 600, position: 12, playbackRate: 1 });
    const second = actions();
    hook.rerender({ state: view({ positionS: 12.9 }), act: second });
    expect(session.positions).toHaveLength(1);
    session.fire("pause");
    expect(second.pause).toHaveBeenCalledOnce();
    expect(first.pause).not.toHaveBeenCalled();
    hook.rerender({ state: view({ positionS: 13.1, playing: false }), act: second });
    expect(session.positions.at(-1)).toEqual({ duration: 600, position: 13, playbackRate: 1 });
    expect(session.playbackState).toBe("paused");
    session.fire("play");
    session.fire("seekto", { seekTime: 30 });
    expect(second.play).toHaveBeenCalledOnce();
    expect(second.seekTo).toHaveBeenCalledWith(30);
    hook.rerender({ state: view({ title: "Night" }), act: second });
    expect(session.metadata?.init.title).toBe("Night");
    hook.rerender({ state: null, act: second });
    expect(session.metadata).toBeNull();
    expect(session.playbackState).toBe("none");
    expect(activeAudioSession()).toBeNull();
  });

  it("forwards stop through the latest actions and withdraws on unmount", () => {
    const session = installSession(true);
    const act = actions();
    const hook = renderHook(() => useAudioSession(view(), act));
    session.fire("stop");
    expect(act.stop).toHaveBeenCalledOnce();
    hook.unmount();
    expect(session.handlers.get("stop")).toBeNull();
  });

  it("rebinds when the offered actions change and ignores a handler left from before", () => {
    const session = installSession();
    const live = { pause: vi.fn(), stop: vi.fn() };
    const full = actions();
    const hook = renderHook(({ act }) => useAudioSession(view(), act), {
      initialProps: { act: full as MediaSessionActions },
    });
    const stalePlay = session.handlers.get("play");
    const staleSeek = session.handlers.get("seekto");
    hook.rerender({ act: live });
    expect(session.handlers.get("play")).toBeNull();
    expect(session.handlers.get("seekto")).toBeNull();
    stalePlay?.({ action: "play" } as MediaSessionActionDetails);
    staleSeek?.({ action: "seekto", seekTime: 5 } as MediaSessionActionDetails);
    expect(full.play).not.toHaveBeenCalled();
    expect(full.seekTo).not.toHaveBeenCalled();
    session.fire("pause");
    expect(live.pause).toHaveBeenCalledOnce();
  });

  it("pauses the earlier player when a later one plays and hands the lock screen back when it stops", () => {
    const session = installSession();
    const plan = actions();
    const tone = actions();
    const planHook = renderHook(() => useAudioSession(view({ title: "Morning plan" }), plan));
    const toneHook = renderHook(({ state }) => useAudioSession(state, tone), {
      initialProps: { state: view({ title: "Tone" }) as MediaSessionView | null },
    });
    expect(session.metadata?.init.title).toBe("Tone");
    expect(plan.pause).toHaveBeenCalledOnce();
    toneHook.rerender({ state: null });
    expect(session.metadata?.init.title).toBe("Morning plan");
    session.fire("pause");
    expect(plan.pause).toHaveBeenCalledTimes(2);
    expect(tone.pause).not.toHaveBeenCalled();
    planHook.unmount();
    toneHook.unmount();
    expect(activeAudioSession()).toBeNull();
  });
});
