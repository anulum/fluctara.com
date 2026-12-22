// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the shared audio player
import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
  analyser: {} as AnalyserNode,
}));
const createAudioGraph = vi.hoisted(() =>
  vi.fn<() => typeof graphMock | null>(() => graphMock),
);

vi.mock("@/lib/audio-graph", () => ({
  createAudioGraph,
  isAudioGraphSupported: () => true,
}));
vi.mock("./WaveformScope", () => ({ WaveformScope: () => <div data-testid="scope" /> }));

import { AudioPlayer } from "./AudioPlayer";
import {
  bindSharedAudioSlot,
  clearSharedAudioSlot,
  sharedAudioSlotState,
} from "@/lib/shared-audio-player";

function audioEl(): HTMLAudioElement {
  return document.querySelector("audio") as HTMLAudioElement;
}

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  createAudioGraph.mockClear();
  graphMock.setVolume.mockClear();
  graphMock.setBalance.mockClear();
  graphMock.setEarCompensation.mockClear();
  graphMock.setLevelCeiling.mockClear();
  graphMock.isMonoDestination = false;
  graphMock.resume.mockClear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("AudioPlayer", () => {
  it("renders nothing without a source", () => {
    render(<AudioPlayer src={null} />);
    expect(screen.queryByLabelText("Play")).not.toBeInTheDocument();
  });

  it("applies per-ear cuts when the graph is created and whenever they change", async () => {
    const user = userEvent.setup();
    const compensation = { left: [{ frequencyHz: 2000, gainDb: -8 }], right: [] };
    const view = render(<AudioPlayer src="blob:x" earCompensation={compensation} />);
    expect(graphMock.setEarCompensation).not.toHaveBeenCalled();
    await user.click(screen.getByLabelText("Play"));
    expect(graphMock.setEarCompensation).toHaveBeenCalledWith(compensation);
    view.rerender(<AudioPlayer src="blob:x" earCompensation={null} />);
    expect(graphMock.setEarCompensation).toHaveBeenLastCalledWith(null);
  });

  it("applies a level ceiling when the graph is created and whenever it changes", async () => {
    const user = userEvent.setup();
    const view = render(<AudioPlayer src="blob:x" levelCeiling={0.2} />);
    expect(graphMock.setLevelCeiling).not.toHaveBeenCalled();
    await user.click(screen.getByLabelText("Play"));
    expect(graphMock.setLevelCeiling).toHaveBeenCalledWith(0.2);
    view.rerender(<AudioPlayer src="blob:x" />);
    expect(graphMock.setLevelCeiling).toHaveBeenLastCalledWith(1);
  });

  it("creates the graph and plays from the transport control", async () => {
    const user = userEvent.setup();
    render(<AudioPlayer src="blob:x" />);
    await user.click(screen.getByLabelText("Play"));
    expect(createAudioGraph).toHaveBeenCalled();
    expect(graphMock.resume).toHaveBeenCalled();
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
  });

  it("autoplays a new source", async () => {
    render(<AudioPlayer src="blob:x" autoPlay />);
    await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalled());
  });

  it("requests CORS-enabled media for cross-origin API streams", () => {
    render(<AudioPlayer src="https://media.example.test/api/v1/stream/audio?token=t" />);
    expect(audioEl()).toHaveAttribute("crossorigin", "anonymous");
  });

  it("reuses the graph across plays", async () => {
    const user = userEvent.setup();
    render(<AudioPlayer src="blob:x" />);
    await user.click(screen.getByLabelText("Play"));
    await user.click(screen.getByLabelText("Play"));
    expect(createAudioGraph).toHaveBeenCalledTimes(1);
  });

  it("treats an unknown duration as zero", () => {
    render(<AudioPlayer src="blob:x" />);
    fireEvent.loadedMetadata(audioEl());
    expect(screen.getByLabelText("Seek")).toHaveAttribute("max", "0");
  });

  it("toggles to pause once playing", async () => {
    const user = userEvent.setup();
    render(<AudioPlayer src="blob:x" />);
    fireEvent.play(audioEl());
    await user.click(screen.getByLabelText("Pause"));
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
  });

  it("stops by pausing and rewinding", async () => {
    const user = userEvent.setup();
    const onStop = vi.fn();
    render(<AudioPlayer src="blob:x" onStop={onStop} />);
    const audio = audioEl();
    audio.currentTime = 12;
    await user.click(screen.getByLabelText("Stop"));
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
    expect(audio.currentTime).toBe(0);
    expect(screen.getByRole("status")).toHaveTextContent("Playback stopped");
    expect(onStop).toHaveBeenCalledOnce();
  });

  it("announces playback state without exposing the decorative waveform", () => {
    const { rerender } = render(<AudioPlayer src="blob:x" />);
    const audio = audioEl();
    expect(screen.getByRole("status")).toHaveTextContent("Playback ready");
    fireEvent.play(audio);
    expect(screen.getByRole("status")).toHaveTextContent("Playback started");
    fireEvent.ended(audio);
    expect(screen.getByRole("status")).toHaveTextContent("Playback complete");
    rerender(<AudioPlayer src="blob:y" />);
    expect(screen.getByRole("status")).toHaveTextContent("Playback ready");
  });

  it("routes volume and balance through the graph after play", async () => {
    const user = userEvent.setup();
    render(<AudioPlayer src="blob:x" />);
    await user.click(screen.getByLabelText("Play"));
    fireEvent.change(screen.getByLabelText("Volume"), { target: { value: "0.5" } });
    fireEvent.change(screen.getByLabelText("Balance"), { target: { value: "-0.4" } });
    expect(graphMock.setVolume).toHaveBeenCalledWith(0.5);
    expect(graphMock.setBalance).toHaveBeenCalledWith(-0.4);
  });

  it("falls back to element volume before a graph exists", () => {
    render(<AudioPlayer src="blob:x" />);
    fireEvent.change(screen.getByLabelText("Volume"), { target: { value: "0.25" } });
    // Balance has no element fallback; it must no-op without a graph.
    fireEvent.change(screen.getByLabelText("Balance"), { target: { value: "0.3" } });
    expect(audioEl().volume).toBe(0.25);
    expect(graphMock.setBalance).not.toHaveBeenCalled();
  });

  it("uses element volume when Web Audio is unavailable", async () => {
    createAudioGraph.mockReturnValueOnce(null);
    const user = userEvent.setup();
    render(<AudioPlayer src="blob:x" />);
    await user.click(screen.getByLabelText("Play"));
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
    expect(audioEl().volume).toBe(0.8);
  });

  it("caps the element volume at the level ceiling when Web Audio is unavailable", async () => {
    createAudioGraph.mockReturnValueOnce(null);
    const user = userEvent.setup();
    const view = render(<AudioPlayer src="blob:x" levelCeiling={0.2} />);
    // Before playback the element keeps its own volume: the graph may still be created then.
    expect(audioEl().volume).toBe(1);
    await user.click(screen.getByLabelText("Play"));
    expect(audioEl().volume).toBe(0.2);
    fireEvent.change(screen.getByLabelText("Volume"), { target: { value: "0.1" } });
    expect(audioEl().volume).toBe(0.1);
    fireEvent.change(screen.getByLabelText("Volume"), { target: { value: "0.9" } });
    expect(audioEl().volume).toBe(0.2);
    view.rerender(<AudioPlayer src="blob:x" levelCeiling={0.5} />);
    expect(audioEl().volume).toBe(0.5);
    view.rerender(<AudioPlayer src="blob:x" />);
    expect(audioEl().volume).toBe(0.9);
  });

  it("reflects pause events and a right-side balance", () => {
    render(<AudioPlayer src="blob:x" />);
    fireEvent.play(audioEl());
    expect(screen.getByLabelText("Pause")).toBeInTheDocument();
    fireEvent.pause(audioEl());
    expect(screen.getByLabelText("Play")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Balance"), { target: { value: "0.6" } });
    expect(screen.getByText("R60")).toBeInTheDocument();
  });

  it("tolerates missing callbacks", () => {
    render(<AudioPlayer src="blob:x" />);
    const audio = audioEl();
    fireEvent.timeUpdate(audio);
    fireEvent.ended(audio);
    expect(screen.getByLabelText("Play")).toBeInTheDocument();
  });

  it("reports actual play and pause media events", () => {
    const onPlay = vi.fn();
    const onPause = vi.fn();
    render(<AudioPlayer src="blob:x" onPlay={onPlay} onPause={onPause} />);
    fireEvent.play(audioEl());
    fireEvent.pause(audioEl());
    expect(onPlay).toHaveBeenCalledOnce();
    expect(onPause).toHaveBeenCalledOnce();
  });

  it("seeks, reports time, and signals the end", () => {
    const onEnded = vi.fn();
    const onTimeUpdate = vi.fn();
    render(<AudioPlayer src="blob:x" onEnded={onEnded} onTimeUpdate={onTimeUpdate} />);
    const audio = audioEl();
    Object.defineProperty(audio, "duration", { value: 100, configurable: true });
    fireEvent.loadedMetadata(audio);
    fireEvent.change(screen.getByLabelText("Seek"), { target: { value: "5" } });
    expect(audio.currentTime).toBe(5);
    fireEvent.timeUpdate(audio);
    expect(onTimeUpdate).toHaveBeenCalled();
    fireEvent.ended(audio);
    expect(onEnded).toHaveBeenCalled();
  });

  it("surfaces a dichotic headphone warning when the audio destination is mono", async () => {
    graphMock.isMonoDestination = true;
    const user = userEvent.setup();
    render(<AudioPlayer src="blob:x" />);
    expect(screen.queryByTestId("mono-destination-warning")).toBeNull();
    await user.click(screen.getByLabelText("Play"));
    expect(screen.getByTestId("mono-destination-warning")).toHaveTextContent(
      "Mono audio output detected",
    );
  });
});


it("deduplicates pending Play and cancels late admission after Stop", async () => {
  const lease = { src:"blob:admitted", started:vi.fn().mockResolvedValue(undefined), cancel:vi.fn().mockResolvedValue(undefined) };
  let resolve!: (value: typeof lease) => void;
  const prepare = vi.fn(() => new Promise<typeof lease>(r => {resolve=r;}));
  render(<AudioPlayer src="/prepared" prepareSource={prepare} />);
  fireEvent.click(screen.getByLabelText("Play"));
  fireEvent.click(screen.getByLabelText("Play"));
  await waitFor(() => expect(prepare).toHaveBeenCalledTimes(1));
  fireEvent.click(screen.getByLabelText("Stop"));
  await act(async () => { resolve(lease); });
  expect(lease.cancel).toHaveBeenCalledOnce();
  expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  expect(lease.started).not.toHaveBeenCalled();
});

it("reuses the intent after an uncertain admission response", async () => {
  const lease = { src:"blob:admitted", started:vi.fn().mockResolvedValue(undefined), cancel:vi.fn().mockResolvedValue(undefined) };
  const prepare = vi.fn().mockRejectedValueOnce(new Error("network")).mockResolvedValue(lease);
  render(<AudioPlayer src="/prepared" prepareSource={prepare} />);
  fireEvent.click(screen.getByLabelText("Play"));
  await screen.findByRole("alert");
  fireEvent.click(screen.getByLabelText("Play"));
  await waitFor(() => expect(lease.started).toHaveBeenCalledOnce());
  expect(prepare.mock.calls[0][0]).toBe(prepare.mock.calls[1][0]);
  fireEvent.play(audioEl());
  fireEvent.click(screen.getByLabelText("Pause"));
  fireEvent.pause(audioEl());
  fireEvent.click(screen.getByLabelText("Play"));
  await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2));
  expect(prepare).toHaveBeenCalledTimes(2);
  expect(lease.started).toHaveBeenCalledOnce();
});

it("refunds failed media startup and releases stale sources on unmount", async () => {
  const lease = { src:"blob:admitted", started:vi.fn().mockResolvedValue(undefined), cancel:vi.fn().mockResolvedValue(undefined) };
  const prepare = vi.fn().mockResolvedValue(lease);
  vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValueOnce(new Error("audio refused"));
  const view = render(<AudioPlayer src="/prepared" prepareSource={prepare} />);
  fireEvent.click(screen.getByLabelText("Play"));
  await screen.findByRole("alert");
  expect(lease.cancel).toHaveBeenCalledOnce();
  expect(lease.started).not.toHaveBeenCalled();
  fireEvent.click(screen.getByLabelText("Play"));
  await waitFor(() => expect(lease.started).toHaveBeenCalledOnce());
  expect(prepare.mock.calls[0][0]).not.toBe(prepare.mock.calls[1][0]);
  view.unmount();
  expect(lease.cancel).toHaveBeenCalledTimes(2);
});


it("autoplays once through Strict Mode effect replay", async () => {
  const lease = { src:"blob:admitted", started:vi.fn().mockResolvedValue(undefined), cancel:vi.fn().mockResolvedValue(undefined) };
  const prepare = vi.fn().mockResolvedValue(lease);
  render(<StrictMode><AudioPlayer src="/prepared" prepareSource={prepare} autoPlay /></StrictMode>);
  await waitFor(() => expect(lease.started).toHaveBeenCalledOnce());
  expect(prepare).toHaveBeenCalledOnce();
  expect(screen.getByLabelText("Play")).not.toBeDisabled();
});

it("publishes an AudioClockReader on mount, reads live context timing when playing, and clears on unmount", async () => {
  graphMock.analyser = {
    context: {
      currentTime: 4.25,
      outputLatency: 0.015,
      getOutputTimestamp: () => ({ contextTime: 4.24, performanceTime: 900 }),
    },
  } as unknown as AnalyserNode;
  let clockReader: (() => unknown) | null = null;
  const view = render(
    <AudioPlayer
      src="/clock-test.wav"
      onAudioClock={(reader) => {
        clockReader = reader;
      }}
    />,
  );
  expect(clockReader).not.toBeNull();
  expect(clockReader!()).toBeNull();

  fireEvent.click(screen.getByLabelText("Play"));
  await waitFor(() => expect(graphMock.resume).toHaveBeenCalledOnce());
  Object.defineProperty(audioEl(), "paused", { configurable: true, get: () => false });
  fireEvent.play(audioEl());
  expect(clockReader!()).toMatchObject({
    playing: true,
    contextTimeS: 4.25,
    outputContextTimeS: 4.24,
    outputLatencyS: 0.015,
  });

  view.unmount();
  expect(clockReader).toBeNull();
});

describe("AudioPlayer lock-screen session", () => {
  type Handler = ((details: MediaSessionActionDetails) => void) | null;

  function installSession() {
    const handlers = new Map<string, Handler>();
    const session = {
      metadata: null as { init: MediaMetadataInit } | null,
      playbackState: "none" as MediaSessionPlaybackState,
      setActionHandler: (action: string, handler: Handler) => {
        handlers.set(action, handler);
      },
      setPositionState: vi.fn(),
    };
    Object.defineProperty(navigator, "mediaSession", { configurable: true, value: session });
    vi.stubGlobal("MediaMetadata", class { constructor(readonly init: MediaMetadataInit) {} });
    const fire = (action: string, details: Partial<MediaSessionActionDetails> = {}) =>
      handlers.get(action)?.({ action, ...details } as MediaSessionActionDetails);
    return { session, fire };
  }

  afterEach(() => {
    act(() => clearSharedAudioSlot("session-compiled"));
    Reflect.deleteProperty(navigator, "mediaSession");
    vi.unstubAllGlobals();
  });

  it("renders as a stateless view over a persistent sessionSlot without stopping on unmount", async () => {
    const user = userEvent.setup();
    const onStop = vi.fn();
    let clockReader: (() => unknown) | null = null;
    bindSharedAudioSlot("session-compiled", {
      accountId: "acct-1",
      src: "/compiled.wav",
      mediaTitle: "Compiled session",
      onStop,
    });

    // Renders nothing when src prop is null or before slot is bound.
    const empty = render(<AudioPlayer sessionSlot="session-compiled" src={null} />);
    expect(screen.queryByLabelText("Play")).not.toBeInTheDocument();
    empty.unmount();
    clearSharedAudioSlot("session-compiled");
    const unbound = render(<AudioPlayer sessionSlot="session-compiled" src="/compiled.wav" />);
    expect(screen.queryByLabelText("Play")).not.toBeInTheDocument();
    unbound.unmount();

    bindSharedAudioSlot("session-compiled", {
      accountId: "acct-1",
      src: "/compiled.wav",
      mediaTitle: "Compiled session",
      onStop,
    });
    const view = render(
      <AudioPlayer
        sessionSlot="session-compiled"
        src="/compiled.wav"
        showSignalVisuals
        earCompensation={{ left: [{ frequencyHz: 1000, gainDb: -6 }], right: [] }}
        onAudioClock={(reader) => {
          clockReader = reader;
        }}
      />,
    );
    expect(clockReader).not.toBeNull();
    expect(clockReader!()).toBeNull();

    await user.click(screen.getByLabelText("Play"));
    const audio = document.querySelector("[data-shared-audio-host] audio") as HTMLAudioElement;
    Object.defineProperty(audio, "duration", { configurable: true, value: 120 });
    fireEvent.loadedMetadata(audio);
    fireEvent.play(audio);
    expect(screen.getByLabelText("Pause")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Seek"), { target: { value: "25" } });
    fireEvent.change(screen.getByLabelText("Volume"), { target: { value: "0.6" } });
    fireEvent.change(screen.getByLabelText("Balance"), { target: { value: "-0.3" } });
    expect(sharedAudioSlotState("session-compiled")).toMatchObject({
      currentTime: 25,
      volume: 0.6,
      balance: -0.3,
      playing: true,
    });

    await user.click(screen.getByLabelText("Pause"));
    fireEvent.pause(audio);
    expect(screen.getByLabelText("Play")).toBeInTheDocument();

    await user.click(screen.getByLabelText("Play"));
    fireEvent.play(audio);

    // Unmounting the view keeps the persistent slot playing!
    view.unmount();
    expect(clockReader).toBeNull();
    expect(onStop).not.toHaveBeenCalled();
    expect(sharedAudioSlotState("session-compiled").playing).toBe(true);

    // Remounting reconnects to the live slot and Stop closes it.
    render(<AudioPlayer sessionSlot="session-compiled" src="/compiled.wav" />);
    expect(screen.getByLabelText("Pause")).toBeInTheDocument();
    await user.click(screen.getByLabelText("Stop"));
    expect(onStop).toHaveBeenCalledOnce();
  });

  it("hands a level ceiling to the persistent slot's graph", async () => {
    const user = userEvent.setup();
    bindSharedAudioSlot("session-compiled", { accountId: "acct-1", src: "/compiled.wav" });
    const view = render(<AudioPlayer sessionSlot="session-compiled" src="/compiled.wav" levelCeiling={0.3} />);
    await user.click(screen.getByLabelText("Play"));
    expect(graphMock.setLevelCeiling).toHaveBeenLastCalledWith(0.3);
    view.rerender(<AudioPlayer sessionSlot="session-compiled" src="/compiled.wav" />);
    expect(graphMock.setLevelCeiling).toHaveBeenLastCalledWith(1);
  });

  it("offers the lock screen the player's own controls from the first play until stop", async () => {
    const { session, fire } = installSession();
    render(<AudioPlayer src="blob:x" mediaTitle="Calm breathing" />);
    expect(session.metadata).toBeNull();
    act(() => {
      fireEvent.play(audioEl());
    });
    expect(session.metadata?.init).toEqual({ title: "Calm breathing", artist: "Fluctara" });
    expect(session.playbackState).toBe("playing");
    act(() => fire("pause"));
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
    act(() => {
      fireEvent.pause(audioEl());
    });
    expect(session.playbackState).toBe("paused");
    await act(async () => fire("play"));
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
    act(() => fire("seekto", { seekTime: 30 }));
    expect(audioEl().currentTime).toBe(30);
    act(() => fire("stop"));
    expect(audioEl().currentTime).toBe(0);
    expect(session.metadata).toBeNull();
    expect(session.playbackState).toBe("none");
  });

  it("withdraws at the natural end and stays silent without a title", () => {
    const { session } = installSession();
    const view = render(<AudioPlayer src="blob:x" mediaTitle="Night" />);
    act(() => {
      fireEvent.play(audioEl());
    });
    expect(session.metadata?.init.title).toBe("Night");
    act(() => {
      fireEvent.ended(audioEl());
    });
    expect(session.metadata).toBeNull();
    view.unmount();
    render(<AudioPlayer src="blob:y" />);
    act(() => {
      fireEvent.play(audioEl());
    });
    expect(session.metadata).toBeNull();
  });

  it("isolates stereo balance L/R markers in LTR even inside an RTL document", () => {
    document.documentElement.dir = "rtl";
    try {
      render(<AudioPlayer src="blob:x" />);
      const control = screen.getByTestId("stereo-balance-control");
      expect(control).toHaveAttribute("dir", "ltr");
      expect(control).toHaveAttribute("data-anatomical-lr", "true");
      const left = screen.getByTestId("anatomical-left");
      const right = screen.getByTestId("anatomical-right");
      expect(left.textContent).toBe("L");
      expect(right.textContent).toBe("R");
      expect(left.compareDocumentPosition(right) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    } finally {
      document.documentElement.dir = "ltr";
    }
  });
});
