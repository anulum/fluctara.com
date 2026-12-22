// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Studio transport cancellation and immutable revision qualification
import { act, fireEvent, render, screen } from "@testing-library/react";
import { settlePage } from "../../../tests/settle-page";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import fixture from "../../../tests/fixtures/studio-timeline.json";
import { parseStudioTimeline } from "@/lib/studio-timeline";
import { createSessionPlayer, type SessionPlayer, type SessionPlayerDeps } from "@/lib/session-player";
import { ListeningClient, type ListeningLease } from "@/lib/listening-client";
import { TimelinePreview } from "./TimelinePreview";

// These tests drive the bed with procedural fixture sources; which sources a listener may
// hear is tested on its own, without this override, in the listening-approval tests.
vi.mock("@/lib/ambient/listening-approval", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ambient/listening-approval")>()),
  isApprovedForListening: () => true,
}));
vi.mock("@/lib/session-player", async original => ({ ...await original<typeof import("@/lib/session-player")>(), createSessionPlayer: vi.fn() }));
const revision = { project_id: "studio-" + "a".repeat(32), revision: 2, sha256: "b".repeat(64), content: parseStudioTimeline(fixture) };
let players: SessionPlayer[];
let leases: ListeningLease[];
/** Control external transport promises; contract compilation and the UI remain real. */
function transport(): SessionPlayer {
  let paused = false;
  return { start: vi.fn(async () => {}), pause: vi.fn(async () => { paused = true; }), resume: vi.fn(async () => { paused = false; }), seek: vi.fn(async () => null),
    stop: vi.fn(), dispose: vi.fn(), setVolume: vi.fn(), setPan: vi.fn(), setChannelRoute: vi.fn(), setAmbient: vi.fn(), ambientConsumption: vi.fn(), getChannelRoute: vi.fn(), getPosition: vi.fn(), getWaveform: vi.fn(), getObservationSource: vi.fn(() => null), getSignalGraph: vi.fn(() => null), getOutputLatency: vi.fn(),
    isPlaying: true, isMonoDestination: false, get isPaused() { return paused; }, volume: 0.8, transportEpoch: 0 };
}
beforeEach(() => {
  leases = []; players = [];
  vi.spyOn(ListeningClient.prototype, "refresh").mockRejectedValue(new Error("Allowance unavailable"));
  vi.spyOn(ListeningClient.prototype, "local").mockImplementation(async () => {
    const lease = { admissionId: "studio-adm-1", started: vi.fn(async () => {}), cancel: vi.fn(async () => {}) }; leases.push(lease); return lease;
  });
  vi.mocked(createSessionPlayer).mockImplementation(() => { const current = transport(); players.push(current); return current; }); });
afterEach(() => { vi.clearAllMocks(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
/** Click the public explicit playback control and settle its current operation. */
async function play() { fireEvent.click(screen.getByRole("button", { name: /Play saved timeline/ })); await act(async () => {}); }
/** Read the actual dependency contract delivered to the public player constructor. */
function dependencies(): SessionPlayerDeps { return vi.mocked(createSessionPlayer).mock.calls.at(-1)![1]!; }

it("starts only on explicit Play and retains its old revision until deliberate replacement", async () => {
  const view = render(<TimelinePreview owner="account-one" revision={revision} selectedFrame={22050}/>);
  expect(createSessionPlayer).not.toHaveBeenCalled(); await play();
  expect(screen.getByRole("status", { name: "Timeline transport" })).toHaveTextContent("Playing saved revision 2");
  await act(async () => { dependencies().onPosition?.({ planId: "studio-timeline", sceneIndex: 0, sceneStartMs: 0, sceneElapsedMs: 200, totalElapsedMs: 200, isInTransition: false, transitionProgress: 1 }); });
  expect(screen.getByRole("status", { name: "Timeline transport" })).toHaveTextContent("frame 8820");
  view.rerender(<TimelinePreview owner="account-one" revision={{ ...revision, revision: 3, content: { ...revision.content, sample_rate_hz: 48000 } }} selectedFrame={22050}/>);
  expect(createSessionPlayer).toHaveBeenCalledTimes(1); expect(players[0].dispose).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Pause timeline" })); await act(async () => {});
  expect(screen.getByRole("status", { name: "Timeline transport" })).toHaveTextContent("paused");
  fireEvent.click(screen.getByRole("button", { name: "Resume timeline" })); await act(async () => {});
  fireEvent.click(screen.getByRole("button", { name: "Seek to inspected frame" })); await act(async () => {});
  expect(players[0].seek).toHaveBeenCalledWith(500);
  expect(ListeningClient.prototype.local).toHaveBeenCalledTimes(1);
  expect(ListeningClient.prototype.local).toHaveBeenLastCalledWith(expect.any(String), `${revision.project_id}.r2.${revision.sha256}`, 2);
  expect(leases[0].started).toHaveBeenCalledOnce();
  await play(); expect(players[0].dispose).toHaveBeenCalledOnce();
  expect(ListeningClient.prototype.local).toHaveBeenCalledTimes(2);
  expect(screen.getByRole("status", { name: "Timeline transport" })).toHaveTextContent("Playing saved revision 3");
  view.unmount(); expect(players[1].dispose).toHaveBeenCalledOnce();
});

it("refuses unsigned playback before allocating an admission or audio graph", async () => {
  render(<TimelinePreview revision={revision} selectedFrame={0}/>); await play();
  expect(screen.getByRole("alert")).toHaveTextContent("Sign in to play");
  expect(ListeningClient.prototype.local).not.toHaveBeenCalled(); expect(createSessionPlayer).not.toHaveBeenCalled();
});

it("retains current playback on admission refusal and retries one uncertain start intent", async () => {
  const view = render(<TimelinePreview owner="account-one" revision={revision} selectedFrame={0}/>); await play();
  view.rerender(<TimelinePreview owner="account-one" revision={{ ...revision, revision: 3 }} selectedFrame={0}/>);
  vi.mocked(ListeningClient.prototype.local).mockRejectedValueOnce(new Error("Free allowance exhausted"));
  await play(); const firstIntent = vi.mocked(ListeningClient.prototype.local).mock.calls.at(-1)![0];
  expect(players[0].dispose).not.toHaveBeenCalled(); expect(screen.getByRole("alert")).toHaveTextContent("Check your listening allowance");
  expect(screen.getByRole("alert")).not.toHaveTextContent("Free allowance exhausted");
  await act(async () => { dependencies().onPosition?.({ planId: "old", sceneIndex: 0, sceneStartMs: 0, sceneElapsedMs: 100, totalElapsedMs: 100, isInTransition: false, transitionProgress: 1 }); });
  expect(screen.getByRole("status", { name: "Timeline transport" })).toHaveTextContent("revision 2 · frame 4410");
  await play(); expect(vi.mocked(ListeningClient.prototype.local).mock.calls.at(-1)![0]).toBe(firstIntent);
  expect(players[0].dispose).toHaveBeenCalledOnce();
});

it.each(["stop", "unmount"])("cancels a late admission after %s without creating a player", async action => {
  let admit!: (lease: ListeningLease) => void;
  const lease = { started: vi.fn(async () => {}), cancel: vi.fn(async () => {}) };
  vi.mocked(ListeningClient.prototype.local).mockImplementationOnce(() => new Promise(resolve => { admit = resolve; }));
  const view = render(<TimelinePreview owner="account-one" revision={revision} selectedFrame={0}/>);
  fireEvent.click(screen.getByRole("button", { name: /Play saved timeline/ }));
  if (action === "stop") fireEvent.click(screen.getByRole("button", { name: "Stop timeline" })); else view.unmount();
  await act(async () => { admit(lease); });
  expect(lease.cancel).toHaveBeenCalledOnce(); expect(lease.started).not.toHaveBeenCalled(); expect(createSessionPlayer).not.toHaveBeenCalled();
});

it("shows a failed start receipt without interrupting already-started playback", async () => {
  vi.mocked(ListeningClient.prototype.local).mockResolvedValueOnce({ started: vi.fn(async () => { throw new Error("offline"); }), cancel: vi.fn(async () => {}) });
  render(<TimelinePreview owner="account-one" revision={revision} selectedFrame={0}/>); await play();
  expect(screen.getByRole("alert")).toHaveTextContent("Audio is playing"); expect(players[0].dispose).not.toHaveBeenCalled();
  expect(screen.getByRole("status", { name: "Timeline transport" })).toHaveTextContent("Playing saved revision 2");
});

it("counts natural completion during a pending short start and never resurrects its transport", async () => {
  let finish!: () => void;
  vi.mocked(createSessionPlayer).mockImplementationOnce(() => { const current = transport(); current.start = vi.fn(() => new Promise<void>(resolve => { finish = resolve; })); players.push(current); return current; });
  render(<TimelinePreview owner="account-one" revision={revision} selectedFrame={0}/>);
  fireEvent.click(screen.getByRole("button", { name: /Play saved timeline/ })); await act(async () => {});
  await act(async () => { dependencies().onEnded?.(); finish(); });
  expect(leases[0].started).toHaveBeenCalledOnce(); expect(players[0].dispose).toHaveBeenCalledOnce();
  expect(screen.getByRole("status", { name: "Timeline transport" })).toHaveTextContent("No timeline playing");
});

it("ignores a late start receipt after Stop; an already-started lease needs no cancellation", async () => {
  let refuse!: () => void;
  vi.mocked(ListeningClient.prototype.local).mockResolvedValueOnce({ started: vi.fn(() => new Promise<void>((_, reject) => { refuse = () => reject(new Error("offline")); })), cancel: vi.fn(async () => {}) });
  render(<TimelinePreview owner="account-one" revision={revision} selectedFrame={0}/>); await play();
  fireEvent.click(screen.getByRole("button", { name: "Stop timeline" })); await act(async () => { refuse(); });
  expect(screen.queryByRole("alert")).toBeNull(); expect(players[0].dispose).toHaveBeenCalledOnce();
});

it("retains an uncertain late reservation and retries it without admitting a new session", async () => {
  let admit!: (lease: ListeningLease) => void;
  const lease = { started: vi.fn(async () => {}), cancel: vi.fn().mockRejectedValueOnce(new Error("lost acknowledgment")).mockRejectedValueOnce(new Error("refresh uncertain")).mockResolvedValue(undefined) };
  vi.mocked(ListeningClient.prototype.local).mockImplementationOnce(() => new Promise(resolve => { admit = resolve; }));
  render(<TimelinePreview owner="account-one" revision={revision} selectedFrame={0}/>);
  fireEvent.click(screen.getByRole("button", { name: /Play saved timeline/ }));
  fireEvent.click(screen.getByRole("button", { name: "Stop timeline" }));
  await act(async () => { admit(lease); });
  expect(screen.getByRole("alert")).toHaveTextContent("could not be confirmed");
  expect(screen.getByRole("alert")).not.toHaveTextContent("lost acknowledgment");
  expect(screen.getByRole("button", { name: /Play saved timeline/ })).toBeDisabled();
  expect(createSessionPlayer).not.toHaveBeenCalled(); expect(lease.started).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Retry allowance update" })); await act(async () => {});
  expect(screen.getByRole("alert")).toHaveTextContent("could not be confirmed");
  fireEvent.click(screen.getByRole("button", { name: "Retry allowance update" })); await act(async () => {});
  expect(lease.cancel).toHaveBeenCalledTimes(3); expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByRole("button", { name: /Play saved timeline/ })).toBeEnabled();
  expect(ListeningClient.prototype.local).toHaveBeenCalledOnce();
});

it.each(["account-change", "unmount"])("does not expose an old reservation failure after %s", async action => {
  let admit!: (lease: ListeningLease) => void;
  const lease = { started: vi.fn(async () => {}), cancel: vi.fn(async () => { throw new Error("old account cancellation"); }) };
  vi.mocked(ListeningClient.prototype.local).mockImplementationOnce(() => new Promise(resolve => { admit = resolve; }));
  const view = render(<TimelinePreview owner="account-one" revision={revision} selectedFrame={0}/>);
  fireEvent.click(screen.getByRole("button", { name: /Play saved timeline/ }));
  if (action === "unmount") view.unmount();
  else view.rerender(<TimelinePreview owner="account-two" revision={revision} selectedFrame={0}/>);
  await act(async () => { admit(lease); });
  expect(lease.cancel).toHaveBeenCalledOnce(); expect(createSessionPlayer).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "Retry allowance update" })).toBeNull();
  expect(screen.queryByRole("alert")).toBeNull();
});

it("requests the authored native rate and refuses a device that cannot provide it", async () => {
  const close = vi.fn(async () => {}), created: unknown[] = [];
  vi.stubGlobal("AudioContext", class { sampleRate = 44100; close = close; constructor(options: unknown) { created.push(options); } });
  render(<TimelinePreview owner="account-one" revision={revision} selectedFrame={0}/>); await play();
  expect(dependencies().contextFactory?.().sampleRate).toBe(44100); expect(created).toEqual([{ sampleRate: 44100 }]);
  vi.stubGlobal("AudioContext", class { sampleRate = 48000; close = close; });
  expect(() => dependencies().contextFactory?.()).toThrow("authored sample rate"); expect(close).toHaveBeenCalledOnce();
});

it("refuses invalid frames and targets outside the active revision while retaining its player", async () => {
  const view = render(<TimelinePreview owner="account-one" revision={revision} selectedFrame={0}/>); await play();
  for (const frame of [null, -1, 0.5, 88200]) {
    view.rerender(<TimelinePreview owner="account-one" revision={revision} selectedFrame={frame}/>);
    expect(screen.getByRole("button", { name: "Seek to inspected frame" })).toBeDisabled();
    expect(players[0].seek).not.toHaveBeenCalled(); expect(players[0].dispose).not.toHaveBeenCalled();
  }
  view.rerender(<TimelinePreview owner="account-one" revision={revision} selectedFrame={44100}/>);
  fireEvent.click(screen.getByRole("button", { name: "Seek to inspected frame" })); await act(async () => {});
  expect(players[0].seek).toHaveBeenCalledWith(1000);
});

it("cancels pending start on Stop, ignores late callbacks and keeps the next player alive", async () => {
  let finish!: () => void;
  vi.mocked(createSessionPlayer).mockImplementationOnce(() => { const current = transport(); current.start = vi.fn(() => new Promise<void>(resolve => { finish = resolve; })); players.push(current); return current; });
  render(<TimelinePreview owner="account-one" revision={revision} selectedFrame={0}/>);
  fireEvent.click(screen.getByRole("button", { name: /Play saved timeline/ })); await act(async () => {}); const old = dependencies();
  fireEvent.click(screen.getByRole("button", { name: "Stop timeline" })); await act(async () => { finish(); });
  expect(screen.getByRole("status", { name: "Timeline transport" })).toHaveTextContent("No timeline playing"); await play();
  await act(async () => { old.onEnded?.(); old.onPosition?.({ planId: "old", sceneIndex: 0, sceneStartMs: 0, sceneElapsedMs: 999, totalElapsedMs: 999, isInTransition: false, transitionProgress: 1 }); });
  expect(screen.getByRole("status", { name: "Timeline transport" })).toHaveTextContent("Playing saved revision 2 · frame 0");
  expect(players[1].dispose).not.toHaveBeenCalled();
  await act(async () => { dependencies().onEnded?.(); });
  expect(players[1].dispose).toHaveBeenCalledOnce(); expect(screen.getByRole("status", { name: "Timeline transport" })).toHaveTextContent("No timeline playing");
});

it.each([new Error("worklet failed"), "device disconnected"])("stops a failed replacement with fixed caller-safe text %#", async failure => {
  vi.mocked(createSessionPlayer).mockImplementationOnce(() => { const current = transport(); current.start = vi.fn(async () => { throw failure; }); players.push(current); return current; });
  render(<TimelinePreview owner="account-one" revision={revision} selectedFrame={0}/>); await play();
  expect(screen.getByRole("alert")).toHaveTextContent("Timeline playback could not start.");
  expect(screen.getByRole("alert")).not.toHaveTextContent(String(failure));
  expect(players[0].dispose).toHaveBeenCalledOnce(); expect(screen.getByRole("status", { name: "Timeline transport" })).toHaveTextContent("No timeline playing");
});

it("retains the currently valid player and callbacks when a replacement fails validation", async () => {
  const view = render(<TimelinePreview owner="account-one" revision={revision} selectedFrame={0}/>); await play();
  const old = dependencies(); view.rerender(<TimelinePreview owner="account-one" revision={{ ...revision, revision: 3, content: { ...revision.content, master_volume: -1 } }} selectedFrame={0}/>);
  await play(); expect(players[0].dispose).not.toHaveBeenCalled();
  expect(screen.getByRole("alert")).toHaveTextContent("Invalid timeline gain");
  await act(async () => { old.onPosition?.({ planId: "old", sceneIndex: 0, sceneStartMs: 0, sceneElapsedMs: 100, totalElapsedMs: 100, isInTransition: false, transitionProgress: 1 }); });
  expect(screen.getByRole("status", { name: "Timeline transport" })).toHaveTextContent("Playing saved revision 2 · frame 4410");
});

it.each([new Error("suspend failed"), "interrupted"])("stops failed transport with fixed caller-safe text %#", async failure => {
  render(<TimelinePreview owner="account-one" revision={revision} selectedFrame={0}/>); await play();
  players[0].pause = vi.fn(async () => { throw failure; });
  fireEvent.click(screen.getByRole("button", { name: "Pause timeline" })); await act(async () => {});
  expect(screen.getByRole("alert")).toHaveTextContent("Timeline transport failed.");
  expect(screen.getByRole("alert")).not.toHaveTextContent(String(failure)); expect(players[0].dispose).toHaveBeenCalledOnce();
});

it("maps a scene-validator exception to fixed text while retaining current playback", async () => {
  const view = render(<TimelinePreview owner="account-one" revision={revision} selectedFrame={0}/>); await play();
  const scene = revision.content.scenes[0];
  view.rerender(<TimelinePreview owner="account-one" revision={{ ...revision, revision: 3, content: { ...revision.content, scenes: [{ ...scene, body: { type: "binaural", carrier_hz: -1, beat_hz: 10, amplitude: 0.5 } }] } }} selectedFrame={0}/>);
  await play(); expect(screen.getByRole("alert")).toHaveTextContent("The saved timeline could not be validated.");
  expect(players[0].dispose).not.toHaveBeenCalled(); expect(createSessionPlayer).toHaveBeenCalledOnce();
});

it("reaps an in-flight player's late start failure after account unmount", async () => {
  let refuse!: (error: Error) => void;
  vi.mocked(createSessionPlayer).mockImplementationOnce(() => { const current = transport(); current.start = vi.fn(() => new Promise<void>((_, reject) => { refuse = reject; })); players.push(current); return current; });
  const view = render(<TimelinePreview owner="account-one" revision={revision} selectedFrame={0}/>);
  fireEvent.click(screen.getByRole("button", { name: /Play saved timeline/ })); await act(async () => {}); view.unmount();
  await act(async () => { refuse(new Error("late old account error")); }); expect(players[0].dispose).toHaveBeenCalledOnce();
  render(<TimelinePreview owner="account-one" revision={null} selectedFrame={0}/>); expect(screen.queryByRole("alert")).toBeNull();
  await settlePage();
});

it.each(["resolve", "reject"])("ignores a cancelled transport's late %s after Stop", async outcome => {
  render(<TimelinePreview owner="account-one" revision={revision} selectedFrame={0}/>); await play();
  let resolve!: () => void, reject!: (error: Error) => void;
  players[0].pause = vi.fn(() => new Promise<void>((done, fail) => { resolve = done; reject = fail; }));
  fireEvent.click(screen.getByRole("button", { name: "Pause timeline" }));
  fireEvent.click(screen.getByRole("button", { name: "Stop timeline" }));
  await act(async () => { if (outcome === "resolve") resolve(); else reject(new Error("old suspend failed")); });
  expect(screen.getByRole("status", { name: "Timeline transport" })).toHaveTextContent("No timeline playing"); expect(screen.queryByRole("alert")).toBeNull();
});

it("safely handles stale transport and Stop clicks batched with the actual end callback", async () => {
  render(<TimelinePreview owner="account-one" revision={revision} selectedFrame={0}/>); await play();
  const pause = screen.getByRole("button", { name: "Pause timeline" }), stop = screen.getByRole("button", { name: "Stop timeline" });
  await act(async () => { dependencies().onEnded?.(); fireEvent.click(pause); fireEvent.click(stop); });
  expect(screen.getByRole("status", { name: "Timeline transport" })).toHaveTextContent("No timeline playing");
  expect(players[0].pause).not.toHaveBeenCalled(); expect(players[0].dispose).toHaveBeenCalledOnce();
});

it("applies pre-selected and live optional ambient configurations with the owning admission id", async () => {
  render(<TimelinePreview owner="account-one" revision={revision} selectedFrame={0}/>);
  fireEvent.change(screen.getByLabelText("Optional background"), { target: { value: "procedural-gentle-rain@1.0.0" } });
  await play();
  const compiledArg = vi.mocked(createSessionPlayer).mock.calls.at(-1)![0];
  expect(compiledArg.ambient?.source.source_id).toBe("procedural-gentle-rain");
  expect(dependencies().listeningAdmissionId).toBe("studio-adm-1");
  fireEvent.change(screen.getByLabelText("Optional background"), { target: { value: "procedural-gentle-ocean@1.0.0" } });
  expect(players[0].setAmbient).toHaveBeenCalledWith(expect.objectContaining({
    source: expect.objectContaining({ source_id: "procedural-gentle-ocean" }),
  }));
  fireEvent.change(screen.getByLabelText("Optional background"), { target: { value: "off" } });
  expect(players[0].setAmbient).toHaveBeenLastCalledWith(null);
});

it("lets the lock screen drive the saved timeline's transport and waits while a command runs", async () => {
  type Handler = ((details: MediaSessionActionDetails) => void) | null;
  const handlers = new Map<string, Handler>();
  const session = {
    metadata: null as { init: MediaMetadataInit } | null,
    playbackState: "none" as MediaSessionPlaybackState,
    setActionHandler: (action: string, handler: Handler) => { handlers.set(action, handler); },
    setPositionState: vi.fn(),
  };
  const fire = (action: string, details: Partial<MediaSessionActionDetails> = {}) =>
    handlers.get(action)?.({ action, ...details } as MediaSessionActionDetails);
  Object.defineProperty(navigator, "mediaSession", { configurable: true, value: session });
  vi.stubGlobal("MediaMetadata", class { constructor(readonly init: MediaMetadataInit) {} });
  try {
    render(<TimelinePreview owner="account-one" revision={revision} selectedFrame={null}/>);
    expect(session.metadata).toBeNull();
    await play();
    expect(session.metadata?.init).toEqual({ title: "Carrier composition", artist: "Fluctara" });
    expect(session.playbackState).toBe("playing");
    let finishPause!: () => void;
    const pauseNow = vi.mocked(players[0].pause).getMockImplementation()!;
    vi.mocked(players[0].pause).mockImplementationOnce(() => new Promise<void>(done => { finishPause = () => { void pauseNow().then(() => done()); }; }));
    act(() => fire("pause"));
    act(() => fire("pause"));
    act(() => fire("seekto", { seekTime: 1 }));
    expect(players[0].pause).toHaveBeenCalledOnce();
    expect(players[0].seek).not.toHaveBeenCalled();
    await act(async () => { finishPause(); });
    await act(async () => {});
    act(() => fire("pause"));
    expect(players[0].pause).toHaveBeenCalledOnce();
    await act(async () => fire("play"));
    await act(async () => fire("play"));
    expect(players[0].resume).toHaveBeenCalledOnce();
    await act(async () => fire("seekto", { seekTime: 1.5 }));
    expect(players[0].seek).toHaveBeenCalledWith(1500);
    await act(async () => fire("stop"));
    expect(screen.getByRole("status", { name: "Timeline transport" })).toHaveTextContent("No timeline playing");
    expect(players[0].dispose).toHaveBeenCalledOnce();
    expect(session.metadata).toBeNull();
  } finally {
    Reflect.deleteProperty(navigator, "mediaSession");
  }
});
