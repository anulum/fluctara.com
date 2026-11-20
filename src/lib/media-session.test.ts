// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Lock-screen media session tests
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  bindMediaSession,
  mediaSessionOf,
  showMediaPosition,
  useMediaSession,
  type MediaSessionActions,
  type MediaSessionView,
} from "./media-session";

type Handler = ((details: MediaSessionActionDetails) => void) | null;

class FakeSession {
  metadata: { init: MediaMetadataInit } | null = null;
  playbackState: MediaSessionPlaybackState = "none";
  handlers = new Map<string, Handler>();
  positions: MediaPositionState[] = [];
  unsupported = new Set<string>(["stop"]);
  rejectPosition = false;
  setActionHandler(action: string, handler: Handler): void {
    if (this.unsupported.has(action)) throw new TypeError(`${action} is not supported`);
    this.handlers.set(action, handler);
  }
  setPositionState(state: MediaPositionState): void {
    if (this.rejectPosition) throw new TypeError("position rejected");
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

beforeEach(() => vi.stubGlobal("MediaMetadata", FakeMetadata));
afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "mediaSession");
});

describe("media session binding", () => {
  it("finds the session only where the browser provides one", () => {
    expect(mediaSessionOf(navigator)).toBeUndefined();
    const session = new FakeSession();
    Object.defineProperty(navigator, "mediaSession", { configurable: true, value: session });
    expect(mediaSessionOf(navigator)).toBe(session);
  });

  it("publishes the title and forwards each supported action, then withdraws everything", () => {
    const session = new FakeSession();
    const act = actions();
    const withdraw = bindMediaSession(session as unknown as MediaSession, "Deep focus", act);
    expect(session.metadata?.init).toEqual({ title: "Deep focus", artist: "Fluctara" });
    session.fire("play");
    session.fire("pause");
    session.fire("seekto", { seekTime: 42.5 });
    session.fire("seekto", {});
    session.fire("seekto", { seekTime: Number.NaN });
    expect(act.play).toHaveBeenCalledOnce();
    expect(act.pause).toHaveBeenCalledOnce();
    expect(act.seekTo.mock.calls).toEqual([[42.5]]);
    expect(session.handlers.has("stop")).toBe(false);
    session.playbackState = "playing";
    withdraw();
    expect([...session.handlers.values()]).toEqual([null, null, null]);
    expect(session.metadata).toBeNull();
    expect(session.playbackState).toBe("none");
  });

  it("forwards stop where supported and publishes no metadata without MediaMetadata", () => {
    vi.stubGlobal("MediaMetadata", undefined);
    const session = new FakeSession();
    session.unsupported.clear();
    const act = actions();
    bindMediaSession(session as unknown as MediaSession, "Night", act);
    session.fire("stop");
    expect(act.stop).toHaveBeenCalledOnce();
    expect(session.metadata).toBeNull();
  });

  it("offers no play or seek handler to a live session that cannot pause or seek", () => {
    const session = new FakeSession();
    session.unsupported.clear();
    const pause = vi.fn();
    const stop = vi.fn();
    bindMediaSession(session as unknown as MediaSession, "Vagal rhythm", { pause, stop });
    expect(session.handlers.get("play")).toBeNull();
    expect(session.handlers.get("seekto")).toBeNull();
    session.fire("pause");
    session.fire("stop");
    expect(pause).toHaveBeenCalledOnce();
    expect(stop).toHaveBeenCalledOnce();
  });

  it("shows play state and a position kept inside the session length", () => {
    const session = new FakeSession();
    showMediaPosition(session as unknown as MediaSession, view({ positionS: 900 }));
    expect(session.playbackState).toBe("playing");
    showMediaPosition(session as unknown as MediaSession, view({ playing: false, positionS: -3 }));
    expect(session.playbackState).toBe("paused");
    expect(session.positions).toEqual([
      { duration: 600, position: 600, playbackRate: 1 },
      { duration: 600, position: 0, playbackRate: 1 },
    ]);
    showMediaPosition(session as unknown as MediaSession, view({ durationS: 0 }));
    expect(session.positions).toHaveLength(2);
    session.rejectPosition = true;
    expect(() => showMediaPosition(session as unknown as MediaSession, view())).not.toThrow();
    expect(session.playbackState).toBe("playing");
  });
});

describe("useMediaSession", () => {
  it("does nothing without a media session", () => {
    const act = actions();
    expect(() => renderHook(() => useMediaSession(view(), act))).not.toThrow();
  });

  it("binds once per title, follows the latest actions and position, and withdraws on null", () => {
    const session = new FakeSession();
    Object.defineProperty(navigator, "mediaSession", { configurable: true, value: session });
    const first = actions();
    const hook = renderHook(({ state, act }) => useMediaSession(state, act), {
      initialProps: { state: null as MediaSessionView | null, act: first },
    });
    expect(session.metadata).toBeNull();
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
  });

  it("forwards stop through the latest actions and withdraws on unmount", () => {
    const session = new FakeSession();
    session.unsupported.clear();
    Object.defineProperty(navigator, "mediaSession", { configurable: true, value: session });
    const act = actions();
    const hook = renderHook(() => useMediaSession(view(), act));
    session.fire("stop");
    expect(act.stop).toHaveBeenCalledOnce();
    hook.unmount();
    expect(session.handlers.get("stop")).toBeNull();
  });

  it("rebinds when the offered actions change and ignores a handler left from before", () => {
    const session = new FakeSession();
    Object.defineProperty(navigator, "mediaSession", { configurable: true, value: session });
    const live = { pause: vi.fn(), stop: vi.fn() };
    const full = actions();
    const hook = renderHook(({ act }) => useMediaSession(view(), act), {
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
});
