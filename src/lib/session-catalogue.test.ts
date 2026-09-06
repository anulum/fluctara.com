// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the protocol catalogue and in-flight stream custody
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Protocol } from "@/lib/api";
import { QUALITY_PRESETS } from "@/lib/generators";

const apiMock = vi.hoisted(() => ({
  protocols: vi.fn(),
  getStreamToken: vi.fn(),
}));
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, api: apiMock };
});

import {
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
  apiMock.protocols.mockReset().mockResolvedValue({ protocols: [NAP, FOCUS], total: 2 });
  apiMock.getStreamToken.mockReset().mockResolvedValue(STREAM);
});
afterEach(cleanup);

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
  });
});
