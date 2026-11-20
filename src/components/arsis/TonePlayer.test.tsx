// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tone player control outcomes that arrive after Stop
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { Protocol } from "@/lib/arsis/contracts";
import { arsisMessages } from "@/lib/arsis/messages";
import { TonePlayer } from "./TonePlayer";

const { pause, player } = vi.hoisted(() => {
  const pause = { release: () => {} };
  const player = {
    start: vi.fn(async () => {}),
    pause: vi.fn(() => new Promise<void>((done) => { pause.release = done; })),
    resume: vi.fn(async () => {}),
    seek: vi.fn(async () => {}),
    dispose: vi.fn(),
    setVolume: vi.fn(),
    setPan: vi.fn(),
  };
  return { pause, player };
});

vi.mock("@/components/ListeningAllowance", () => ({ ListeningAllowance: () => null }));
vi.mock("@/lib/session-player", () => ({ createSessionPlayer: () => player }));
vi.mock("@/lib/listening-client", () => ({
  ListeningClient: class {
    local = async () => ({ started: async () => {}, cancel: async () => {} });
  },
}));

const m = arsisMessages("en");
const protocol: Protocol = {
  protocol_name: "focus-alpha",
  internal_protocol_id: "preset-1",
  goal: "focus",
  frequency_hz: 10,
  duration_minutes: 5,
  best_times: [],
  target_states: [],
  description: "",
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "mediaSession");
});

it("does not announce a pause that completes after Stop", async () => {
  render(<TonePlayer account="u" protocol={protocol} m={m} />);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: m.play })); });
  expect(screen.getByRole("status")).toHaveTextContent(m.playing);
  act(() => { fireEvent.click(screen.getByRole("button", { name: m.pause })); });
  expect(player.pause).toHaveBeenCalledOnce();
  act(() => { fireEvent.click(screen.getByRole("button", { name: m.stop })); });
  await act(async () => { pause.release(); });
  expect(screen.getByRole("status")).toHaveTextContent(m.stopped);
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByRole("button", { name: m.play })).toBeEnabled();
});

it("reports a tone length it cannot play instead of starting", async () => {
  player.start.mockClear();
  render(<TonePlayer account="u" protocol={protocol} m={m} />);
  fireEvent.change(screen.getByLabelText(m.minutes), { target: { value: "" } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: m.play })); });
  expect(screen.getByRole("alert")).toHaveTextContent(m.playbackFailed);
  expect(player.start).not.toHaveBeenCalled();
});

it("lets the lock screen pause, resume, seek and stop the tone", async () => {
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
  Object.defineProperty(navigator, "mediaSession", { configurable: true, value: session });
  vi.stubGlobal("MediaMetadata", class { constructor(readonly init: MediaMetadataInit) {} });
  const fire = (action: string, details: Partial<MediaSessionActionDetails> = {}) =>
    handlers.get(action)?.({ action, ...details } as MediaSessionActionDetails);
  player.pause.mockClear();
  player.resume.mockClear();
  render(<TonePlayer account="u" protocol={protocol} m={m} />);
  expect(session.metadata).toBeNull();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: m.play })); });
  expect(session.metadata?.init).toEqual({ title: "Focus · 10 Hz", artist: "Fluctara" });
  expect(session.playbackState).toBe("playing");
  act(() => fire("pause"));
  await act(async () => { pause.release(); });
  expect(player.pause).toHaveBeenCalledOnce();
  expect(session.playbackState).toBe("paused");
  await act(async () => fire("pause"));
  expect(player.pause).toHaveBeenCalledOnce();
  await act(async () => fire("play"));
  expect(player.resume).toHaveBeenCalledOnce();
  await act(async () => fire("play"));
  expect(player.resume).toHaveBeenCalledOnce();
  await act(async () => fire("seekto", { seekTime: 12.5 }));
  expect(player.seek).toHaveBeenCalledWith(12500);
  act(() => fire("stop"));
  expect(screen.getByRole("status")).toHaveTextContent(m.stopped);
  expect(session.metadata).toBeNull();
});
