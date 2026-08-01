// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Audio-clock-authoritative, seek-safe session plan player.

import {
  CHANNEL_ROUTE_VERSION,
  DEFAULT_CHANNEL_ROUTE,
  channelRouteMatrix,
  channelRouteReceipt,
  validateChannelRoute,
  type ChannelRouteReceipt,
  type ChannelRouteV1,
} from "./channel-route";
import {
  complementaryFadeGain,
  fadeCurveTable,
  fadeGain,
  type CrossfadeCurve,
} from "./crossfade";
import {
  createNoiseStreamSource,
  prepareNoiseStream,
  type StoppableAudioSource,
} from "./noise-stream";
import type { RenderQuality } from "./scene-render";
import type { SceneBody, SessionPlan } from "./session-plans";
import {
  positionAt,
  sceneOffsets,
  totalPlanDurationMs,
  type PlanPosition,
} from "./session-timeline";
import {
  buildCyclePhaseMap,
  isTonalBody,
  phaseAtSceneOffset,
  ZERO_PHASE_CURSOR,
  type CyclePhaseMap,
} from "./tonal-phase";
import { createTonalStreamSource, prepareTonalStream } from "./tonal-stream";

const DEFAULT_TICK_MS = 100;
const MIN_FADE_S = 0.02;
const START_LEAD_S = 0.05;
const LOOP_LOOKAHEAD_S = 1;
const CLEANUP_TAIL_S = 0.06;
const STOP_RAMP_S = 0.012;
const SEEK_RAMP_S = 0.012;
const VOLUME_RAMP_S = 0.02;

/** Schema identifier for deterministic seek receipts. */
export const SEEK_RECEIPT_VERSION = "fluctara.seek-receipt.v1" as const;

/** Injectable seams; every field defaults to the real browser implementation. */
export interface SessionPlayerDeps {
  contextFactory?: () => AudioContext;
  /** @deprecated Session playback is procedural; retained for caller compatibility. */
  render?: (body: SceneBody, quality: RenderQuality) => Promise<Blob>;
  /** @deprecated Session playback no longer decodes finite tonal buffers. */
  decode?: (ctx: AudioContext, blob: Blob) => Promise<AudioBuffer>;
  /** Retained for API compatibility; audible timing is never derived from it. */
  now?: () => number;
  /** UI/cleanup/replenishment cadence, not scene-transition authority. */
  intervalMs?: number;
  /** @deprecated Standalone render quality does not affect procedural sessions. */
  quality?: RenderQuality;
  noiseSource?: typeof createNoiseStreamSource;
  prepareNoise?: typeof prepareNoiseStream;
  tonalSource?: typeof createTonalStreamSource;
  prepareTonal?: typeof prepareTonalStream;
  onPosition?: (position: PlanPosition) => void;
  onEnded?: () => void;
  onSeekReceipt?: (receipt: SeekReceipt) => void;
  onRouteReceipt?: (receipt: ChannelRouteReceipt) => void;
}

/** Browser-reported output latency components. */
export interface OutputLatency {
  /** Browser-reported graph-to-host latency. Null means the browser did not expose it. */
  baseLatencyS: number | null;
  /** Browser-reported host-to-output latency. Null means unavailable. */
  outputLatencyS: number | null;
}

/** Exact audio-frame evidence for a resolved seek operation. */
export interface SeekReceipt {
  version: typeof SEEK_RECEIPT_VERSION;
  transportEpoch: number;
  requestedMs: number;
  resolvedPlanMs: number;
  planFrame: number;
  absoluteFrame: number;
  audioStartFrame: number;
  cycle: number;
  sceneIndex: number;
  seekRampFrames: number;
}

export interface SessionPlayer {
  start(): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  /** Returns null when a newer seek/stop superseded this request. */
  seek(positionMs: number): Promise<SeekReceipt | null>;
  stop(): void;
  dispose(): void;
  setVolume(volume: number): void;
  setPan(pan: number): ChannelRouteReceipt;
  setChannelRoute(route: ChannelRouteV1): ChannelRouteReceipt;
  getChannelRoute(): ChannelRouteV1;
  getPosition(): PlanPosition | null;
  getWaveform(): Float32Array | null;
  getOutputLatency(): OutputLatency;
  readonly isPlaying: boolean;
  readonly isPaused: boolean;
  readonly volume: number;
  readonly transportEpoch: number;
}

interface PreparedScene {
  cycle: number;
  index: number;
  source: StoppableAudioSource;
  gain: GainNode;
  startSource(when: number): void;
  stopSource(when: number): void;
  retireAtS: number;
}

interface RouteGraph {
  splitter: ChannelSplitterNode;
  merger: ChannelMergerNode;
  /** left→left, right→left, left→right, right→right */
  crosspoints: readonly [GainNode, GainNode, GainNode, GainNode];
}

interface DetachedGraph {
  scenes: PreparedScene[];
  analyser: AnalyserNode | null;
  master: GainNode | null;
  route: RouteGraph | null;
}

interface SeekOccurrence {
  cycle: number;
  index: number;
  sourceOffsetMs: number;
  role: "tail" | "active" | "future";
  fadeOwnerIndex?: number;
  transitionElapsedMs?: number;
}

interface PreparedOccurrence extends SeekOccurrence {
  item: PreparedScene;
}

function defaultContextFactory(): AudioContext {
  const w = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  const Ctor = w.AudioContext ?? w.webkitAudioContext;
  if (!Ctor) throw new Error("Web Audio API is not available");
  return new Ctor();
}

function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function finiteLatency(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : null;
}

function holdAudioParam(param: AudioParam, time: number): void {
  if (typeof param.cancelAndHoldAtTime === "function") {
    param.cancelAndHoldAtTime(time);
    return;
  }
  param.cancelScheduledValues(time);
  param.setValueAtTime(param.value, time);
}

function audibleCurve(curve: CrossfadeCurve): CrossfadeCurve {
  return curve === "hold" ? "linear" : curve;
}

function partialFadeCurve(
  curve: CrossfadeCurve,
  outgoing: boolean,
  startProgress: number,
  steps = 64,
): Float32Array {
  const start = Math.min(1, Math.max(0, startProgress));
  const table = new Float32Array(steps + 1);
  for (let index = 0; index <= steps; index++) {
    const progress = start + (1 - start) * (index / steps);
    table[index] = outgoing
      ? complementaryFadeGain(curve, progress)
      : fadeGain(curve, progress);
  }
  return table;
}

function cleanupRouteGraph(graph: RouteGraph | null): void {
  if (!graph) return;
  graph.splitter.disconnect();
  for (const gain of graph.crosspoints) gain.disconnect();
  graph.merger.disconnect();
}

function createRouteGraph(ctx: AudioContext): RouteGraph {
  const splitter = ctx.createChannelSplitter(2);
  const merger = ctx.createChannelMerger(2);
  const crosspoints = [
    ctx.createGain(),
    ctx.createGain(),
    ctx.createGain(),
    ctx.createGain(),
  ] as const;
  splitter.connect(crosspoints[0], 0, 0);
  splitter.connect(crosspoints[1], 1, 0);
  splitter.connect(crosspoints[2], 0, 0);
  splitter.connect(crosspoints[3], 1, 0);
  crosspoints[0].connect(merger, 0, 0);
  crosspoints[1].connect(merger, 0, 0);
  crosspoints[2].connect(merger, 0, 1);
  crosspoints[3].connect(merger, 0, 1);
  return { splitter, merger, crosspoints };
}

function applyRouteGraph(
  graph: RouteGraph,
  route: ChannelRouteV1,
  time: number,
  rampS: number,
): void {
  const matrix = channelRouteMatrix(route);
  const values = [matrix[0][0], matrix[0][1], matrix[1][0], matrix[1][1]];
  graph.crosspoints.forEach((node, index) => {
    if (rampS > 0) {
      holdAudioParam(node.gain, time);
      node.gain.linearRampToValueAtTime(values[index], time + rampS);
    } else {
      node.gain.setValueAtTime(values[index], time);
    }
  });
}

/** Create a fixed-plan player. Nothing is rendered or sounded until start(). */
export function createSessionPlayer(
  plan: SessionPlan,
  deps: SessionPlayerDeps = {},
): SessionPlayer {
  const intervalMs = deps.intervalMs ?? DEFAULT_TICK_MS;
  const makeContext = deps.contextFactory ?? defaultContextFactory;
  const makeNoiseSource = deps.noiseSource ?? createNoiseStreamSource;
  const prepareNoise = deps.prepareNoise ?? prepareNoiseStream;
  const makeTonalSource = deps.tonalSource ?? createTonalStreamSource;
  const prepareTonal = deps.prepareTonal ?? prepareTonalStream;
  const totalMs = totalPlanDurationMs(plan);
  const totalS = totalMs / 1_000;
  const offsetsMs = sceneOffsets(plan);
  const bodies = plan.scenes.map((item) => item.body);

  let context: AudioContext | null = null;
  let master: GainNode | null = null;
  let analyser: AnalyserNode | null = null;
  let routeGraph: RouteGraph | null = null;
  let route: ChannelRouteV1 = { ...(plan.outputRoute ?? DEFAULT_CHANNEL_ROUTE) };
  let phaseCycles: CyclePhaseMap[] = [];
  let scheduled: PreparedScene[] = [];
  let timer: ReturnType<typeof setInterval> | null = null;
  /** Audio-context time at absolute plan frame zero. */
  let audioStartS = 0;
  /** Hold UI position at a seek target until its future audio anchor arrives. */
  let transportFloorMs = 0;
  let nextCycle = 0;
  let generation = 0;
  let transportEpoch = 0;
  let playing = false;
  let paused = false;
  let starting = false;
  let rebuilding = false;
  let ended = false;
  let volume = clampVolume(plan.masterVolume);

  validateChannelRoute(route, bodies);

  function elapsedMs(): number {
    if (!context) return 0;
    return Math.max(transportFloorMs, (context.currentTime - audioStartS) * 1_000);
  }

  function phaseMapFor(cycle: number): CyclePhaseMap {
    while (phaseCycles.length <= cycle) {
      const initial = phaseCycles.at(-1)?.end ?? { ...ZERO_PHASE_CURSOR };
      phaseCycles.push(
        buildCyclePhaseMap(plan, initial, context!.sampleRate, phaseCycles.length),
      );
    }
    return phaseCycles[cycle];
  }

  function phasesFor(cycle: number, index: number, offsetMs = 0) {
    const map = phaseMapFor(cycle);
    if (offsetMs <= 0) return map.starts[index];
    return phaseAtSceneOffset(plan, map, index, offsetMs, context!.sampleRate, cycle);
  }

  async function prepareAssets(): Promise<void> {
    const work: Promise<unknown>[] = [];
    if (plan.scenes.some((item) => item.body.type === "noise")) {
      work.push(prepareNoise(context!));
    }
    if (plan.scenes.some((item) => isTonalBody(item.body))) {
      work.push(prepareTonal(context!));
    }
    await Promise.all(work);
  }

  async function prepareScene(
    index: number,
    cycle: number,
    sourceOffsetMs = 0,
  ): Promise<PreparedScene> {
    const body = plan.scenes[index].body;
    let source: StoppableAudioSource;
    let startSource: (when: number) => void;
    let stopSource: (when: number) => void;
    if (body.type === "noise") {
      const seed = (42 + Math.imul(index + 1, 0x9e3779b1) + Math.max(0, cycle)) >>> 0;
      source = await makeNoiseSource(context!, body, seed);
      startSource = (when) => source.start?.(when);
      stopSource = () => undefined;
    } else {
      source = await makeTonalSource(
        context!,
        body,
        phasesFor(cycle, index, sourceOffsetMs),
      );
      startSource = (when) => source.start?.(when);
      stopSource = () => undefined;
    }
    return {
      cycle,
      index,
      source,
      gain: context!.createGain(),
      startSource,
      stopSource,
      retireAtS: Number.POSITIVE_INFINITY,
    };
  }

  function disposePrepared(items: readonly PreparedScene[]): void {
    for (const item of items) {
      try {
        item.source.stop();
      } catch {
        // An interrupted worklet may already be stopped.
      }
      item.source.disconnect();
      item.gain.disconnect();
    }
  }

  function armScene(item: PreparedScene, cycleStartS: number): void {
    const sceneNode = plan.scenes[item.index];
    const startS = cycleStartS + offsetsMs[item.index] / 1_000;
    const boundaryS = startS + sceneNode.durationMs / 1_000;
    const hasNext = item.index + 1 < plan.scenes.length || plan.loop;
    const nextIndex = (item.index + 1) % plan.scenes.length;
    const fadeInS = Math.max(MIN_FADE_S, sceneNode.transitionInMs / 1_000);
    let stopAtS: number;

    item.gain.gain.setValueAtTime(0, Math.min(context!.currentTime, startS));
    item.gain.gain.setValueCurveAtTime(
      fadeCurveTable(audibleCurve(sceneNode.transitionCurve), false),
      startS,
      fadeInS,
    );
    if (hasNext) {
      const next = plan.scenes[nextIndex];
      const fadeOutS = Math.max(MIN_FADE_S, next.transitionInMs / 1_000);
      item.gain.gain.setValueAtTime(1, boundaryS);
      item.gain.gain.setValueCurveAtTime(
        fadeCurveTable(audibleCurve(next.transitionCurve), true),
        boundaryS,
        fadeOutS,
      );
      stopAtS = boundaryS + fadeOutS;
      item.retireAtS = stopAtS + CLEANUP_TAIL_S;
    } else {
      item.gain.gain.setValueAtTime(0, boundaryS);
      stopAtS = boundaryS;
      item.retireAtS = boundaryS + CLEANUP_TAIL_S;
    }
    item.source.connect(item.gain);
    item.gain.connect(master!);
    item.startSource(startS);
    item.stopSource(stopAtS);
  }

  function schedulePartialFade(
    param: AudioParam,
    curve: CrossfadeCurve,
    outgoing: boolean,
    anchorS: number,
    endS: number,
    initialProgress: number,
  ): void {
    const safeCurve = audibleCurve(curve);
    const remainingS = Math.max(0, endS - anchorS);
    const rampS = Math.min(SEEK_RAMP_S, remainingS);
    const rampEndS = anchorS + rampS;
    const rampProgress = remainingS > 0
      ? initialProgress + (1 - initialProgress) * (rampS / remainingS)
      : 1;
    const target = outgoing
      ? complementaryFadeGain(safeCurve, rampProgress)
      : fadeGain(safeCurve, rampProgress);
    param.setValueAtTime(0, anchorS);
    param.linearRampToValueAtTime(target, rampEndS);
    if (rampEndS < endS) {
      param.setValueCurveAtTime(
        partialFadeCurve(safeCurve, outgoing, rampProgress),
        rampEndS,
        endS - rampEndS,
      );
    }
  }

  function armSeekActive(
    item: PreparedScene,
    anchorS: number,
    sceneElapsedMs: number,
  ): void {
    const sceneNode = plan.scenes[item.index];
    const authoredStartS = anchorS - sceneElapsedMs / 1_000;
    const boundaryS = authoredStartS + sceneNode.durationMs / 1_000;
    const fadeInS = Math.max(MIN_FADE_S, sceneNode.transitionInMs / 1_000);
    const fadeProgress = Math.min(1, sceneElapsedMs / (fadeInS * 1_000));
    if (fadeProgress < 1) {
      schedulePartialFade(
        item.gain.gain,
        sceneNode.transitionCurve,
        false,
        anchorS,
        authoredStartS + fadeInS,
        fadeProgress,
      );
    } else {
      item.gain.gain.setValueAtTime(0, anchorS);
      item.gain.gain.linearRampToValueAtTime(1, anchorS + SEEK_RAMP_S);
    }

    const hasNext = item.index + 1 < plan.scenes.length || plan.loop;
    let stopAtS = boundaryS;
    if (hasNext) {
      const nextIndex = (item.index + 1) % plan.scenes.length;
      const next = plan.scenes[nextIndex];
      const fadeOutS = Math.max(MIN_FADE_S, next.transitionInMs / 1_000);
      item.gain.gain.setValueAtTime(1, boundaryS);
      item.gain.gain.setValueCurveAtTime(
        fadeCurveTable(audibleCurve(next.transitionCurve), true),
        boundaryS,
        fadeOutS,
      );
      stopAtS += fadeOutS;
    } else {
      item.gain.gain.setValueAtTime(0, boundaryS);
    }
    item.retireAtS = stopAtS + CLEANUP_TAIL_S;
    item.source.connect(item.gain);
    item.gain.connect(master!);
    item.startSource(anchorS);
    item.stopSource(stopAtS);
  }

  function armSeekTail(
    item: PreparedScene,
    anchorS: number,
    fadeOwnerIndex: number,
    transitionElapsedMs: number,
  ): void {
    const owner = plan.scenes[fadeOwnerIndex];
    const fadeS = Math.max(MIN_FADE_S, owner.transitionInMs / 1_000);
    const progress = Math.min(1, transitionElapsedMs / (fadeS * 1_000));
    const endS = anchorS + fadeS - transitionElapsedMs / 1_000;
    schedulePartialFade(
      item.gain.gain,
      owner.transitionCurve,
      true,
      anchorS,
      endS,
      progress,
    );
    item.retireAtS = endS + CLEANUP_TAIL_S;
    item.source.connect(item.gain);
    item.gain.connect(master!);
    item.startSource(anchorS);
    item.stopSource(endS);
  }

  async function prepareCycle(cycle: number, token: number): Promise<PreparedScene[]> {
    const settled = await Promise.allSettled(
      plan.scenes.map((_, index) => prepareScene(index, cycle)),
    );
    const items = settled
      .filter((result): result is PromiseFulfilledResult<PreparedScene> =>
        result.status === "fulfilled")
      .map((result) => result.value);
    const rejection = settled.find(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );
    if (rejection) {
      disposePrepared(items);
      throw rejection.reason;
    }
    if (token !== generation || !playing || !context) {
      disposePrepared(items);
      return [];
    }
    return items;
  }

  async function scheduleCycle(cycle: number, token: number): Promise<void> {
    const items = await prepareCycle(cycle, token);
    if (items.length === 0 || !context) return;
    const intendedStartS = audioStartS + cycle * totalS;
    if (intendedStartS < context.currentTime) {
      disposePrepared(items);
      throw new Error("audio scheduler missed its look-ahead window");
    }
    for (const item of items) armScene(item, intendedStartS);
    scheduled.push(...items);
    nextCycle = cycle + 1;
  }

  function seekOccurrences(cycle: number, planMs: number): SeekOccurrence[] {
    const position = positionAt(plan, planMs);
    if (!position) return [];
    const current = plan.scenes[position.sceneIndex];
    const fadeMs = Math.max(MIN_FADE_S * 1_000, current.transitionInMs);
    const occurrences: SeekOccurrence[] = [];
    if (position.sceneElapsedMs < fadeMs) {
      let previousIndex = position.sceneIndex - 1;
      let previousCycle = cycle;
      if (previousIndex < 0 && plan.loop && cycle > 0) {
        previousIndex = plan.scenes.length - 1;
        previousCycle -= 1;
      }
      if (previousIndex >= 0) {
        occurrences.push({
          cycle: previousCycle,
          index: previousIndex,
          sourceOffsetMs:
            plan.scenes[previousIndex].durationMs + position.sceneElapsedMs,
          role: "tail",
          fadeOwnerIndex: position.sceneIndex,
          transitionElapsedMs: position.sceneElapsedMs,
        });
      }
    }
    occurrences.push({
      cycle,
      index: position.sceneIndex,
      sourceOffsetMs: position.sceneElapsedMs,
      role: "active",
    });
    for (let index = position.sceneIndex + 1; index < plan.scenes.length; index++) {
      occurrences.push({ cycle, index, sourceOffsetMs: 0, role: "future" });
    }
    return occurrences;
  }

  async function prepareSeekSegment(
    cycle: number,
    planMs: number,
    token: number,
  ): Promise<PreparedOccurrence[]> {
    const occurrences = seekOccurrences(cycle, planMs);
    const settled = await Promise.allSettled(
      occurrences.map(async (occurrence) => ({
        ...occurrence,
        item: await prepareScene(
          occurrence.index,
          occurrence.cycle,
          occurrence.sourceOffsetMs,
        ),
      })),
    );
    const items = settled
      .filter((result): result is PromiseFulfilledResult<PreparedOccurrence> =>
        result.status === "fulfilled")
      .map((result) => result.value);
    const rejection = settled.find(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );
    if (rejection) {
      disposePrepared(items.map(({ item }) => item));
      throw rejection.reason;
    }
    if (token !== generation || !playing || !context) {
      disposePrepared(items.map(({ item }) => item));
      return [];
    }
    return items;
  }

  function retireSilentScenes(): void {
    if (!context) return;
    const keep: PreparedScene[] = [];
    for (const item of scheduled) {
      if (context.currentTime < item.retireAtS) {
        keep.push(item);
        continue;
      }
      disposePrepared([item]);
    }
    scheduled = keep;
  }

  function pump(): void {
    if (!playing || !context || rebuilding) return;
    retireSilentScenes();
    const elapsed = elapsedMs();
    if (!plan.loop && elapsed >= totalMs) {
      if (!ended) {
        ended = true;
        deps.onEnded?.();
      }
      stop();
      return;
    }
    const position = positionAt(plan, elapsed);
    if (position) deps.onPosition?.(position);
    if (
      plan.loop &&
      totalS > 0 &&
      audioStartS + nextCycle * totalS <= context.currentTime + LOOP_LOOKAHEAD_S
    ) {
      const cycle = nextCycle;
      nextCycle += 1;
      void scheduleCycle(cycle, generation).catch(() => stop());
    }
  }

  function detachGraph(): DetachedGraph {
    const graph = { scenes: scheduled, analyser, master, route: routeGraph };
    scheduled = [];
    analyser = null;
    master = null;
    routeGraph = null;
    return graph;
  }

  function cleanupGraph(graph: DetachedGraph): void {
    disposePrepared(graph.scenes);
    graph.analyser?.disconnect();
    graph.master?.disconnect();
    cleanupRouteGraph(graph.route);
  }

  function teardownGraph(withRamp: boolean, rampS = STOP_RAMP_S): void {
    const graph = detachGraph();
    if (withRamp && context && graph.master && context.state === "running") {
      const time = context.currentTime;
      holdAudioParam(graph.master.gain, time);
      graph.master.gain.linearRampToValueAtTime(0, time + rampS);
      setTimeout(() => cleanupGraph(graph), Math.ceil(rampS * 1_000) + 8);
      return;
    }
    cleanupGraph(graph);
  }

  function connectOutputGraph(
    nextMaster: GainNode,
    nextAnalyser: AnalyserNode,
    nextRoute: RouteGraph,
    applyAtS: number,
  ): void {
    applyRouteGraph(nextRoute, route, applyAtS, 0);
    nextMaster.connect(nextRoute.splitter);
    nextRoute.merger.connect(nextAnalyser);
    nextAnalyser.connect(context!.destination);
  }

  function stop(): void {
    generation += 1;
    transportEpoch += 1;
    playing = false;
    paused = false;
    starting = false;
    rebuilding = false;
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    teardownGraph(true);
  }

  async function start(): Promise<void> {
    if (playing || starting) return;
    if (plan.scenes.length === 0 || totalS <= 0) {
      throw new Error("session plan must contain positive-duration scenes");
    }
    validateChannelRoute(route, bodies);
    starting = true;
    ended = false;
    const token = ++generation;
    context = context && context.state !== "closed" ? context : makeContext();
    phaseCycles = [];
    try {
      if (context.state === "suspended") await context.resume();
      await prepareAssets();
      if (token !== generation) return;

      master = context.createGain();
      master.gain.value = volume;
      analyser = context.createAnalyser();
      analyser.fftSize = 2048;
      playing = true;

      const firstCycle = await prepareCycle(0, token);
      if (firstCycle.length === 0 || token !== generation || !context) return;
      routeGraph = createRouteGraph(context);
      const anchorS =
        Math.ceil((context.currentTime + START_LEAD_S) * context.sampleRate) /
        context.sampleRate;
      audioStartS = anchorS;
      transportFloorMs = 0;
      connectOutputGraph(master, analyser, routeGraph, context.currentTime);
      for (const item of firstCycle) armScene(item, audioStartS);
      scheduled.push(...firstCycle);
      nextCycle = 1;
      transportEpoch += 1;
      deps.onRouteReceipt?.(
        channelRouteReceipt(
          route,
          transportEpoch,
          Math.round(anchorS * context.sampleRate),
        ),
      );
      starting = false;
      timer = setInterval(pump, intervalMs);
      pump();
    } catch (error) {
      if (token === generation) stop();
      throw error;
    }
  }

  async function pause(): Promise<void> {
    if (!playing || paused || !context || context.state === "closed") return;
    await context.suspend();
    if (playing) paused = true;
  }

  async function resume(): Promise<void> {
    if (!playing || !paused || !context || context.state === "closed") return;
    await context.resume();
    if (playing) paused = false;
  }

  function quantizedSeek(requestedMs: number): {
    planFrame: number;
    planMs: number;
  } {
    if (!Number.isFinite(requestedMs)) {
      throw new Error("seek position must be finite");
    }
    const rate = context!.sampleRate;
    const totalFrames = Math.max(1, Math.round((totalMs * rate) / 1_000));
    let frame = Math.round((requestedMs * rate) / 1_000);
    if (plan.loop) {
      frame = ((frame % totalFrames) + totalFrames) % totalFrames;
    } else {
      frame = Math.min(totalFrames - 1, Math.max(0, frame));
    }
    return { planFrame: frame, planMs: (frame * 1_000) / rate };
  }

  async function seek(requestedMs: number): Promise<SeekReceipt | null> {
    if (!playing || !context || context.state === "closed") return null;
    const resolved = quantizedSeek(requestedMs);
    const cycle = plan.loop ? 1 : 0;
    const absoluteFrame = Math.round(
      ((cycle * totalMs + resolved.planMs) * context.sampleRate) / 1_000,
    );
    const absoluteMs = (absoluteFrame * 1_000) / context.sampleRate;
    const token = ++generation;
    rebuilding = true;
    let pendingMaster: GainNode | null = null;
    let pendingAnalyser: AnalyserNode | null = null;
    let pendingScenes: PreparedScene[] = [];
    let detachedOldGraph: DetachedGraph | null = null;
    try {
      const nextMaster = context.createGain();
      pendingMaster = nextMaster;
      nextMaster.gain.value = volume;
      const nextAnalyser = context.createAnalyser();
      pendingAnalyser = nextAnalyser;
      nextAnalyser.fftSize = 2048;
      const occurrences = await prepareSeekSegment(cycle, resolved.planMs, token);
      pendingScenes = occurrences.map(({ item }) => item);
      if (occurrences.length === 0 || token !== generation || !playing || !context) {
        nextMaster.disconnect();
        nextAnalyser.disconnect();
        return null;
      }

      const nextRoute = createRouteGraph(context);
      const anchorS =
        Math.ceil((context.currentTime + START_LEAD_S) * context.sampleRate) /
        context.sampleRate;
      const oldGraph = detachGraph();
      detachedOldGraph = oldGraph;
      master = nextMaster;
      analyser = nextAnalyser;
      pendingMaster = null;
      pendingAnalyser = null;
      routeGraph = nextRoute;
      audioStartS = anchorS - absoluteMs / 1_000;
      transportFloorMs = absoluteMs;
      connectOutputGraph(nextMaster, nextAnalyser, nextRoute, context.currentTime);
      scheduled = occurrences.map(({ item }) => item);
      pendingScenes = [];
      for (const occurrence of occurrences) {
        if (occurrence.role === "tail") {
          armSeekTail(
            occurrence.item,
            anchorS,
            occurrence.fadeOwnerIndex!,
            occurrence.transitionElapsedMs!,
          );
        } else if (occurrence.role === "active") {
          armSeekActive(occurrence.item, anchorS, occurrence.sourceOffsetMs);
        } else {
          armScene(occurrence.item, audioStartS + occurrence.cycle * totalS);
        }
      }
      nextCycle = cycle + 1;
      transportEpoch += 1;
      rebuilding = false;
      if (context.state === "running" && oldGraph.master) {
        const now = context.currentTime;
        holdAudioParam(oldGraph.master.gain, now);
        oldGraph.master.gain.linearRampToValueAtTime(0, anchorS);
        setTimeout(
          () => cleanupGraph(oldGraph),
          Math.ceil(Math.max(0, anchorS - now) * 1_000) + 8,
        );
      } else {
        cleanupGraph(oldGraph);
      }
      detachedOldGraph = null;
      const position = positionAt(plan, resolved.planMs)!;
      const receipt: SeekReceipt = {
        version: SEEK_RECEIPT_VERSION,
        transportEpoch,
        requestedMs,
        resolvedPlanMs: resolved.planMs,
        planFrame: resolved.planFrame,
        absoluteFrame,
        audioStartFrame: Math.round(anchorS * context.sampleRate),
        cycle,
        sceneIndex: position.sceneIndex,
        seekRampFrames: Math.round(SEEK_RAMP_S * context.sampleRate),
      };
      deps.onPosition?.(position);
      deps.onSeekReceipt?.(receipt);
      deps.onRouteReceipt?.(
        channelRouteReceipt(route, transportEpoch, receipt.audioStartFrame),
      );
      return receipt;
    } catch (error) {
      pendingMaster?.disconnect();
      pendingAnalyser?.disconnect();
      disposePrepared(pendingScenes);
      if (detachedOldGraph) cleanupGraph(detachedOldGraph);
      if (token === generation) stop();
      throw error;
    }
  }

  function dispose(): void {
    stop();
    if (context && context.state !== "closed") void context.close();
    context = null;
    phaseCycles = [];
  }

  function setVolume(value: number): void {
    volume = clampVolume(value);
    if (master && context) {
      const time = context.currentTime;
      holdAudioParam(master.gain, time);
      master.gain.linearRampToValueAtTime(volume, time + VOLUME_RAMP_S);
    }
  }

  function setChannelRoute(next: ChannelRouteV1): ChannelRouteReceipt {
    const authored = { ...next };
    validateChannelRoute(authored, bodies);
    route = authored;
    let appliedAtFrame: number | null = null;
    if (routeGraph && context) {
      applyRouteGraph(routeGraph, route, context.currentTime, VOLUME_RAMP_S);
      appliedAtFrame = Math.round(context.currentTime * context.sampleRate);
    }
    const receipt = channelRouteReceipt(route, transportEpoch, appliedAtFrame);
    deps.onRouteReceipt?.(receipt);
    return receipt;
  }

  function setPan(pan: number): ChannelRouteReceipt {
    return setChannelRoute({
      version: CHANNEL_ROUTE_VERSION,
      mode: route.mode,
      pan,
    });
  }

  function getPosition(): PlanPosition | null {
    return playing ? positionAt(plan, elapsedMs()) : null;
  }

  function getWaveform(): Float32Array | null {
    if (!analyser) return null;
    const data = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(data);
    return data;
  }

  function getOutputLatency(): OutputLatency {
    const exposed = context as
      | (AudioContext & { baseLatency?: number; outputLatency?: number })
      | null;
    return {
      baseLatencyS: finiteLatency(exposed?.baseLatency),
      outputLatencyS: finiteLatency(exposed?.outputLatency),
    };
  }

  return {
    start,
    pause,
    resume,
    seek,
    stop,
    dispose,
    setVolume,
    setPan,
    setChannelRoute,
    getChannelRoute: () => ({ ...route }),
    getPosition,
    getWaveform,
    getOutputLatency,
    get isPlaying() {
      return playing;
    },
    get isPaused() {
      return paused;
    },
    get volume() {
      return volume;
    },
    get transportEpoch() {
      return transportEpoch;
    },
  };
}
