// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the persistent audio bar
import { act, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { claimAudioSession, type AudioSessionClaim } from "@/lib/audio-session-bus";
import type { MediaSessionActions, MediaSessionView } from "@/lib/media-session";
import { registerLiveSharedAudioSource } from "@/lib/shared-audio-player";
import { PersistentAudioShell } from "./PersistentAudioShell";

const route = vi.hoisted(() => ({ pathname: "/library" as string | null }));
vi.mock("next/navigation", () => ({ usePathname: () => route.pathname }));

const view = (overrides: Partial<MediaSessionView> = {}): MediaSessionView => ({
  title: "Morning focus", playing: true, positionS: 12.4, durationS: 600, ...overrides,
});

function controls() {
  return { play: vi.fn(), pause: vi.fn(), stop: vi.fn(), seekTo: vi.fn() } satisfies MediaSessionActions;
}

const held: AudioSessionClaim[] = [];
function claim(state: MediaSessionView, actions: MediaSessionActions, href: string | null = null): AudioSessionClaim {
  let claimed: AudioSessionClaim | undefined;
  act(() => {
    claimed = claimAudioSession(state, actions, href);
  });
  held.push(claimed as AudioSessionClaim);
  return claimed as AudioSessionClaim;
}

interface Sentinel {
  released: boolean;
  release: ReturnType<typeof vi.fn>;
}

function installWakeLock() {
  const sentinels: Sentinel[] = [];
  const answers: { grant: () => void; refuse: () => void }[] = [];
  const request = vi.fn(
    () =>
      new Promise<Sentinel>((resolve, reject) => {
        answers.push({
          grant: () => {
            const sentinel: Sentinel = {
              released: false,
              release: vi.fn(async () => {
                sentinel.released = true;
              }),
            };
            sentinels.push(sentinel);
            resolve(sentinel);
          },
          refuse: () => reject(new DOMException("battery saver", "NotAllowedError")),
        });
      }),
  );
  Object.defineProperty(navigator, "wakeLock", { configurable: true, value: { request } });
  return { request, answers, sentinels };
}

afterEach(() => {
  act(() => {
    for (const claimed of held.splice(0)) claimed.release();
  });
  Reflect.deleteProperty(navigator, "wakeLock");
  route.pathname = "/library";
});

describe("PersistentAudioShell", () => {
  it("renders nothing while no session plays, on the client and the server", () => {
    const { container } = render(<PersistentAudioShell />);
    expect(container).toBeEmptyDOMElement();
    expect(renderToString(<PersistentAudioShell />)).toBe("");
  });

  it("shows the playing session and drives its own controls", () => {
    render(<PersistentAudioShell />);
    const actions = controls();
    const session = claim(view(), actions);
    expect(screen.getByRole("region", { name: "Now playing" })).toBeInTheDocument();
    expect(screen.getByText("Morning focus")).toBeInTheDocument();
    expect(screen.getByText("0:12 / 10:00")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "Keep screen on" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(actions.pause).toHaveBeenCalledOnce();
    act(() => session.update(view({ playing: false, positionS: 3725, durationS: 28_800 }), actions));
    expect(screen.getByText("1:02:05 / 8:00:00 · Paused")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    expect(actions.play).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(actions.stop).toHaveBeenCalledOnce();
    act(() => session.release());
    expect(screen.queryByRole("region", { name: "Now playing" })).not.toBeInTheDocument();
  });

  it("links back to the session's own page from every other page", () => {
    const bar = render(<PersistentAudioShell />);
    claim(view({ title: "Morning focus" }), controls(), "/plans");
    expect(screen.getByRole("link", { name: "Open session" })).toHaveAttribute("href", "/plans");
    route.pathname = "/plans";
    bar.rerender(<PersistentAudioShell />);
    expect(screen.queryByRole("link", { name: "Open session" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Stop" })).toBeInTheDocument();
  });

  it("offers only stop for a live session without a timeline", () => {
    render(<PersistentAudioShell />);
    const live = { pause: vi.fn(), stop: vi.fn() };
    claim(view({ title: "Vagal rhythm", positionS: -2, durationS: 0 }), live);
    expect(screen.getByText("0:00")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pause" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(live.stop).toHaveBeenCalledOnce();
  });

  it("keeps the screen on only for this session and only while it plays", async () => {
    const wake = installWakeLock();
    render(<PersistentAudioShell />);
    const actions = controls();
    const session = claim(view(), actions);
    const keep = screen.getByRole("checkbox", { name: "Keep screen on" });
    expect(keep).not.toBeChecked();
    expect(wake.request).not.toHaveBeenCalled();
    fireEvent.click(keep);
    expect(keep).toBeChecked();
    expect(wake.request).toHaveBeenCalledWith("screen");
    await act(async () => wake.answers[0].grant());
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    act(() => session.update(view({ playing: false }), actions));
    expect(wake.sentinels[0].release).toHaveBeenCalledOnce();
    act(() => session.update(view(), actions));
    expect(wake.request).toHaveBeenCalledTimes(2);
    await act(async () => wake.answers[1].grant());
    fireEvent.click(keep);
    expect(wake.sentinels[1].release).toHaveBeenCalledOnce();

    act(() => session.release());
    claim(view({ title: "Evening wind-down" }), controls());
    expect(screen.getByRole("checkbox", { name: "Keep screen on" })).not.toBeChecked();
    expect(wake.request).toHaveBeenCalledTimes(2);
  });

  it("says so when the browser declines to keep the screen on", async () => {
    const wake = installWakeLock();
    render(<PersistentAudioShell />);
    claim(view(), controls());
    fireEvent.click(screen.getByRole("checkbox", { name: "Keep screen on" }));
    await act(async () => wake.answers[0].refuse());
    expect(screen.getByRole("status")).toHaveTextContent("The browser did not keep the screen on");
    fireEvent.click(screen.getByRole("checkbox", { name: "Keep screen on" }));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
  it("links to the live cymatics view while a live analyser plays, except on that view itself", () => {
    const bar = render(<PersistentAudioShell />);
    claim(view({ title: "Closed-loop · 0.1 Hz RSA" }), controls(), "/closedloop");
    expect(screen.queryByRole("link", { name: "Live cymatics" })).not.toBeInTheDocument();
    let live!: ReturnType<typeof registerLiveSharedAudioSource>;
    act(() => {
      live = registerLiveSharedAudioSource({
        slotId: "closedloop-live",
        title: "Closed-loop · 0.1 Hz RSA",
        analyser: {} as AnalyserNode,
        readClock: () => null,
      });
    });
    try {
      expect(screen.getByRole("link", { name: "Live cymatics" })).toHaveAttribute("href", "/cymatics");
      route.pathname = "/cymatics";
      bar.rerender(<PersistentAudioShell />);
      expect(screen.queryByRole("link", { name: "Live cymatics" })).not.toBeInTheDocument();
      route.pathname = "/library";
      bar.rerender(<PersistentAudioShell />);
      expect(screen.getByRole("link", { name: "Live cymatics" })).toBeInTheDocument();
    } finally {
      act(() => live.unregister());
    }
    expect(screen.queryByRole("link", { name: "Live cymatics" })).not.toBeInTheDocument();
  });
});
