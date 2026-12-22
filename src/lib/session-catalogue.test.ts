// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the protocol catalogue and in-flight stream custody
import { act, cleanup, fireEvent, renderHook, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Protocol } from "@/lib/api";
import { endEveryAudioSession } from "@/lib/audio-session-bus";
import { QUALITY_PRESETS } from "@/lib/generators";
import type { ListeningClient } from "@/lib/listening-client";
import { sharedAudioSlotState } from "@/lib/shared-audio-player";

const apiMock = vi.hoisted(() => ({
  protocols: vi.fn(),
  getStreamToken: vi.fn(),
}));
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, api: apiMock };
});

import {
  loadSessionCatalogueStream,
  resetSessionCatalogue,
  retrySessionCatalogueProtocols,
  sessionCatalogueState,
  useSessionCatalogue,
  type SessionCatalogueInputs,
} from "@/lib/session-catalogue";

const FOCUS: Protocol = {
  id: "deep_focus",
  name: "Deep Focus & Flow",
  category: "focus",
  difficulty: "intermediate",
  total_duration_minutes: 60,
  popularity_score: 92,
  phases: [],
};

const NAP: Protocol = {
  id: "power_nap",
  name: "Power Nap",
  category: "sleep",
  difficulty: "beginner",
  total_duration_minutes: 20,
  popularity_score: 70,
  phases: [],
};

const STREAM = {
  token: "t",
  url: "/api/v1/stream/audio?token=t",
  expires_in: 21600,
  content_type: "audio/wav",
};

function inputs(overrides: Partial<SessionCatalogueInputs> = {}): SessionCatalogueInputs {
  return {
    accountId: "acct-test",
    signedIn: true,
    quality: QUALITY_PRESETS[0],
    playbackAllowed: true,
    ...overrides,
  };
}

/** Render the hook with a loaded catalogue. */
async function loaded(overrides: Partial<SessionCatalogueInputs> = {}) {
  const view = renderHook((props: SessionCatalogueInputs) => useSessionCatalogue(props), {
    initialProps: inputs(overrides),
  });
  await waitFor(() => expect(view.result.current.loadingProtocols).toBe(false));
  return view;
}

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  resetSessionCatalogue();
  apiMock.protocols.mockReset().mockResolvedValue({ protocols: [NAP, FOCUS], total: 2 });
  apiMock.getStreamToken.mockReset().mockResolvedValue(STREAM);
});
afterEach(() => {
  cleanup();
  resetSessionCatalogue();
  vi.restoreAllMocks();
});

describe("useSessionCatalogue — the catalogue", () => {
  it("loads nothing until an account is signed in", () => {
    const { result } = renderHook(() => useSessionCatalogue(inputs({ signedIn: false })));
    expect(apiMock.protocols).not.toHaveBeenCalled();
    expect(result.current.loadingProtocols).toBe(true);
  });

  it("sorts the catalogue by popularity, most popular first", async () => {
    const { result } = await loaded();
    expect(result.current.protocols.map((p) => p.id)).toEqual(["deep_focus", "power_nap"]);
    expect(result.current.error).toBeNull();
  });

  it("reports a catalogue failure and stops loading", async () => {
    apiMock.protocols.mockRejectedValue(new Error("catalogue offline"));
    const { result } = await loaded();
    expect(result.current.error).toBe("catalogue offline");
    expect(result.current.protocols).toEqual([]);
  });

  it("clears the error and reloads on retry", async () => {
    apiMock.protocols.mockRejectedValue(new Error("catalogue offline"));
    const { result } = await loaded();
    expect(result.current.error).toBe("catalogue offline");

    apiMock.protocols.mockResolvedValue({ protocols: [FOCUS], total: 1 });
    act(() => result.current.retryProtocols());
    expect(result.current.error).toBeNull();
    await waitFor(() => expect(result.current.protocols).toEqual([FOCUS]));
  });
});

describe("useSessionCatalogue — requesting a stream", () => {
  it("requests the chosen length in seconds at the chosen quality", async () => {
    const { result } = await loaded();
    await act(async () => {
      result.current.selectAndPlay(FOCUS);
    });
    expect(apiMock.getStreamToken).toHaveBeenCalledWith(
      "deep_focus",
      300,
      { sample_rate: QUALITY_PRESETS[0].sample_rate, bit_depth: QUALITY_PRESETS[0].bit_depth },
      expect.any(AbortSignal),
    );
    expect(result.current.selected).toEqual(FOCUS);
    expect(result.current.src).toContain("/api/v1/stream/audio?token=t");
    expect(result.current.generating).toBe(false);
  });

  it("requests the natural length when nothing is compressed", async () => {
    const { result } = await loaded();
    act(() => result.current.setLengthMin("full"));
    await act(async () => {
      result.current.selectAndPlay(FOCUS);
    });
    expect(apiMock.getStreamToken).toHaveBeenCalledWith(
      "deep_focus",
      3600,
      expect.anything(),
      expect.any(AbortSignal),
    );
  });

  it("refuses playback outright when the audio route disconnected", async () => {
    const { result } = await loaded({ playbackAllowed: false });
    await act(async () => {
      await result.current.loadSession(FOCUS, 5);
    });
    expect(apiMock.getStreamToken).not.toHaveBeenCalled();
    expect(result.current.error).toBe(
      "Playback is blocked because the last detected audio route disconnected.",
    );
    expect(result.current.src).toBeNull();
  });

  it("reports a stream failure without clearing the previous stream", async () => {
    const { result } = await loaded();
    await act(async () => {
      await result.current.loadSession(FOCUS, 5);
    });
    apiMock.getStreamToken.mockRejectedValue(new Error("Invalid or expired token"));
    await act(async () => {
      await result.current.loadSession(NAP, 5);
    });
    expect(result.current.error).toBe("Invalid or expired token");
    expect(result.current.src).toContain("/api/v1/stream/audio?token=t");
  });

  it("names a non-Error stream rejection without inventing a cause", async () => {
    const { result } = await loaded();
    apiMock.getStreamToken.mockRejectedValue("boom");
    await act(async () => {
      await result.current.loadSession(FOCUS, 5);
    });
    expect(result.current.error).toBe("Playback failed");
  });

  it("aborts the previous request and ignores its late answer", async () => {
    const signals: AbortSignal[] = [];
    let releaseFirst: ((value: typeof STREAM) => void) | undefined;
    apiMock.getStreamToken
      .mockImplementationOnce((_id, _d, _q, signal: AbortSignal) => {
        signals.push(signal);
        return new Promise((resolve) => {
          releaseFirst = resolve;
        });
      })
      .mockImplementationOnce((_id, _d, _q, signal: AbortSignal) => {
        signals.push(signal);
        return Promise.resolve({ ...STREAM, url: "/api/v1/stream/audio?token=second" });
      });
    const { result } = await loaded();
    act(() => {
      void result.current.loadSession(FOCUS, 5);
    });
    await act(async () => {
      await result.current.loadSession(FOCUS, 5);
    });
    expect(signals[0]?.aborted).toBe(true);
    expect(result.current.src).toContain("token=second");

    await act(async () => {
      releaseFirst?.({ ...STREAM, url: "/api/v1/stream/audio?token=first" });
    });
    expect(result.current.src).toContain("token=second");
  });

  it("does not surface a failure that belongs to a superseded request", async () => {
    let rejectFirst: ((cause: Error) => void) | undefined;
    apiMock.getStreamToken
      .mockImplementationOnce(
        () =>
          new Promise((_resolve, reject) => {
            rejectFirst = reject;
          }),
      )
      .mockImplementationOnce(() =>
        Promise.resolve({ ...STREAM, url: "/api/v1/stream/audio?token=second" }),
      );
    const { result } = await loaded();
    act(() => {
      void result.current.loadSession(FOCUS, 5);
    });
    await act(async () => {
      await result.current.loadSession(FOCUS, 5);
    });
    expect(result.current.src).toContain("token=second");

    await act(async () => {
      rejectFirst?.(new Error("stale failure"));
    });
    expect(result.current.error).toBeNull();
    expect(result.current.src).toContain("token=second");
  });

  it("cancels preparation, drops the stream and rewinds the clock", async () => {
    let signal: AbortSignal | undefined;
    apiMock.getStreamToken.mockImplementationOnce((_id, _d, _q, s: AbortSignal) => {
      signal = s;
      return new Promise(() => {});
    });
    const { result } = await loaded();
    act(() => {
      void result.current.loadSession(FOCUS, 5);
    });
    await waitFor(() => expect(result.current.generating).toBe(true));

    act(() => result.current.cancelGeneration());
    expect(signal?.aborted).toBe(true);
    expect(result.current.generating).toBe(false);
    expect(result.current.src).toBeNull();
    expect(result.current.elapsed).toBe(0);
  });

  it("tracks elapsed playback time reported by the player", async () => {
    const { result } = await loaded();
    act(() => result.current.setElapsed(42));
    expect(result.current.elapsed).toBe(42);
  });

  it("aborts an in-flight request when the screen unmounts", async () => {
    let signal: AbortSignal | undefined;
    apiMock.getStreamToken.mockImplementationOnce((_id, _d, _q, s: AbortSignal) => {
      signal = s;
      return new Promise(() => {});
    });
    const { result, unmount } = await loaded();
    act(() => {
      void result.current.loadSession(FOCUS, 5);
    });
    await waitFor(() => expect(result.current.generating).toBe(true));
    unmount();
    expect(signal?.aborted).toBe(true);
    expect(sessionCatalogueState().generating).toBe(false);
  });

  it("keeps an already-loaded protocol stream and elapsed clock across unmount, natural end, and account switch", async () => {
    function ServerProbe() {
      const c = useSessionCatalogue(inputs({ signedIn: false }));
      return createElement("span", null, c.loadingProtocols ? "loading" : "done");
    }
    expect(renderToString(createElement(ServerProbe))).toContain("loading");

    // Unadopted retry and null-account / signed-out loadSession are safe no-ops; default listening client binds when omitted.
    retrySessionCatalogueProtocols();
    await loadSessionCatalogueStream(FOCUS, 5, inputs({ accountId: null }));
    await loadSessionCatalogueStream(FOCUS, 5, inputs({ signedIn: false }));
    expect(apiMock.getStreamToken).not.toHaveBeenCalled();
    apiMock.getStreamToken.mockResolvedValueOnce({
      token: "explicit-acct",
      url: "/api/v1/stream/audio?token=explicit-acct",
      expires_in: 60,
      content_type: "audio/wav",
    });
    await loadSessionCatalogueStream(FOCUS, 5, inputs({ accountId: "acct-explicit" }));
    resetSessionCatalogue();

    // Sign-out while prepareSource activation is pending cancels the lease, starts no playback, and empties the store.
    let resolvePendingProto!: (value: {
      admissionId: string;
      src: string;
      started: () => Promise<void>;
      cancel: () => Promise<void>;
    }) => void;
    const pendingProtoCancel = vi.fn().mockResolvedValue(undefined);
    const pendingListening = {
      stream: vi.fn(
        () =>
          new Promise<{
            admissionId: string;
            src: string;
            started: () => Promise<void>;
            cancel: () => Promise<void>;
          }>((resolve) => {
            resolvePendingProto = resolve;
          }),
      ),
    } as unknown as ListeningClient;
    const pendingView = await loaded({ accountId: "acct-pending", listening: pendingListening });
    const playSpy = vi.mocked(HTMLMediaElement.prototype.play);
    playSpy.mockClear();
    await act(async () => {
      pendingView.result.current.selectAndPlay(FOCUS);
    });
    await waitFor(() => expect(pendingListening.stream).toHaveBeenCalledOnce());
    pendingView.unmount();
    act(() => {
      endEveryAudioSession();
    });
    expect(sessionCatalogueState()).toMatchObject({
      accountId: null,
      protocols: [],
      selected: null,
      src: null,
    });
    expect(sharedAudioSlotState("session-protocol").src).toBeNull();
    await act(async () => {
      resolvePendingProto({
        admissionId: "adm-pending-proto",
        src: "blob:pending-proto",
        started: vi.fn().mockResolvedValue(undefined),
        cancel: pendingProtoCancel,
      });
    });
    expect(playSpy).not.toHaveBeenCalled();
    expect(pendingProtoCancel).toHaveBeenCalledOnce();

    const streamLease = {
      admissionId: "adm-p",
      src: "blob:proto",
      started: vi.fn().mockResolvedValue(undefined),
      cancel: vi.fn().mockResolvedValue(undefined),
    };
    const listening = {
      stream: vi.fn().mockResolvedValue(streamLease),
    } as unknown as ListeningClient;

    const first = await loaded({ accountId: "acct-1", listening });
    await act(async () => {
      first.result.current.selectAndPlay(FOCUS);
    });
    await waitFor(() => expect(listening.stream).toHaveBeenCalled());
    const audio = document.querySelector("[data-shared-audio-host] audio") as HTMLAudioElement;

    // Unmount /session while playing: timeupdate and ended still update the module store!
    first.unmount();
    act(() => {
      audio.currentTime = 88;
      fireEvent.timeUpdate(audio);
    });
    expect(sessionCatalogueState().elapsed).toBe(88);

    act(() => {
      fireEvent.ended(audio);
    });
    expect(sessionCatalogueState().elapsed).toBe(300);

    // Remounting for the same account preserves protocols, selected protocol, and elapsed time without re-fetching.
    const callCountBefore = apiMock.protocols.mock.calls.length;
    const remounted = renderHook(() =>
      useSessionCatalogue(inputs({ accountId: "acct-1", listening })),
    );
    expect(remounted.result.current.selected).toEqual(FOCUS);
    expect(remounted.result.current.elapsed).toBe(300);
    expect(apiMock.protocols).toHaveBeenCalledTimes(callCountBefore);
    remounted.unmount();

    // Direct loadSession without a selected protocol parks elapsed at minutes * 60 on ended.
    resetSessionCatalogue();
    const direct = await loaded({ accountId: "acct-1", listening });
    await act(async () => {
      await direct.result.current.loadSession(NAP, 2);
    });
    const directAudio = document.querySelector(
      "[data-shared-audio-host] audio",
    ) as HTMLAudioElement;
    direct.unmount();
    act(() => {
      fireEvent.ended(directAudio);
    });
    expect(sessionCatalogueState().elapsed).toBe(120);

    // Adopting another account resets selection and clears the previous account's stream.
    const other = await loaded({ accountId: "acct-2", listening });
    expect(other.result.current.selected).toBeNull();
    expect(other.result.current.src).toBeNull();
    other.unmount();

    // Late protocol load response/error from an older epoch is ignored after reset.
    let resolveProtocols!: (v: { protocols: Protocol[]; total: number }) => void;
    apiMock.protocols.mockImplementationOnce(
      () => new Promise((r) => { resolveProtocols = r; }),
    );
    const stale1 = renderHook(() => useSessionCatalogue(inputs({ accountId: "acct-stale" })));
    act(() => resetSessionCatalogue());
    resolveProtocols({ protocols: [FOCUS], total: 1 });
    await Promise.resolve();
    stale1.unmount();

    let rejectProtocols!: (e: Error) => void;
    apiMock.protocols.mockImplementationOnce(
      () => new Promise((_r, rej) => { rejectProtocols = rej; }),
    );
    const stale2 = renderHook(() => useSessionCatalogue(inputs({ accountId: "acct-stale-2" })));
    act(() => resetSessionCatalogue());
    rejectProtocols(new Error("late err"));
    await Promise.resolve();
    expect(sessionCatalogueState().error).toBeNull();
    stale2.unmount();
  });
});
