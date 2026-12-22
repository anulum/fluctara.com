// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for SyncedAudioDeck synchronised playback, autoplay unlock, and cleanup
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import type { PreparedAudio } from "@/lib/shared-audio-player";
import { togetherMessages } from "@/lib/together/messages";
import {
  SyncedAudioDeck,
  defaultActivateTogetherStream,
  effectiveTogetherVolume,
} from "./SyncedAudioDeck";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function stubAudioElement(playImpl: () => Promise<void>) {
  let paused = true;
  const play = vi.fn(() =>
    playImpl().then(() => {
      paused = false;
    }),
  );
  const pause = vi.fn(() => {
    paused = true;
  });
  Object.defineProperty(HTMLMediaElement.prototype, "paused", {
    configurable: true,
    get: () => paused,
  });
  Object.defineProperty(HTMLMediaElement.prototype, "play", {
    configurable: true,
    value: play,
  });
  Object.defineProperty(HTMLMediaElement.prototype, "pause", {
    configurable: true,
    value: pause,
  });
  return { play, pause };
}

describe("SyncedAudioDeck", () => {
  const m = togetherMessages("en");

  it("prepares stream during countdown, starts at synchronised position, pauses, and ends", async () => {
    const { play, pause } = stubAudioElement(() => Promise.resolve());
    const started = vi.fn(() => Promise.resolve());
    const cancel = vi.fn(() => Promise.resolve());
    const activateStream = vi.fn(
      async (): Promise<PreparedAudio> => ({
        src: "https://api.fluctara.com/api/v1/stream/audio?token=abc",
        started,
        cancel,
      }),
    );

    const { rerender } = render(
      <SyncedAudioDeck
        accountId="u1"
        protocolId="alpha_10hz"
        protocolName="Alpha Calm"
        durationMinutes={10}
        phase="countdown"
        positionMs={0}
        countdownMs={5_000}
        offsetMs={12}
        bestRttMs={18.4}
        messages={m}
        activateStream={activateStream}
      />,
    );

    // The stream is still being prepared; the countdown resets the position once it is ready.
    const audio = screen.getByTestId("together-audio") as HTMLAudioElement;
    expect(audio).not.toHaveAttribute("src");
    audio.currentTime = 4;

    expect(screen.getByText("Starting in 0:05")).toBeInTheDocument();
    expect(screen.getByText("Clock offset: +12 ms · RTT 18 ms")).toBeInTheDocument();
    await waitFor(() => expect(activateStream).toHaveBeenCalledWith("alpha_10hz", 600, expect.any(AbortSignal)));

    await waitFor(() => expect(audio.currentTime).toBe(0));
    rerender(
      <SyncedAudioDeck
        accountId="u1"
        protocolId="alpha_10hz"
        protocolName="Alpha Calm"
        durationMinutes={10}
        phase="countdown"
        positionMs={0}
        countdownMs={2_000}
        offsetMs={12}
        bestRttMs={18.4}
        messages={m}
        activateStream={activateStream}
      />,
    );
    expect(audio.currentTime).toBe(0);
    expect(play).not.toHaveBeenCalled();

    // Transition into playing at 12.5 s -> seeks and starts playback + confirms lease
    rerender(
      <SyncedAudioDeck
        accountId="u1"
        protocolId="alpha_10hz"
        protocolName="Alpha Calm"
        durationMinutes={10}
        phase="playing"
        positionMs={12_500}
        countdownMs={0}
        offsetMs={-4}
        bestRttMs={15}
        messages={m}
        activateStream={activateStream}
      />,
    );

    await waitFor(() => expect(play).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(started).toHaveBeenCalledTimes(1));
    expect(audio.currentTime).toBe(12.5);
    expect(screen.getByText(m.audioSynced)).toBeInTheDocument();
    expect(screen.getByText("Clock offset: -4 ms · RTT 15 ms")).toBeInTheDocument();

    // Small drift within tolerance does not re-seek or re-play
    rerender(
      <SyncedAudioDeck
        accountId="u1"
        protocolId="alpha_10hz"
        protocolName="Alpha Calm"
        durationMinutes={10}
        phase="playing"
        positionMs={12_600}
        countdownMs={0}
        offsetMs={-4}
        bestRttMs={15}
        messages={m}
        activateStream={activateStream}
      />,
    );
    expect(audio.currentTime).toBe(12.5);

    // Volume slider adjusts audio.volume
    fireEvent.change(screen.getByLabelText("Volume"), { target: { value: "0.4" } });
    expect(audio.volume).toBeCloseTo(0.4);

    // Host pauses -> audio pauses immediately
    rerender(
      <SyncedAudioDeck
        accountId="u1"
        protocolId="alpha_10hz"
        protocolName="Alpha Calm"
        durationMinutes={10}
        phase="paused"
        positionMs={12_600}
        countdownMs={0}
        offsetMs={-4}
        bestRttMs={15}
        messages={m}
        activateStream={activateStream}
      />,
    );
    expect(pause).toHaveBeenCalled();
    expect(screen.getByText("Paused · 0:12")).toBeInTheDocument();

    // Host resumes -> plays again without double-confirming lease
    rerender(
      <SyncedAudioDeck
        accountId="u1"
        protocolId="alpha_10hz"
        protocolName="Alpha Calm"
        durationMinutes={10}
        phase="playing"
        positionMs={12_600}
        countdownMs={0}
        offsetMs={-4}
        bestRttMs={15}
        messages={m}
        activateStream={activateStream}
      />,
    );
    await waitFor(() => expect(play).toHaveBeenCalledTimes(2));
    expect(started).toHaveBeenCalledTimes(1);

    // Host ends -> displays ended status cleanly
    rerender(
      <SyncedAudioDeck
        accountId="u1"
        protocolId="alpha_10hz"
        protocolName="Alpha Calm"
        durationMinutes={10}
        phase="ended"
        positionMs={12_600}
        countdownMs={0}
        offsetMs={-4}
        bestRttMs={15}
        messages={m}
        activateStream={activateStream}
      />,
    );
    expect(screen.getByText("Ended · 0:12")).toBeInTheDocument();
    expect(cancel).not.toHaveBeenCalled();
  });

  it("shows one-click audio unlock when browser blocks autoplay and retries on click", async () => {
    let allow = false;
    stubAudioElement(() => (allow ? Promise.resolve() : Promise.reject(new Error("NotAllowedError"))));
    const started = vi.fn(() => Promise.resolve());
    const activateStream = vi.fn(
      async (): Promise<PreparedAudio> => ({
        src: "https://api.fluctara.com/api/v1/stream/audio?token=xyz",
        started,
        cancel: async () => {},
      }),
    );

    render(
      <SyncedAudioDeck
        accountId="u1"
        protocolId="alpha_10hz"
        protocolName="Alpha Calm"
        durationMinutes={5}
        phase="playing"
        positionMs={8_000}
        countdownMs={0}
        offsetMs={0}
        bestRttMs={null}
        messages={m}
        activateStream={activateStream}
      />,
    );

    expect(screen.getByText("Clock offset: …")).toBeInTheDocument();
    const unlock = await screen.findByRole("button", { name: m.unlockAudioButton });
    // First click while still blocked keeps unlock visible
    fireEvent.click(unlock);
    await waitFor(() => expect(screen.getByRole("button", { name: m.unlockAudioButton })).toBeInTheDocument());

    // Now allow playback -> click unlocks, confirms lease, and hides unlock button
    allow = true;
    fireEvent.click(unlock);
    await waitFor(() => expect(started).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("button", { name: m.unlockAudioButton })).not.toBeInTheDocument();
  });

  it("cancels an unstarted lease on unmount and surfaces preparation errors", async () => {
    stubAudioElement(() => Promise.resolve());
    const cancel = vi.fn(() => Promise.resolve());
    let resolveLate: ((value: PreparedAudio) => void) | null = null;
    const lateActivate = vi.fn(
      () =>
        new Promise<PreparedAudio>((resolve) => {
          resolveLate = resolve;
        }),
    );

    const { unmount } = render(
      <SyncedAudioDeck
        accountId="u1"
        protocolId="alpha_10hz"
        protocolName="Alpha Calm"
        durationMinutes={5}
        phase="waiting"
        positionMs={0}
        countdownMs={0}
        offsetMs={0}
        bestRttMs={null}
        messages={m}
        activateStream={lateActivate}
      />,
    );

    await act(async () => {
      await new Promise((resolve) => window.setTimeout(resolve, 10));
    });
    expect(screen.getByText(m.preparingAudio)).toBeInTheDocument();
    unmount();
    resolveLate!({ src: "/stream", started: async () => {}, cancel: () => Promise.reject(new Error("gone")) });
    await act(async () => {
      await Promise.resolve();
    });

    // Late rejection after unmount is ignored cleanly
    let rejectLate: ((err: Error) => void) | null = null;
    const { unmount: unmountReject } = render(
      <SyncedAudioDeck
        accountId="u1"
        protocolId="alpha_10hz"
        protocolName="Alpha Calm"
        durationMinutes={5}
        phase="waiting"
        positionMs={0}
        countdownMs={0}
        offsetMs={0}
        bestRttMs={null}
        messages={m}
        activateStream={() =>
          new Promise<PreparedAudio>((_resolve, reject) => {
            rejectLate = reject;
          })
        }
      />,
    );
    unmountReject();
    rejectLate!(new Error("late failure"));
    await act(async () => {
      await Promise.resolve();
    });

    // Also cancels an already-loaded but unstarted lease on unmount
    const cancelLoaded = vi.fn(() => Promise.resolve());
    const { unmount: unmountLoaded } = render(
      <SyncedAudioDeck
        accountId="u1"
        protocolId="alpha_10hz"
        protocolName="Alpha Calm"
        durationMinutes={5}
        phase="waiting"
        positionMs={0}
        countdownMs={0}
        offsetMs={0}
        bestRttMs={null}
        messages={m}
        activateStream={async () => ({ src: "/stream", started: async () => {}, cancel: cancelLoaded })}
      />,
    );
    await waitFor(() => expect(screen.getByTestId("together-audio")).toHaveAttribute("src", "/stream"));
    unmountLoaded();
    expect(cancelLoaded).toHaveBeenCalledTimes(1);
    expect(cancel).not.toHaveBeenCalled();

    // Surfaces Error and non-Error rejection messages cleanly
    render(
      <SyncedAudioDeck
        accountId="u1"
        protocolId="alpha_10hz"
        protocolName="Alpha Calm"
        durationMinutes={5}
        phase="waiting"
        positionMs={0}
        countdownMs={0}
        offsetMs={0}
        bestRttMs={null}
        messages={m}
        activateStream={async () => {
          throw new Error("Stream quota reached");
        }}
      />,
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("Stream quota reached");
    cleanup();

    render(
      <SyncedAudioDeck
        accountId="u1"
        protocolId="alpha_10hz"
        protocolName="Alpha Calm"
        durationMinutes={5}
        phase="waiting"
        positionMs={0}
        countdownMs={0}
        offsetMs={0}
        bestRttMs={null}
        messages={m}
        activateStream={async () => {
          throw "unexpected";
        }}
      />,
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(m.genericError);
  });

  it("handles null protocolId without fetching and wires defaultActivateTogetherStream", async () => {
    stubAudioElement(() => Promise.resolve());
    const tokenSpy = vi.spyOn(api, "getStreamToken").mockResolvedValue({
      token: "tok123",
      url: "/api/v1/stream/audio?token=tok123",
      expires_in: 600,
      content_type: "audio/wav",
    });
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            admission_id: "adm1",
            url: "/api/v1/stream/audio?token=live123",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );

    render(
      <SyncedAudioDeck
        accountId="u1"
        protocolId={null}
        protocolName="No protocol"
        durationMinutes={5}
        phase="waiting"
        positionMs={0}
        countdownMs={0}
        offsetMs={0}
        bestRttMs={null}
        messages={m}
      />,
    );
    expect(tokenSpy).not.toHaveBeenCalled();
    cleanup();

    // Default activator runs cleanly when activateStream prop is omitted
    render(
      <SyncedAudioDeck
        accountId="u1"
        protocolId="alpha_10hz"
        protocolName="Alpha Calm"
        durationMinutes={5}
        phase="waiting"
        positionMs={0}
        countdownMs={0}
        offsetMs={0}
        bestRttMs={null}
        messages={m}
      />,
    );
    await waitFor(() => expect(tokenSpy).toHaveBeenCalledWith("alpha_10hz", 300, undefined, expect.any(AbortSignal)));
    await waitFor(() => expect(screen.getByTestId("together-audio")).toHaveAttribute("src", expect.stringContaining("token=live123")));
    expect(fetchSpy).toHaveBeenCalled();
    const prepared = await defaultActivateTogetherStream(
      "u1",
      "alpha_10hz",
      300,
      new AbortController().signal,
    );
    expect(prepared.src).toContain("token=live123");
  });

  it("pauses playback immediately when the room socket disconnects and resumes once reconnected", async () => {
    const audio = stubAudioElement(() => Promise.resolve());
    const activateStream = vi.fn(async () => ({
      src: "/api/v1/stream/audio?token=drop",
      started: vi.fn(async () => {}),
      cancel: vi.fn(async () => {}),
    }));

    const { rerender } = render(
      <SyncedAudioDeck
        accountId="u1"
        protocolId="alpha_10hz"
        protocolName="Alpha Calm"
        durationMinutes={10}
        phase="playing"
        positionMs={4_000}
        countdownMs={0}
        offsetMs={0}
        bestRttMs={10}
        connected={true}
        messages={m}
        activateStream={activateStream}
      />,
    );
    await waitFor(() => expect(audio.play).toHaveBeenCalledTimes(1));
    expect(screen.getByText(m.audioSynced)).toBeInTheDocument();

    // Socket drops while phase is still locally "playing" -> pause immediately
    rerender(
      <SyncedAudioDeck
        accountId="u1"
        protocolId="alpha_10hz"
        protocolName="Alpha Calm"
        durationMinutes={10}
        phase="playing"
        positionMs={4_500}
        countdownMs={0}
        offsetMs={0}
        bestRttMs={10}
        connected={false}
        messages={m}
        activateStream={activateStream}
      />,
    );
    expect(audio.pause).toHaveBeenCalledTimes(1);
    expect(screen.getByText(m.disconnectedAudioPaused)).toBeInTheDocument();
    expect(screen.queryByText(m.audioSynced)).not.toBeInTheDocument();

    // Reconnected -> seeks to refreshed position and resumes
    rerender(
      <SyncedAudioDeck
        accountId="u1"
        protocolId="alpha_10hz"
        protocolName="Alpha Calm"
        durationMinutes={10}
        phase="playing"
        positionMs={12_000}
        countdownMs={0}
        offsetMs={0}
        bestRttMs={10}
        connected={true}
        messages={m}
        activateStream={activateStream}
      />,
    );
    await waitFor(() => expect(audio.play).toHaveBeenCalledTimes(2));
    expect((screen.getByTestId("together-audio") as HTMLAudioElement).currentTime).toBeCloseTo(12, 2);
  });

  it("scales volume safely by intensity without restarting playback and swaps cleanly on protocol change", async () => {
    expect(effectiveTogetherVolume(0, 1.5)).toBe(0);
    expect(effectiveTogetherVolume(0.8, 0.5)).toBeCloseTo(0.4, 5);
    expect(effectiveTogetherVolume(0.8, 1.5)).toBe(1);
    expect(effectiveTogetherVolume(0.8, Number.NaN)).toBeCloseTo(0.8, 5);

    const audio = stubAudioElement(() => Promise.resolve());
    const activateStream = vi.fn(async (protocolId: string) => ({
      src: `/api/v1/stream/audio?proto=${protocolId}`,
      started: vi.fn(async () => {}),
      cancel: vi.fn(async () => {}),
    }));

    const { rerender } = render(
      <SyncedAudioDeck
        accountId="u1"
        protocolId="alpha_10hz"
        protocolName="Alpha Calm"
        durationMinutes={10}
        phase="playing"
        positionMs={4_000}
        countdownMs={0}
        offsetMs={0}
        bestRttMs={10}
        intensity={1}
        connected={true}
        messages={m}
        activateStream={activateStream}
      />,
    );
    await waitFor(() => expect(audio.play).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId("together-room-intensity")).not.toBeInTheDocument();

    // Intensity-only change adjusts volume smoothly without re-activating the stream
    rerender(
      <SyncedAudioDeck
        accountId="u1"
        protocolId="alpha_10hz"
        protocolName="Alpha Calm"
        durationMinutes={10}
        phase="playing"
        positionMs={4_500}
        countdownMs={0}
        offsetMs={0}
        bestRttMs={10}
        intensity={0.5}
        connected={true}
        messages={m}
        activateStream={activateStream}
      />,
    );
    expect(activateStream).toHaveBeenCalledTimes(1);
    expect((screen.getByTestId("together-audio") as HTMLAudioElement).volume).toBeCloseTo(0.4, 5);
    expect(screen.getByTestId("together-room-intensity")).toHaveTextContent("0.5×");

    // Protocol change pauses old audio immediately while loading the new protocol stream
    rerender(
      <SyncedAudioDeck
        accountId="u1"
        protocolId="theta_6hz"
        protocolName="Deep Theta"
        durationMinutes={10}
        phase="countdown"
        positionMs={0}
        countdownMs={5_000}
        offsetMs={0}
        bestRttMs={10}
        intensity={1.5}
        connected={true}
        messages={m}
        activateStream={activateStream}
      />,
    );
    expect(audio.pause).toHaveBeenCalled();
    await waitFor(() => expect(activateStream).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(screen.getByTestId("together-audio")).toHaveAttribute(
        "src",
        "/api/v1/stream/audio?proto=theta_6hz",
      ),
    );
    expect((screen.getByTestId("together-audio") as HTMLAudioElement).volume).toBe(1);
  });
});
