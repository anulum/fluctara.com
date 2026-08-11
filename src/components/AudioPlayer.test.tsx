// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the shared audio player
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const graphMock = vi.hoisted(() => ({
  setVolume: vi.fn(),
  setBalance: vi.fn(),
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

function audioEl(): HTMLAudioElement {
  return document.querySelector("audio") as HTMLAudioElement;
}

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  createAudioGraph.mockClear();
  graphMock.setVolume.mockClear();
  graphMock.setBalance.mockClear();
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
    render(<AudioPlayer src="https://api.fluctara.com/api/v1/stream/audio?token=t" />);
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
});
