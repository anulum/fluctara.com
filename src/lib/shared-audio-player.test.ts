// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the persistent shared-player store backing /session
import { act, cleanup, fireEvent, renderHook, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  activeAudioSession,
  commandAudioSession,
  endEveryAudioSession,
} from "./audio-session-bus";

const graphMock = vi.hoisted(() => ({
  setVolume: vi.fn(),
  setBalance: vi.fn(),
  getBalanceGains: vi.fn(() => [1, 1] as const),
  setEarCompensation: vi.fn(),
  getEarCompensation: vi.fn(() => null),
  setLevelCeiling: vi.fn(),
  getLevelCeiling: vi.fn(() => 1),
  isMonoDestination: false,
  resume: vi.fn().mockResolvedValue(undefined),
  dispose: vi.fn(),
  analyser: {
    context: {
      sampleRate: 48_000,
      currentTime: 2.5,
      outputLatency: 0.01,
      getOutputTimestamp: () => ({ contextTime: 2.49, performanceTime: 500 }),
    },
  } as unknown as AnalyserNode,
}));
const createAudioGraph = vi.hoisted(() =>
  vi.fn<() => typeof graphMock | null>(() => graphMock),
);

vi.mock("./audio-graph", () => ({
  createAudioGraph,
  isAudioGraphSupported: () => true,
}));

import {
  adoptSharedAudioAccount,
  bindSharedAudioSlot,
  clearSharedAudioSlot,
  DEFAULT_SHARED_AUDIO_STATUS_LABELS,
  pauseSharedAudioSlot,
  playSharedAudioSlot,
  readSharedAudioClock,
  readSharedAudioObservation,
  registerLiveSharedAudioSource,
  seekSharedAudioSlot,
  SESSION_PAGE_HREF,
  sessionListeningClient,
  setSharedAudioBalance,
  setSharedAudioEarCompensation,
  setSharedAudioLevelCeiling,
  setSharedAudioPlaybackAllowed,
  setSharedAudioVolume,
  sharedAudioSlotState,
  stopSharedAudioSlot,
  subscribeSharedAudioSlot,
  useActiveSharedAudioSource,
  useSharedAudioSlot,
  type PreparedAudio,
  type SharedAudioSlotId,
} from "./shared-audio-player";

function hostAudio(index = 0): HTMLAudioElement {
  const elements = document.querySelectorAll<HTMLAudioElement>(
    "[data-shared-audio-host] audio",
  );
  const el = elements[index];
  if (!el) throw new Error(`Expected shared audio element at index ${index}`);
  return el;
}

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  createAudioGraph.mockReset().mockImplementation(() => graphMock);
  graphMock.setVolume.mockClear();
  graphMock.setBalance.mockClear();
  graphMock.setEarCompensation.mockClear();
  graphMock.setLevelCeiling.mockClear();
  graphMock.isMonoDestination = false;
  graphMock.resume.mockReset().mockResolvedValue(undefined);
  graphMock.dispose.mockClear();
  clearSharedAudioSlot("session-compiled");
  clearSharedAudioSlot("session-protocol");
});

afterEach(() => {
  cleanup();
  clearSharedAudioSlot("session-compiled");
  clearSharedAudioSlot("session-protocol");
  Reflect.deleteProperty(navigator, "mediaSession");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("shared-audio-player store", () => {
  it("reuses one ListeningClient per signed-in account and rotates on account change", () => {
    const first = sessionListeningClient("acct-1");
    expect(sessionListeningClient("acct-1")).toBe(first);
    const second = sessionListeningClient("acct-2");
    expect(second).not.toBe(first);
    expect(second.accountId).toBe("acct-2");
  });

  it("mounts a hidden DOM host while slots hold media and removes it once cleared", () => {
    expect(document.querySelector("[data-shared-audio-host]")).toBeNull();
    bindSharedAudioSlot("session-compiled", {
      accountId: "acct-1",
      src: "https://media.example.test/api/v1/stream/audio?token=1",
      mediaTitle: "Compiled session",
    });
    const host = document.querySelector("[data-shared-audio-host]") as HTMLDivElement;
    expect(host).not.toBeNull();
    expect(host.hidden).toBe(true);
    expect(hostAudio().crossOrigin).toBe("anonymous");

    // Simulate external DOM detachment to verify host recreation on next bind.
    host.remove();
    bindSharedAudioSlot("session-protocol", {
      accountId: "acct-1",
      src: "/api/v1/stream/audio?token=2",
      mediaTitle: "Deep Focus",
    });
    expect(document.querySelector("[data-shared-audio-host]")).not.toBeNull();
    expect(hostAudio().getAttribute("crossorigin")).toBeNull();

    clearSharedAudioSlot("session-compiled");
    clearSharedAudioSlot("session-protocol");
    // Repeated clear on an already-empty slot is a safe no-op.
    clearSharedAudioSlot("session-protocol");
    expect(document.querySelector("[data-shared-audio-host]")).toBeNull();
  });

  it("handles no-op transport calls cleanly before any source is bound", async () => {
    await playSharedAudioSlot("session-compiled");
    pauseSharedAudioSlot("session-compiled");
    stopSharedAudioSlot("session-compiled");
    seekSharedAudioSlot("session-compiled", 12);
    setSharedAudioPlaybackAllowed("session-compiled", false);
    setSharedAudioVolume("session-compiled", 0.4);
    setSharedAudioBalance("session-compiled", -0.2);
    expect(readSharedAudioObservation("session-compiled")).toBeNull();
    expect(readSharedAudioClock("session-compiled")).toBeNull();
    expect(sharedAudioSlotState("session-compiled")).toMatchObject({
      src: null,
      volume: 0.4,
      balance: -0.2,
      playbackStatus: DEFAULT_SHARED_AUDIO_STATUS_LABELS.ready,
    });
  });

  it("plays, updates observation/clock, claims the persistent bar with /session, and responds to lock-screen and bar controls", async () => {
    type Handler = ((details: MediaSessionActionDetails) => void) | null;
    const handlers = new Map<string, Handler>();
    const mediaSession = {
      metadata: null as { init: MediaMetadataInit } | null,
      playbackState: "none" as MediaSessionPlaybackState,
      setActionHandler: (action: string, handler: Handler) => {
        handlers.set(action, handler);
      },
      setPositionState: vi.fn(),
    };
    Object.defineProperty(navigator, "mediaSession", {
      configurable: true,
      value: mediaSession,
    });
    vi.stubGlobal(
      "MediaMetadata",
      class {
        constructor(readonly init: MediaMetadataInit) {}
      },
    );

    const events: string[] = [];
    const times: number[] = [];
    graphMock.isMonoDestination = true;
    const earCuts = { left: [{ frequencyHz: 2000, gainDb: -6 }], right: [] };

    bindSharedAudioSlot("session-compiled", {
      accountId: "acct-1",
      src: "/stream.wav",
      mediaTitle: "Compiled session",
      earCompensation: earCuts,
      onPlay: () => events.push("play"),
      onPause: () => events.push("pause"),
      onStop: () => events.push("stop"),
      onEnded: () => events.push("ended"),
      onTimeUpdate: (t) => times.push(t),
    });

    const listener = vi.fn();
    const unsubscribe = subscribeSharedAudioSlot("session-compiled", listener);

    await playSharedAudioSlot("session-compiled");
    expect(createAudioGraph).toHaveBeenCalledTimes(1);
    expect(graphMock.setEarCompensation).toHaveBeenCalledWith(earCuts);
    expect(sharedAudioSlotState("session-compiled").monoDestination).toBe(true);

    const audio = hostAudio();
    Object.defineProperty(audio, "paused", { configurable: true, get: () => false });
    Object.defineProperty(audio, "duration", { configurable: true, value: 180 });
    fireEvent.loadedMetadata(audio);
    fireEvent.play(audio);
    audio.currentTime = 15.5;
    fireEvent.timeUpdate(audio);

    expect(events).toEqual(["play"]);
    expect(times).toEqual([15.5]);
    expect(activeAudioSession()).toMatchObject({
      href: SESSION_PAGE_HREF,
      view: { title: "Compiled session", playing: true, positionS: 15, durationS: 180 },
    });

    const obs = readSharedAudioObservation("session-compiled");
    expect(obs).toMatchObject({
      epoch: expect.any(Number),
      frame: 15.5 * 48_000,
      playing: true,
    });
    const baseEpoch = obs!.epoch;
    expect(readSharedAudioClock("session-compiled")).toMatchObject({
      playing: true,
      contextTimeS: 2.5,
    });

    // Re-binding identical (accountId, src) updates metadata/cuts in place without tearing down.
    const nextCuts = { left: [], right: [{ frequencyHz: 1000, gainDb: -8 }] };
    bindSharedAudioSlot("session-compiled", {
      accountId: "acct-1",
      src: "/stream.wav",
      mediaTitle: "Compiled session (updated)",
      earCompensation: nextCuts,
      onPlay: () => events.push("play"),
      onPause: () => events.push("pause"),
      onStop: () => events.push("stop"),
      onEnded: () => events.push("ended"),
    });
    expect(hostAudio()).toBe(audio);
    expect(graphMock.setEarCompensation).toHaveBeenLastCalledWith(nextCuts);
    expect(activeAudioSession()?.view.title).toBe("Compiled session (updated)");

    // Re-binding with unchanged title & permission does not emit redundant updates.
    const callsBeforeNoop = listener.mock.calls.length;
    bindSharedAudioSlot("session-compiled", {
      accountId: "acct-1",
      src: "/stream.wav",
      mediaTitle: "Compiled session (updated)",
      onPause: () => events.push("pause"),
      onStop: () => events.push("stop"),
    });
    expect(listener.mock.calls.length).toBe(callsBeforeNoop);

    setSharedAudioEarCompensation("session-compiled", null);
    expect(graphMock.setEarCompensation).toHaveBeenLastCalledWith(null);
    setSharedAudioVolume("session-compiled", 0.65);
    setSharedAudioBalance("session-compiled", 0.35);
    expect(graphMock.setVolume).toHaveBeenLastCalledWith(0.65);
    expect(graphMock.setBalance).toHaveBeenLastCalledWith(0.35);

    // Seek via lock screen advances observation epoch.
    handlers.get("seekto")?.({ action: "seekto", seekTime: 42 });
    expect(audio.currentTime).toBe(42);
    expect(readSharedAudioObservation("session-compiled")?.epoch).toBe(baseEpoch + 1);

    // Pause and resume through persistent bar commands.
    const sessionId = activeAudioSession()!.id;
    commandAudioSession(sessionId, "pause");
    Object.defineProperty(audio, "paused", { configurable: true, get: () => true });
    fireEvent.pause(audio);
    expect(events).toEqual(["play", "pause"]);
    expect(sharedAudioSlotState("session-compiled").playbackStatus).toBe(
      DEFAULT_SHARED_AUDIO_STATUS_LABELS.paused,
    );

    commandAudioSession(sessionId, "play");
    await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2));

    // Unknown metadata duration falls back to 0.
    Object.defineProperty(audio, "duration", { configurable: true, value: Number.NaN });
    fireEvent.loadedMetadata(audio);
    expect(sharedAudioSlotState("session-compiled").duration).toBe(0);

    // Sign-out calls endEveryAudioSession(), stopping the slot and invoking onStop directly.
    endEveryAudioSession();
    expect(events).toEqual(["play", "pause", "stop"]);
    expect(activeAudioSession()).toBeNull();
    expect(readSharedAudioObservation("session-compiled")).toBeNull();

    unsubscribe();
  });

  it("falls back to element volume without Web Audio, handles silent slots without mediaTitle, and completes naturally", async () => {
    createAudioGraph.mockReturnValue(null);
    const onEnded = vi.fn();
    bindSharedAudioSlot("session-protocol", {
      accountId: "acct-1",
      src: "/protocol.wav",
      href: null,
      onEnded,
    });
    setSharedAudioVolume("session-protocol", 0.3);
    expect(hostAudio().volume).toBe(0.3);
    await playSharedAudioSlot("session-protocol");
    expect(hostAudio().volume).toBe(0.3);

    fireEvent.play(hostAudio());
    expect(activeAudioSession()).toBeNull();
    fireEvent.ended(hostAudio());
    expect(onEnded).toHaveBeenCalledOnce();
    expect(sharedAudioSlotState("session-protocol")).toMatchObject({
      playing: false,
      inSession: false,
      playbackStatus: DEFAULT_SHARED_AUDIO_STATUS_LABELS.complete,
    });
  });

  it("caps a slot's element volume at the level ceiling when Web Audio is unavailable", async () => {
    createAudioGraph.mockReturnValue(null);
    bindSharedAudioSlot("session-protocol", { accountId: "acct-1", src: "/protocol.wav", href: null });
    setSharedAudioLevelCeiling("session-protocol", 0.25);
    expect(sharedAudioSlotState("session-protocol").levelCeiling).toBe(0.25);
    expect(hostAudio().volume).toBe(1);
    await playSharedAudioSlot("session-protocol");
    expect(hostAudio().volume).toBe(0.25);
    setSharedAudioVolume("session-protocol", 0.1);
    expect(hostAudio().volume).toBe(0.1);
    setSharedAudioVolume("session-protocol", 0.9);
    expect(hostAudio().volume).toBe(0.25);
    setSharedAudioLevelCeiling("session-protocol", 1);
    expect(hostAudio().volume).toBe(0.9);
  });

  it("keeps a slot's level ceiling, applies it to the graph once there is one, and drops it when cleared", async () => {
    setSharedAudioLevelCeiling("session-protocol", 0.25);
    bindSharedAudioSlot("session-protocol", { accountId: "acct-1", src: "/protocol.wav", href: null });
    await playSharedAudioSlot("session-protocol");
    expect(graphMock.setLevelCeiling).toHaveBeenLastCalledWith(0.25);
    setSharedAudioLevelCeiling("session-protocol", 0.5);
    expect(graphMock.setLevelCeiling).toHaveBeenLastCalledWith(0.5);

    clearSharedAudioSlot("session-protocol");
    bindSharedAudioSlot("session-protocol", { accountId: "acct-1", src: "/protocol.wav", href: null });
    await playSharedAudioSlot("session-protocol");
    expect(graphMock.setLevelCeiling).toHaveBeenLastCalledWith(1);
  });

  it("manages prepared stream leases across retry, media failure, late resolution, revocation and account adoption", async () => {
    const lease1: PreparedAudio = {
      src: "blob:one",
      started: vi.fn().mockRejectedValue(new Error("ack offline")),
      cancel: vi.fn().mockRejectedValue(new Error("cancel offline")),
    };
    const prepare = vi
      .fn<(intent: string) => Promise<PreparedAudio>>()
      .mockRejectedValueOnce(new Error("network transient"))
      .mockResolvedValueOnce(lease1)
      .mockResolvedValueOnce({
        src: "blob:two",
        started: vi.fn().mockResolvedValue(undefined),
        cancel: vi.fn().mockResolvedValue(undefined),
      });

    bindSharedAudioSlot("session-compiled", {
      accountId: "acct-1",
      src: "/prepared",
      mediaTitle: "Compiled session",
      prepareSource: prepare,
    });

    // First attempt fails in prepareSource -> retains intent for retry.
    await playSharedAudioSlot("session-compiled");
    expect(sharedAudioSlotState("session-compiled").error).toBe(
      DEFAULT_SHARED_AUDIO_STATUS_LABELS.playFailure,
    );

    // Second attempt succeeds in prepareSource, fails in audio.play() -> cancels unconfirmed lease and rotates intent.
    vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValueOnce(new Error("decode error"));
    await playSharedAudioSlot("session-compiled");
    expect(prepare.mock.calls[0][0]).toBe(prepare.mock.calls[1][0]);
    expect(lease1.cancel).toHaveBeenCalledOnce();

    // Third attempt succeeds; started() rejection does not fail running playback.
    bindSharedAudioSlot("session-compiled", {
      accountId: "acct-1",
      src: "/prepared-2",
      mediaTitle: "Compiled session",
      prepareSource: vi.fn().mockResolvedValue(lease1),
    });
    await playSharedAudioSlot("session-compiled");
    expect(lease1.started).toHaveBeenCalledOnce();
    expect(sharedAudioSlotState("session-compiled").error).toBeNull();
    // Subsequent play while already prepared reuses the confirmed source.
    await playSharedAudioSlot("session-compiled");

    // In-flight prepareSource cancelled if stop runs before it resolves; duplicate play ignored while pending.
    let resolveLate!: (value: PreparedAudio) => void;
    const lateLease: PreparedAudio = {
      src: "blob:late",
      started: vi.fn().mockResolvedValue(undefined),
      cancel: vi.fn().mockRejectedValue(new Error("late cancel offline")),
    };
    bindSharedAudioSlot("session-compiled", {
      accountId: "acct-1",
      src: "/prepared-late",
      prepareSource: () => new Promise((r) => { resolveLate = r; }),
    });
    const pendingPlay = playSharedAudioSlot("session-compiled");
    await playSharedAudioSlot("session-compiled");
    stopSharedAudioSlot("session-compiled");
    resolveLate(lateLease);
    await pendingPlay;
    expect(lateLease.cancel).toHaveBeenCalledOnce();

    // In-flight prepareSource rejecting after stop does not overwrite stopped state with playFailure.
    let rejectLate!: (reason: Error) => void;
    bindSharedAudioSlot("session-compiled", {
      accountId: "acct-1",
      src: "/prepared-late-reject",
      prepareSource: () => new Promise((_resolve, reject) => { rejectLate = reject; }),
    });
    const pendingReject = playSharedAudioSlot("session-compiled");
    await waitFor(() => expect(rejectLate).toBeTypeOf("function"));
    stopSharedAudioSlot("session-compiled");
    rejectLate(new Error("late rejection"));
    await pendingReject;
    expect(sharedAudioSlotState("session-compiled").error).toBeNull();

    // Generation invalidated during graph.resume() and during audio.play().
    let resolveResume!: () => void;
    graphMock.resume.mockImplementationOnce(
      () => new Promise<void>((r) => { resolveResume = r; }),
    );
    bindSharedAudioSlot("session-compiled", {
      accountId: "acct-1",
      src: "/resume-race",
    });
    const resumeRace = playSharedAudioSlot("session-compiled");
    setSharedAudioPlaybackAllowed("session-compiled", false);
    resolveResume();
    await resumeRace;
    expect(sharedAudioSlotState("session-compiled").playbackAllowed).toBe(false);
    // Refuses play while disallowed; re-allowing restores permission; re-setting true is idempotent.
    await playSharedAudioSlot("session-compiled");
    setSharedAudioPlaybackAllowed("session-compiled", true);
    setSharedAudioPlaybackAllowed("session-compiled", true);
    expect(sharedAudioSlotState("session-compiled").playbackAllowed).toBe(true);

    let resolvePlayElement!: () => void;
    vi.mocked(HTMLMediaElement.prototype.play).mockImplementationOnce(
      () => new Promise<void>((r) => { resolvePlayElement = r; }),
    );
    const playRace = playSharedAudioSlot("session-compiled");
    // Re-binding same source with playbackAllowed: false revokes while play() is in flight.
    await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalled());
    bindSharedAudioSlot("session-compiled", {
      accountId: "acct-1",
      src: "/resume-race",
      playbackAllowed: false,
    });
    resolvePlayElement();
    await playRace;
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();

    // Autoplay triggers once on a fresh slot, and skips if cleared before microtask runs.
    bindSharedAudioSlot("session-protocol", {
      accountId: "acct-1",
      src: "/auto-1",
      autoPlay: true,
    });
    await waitFor(() =>
      expect(sharedAudioSlotState("session-protocol").src).toBe("/auto-1"),
    );
    bindSharedAudioSlot("session-protocol", {
      accountId: "acct-1",
      src: "/auto-cancelled",
      autoPlay: true,
    });
    clearSharedAudioSlot("session-protocol");
    await Promise.resolve();

    // Adopting the same account keeps its slot; adopting another account clears it.
    adoptSharedAudioAccount("acct-1");
    expect(sharedAudioSlotState("session-compiled").src).toBe("/resume-race");
    adoptSharedAudioAccount("acct-2");
    expect(sharedAudioSlotState("session-compiled").src).toBeNull();
  });

  it("exposes live slot state through useSharedAudioSlot on client and server", () => {
    function Probe({ slotId }: { slotId: SharedAudioSlotId }) {
      const s = useSharedAudioSlot(slotId);
      return createElement("span", null, s.src ?? "empty");
    }
    expect(renderToString(createElement(Probe, { slotId: "session-compiled" }))).toContain(
      "empty",
    );

    const { result } = renderHook(() => useSharedAudioSlot("session-compiled"));
    expect(result.current.src).toBeNull();
    act(() => {
      bindSharedAudioSlot("session-compiled", {
        accountId: "acct-1",
        src: "/hook-src.wav",
      });
    });
    expect(result.current.src).toBe("/hook-src.wav");
  });
  it("names a playing session slot as the active source ahead of a live engine, and keeps its identity stable", async () => {
    const liveAnalyser = {} as AnalyserNode;
    const live = registerLiveSharedAudioSource({
      slotId: "closedloop-live",
      title: "Closed-loop · 0.1 Hz RSA",
      analyser: liveAnalyser,
      readClock: () => null,
    });
    const { result } = renderHook(() => useActiveSharedAudioSource());
    try {
      expect(result.current).toMatchObject({ slotId: "closedloop-live", title: "Closed-loop · 0.1 Hz RSA", playing: true });

      act(() => {
        bindSharedAudioSlot("session-compiled", { accountId: "acct-1", src: "/stream.wav" });
      });
      await act(async () => {
        await playSharedAudioSlot("session-compiled");
      });
      const audio = hostAudio();
      Object.defineProperty(audio, "paused", { configurable: true, get: () => false });
      act(() => {
        fireEvent.play(audio);
      });
      // A playing session outranks the live engine, and a slot without a media title is named plainly.
      expect(result.current).toMatchObject({
        slotId: "session-compiled",
        title: "Active session audio",
        analyser: graphMock.analyser,
        playing: true,
      });
      expect(result.current?.readClock()).toMatchObject({ playing: true, contextTimeS: 2.5 });
      const first = result.current;
      act(() => live.updateTitle("Closed-loop · SWS PLAS"));
      expect(result.current).toBe(first);

      Object.defineProperty(audio, "paused", { configurable: true, get: () => true });
      act(() => {
        fireEvent.pause(audio);
      });
      // With the session paused, the live engine is the source again, under its newer title.
      expect(result.current).toMatchObject({ slotId: "closedloop-live", title: "Closed-loop · SWS PLAS" });
      const liveSource = result.current;
      act(() => live.updateTitle("Closed-loop · SWS PLAS"));
      expect(result.current).toBe(liveSource);
    } finally {
      act(() => live.unregister());
    }
    expect(result.current).toBeNull();
  });

  it("ignores title updates and unregistration from a live source that ended or was replaced", () => {
    const { result } = renderHook(() => useActiveSharedAudioSource());
    const register = (title: string) => {
      let registration!: ReturnType<typeof registerLiveSharedAudioSource>;
      act(() => {
        registration = registerLiveSharedAudioSource({
          slotId: "closedloop-live",
          title,
          analyser: {} as AnalyserNode,
          readClock: () => null,
        });
      });
      return registration;
    };
    const first = register("First run");
    const second = register("Second run");
    try {
      act(() => first.updateTitle("Stale title"));
      expect(result.current?.title).toBe("Second run");
      act(() => first.unregister());
      expect(result.current?.title).toBe("Second run");
      act(() => first.unregister());
      act(() => second.unregister());
      expect(result.current).toBeNull();
      act(() => second.updateTitle("After the end"));
      expect(result.current).toBeNull();
    } finally {
      act(() => second.unregister());
    }
  });
  it("names no active source during server rendering, even while a live engine plays", () => {
    function Probe() {
      const source = useActiveSharedAudioSource();
      return createElement("span", null, source === null ? "no source" : source.slotId);
    }
    const live = registerLiveSharedAudioSource({
      slotId: "closedloop-live",
      title: "Closed-loop · 0.1 Hz RSA",
      analyser: {} as AnalyserNode,
      readClock: () => null,
    });
    try {
      expect(renderToString(createElement(Probe))).toContain("no source");
    } finally {
      live.unregister();
    }
  });
});
