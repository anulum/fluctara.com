// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Audio-clock-authoritative session plan player.
//
// Scene sources and gain envelopes are armed against AudioContext.currentTime.
// The JavaScript timer reports UI position, retires silent nodes, and extends
// looping plans; it never decides when an audible transition begins.

import { fadeCurveTable } from "./crossfade";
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
  ZERO_PHASE_CURSOR,
  type CyclePhaseMap,
} from "./tonal-phase";
import {
  createTonalStreamSource,
  prepareTonalStream,
} from "./tonal-stream";

const DEFAULT_TICK_MS = 100;
const MIN_FADE_S = 0.02;
const START_LEAD_S = 0.05;
const LOOP_LOOKAHEAD_S = 1;
const CLEANUP_TAIL_S = 0.06;
const STOP_RAMP_S = 0.012;
const STOP_CLEANUP_MS = 20;
const VOLUME_RAMP_S = 0.02;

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
}

export interface OutputLatency {
  /** Browser-reported graph-to-host latency. Null means the browser did not expose it. */
  baseLatencyS: number | null;
  /** Browser-reported host-to-output latency. Null means unavailable. */
  outputLatencyS: number | null;
}

export interface SessionPlayer {
  start(): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  stop(): void;
  dispose(): void;
  setVolume(volume: number): void;
  getPosition(): PlanPosition | null;
  getWaveform(): Float32Array | null;
  getOutputLatency(): OutputLatency;
  readonly isPlaying: boolean;
  readonly isPaused: boolean;
  readonly volume: number;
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

interface DetachedGraph {
  scenes: PreparedScene[];
  analyser: AnalyserNode | null;
  master: GainNode | null;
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

function audibleCurve(curve: SessionPlan["scenes"][number]["transitionCurve"]) {
  // A hold curve is an intentional step, but an audible step can click. Session
  // playback therefore degrades it to the declared minimum linear ramp.
  return curve === "hold" ? "linear" : curve;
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

  let context: AudioContext | null = null;
  let master: GainNode | null = null;
  let analyser: AnalyserNode | null = null;
  const noiseOccurrences = plan.scenes.map(() => 0);
  let phaseCycles: CyclePhaseMap[] = [];
  let scheduled: PreparedScene[] = [];
  let timer: ReturnType<typeof setInterval> | null = null;
  let audioStartS = 0;
  let nextCycle = 0;
  let generation = 0;
  let playing = false;
  let paused = false;
  let starting = false;
  let ended = false;
  let volume = clampVolume(plan.masterVolume);

  function elapsedMs(): number {
    if (!context) return 0;
    return Math.max(0, (context.currentTime - audioStartS) * 1_000);
  }

  function phasesFor(cycle: number, index: number) {
    while (phaseCycles.length <= cycle) {
      const initial = phaseCycles.at(-1)?.end ?? { ...ZERO_PHASE_CURSOR };
      phaseCycles.push(
        buildCyclePhaseMap(plan, initial, context!.sampleRate, phaseCycles.length),
      );
    }
    return phaseCycles[cycle].starts[index];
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

  async function prepareScene(index: number, cycle: number): Promise<PreparedScene> {
    const body = plan.scenes[index].body;
    let source: StoppableAudioSource;
    let startSource: (when: number) => void;
    let stopSource: (when: number) => void;
    if (body.type === "noise") {
      const occurrence = noiseOccurrences[index]++;
      const seed = (42 + Math.imul(index + 1, 0x9e3779b1) + occurrence) >>> 0;
      source = await makeNoiseSource(context!, body, seed);
      startSource = (when) => source.start?.(when);
      // The gain envelope silences worklet nodes at the exact boundary. Their
      // lifecycle is retired later because AudioWorkletNode has no stop(when).
      stopSource = () => undefined;
    } else {
      source = await makeTonalSource(context!, body, phasesFor(cycle, index));
      startSource = (when) => source.start?.(when);
      // Like environmental worklets, tonal nodes are silenced on the audio
      // clock and retired after their gain reaches zero.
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
      item.retireAtS = boundaryS + fadeOutS + CLEANUP_TAIL_S;
    } else {
      // Keep end-of-plan timing on the audio clock even if the main thread is stalled.
      item.gain.gain.setValueAtTime(0, boundaryS);
      stopAtS = boundaryS;
      item.retireAtS = boundaryS + CLEANUP_TAIL_S;
    }

    item.source.connect(item.gain);
    item.gain.connect(master!);
    // The lazy worklet is connected before it is constructed with this start frame.
    item.startSource(startS);
    item.stopSource(stopAtS);
  }

  async function prepareCycle(cycle: number, token: number): Promise<PreparedScene[]> {
    const items = await Promise.all(
      plan.scenes.map((_, index) => prepareScene(index, cycle)),
    );
    if (token !== generation || !playing || !master || !context) {
      for (const item of items) {
        try {
          item.source.stop();
        } catch {
          // The source may already be stopped by an interrupted start.
        }
        item.source.disconnect();
        item.gain.disconnect();
      }
      return [];
    }
    return items;
  }

  async function scheduleCycle(cycle: number, token: number): Promise<void> {
    const items = await prepareCycle(cycle, token);
    if (items.length === 0 || !context) return;
    const intendedStartS = audioStartS + cycle * totalS;
    if (intendedStartS < context.currentTime) {
      for (const item of items) {
        try {
          item.source.stop();
        } catch {
          // A source may already have been invalidated by a rapid control.
        }
        item.source.disconnect();
        item.gain.disconnect();
      }
      throw new Error("audio scheduler missed its look-ahead window");
    }
    for (const item of items) armScene(item, intendedStartS);
    scheduled.push(...items);
    nextCycle = cycle + 1;
  }

  function retireSilentScenes(): void {
    if (!context) return;
    const keep: PreparedScene[] = [];
    for (const item of scheduled) {
      if (context.currentTime < item.retireAtS) {
        keep.push(item);
        continue;
      }
      try {
        item.source.stop();
      } catch {
        // The worklet may already have retired itself.
      }
      item.source.disconnect();
      item.gain.disconnect();
    }
    scheduled = keep;
  }

  function pump(): void {
    if (!playing || !context) return;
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
      // Reserve the cycle before asynchronous node creation so ticks cannot duplicate it.
      nextCycle += 1;
      void scheduleCycle(cycle, generation).catch(() => stop());
    }
  }

  function detachGraph(): DetachedGraph {
    const graph = { scenes: scheduled, analyser, master };
    scheduled = [];
    analyser = null;
    master = null;
    return graph;
  }

  function cleanupGraph(graph: DetachedGraph): void {
    for (const item of graph.scenes) {
      try {
        item.source.stop();
      } catch {
        // Already stopped.
      }
      item.source.disconnect();
      item.gain.disconnect();
    }
    graph.analyser?.disconnect();
    graph.master?.disconnect();
  }

  function teardownGraph(withRamp: boolean): void {
    const graph = detachGraph();
    if (withRamp && context && graph.master && context.state === "running") {
      const time = context.currentTime;
      holdAudioParam(graph.master.gain, time);
      graph.master.gain.linearRampToValueAtTime(0, time + STOP_RAMP_S);
      setTimeout(() => cleanupGraph(graph), STOP_CLEANUP_MS);
      return;
    }
    cleanupGraph(graph);
  }

  function stop(): void {
    generation += 1;
    playing = false;
    paused = false;
    starting = false;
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
    starting = true;
    ended = false;
    const token = ++generation;
    context = context && context.state !== "closed" ? context : makeContext();
    noiseOccurrences.fill(0);
    phaseCycles = [];
    try {
      if (context.state === "suspended") await context.resume();
      await prepareAssets();
      if (token !== generation) return;

      master = context.createGain();
      master.gain.value = volume;
      analyser = context.createAnalyser();
      analyser.fftSize = 2048;
      master.connect(analyser);
      analyser.connect(context.destination);
      playing = true;

      const firstCycle = await prepareCycle(0, token);
      if (firstCycle.length === 0 || token !== generation || !context) return;
      // The anchor is chosen only after worklet load and source preparation.
      audioStartS =
        Math.ceil((context.currentTime + START_LEAD_S) * context.sampleRate) /
        context.sampleRate;
      for (const item of firstCycle) armScene(item, audioStartS);
      scheduled.push(...firstCycle);
      nextCycle = 1;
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
    stop,
    dispose,
    setVolume,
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
  };
}
