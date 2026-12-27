// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual public player connection and route observations
import { expect, it } from "vitest";
import { page } from "vitest/browser";
import fixture from "./fixtures/studio-timeline.json";
import { compileStudioTimeline, parseStudioTimeline } from "../src/lib/studio-timeline";
import { createSessionPlayer, type SessionPlayer, type SessionPlayerDeps } from "../src/lib/session-player";
import { createTonalStreamSource } from "../src/lib/tonal-stream";

/** Start native playback from an actual user gesture and remove the owned button. */
async function start(player: SessionPlayer): Promise<void> {
  const button = document.createElement("button");
  button.textContent = "Start native route inspection";
  const started = new Promise<void>((resolve, reject) => {
    button.onclick = () => { void player.start().then(resolve, reject); };
  });
  const outcome = started.then(() => ({ ok: true as const }), failure => ({ ok: false as const, failure }));
  document.body.append(button);
  try {
    await page.getByRole("button", { name: button.textContent, exact: true }).click();
    const result = await outcome;
    if (!result.ok) throw result.failure;
  } finally { button.remove(); }
}

it.each([44100, 48000])("reports the real %i Hz connected stereo route and retires it on stop", async rate => {
  const context = new AudioContext({ sampleRate: rate });
  const silent = context.createGain();
  silent.gain.value = 0;
  silent.connect(context.destination);
  const compiled = compileStudioTimeline(parseStudioTimeline({ ...fixture, sample_rate_hz: rate }));
  const player = createSessionPlayer(compiled.plan, { contextFactory: () => context, outputNode: silent, sceneVolume: compiled.sceneVolume });
  try {
    await start(player);
    expect(player).toHaveProperty("getSignalGraph");
    const graph = player.getSignalGraph();
    expect(graph?.sampleRateHz).toBe(context.sampleRate);
    expect(graph?.transportEpoch).toBe(player.transportEpoch);
    expect(graph?.nodes.filter(node => node.role === "route-crosspoint")).toHaveLength(4);
    expect(graph?.edges.some(edge => edge.output === 1)).toBe(true);
    expect(graph?.edges.some(edge => edge.input === 1)).toBe(true);
    player.stop();
    expect(player.getSignalGraph()).toBeNull();
  } finally {
    player.dispose();
    silent.disconnect();
    if (context.state !== "closed") await context.close();
  }
});

it("drops a finite native graph at its audio-clock end before a delayed host completion tick", async () => {
  const content = parseStudioTimeline({ ...fixture, master_volume: 0, markers: [], scenes: [{ ...fixture.scenes[0],
    duration_frames: 8820, transition_frames: 882, volume: [{ frame: 0, value: 1, rule: "step" }] }] });
  const compiled = compileStudioTimeline(content);
  // Use the actual browser's default context factory; only the host notification interval is delayed.
  const player = createSessionPlayer(compiled.plan, { sceneVolume: compiled.sceneVolume, intervalMs: 60000 });
  try {
    expect(player.getSignalGraph()).toBeNull();
    expect(player.getObservationSource()).toBeNull();
    expect(player.getWaveform()).toBeNull();
    await start(player);
    expect(player.getSignalGraph()?.nodes.some(node => node.nativeType === "AudioWorkletNode")).toBe(true);
    expect(player.getWaveform()).toBeInstanceOf(Float32Array);
    await expect.poll(() => player.getSignalGraph()).toBeNull();
    expect(player.isPlaying).toBe(true);
    expect(player.getObservationSource()).toBeNull();
    player.stop();
    expect(player.isPlaying).toBe(false);
  } finally { player.dispose(); }
});

it("refuses a foreign native output context and leaves that foreign sink under its original owner", async () => {
  const context = new AudioContext(), foreign = new AudioContext();
  const sink = foreign.createGain(); sink.gain.value = 0; sink.connect(foreign.destination);
  const compiled = compileStudioTimeline(parseStudioTimeline(fixture));
  const player = createSessionPlayer(compiled.plan, { contextFactory: () => context, outputNode: sink, sceneVolume: compiled.sceneVolume });
  try {
    await expect(start(player)).rejects.toThrow("session output must belong to the player audio context");
    expect(player.isPlaying).toBe(false);
    expect(player.getSignalGraph()).toBeNull();
    player.dispose();
    expect(foreign.state).not.toBe("closed");
  } finally {
    player.dispose(); sink.disconnect();
    if (context.state !== "closed") await context.close();
    if (foreign.state !== "closed") await foreign.close();
  }
});

/** Keep failure qualification on actual native sources, with a silent exclusively owned sink. */
function nativeTransport(extra: Partial<SessionPlayerDeps> = {}, loop = false) {
  const context = new AudioContext({ sampleRate: 44100 }), silent = context.createGain();
  silent.gain.value = 0; silent.connect(context.destination);
  const content = parseStudioTimeline({ ...fixture, loop, markers: [], scenes: loop
    ? Array.from({ length: 2 }, (_, index) => ({ ...fixture.scenes[0], id: `loop-${index}`, duration_frames: 4410, transition_frames: 882, volume: [{ frame: 0, value: 1, rule: "step" }] }))
    : [{ ...fixture.scenes[0], duration_frames: 5_292_000 }] });
  const compiled = compileStudioTimeline(content);
  const player = createSessionPlayer(compiled.plan, { contextFactory: () => context, outputNode: silent, sceneVolume: compiled.sceneVolume, ...extra });
  return { context, player, async dispose() { player.dispose(); silent.disconnect(); if (context.state !== "closed") await context.close(); } };
}

it.each(["pause", "resume"] as const)("keeps Stop authoritative while a native %s command is awaiting", async action => {
  const owned = nativeTransport();
  try {
    await start(owned.player);
    if (action === "resume") await owned.player.pause();
    const pending = owned.player[action]();
    owned.player.stop();
    await pending;
    expect(owned.player.isPlaying).toBe(false);
    expect(owned.player.isPaused).toBe(false);
    expect(owned.player.getSignalGraph()).toBeNull();
  } finally { await owned.dispose(); }
});

it("retires a native transport after failed seek preparation without keeping a partial graph", async () => {
  let calls = 0;
  const owned = nativeTransport({ tonalSource: async (...args) => {
    if (++calls > 1) throw new Error("Injected source preparation failure");
    return createTonalStreamSource(...args);
  } });
  try {
    await start(owned.player);
    expect(owned.player.getSignalGraph()?.nodes.some(node => node.source === "/tonal-worklet.js")).toBe(true);
    await expect(owned.player.seek(1000)).rejects.toThrow("Injected source preparation failure");
    expect(owned.player.isPlaying).toBe(false);
    expect(owned.player.getSignalGraph()).toBeNull();
  } finally { await owned.dispose(); }
});

it("drops closed native contexts and rejects nonfinite seek without altering a valid graph", async () => {
  const owned = nativeTransport();
  try {
    await start(owned.player);
    const before = owned.player.getSignalGraph()!;
    await expect(owned.player.seek(Number.NaN)).rejects.toThrow("seek position must be finite");
    expect(owned.player.getSignalGraph()?.contextId).toBe(before.contextId);
    expect(owned.player.transportEpoch).toBe(before.transportEpoch);
    owned.player.setPan(0.4);
    expect(owned.player.getChannelRoute().pan).toBe(0.4);
    expect(owned.player.getSignalGraph()?.requestedRoute.pan).toBe(0.4);
    owned.player.setVolume(Number.NaN);
    expect(owned.player.getSignalGraph()?.requestedVolume).toBe(0);
    await owned.context.close();
    expect(owned.player.getSignalGraph()).toBeNull();
    expect(owned.player.getObservationSource()).toBeNull();
    await owned.player.pause(); await owned.player.resume();
    expect(await owned.player.seek(0)).toBeNull();
  } finally { await owned.dispose(); }
});

it("retires a partially prepared native future cycle after one source fails", async () => {
  let calls = 0;
  const owned = nativeTransport({ tonalSource: async (...args) => {
    if (++calls === 3) throw new Error("Injected future-cycle source failure");
    return createTonalStreamSource(...args);
  } }, true);
  try {
    await start(owned.player);
    await expect.poll(() => calls).toBeGreaterThanOrEqual(4);
    await expect.poll(() => owned.player.isPlaying).toBe(false);
    expect(owned.player.getSignalGraph()).toBeNull();
  } finally { await owned.dispose(); }
});

it("does not arm a real future cycle whose preparation finishes after Stop", async () => {
  let release: () => void = () => undefined, calls = 0, finished = 0, armed = 0;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const owned = nativeTransport({ onSceneArmed: () => { armed++; }, tonalSource: async (...args) => {
    const future = ++calls > 2;
    if (future) await gate;
    const source = await createTonalStreamSource(...args);
    if (future) finished++;
    return source;
  } }, true);
  try {
    await start(owned.player);
    await expect.poll(() => calls).toBeGreaterThanOrEqual(4);
    owned.player.stop(); release();
    await expect.poll(() => finished).toBe(2);
    expect(armed).toBe(2);
    expect(owned.player.getSignalGraph()).toBeNull();
  } finally { release(); await owned.dispose(); }
});

it("stops a real loop instead of arming a future cycle after its audio-clock deadline", async () => {
  let release: () => void = () => undefined, calls = 0, anchor = 0;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const owned = nativeTransport({ onSceneArmed: scene => { if (scene.cycle === 0 && scene.index === 0) anchor = scene.startS; }, tonalSource: async (...args) => {
    if (++calls > 2) await gate;
    return createTonalStreamSource(...args);
  } }, true);
  try {
    await start(owned.player);
    await expect.poll(() => calls).toBeGreaterThanOrEqual(4);
    await expect.poll(() => owned.context.currentTime).toBeGreaterThan(anchor + 0.2 + 0.05);
    release();
    await expect.poll(() => owned.player.isPlaying).toBe(false);
    expect(owned.player.getSignalGraph()).toBeNull();
  } finally { release(); await owned.dispose(); }
});

it("cleans both native graphs when a replacement source cannot arm after detachment", async () => {
  let calls = 0;
  const owned = nativeTransport({ tonalSource: async (...args) => {
    const source = await createTonalStreamSource(...args), replacement = ++calls > 1;
    return { ...source, start: when => {
      if (replacement) throw new Error("Injected replacement arming failure");
      source.start?.(when);
    } };
  } });
  try {
    await start(owned.player);
    await expect(owned.player.seek(1000)).rejects.toThrow("Injected replacement arming failure");
    expect(owned.player.isPlaying).toBe(false);
    expect(owned.player.getSignalGraph()).toBeNull();
    expect(owned.player.getObservationSource()).toBeNull();
  } finally { await owned.dispose(); }
});

it("does not revive native playback when a stopped pending preparation then rejects", async () => {
  let reject: (reason: Error) => void = () => undefined, preparing = false;
  const pending = new Promise<void>((_, fail) => { reject = fail; });
  const owned = nativeTransport({ prepareTonal: async () => { preparing = true; await pending; } });
  try {
    const result = start(owned.player).then(() => ({ failed: false }), () => ({ failed: true }));
    await expect.poll(() => preparing).toBe(true);
    owned.player.stop(); reject(new Error("Injected obsolete preparation failure"));
    expect((await result).failed).toBe(true);
    expect(owned.player.isPlaying).toBe(false);
    expect(owned.player.getSignalGraph()).toBeNull();
  } finally { reject(new Error("Finish owned preparation")); await owned.dispose(); }
});

it("keeps seek metadata truthful at the first scene and at the last sample of a transition", async () => {
  const context = new AudioContext({ sampleRate: 44100 }), silent = context.createGain();
  silent.gain.value = 0; silent.connect(context.destination);
  const content = parseStudioTimeline(fixture), compiled = compileStudioTimeline(content);
  const player = createSessionPlayer(compiled.plan, { contextFactory: () => context, outputNode: silent, sceneVolume: compiled.sceneVolume });
  try {
    await start(player); await player.pause();
    const first = await player.seek(0);
    expect(first?.sceneIndex).toBe(0);
    const target = content.scenes[0].duration_frames + content.scenes[1].transition_frames - 1;
    const last = await player.seek(target * 1000 / 44100);
    expect(last?.planFrame).toBe(target);
    expect(last?.sceneIndex).toBe(1);
    expect(player.getSignalGraph()?.nodes.some(node => node.configuration.sceneId === content.scenes[1].id && node.activePath)).toBe(true);
  } finally { player.dispose(); silent.disconnect(); if (context.state !== "closed") await context.close(); }
});
