// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Audio-clock-authoritative, seek-safe session plan player.

import type { AudioObservationSource } from "./audio-observation";
import { connectSignalNodes, describeSignalNode, disconnectSignalNode, readSignalGraph, type SignalGraphSnapshot } from "./signal-graph";
import {
  CHANNEL_ROUTE_VERSION,
  DEFAULT_CHANNEL_ROUTE,
  channelRouteReceipt,
  validateChannelRoute,
  type ChannelRouteReceipt,
  type ChannelRouteV1,
} from "./channel-route";
import {
  AmbientConfigError,
  MIN_BED_GAIN_DB,
  createBedAdapter,
  type AmbientPlanConfigV1,
  type BedAdapter,
} from "./ambient/bed-adapter";
import { admitBed, type BedAdmission } from "./ambient/headroom";
import { carrierOf } from "./ambient/carrier";
import { AMBIENT_NOT_APPROVED_MESSAGE, isApprovedForListening } from "./ambient/listening-approval";
import type { AmbientSource } from "./ambient/contracts";
import type { AmbientAnchor, AmbientConsumption, AmbientStatus } from "./ambient/controller";
import {
  boundaryCurve,
  complementaryFadeGain,
  fadeCurveTable,
  MIN_FADE_S,
  fadeGain,
  scenesAreCorrelated,
  type AudibleCrossfadeCurve,
} from "./crossfade";
import {
  createNoiseStreamSource,
  prepareNoiseStream,
  type StoppableAudioSource,
} from "./noise-stream";
import type { RenderQuality } from "./scene-render";
import type { SceneBody, SessionPlan } from "./session-plans";
import { automateSceneSource, type VolumePoint } from "./studio-automation";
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
import {
  createDiscreteMultichannelHost,
  type DiscreteMultichannelHost,
  type ManagedDiscreteMultichannelHost,
} from "./audio-graph";
import { requestPlaybackAudioSession, watchAudioInterruptions, type AudioSessionNavigator } from "./audio-interruption";
import {
  applyRouteGraph,
  cleanupRouteGraph,
  createRouteGraph,
  holdAudioParam,
  type RouteGraph,
} from "./session-output";

const DEFAULT_TICK_MS = 100;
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
  /** Scene-relative volume curves; absent leaves the legacy audio graph untouched. */
  sceneVolume?: readonly (readonly VolumePoint[])[];
  contextFactory?: () => AudioContext;
  /** Optional post-route sink in the same context; omitted uses physical output. */
  outputNode?: AudioNode;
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
  /**
   * Evidence seam: called once per armed scene, after its gain is connected to
   * the master bus and before its source is due to start. Connecting a sink to
   * the reported gain observes that scene alone without altering what reaches
   * the master, because a node may feed more than one destination.
   *
   * It exists so carrier-preservation evidence can compare component stems
   * against the complete output the same run produced, rather than against a
   * second rendering of the same plan.
   */
  onSceneArmed?: (scene: ArmedScene) => void;
  /** Bed state only; it is never a command to alter the carrier. */
  onAmbientStatus?: (status: AmbientStatus) => void;
  /**
   * Evidence seam: the bed's own gain node, once it is connected to the master.
   *
   * The bed's counterpart to {@link onSceneArmed}, and reported for the same
   * reason: a decomposition has to be captured on the same run as the whole it
   * is compared against, not on a second rendering of the same plan.
   */
  onBedAttached?: (gain: GainNode) => void;
  /**
   * What the peak policy decided about the bed, and why.
   *
   * Reported for every outcome, not only refusals, so the reason a bed is
   * quieter than its plan asked for is visible rather than inferred. The
   * carrier is never an outcome here: it is not lowered to admit a bed.
   */
  onAmbientAdmission?: (admission: BedAdmission) => void;
  /** Owning listening admission identifier used to meter multi-hour ambient chunks. */
  listeningAdmissionId?: string;
  /**
   * Which ambient source versions may be heard; defaults to the approved set in
   * `ambient/listening-approval`. A background that fails it is refused at every
   * entry (the plan's own background and every later change), and the carrier plays on.
   */
  isApprovedForListening?: (source: AmbientSource) => boolean;
}

/** One armed scene: where to observe it, and the exact times it is scheduled for. */
export interface ArmedScene {
  index: number;
  cycle: number;
  /** The scene's own gain, before the master bus. */
  gain: GainNode;
  /** Context time the fade-in begins. */
  startS: number;
  /** Context time the scene reaches full gain; its fade-out begins here. */
  boundaryS: number;
  /** Context time the source stops, after any fade-out. */
  stopAtS: number;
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
  /**
   * Enable, replace or switch off the ambient bed while the session runs.
   *
   * Null switches it off. A configuration with a new source replaces the bed
   * with a ramp; one differing only in level ramps the level. The carrier's
   * phase and epoch are untouched throughout: a bed is never a transport event.
   */
  setAmbient(config: AmbientPlanConfigV1 | null): void;
  /**
   * What the ambient bed has played this session, or null when there is none.
   *
   * Read from the bed's own custody, so it reports frames the worklet reached
   * rather than frames fetched, and it goes away with the bed it describes.
   */
  ambientConsumption(): AmbientConsumption | null;
  getChannelRoute(): ChannelRouteV1;
  getPosition(): PlanPosition | null;
  getWaveform(): Float32Array | null;
  /** Read the current post-route node and content cursor without starting audio. */
  getObservationSource(): AudioObservationSource | null;
  /** Read one page of this transport's actual owned native connections; null when no audio is active. */
  getSignalGraph(page?: number): SignalGraphSnapshot | null;
  /** Return the live discrete multichannel destination host while playing to hardware output, or `null`. */
  getDiscreteMultichannelHost?(): DiscreteMultichannelHost | null;
  getOutputLatency(): OutputLatency;
  /** True when the active output destination exposes only one hardware channel. */
  readonly isMonoDestination: boolean;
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

function partialFadeCurve(
  curve: AudibleCrossfadeCurve,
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

/** Create a fixed-plan player. Nothing is rendered or sounded until start(). */
export function createSessionPlayer(
  plan: SessionPlan,
  deps: SessionPlayerDeps = {},
): SessionPlayer {
  const intervalMs = deps.intervalMs ?? DEFAULT_TICK_MS;
  const makeContext = deps.contextFactory ?? defaultContextFactory;
  const outputNode = deps.outputNode;
  const makeNoiseSource = deps.noiseSource ?? createNoiseStreamSource;
  const prepareNoise = deps.prepareNoise ?? prepareNoiseStream;
  const makeTonalSource = deps.tonalSource ?? createTonalStreamSource;
  const prepareTonal = deps.prepareTonal ?? prepareTonalStream;
  const totalMs = totalPlanDurationMs(plan);
  const totalS = totalMs / 1_000;
  const offsetsMs = sceneOffsets(plan);
  const bodies = plan.scenes.map((item) => item.body);

  const approvedForListening = deps.isApprovedForListening ?? isApprovedForListening;

  function reportNotApproved(): void {
    deps.onAmbientStatus?.({
      state: "error",
      message: AMBIENT_NOT_APPROVED_MESSAGE,
      reservedBytes: 0,
      pendingRequests: 0,
    });
  }

  /**
   * Keep a later background change only if its source may be heard; report a refusal.
   *
   * The plan's own background goes through the same check below, but its refusal is
   * reported only when the session starts, so no caller hears from a player it
   * does not own yet.
   */
  function listenable(config: AmbientPlanConfigV1 | null): AmbientPlanConfigV1 | null {
    if (!config || approvedForListening(config.source)) return config;
    reportNotApproved();
    return null;
  }

  const planAmbient = plan.ambient ?? null;
  let refusedPlanAmbient = planAmbient !== null && !approvedForListening(planAmbient.source);

  let context: AudioContext | null = null;
  let bed: BedAdapter | null = null;
  let ambientConfig: AmbientPlanConfigV1 | null = refusedPlanAmbient ? null : planAmbient;
  let master: GainNode | null = null;
  let analyser: AnalyserNode | null = null;
  let routeGraph: RouteGraph | null = null;
  let discreteHost: ManagedDiscreteMultichannelHost | null = null;
  let discreteTapSource: AudioNode | null = null;
  let discreteTapSplitter: ChannelSplitterNode | null = null;
  let discreteTapLeft: GainNode | null = null;
  let discreteTapRight: GainNode | null = null;

  function releaseDiscreteTaps(): void {
    if (discreteTapSource && discreteTapSplitter) {
      try {
        discreteTapSource.disconnect(discreteTapSplitter);
      } catch {
        // Ignore already-disconnected tap source.
      }
    }
    try {
      discreteTapSplitter?.disconnect();
    } catch {
      // Ignore already-disconnected tap splitter.
    }
    try {
      discreteTapLeft?.disconnect();
    } catch {
      // Ignore already-disconnected left tap.
    }
    try {
      discreteTapRight?.disconnect();
    } catch {
      // Ignore already-disconnected right tap.
    }
    discreteTapSource = null;
    discreteTapSplitter = null;
    discreteTapLeft = null;
    discreteTapRight = null;
  }

  function ensureDiscreteTaps(): readonly [GainNode, GainNode] | null {
    if (!context || !routeGraph) return null;
    if (discreteTapSource === routeGraph.merger && discreteTapLeft && discreteTapRight) {
      return [discreteTapLeft, discreteTapRight];
    }
    releaseDiscreteTaps();
    const splitter = context.createChannelSplitter(2);
    splitter.channelCountMode = "explicit";
    splitter.channelInterpretation = "discrete";
    const leftTap = context.createGain();
    const rightTap = context.createGain();
    leftTap.gain.value = 1;
    rightTap.gain.value = 1;
    routeGraph.merger.connect(splitter);
    splitter.connect(leftTap, 0);
    splitter.connect(rightTap, 1);
    discreteTapSource = routeGraph.merger;
    discreteTapSplitter = splitter;
    discreteTapLeft = leftTap;
    discreteTapRight = rightTap;
    return [leftTap, rightTap];
  }

  function ensureDiscreteHost(ownedContext: AudioContext): ManagedDiscreteMultichannelHost {
    if (discreteHost) return discreteHost;
    discreteHost = createDiscreteMultichannelHost({
      context: ownedContext,
      getLeftNode: () => ensureDiscreteTaps()?.[0] ?? null,
      getRightNode: () => ensureDiscreteTaps()?.[1] ?? null,
      disconnectStereo: () => {
        try {
          // Active discrete taps belong to the same graph as the analyser.
          analyser!.disconnect(ownedContext.destination);
        } catch {
          // Ignore when analyser was not directly wired to destination.
        }
      },
      reconnectStereo: () => {
        releaseDiscreteTaps();
        if (analyser && ownedContext.state !== "closed") {
          analyser.connect(ownedContext.destination);
        }
      },
    });
    return discreteHost;
  }
  let route: ChannelRouteV1 = { ...(plan.outputRoute ?? DEFAULT_CHANNEL_ROUTE) };
  let phaseCycles: CyclePhaseMap[] = [];
  let scheduled: PreparedScene[] = [];
  let timer: ReturnType<typeof setInterval> | null = null;
  let cancelPauseGate: (() => void) | null = null;
  /** Audio-context time at absolute plan frame zero. */
  let audioStartS = 0;
  /** Hold UI position at a seek target until its future audio anchor arrives. */
  let transportFloorMs = 0;
  let nextCycle = 0;
  let generation = 0;
  let transportEpoch = 0;
  let playing = false;
  let paused = false;
  let pausing = false;
  let starting = false;
  /** Stops watching the current context for system interruptions. */
  let stopWatchingInterruptions: (() => void) | null = null;
  let rebuilding = false;
  let replenishing = false;
  let ended = false;
  let volume = clampVolume(plan.masterVolume);

  validateChannelRoute(route, bodies);

  /** Read the clock after the caller has established an active native context. */
  function elapsedMs(): number {
    return Math.max(transportFloorMs, (context!.currentTime - audioStartS) * 1_000);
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
    const points = deps.sceneVolume?.[index];
    if (points) source = automateSceneSource(source, context!, points, sourceOffsetMs);
    const gain = context!.createGain();
    describeSignalNode(context!, gain, { role: "scene-envelope", source: null, declaredOutputChannels: null,
      configuration: { sceneId: plan.scenes[index].id, sceneIndex: index, cycle, sourceOffsetFrame: Math.round(sourceOffsetMs * context!.sampleRate / 1000) } });
    return {
      cycle,
      index,
      source,
      gain,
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
      disconnectSignalNode(item.gain);
    }
  }

  function armScene(item: PreparedScene, cycleStartS: number): void {
    const sceneNode = plan.scenes[item.index];
    const startS = cycleStartS + offsetsMs[item.index] / 1_000;
    const boundaryS = startS + sceneNode.durationMs / 1_000;
    const hasPrev = item.index > 0 || (plan.loop && item.cycle > 0);
    const prevIndex = (item.index - 1 + plan.scenes.length) % plan.scenes.length;
    const inCorrelated =
      hasPrev && scenesAreCorrelated(plan.scenes[prevIndex].body, sceneNode.body);
    const hasNext = item.index + 1 < plan.scenes.length || plan.loop;
    const nextIndex = (item.index + 1) % plan.scenes.length;
    const fadeInS = Math.max(MIN_FADE_S, sceneNode.transitionInMs / 1_000);
    let stopAtS: number;

    item.gain.gain.setValueAtTime(0, Math.min(context!.currentTime, startS));
    item.gain.gain.setValueCurveAtTime(
      fadeCurveTable(boundaryCurve(sceneNode.transitionCurve, inCorrelated), false),
      startS,
      fadeInS,
    );
    if (hasNext) {
      const next = plan.scenes[nextIndex];
      const outCorrelated = scenesAreCorrelated(sceneNode.body, next.body);
      const fadeOutS = Math.max(MIN_FADE_S, next.transitionInMs / 1_000);
      item.gain.gain.setValueAtTime(1, boundaryS);
      item.gain.gain.setValueCurveAtTime(
        fadeCurveTable(boundaryCurve(next.transitionCurve, outCorrelated), true),
        boundaryS,
        fadeOutS,
      );
      stopAtS = boundaryS + fadeOutS;
      item.retireAtS = stopAtS + CLEANUP_TAIL_S;
    } else {
      item.gain.gain.setValueAtTime(1, boundaryS);
      item.gain.gain.linearRampToValueAtTime(0, boundaryS + STOP_RAMP_S);
      stopAtS = boundaryS + STOP_RAMP_S;
      item.retireAtS = stopAtS + CLEANUP_TAIL_S;
    }
    describeSignalNode(context!, item.gain, { role: "scene-envelope", source: null, declaredOutputChannels: null,
      configuration: { startFrame: Math.round(startS * context!.sampleRate), stopFrame: Math.round(stopAtS * context!.sampleRate) } });
    item.source.connect(item.gain);
    connectSignalNodes(context!, item.gain, master!);
    deps.onSceneArmed?.({
      index: item.index,
      cycle: item.cycle,
      gain: item.gain,
      startS,
      boundaryS,
      stopAtS,
    });
    item.startSource(startS);
    item.stopSource(stopAtS);
  }

  function schedulePartialFade(
    param: AudioParam,
    safeCurve: AudibleCrossfadeCurve,
    outgoing: boolean,
    anchorS: number,
    endS: number,
    initialProgress: number,
  ): void {
    // Both callers enter only while the sample-quantized seek is inside the fade.
    const remainingS = endS - anchorS;
    const rampS = Math.min(SEEK_RAMP_S, remainingS);
    const rampEndS = anchorS + rampS;
    const rampProgress = initialProgress + (1 - initialProgress) * (rampS / remainingS);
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
      const hasPrev = item.index > 0 || (plan.loop && item.cycle > 0);
      const prevIndex = (item.index - 1 + plan.scenes.length) % plan.scenes.length;
      const inCorrelated =
        hasPrev && scenesAreCorrelated(plan.scenes[prevIndex].body, sceneNode.body);
      schedulePartialFade(
        item.gain.gain,
        boundaryCurve(sceneNode.transitionCurve, inCorrelated),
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
      const outCorrelated = scenesAreCorrelated(sceneNode.body, next.body);
      const fadeOutS = Math.max(MIN_FADE_S, next.transitionInMs / 1_000);
      item.gain.gain.setValueAtTime(1, boundaryS);
      item.gain.gain.setValueCurveAtTime(
        fadeCurveTable(boundaryCurve(next.transitionCurve, outCorrelated), true),
        boundaryS,
        fadeOutS,
      );
      stopAtS += fadeOutS;
    } else {
      item.gain.gain.setValueAtTime(1, boundaryS);
      item.gain.gain.linearRampToValueAtTime(0, boundaryS + STOP_RAMP_S);
      stopAtS += STOP_RAMP_S;
    }
    item.retireAtS = stopAtS + CLEANUP_TAIL_S;
    describeSignalNode(context!, item.gain, { role: "scene-envelope", source: null, declaredOutputChannels: null,
      configuration: { startFrame: Math.round(anchorS * context!.sampleRate), stopFrame: Math.round(stopAtS * context!.sampleRate) } });
    item.source.connect(item.gain);
    connectSignalNodes(context!, item.gain, master!);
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
    const outCorrelated = scenesAreCorrelated(plan.scenes[item.index].body, owner.body);
    const fadeS = Math.max(MIN_FADE_S, owner.transitionInMs / 1_000);
    const progress = Math.min(1, transitionElapsedMs / (fadeS * 1_000));
    const endS = anchorS + fadeS - transitionElapsedMs / 1_000;
    schedulePartialFade(
      item.gain.gain,
      boundaryCurve(owner.transitionCurve, outCorrelated),
      true,
      anchorS,
      endS,
      progress,
    );
    item.retireAtS = endS + CLEANUP_TAIL_S;
    describeSignalNode(context!, item.gain, { role: "scene-envelope", source: null, declaredOutputChannels: null,
      configuration: { startFrame: Math.round(anchorS * context!.sampleRate), stopFrame: Math.round(endS * context!.sampleRate) } });
    item.source.connect(item.gain);
    connectSignalNodes(context!, item.gain, master!);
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

  /** Retire native scenes inside the context-guarded scheduler tick. */
  function retireSilentScenes(): void {
    const keep: PreparedScene[] = [];
    for (const item of scheduled) {
      if (context!.currentTime < item.retireAtS) {
        keep.push(item);
        continue;
      }
      disposePrepared([item]);
    }
    scheduled = keep;
  }

  function replenish(): void {
    if (
      replenishing ||
      !plan.loop ||
      audioStartS + nextCycle * totalS > context!.currentTime + LOOP_LOOKAHEAD_S
    ) {
      return;
    }
    replenishing = true;
    const cycle = nextCycle;
    nextCycle += 1;
    const token = generation;
    void scheduleCycle(cycle, token).then(
      () => {
        if (token === generation) {
          replenishing = false;
          replenish();
        }
      },
      () => {
        if (token === generation) stop();
      },
    );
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
    replenish();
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
    if (graph.analyser) disconnectSignalNode(graph.analyser);
    if (graph.master) disconnectSignalNode(graph.master);
    cleanupRouteGraph(graph.route);
  }

  function teardownGraph(withRamp: boolean, rampS = STOP_RAMP_S): void {
    // The bed joined the master this is about to tear down, so it goes with it.
    // Only stop reaches here; a seek detaches its graph directly and re-anchors
    // the bed onto the master it builds instead.
    bed?.stop();
    bed = null;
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
    describeSignalNode(context!, nextMaster, { role: "mix-master", source: null, declaredOutputChannels: null, configuration: {} });
    describeSignalNode(context!, nextAnalyser, { role: "post-route-analysis", source: null, declaredOutputChannels: null, configuration: { fftSize: nextAnalyser.fftSize } });
    const sink = outputNode ?? context!.destination;
    describeSignalNode(context!, sink, { role: "output", source: null, declaredOutputChannels: null,
      configuration: { externalSink: !!outputNode } });
    connectSignalNodes(context!, nextMaster, nextRoute.splitter);
    connectSignalNodes(context!, nextRoute.merger, nextAnalyser);
    connectSignalNodes(context!, nextAnalyser, sink);
    if (!outputNode && discreteHost?.getDiscreteMultichannelRoute()) {
      routeGraph = nextRoute;
      analyser = nextAnalyser;
      releaseDiscreteTaps();
      discreteHost.reattach();
    }
  }

  function stop(): void {
    generation += 1;
    transportEpoch += 1;
    playing = false;
    paused = false;
    pausing = false;
    starting = false;
    rebuilding = false;
    replenishing = false;
    cancelPauseGate?.();
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    discreteHost?.dispose();
    discreteHost = null;
    releaseDiscreteTaps();
    teardownGraph(true);
  }

  /** Create the audio context as playback audio and resume it after system interruptions. */
  function openContext(): AudioContext {
    stopWatchingInterruptions?.();
    requestPlaybackAudioSession(navigator as Navigator & AudioSessionNavigator);
    const created = makeContext();
    stopWatchingInterruptions = watchAudioInterruptions(created, () => playing && !paused && !pausing, document);
    return created;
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
    if (refusedPlanAmbient) {
      refusedPlanAmbient = false;
      reportNotApproved();
      // The report may have stopped or disposed this session: then open no audio.
      if (token !== generation) return;
    }
    context = context && context.state !== "closed" ? context : openContext();
    phaseCycles = [];
    try {
      if (outputNode && outputNode.context !== context) {
        throw new Error("session output must belong to the player audio context");
      }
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
      // Default off: a plan without a configuration builds no ambient node at
      // all. Attachment is deliberately not awaited — loading the bed worklet
      // must never delay the carrier, and a failure only silences the bed.
      const startingAdmission = ambientConfig ? admitAmbient(ambientConfig) : null;
      const startingBed =
        ambientConfig && startingAdmission && startingAdmission.outcome !== "refused"
          ? buildBed({ ...ambientConfig, gainDb: startingAdmission.gainDb }, context)
          : null;
      if (startingBed) {
        const adapter = startingBed;
        bed = adapter;
        void adapter
          .attach(
            master,
            {
              contextFrame: Math.round(audioStartS * context.sampleRate),
              contentFrame: 0,
            },
            transportEpoch,
            0,
          )
          .catch(() => adapter.stop());
      }
      scheduled.push(...firstCycle);
      nextCycle = 1;
      replenishing = false;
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
    if (!playing || paused || pausing || !context || context.state === "closed") return;
    const audioContext = context;
    const currentMaster = master!;
    pausing = true;
    if (audioContext.state === "running") {
      const now = audioContext.currentTime;
      holdAudioParam(currentMaster.gain, now);
      currentMaster.gain.linearRampToValueAtTime(0, now + STOP_RAMP_S);
      if (typeof audioContext.createConstantSource === "function") {
        await new Promise<void>((resolve) => {
          const gate = audioContext.createConstantSource();
          gate.offset.value = 0;
          gate.connect(audioContext.destination);
          const finish = () => {
            cancelPauseGate = null;
            gate.onended = null;
            gate.disconnect();
            resolve();
          };
          cancelPauseGate = finish;
          gate.onended = finish;
          gate.start(now);
          gate.stop(now + STOP_RAMP_S);
        });
      } else {
        await new Promise<void>((resolve) => {
          const finish = () => {
            clearTimeout(timerId);
            cancelPauseGate = null;
            resolve();
          };
          const timerId = setTimeout(finish, STOP_RAMP_S * 1_000);
          cancelPauseGate = finish;
        });
      }
    }
    if (!pausing) return;
    await audioContext.suspend();
    if (pausing) {
      pausing = false;
      paused = true;
    }
  }

  async function resume(): Promise<void> {
    if (!playing || (!paused && !pausing) || !context || context.state === "closed") return;
    // The controller's contract requires custody to be revalidated before a
    // suspended context resumes: a bed whose catalogue entry was withdrawn
    // while paused must not come back. A stale bed drops itself here; the
    // carrier resumes either way.
    const wasPaused = paused;
    pausing = false;
    cancelPauseGate?.();
    const token = generation;
    const audioContext = context;
    if (bed) await bed.prepareForResume().catch(() => false);
    if (token !== generation || context !== audioContext || !playing) return;
    const currentMaster = master!;
    const resumeAt = audioContext.currentTime;
    if (wasPaused) {
      currentMaster.gain.cancelScheduledValues(resumeAt);
      currentMaster.gain.setValueAtTime(0, resumeAt);
    } else {
      holdAudioParam(currentMaster.gain, resumeAt);
    }
    currentMaster.gain.linearRampToValueAtTime(volume, resumeAt + STOP_RAMP_S);
    await audioContext.resume();
    paused = false;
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
    pausing = false;
    cancelPauseGate?.();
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
        disconnectSignalNode(nextMaster);
        disconnectSignalNode(nextAnalyser);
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
      // Seek row of the transport table: the old bed is aborted and flushed and
      // a new one is anchored on the master just built, at the content frame the
      // session is now at. Not awaited — the carrier may resume before the bed
      // is ready, and a failure only silences the bed.
      if (bed) {
        const adapter = bed;
        void adapter
          .reanchor(
            nextMaster,
            {
              contextFrame: Math.round(anchorS * context.sampleRate),
              contentFrame: Math.round((absoluteMs * context.sampleRate) / 1_000),
            },
            transportEpoch,
            0,
          )
          .catch(() => adapter.stop());
      }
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
      replenishing = false;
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
      if (pendingMaster) disconnectSignalNode(pendingMaster);
      if (pendingAnalyser) disconnectSignalNode(pendingAnalyser);
      disposePrepared(pendingScenes);
      if (detachedOldGraph) cleanupGraph(detachedOldGraph);
      if (token === generation) stop();
      throw error;
    }
  }

  function dispose(): void {
    stop();
    stopWatchingInterruptions?.();
    stopWatchingInterruptions = null;
    bed?.dispose();
    bed = null;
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
    // A route that stops preserving channel identity remaps the bed as well,
    // and the bed may not be silently remapped.
    bed?.routeChanged(receipt.preservesChannelIdentity);
    deps.onRouteReceipt?.(receipt);
    return receipt;
  }

  /** Read the existing context after setAmbient has checked its live master. */
  function currentBedAnchor(): AmbientAnchor {
    const elapsed = elapsedMs();
    return {
      contextFrame: Math.round(context!.currentTime * context!.sampleRate),
      contentFrame: Math.round((elapsed * context!.sampleRate) / 1_000),
    };
  }

  /**
   * Run the bed through the peak policy and announce what it decided.
   *
   * AUD-009 caps the carrier's peak plus the bed's. The card forbids lowering
   * the carrier to make a bed fit, so the bed takes only the headroom the
   * plan's own worst case leaves, and gives up the rest.
   */
  function admitAmbient(config: AmbientPlanConfigV1): BedAdmission {
    const admission = admitBed(plan, config.gainDb, MIN_BED_GAIN_DB);
    deps.onAmbientAdmission?.(admission);
    return admission;
  }

  /**
   * Build a bed for an already-admitted configuration, or none.
   *
   * A malformed configuration ends here having built no ambient node: failing
   * ambient validation must never change the tones, and throwing out of this
   * path would have taken the carrier's start with it.
   */
  function buildBed(
    config: AmbientPlanConfigV1,
    audioContext: AudioContext,
  ): BedAdapter | null {
    try {
      // The carrier goes with the bed. The policy above runs here too, and
      // reaches the same verdict, but a client is free not to run it — so the
      // level the bed actually plays at is the one the server derives from this
      // declaration and returns with the audio.
      return createBedAdapter(
        audioContext,
        config,
        (status) => deps.onAmbientStatus?.(status),
        (gain) => deps.onBedAttached?.(gain),
        carrierOf(plan),
        deps.listeningAdmissionId,
      );
    } catch (error) {
      if (!(error instanceof AmbientConfigError)) throw error;
      deps.onAmbientStatus?.({
        state: "error",
        message: error.message,
        reservedBytes: 0,
        pendingRequests: 0,
      });
      return null;
    }
  }

  function setAmbient(requested: AmbientPlanConfigV1 | null): void {
    // A later choice replaces the plan's own background, refused or not.
    refusedPlanAmbient = false;
    const config = listenable(requested);
    ambientConfig = config;
    if (!playing || !context || !master) return;
    if (!config) {
      bed?.stop();
      bed = null;
      return;
    }
    const anchor = currentBedAnchor();
    // A level or source change is admitted on the same terms as the first bed;
    // otherwise setAmbient would be a way around the ceiling. Refusal turns on
    // the plan's own peak, which cannot change while the plan plays, so a
    // refused plan has no bed standing here to take down.
    const admission = admitAmbient(config);
    if (admission.outcome === "refused") return;
    const admitted = { ...config, gainDb: admission.gainDb };
    if (!bed) {
      // Enable during play: prepare at the current content frame and fade in.
      // Not awaited, for the same reason attachment at start is not.
      const adapter = buildBed(admitted, context);
      if (!adapter) return;
      bed = adapter;
      void adapter
        .attach(master, anchor, transportEpoch, 0)
        .catch(() => adapter.stop());
      return;
    }
    const adapter = bed;
    if (config.source.source_id === adapter.sourceId) {
      adapter.setLevel(admission.gainDb);
      return;
    }
    void adapter
      .replaceSource(admitted, master, anchor, transportEpoch, 0)
      .catch(() => adapter.stop());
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
    setAmbient,
    ambientConsumption: () => bed?.consumption() ?? null,
    getChannelRoute: () => ({ ...route }),
    getPosition,
    getWaveform,
    getObservationSource: () => {
      if (!analyser || !playing || analyser.context.state === "closed") return null;
      const elapsed = elapsedMs();
      if (!plan.loop && elapsed >= totalMs) return null;
      // start() rejects empty plans before exposing a playing graph.
      const position = positionAt(plan, elapsed)!;
      return { node: analyser, epoch: transportEpoch,
        frame: Math.round(position.totalElapsedMs * analyser.context.sampleRate / 1000),
        playing: !paused };
    },
    getSignalGraph: (page = 0) => {
      if (!context || !master || !routeGraph || !playing || context.state === "closed") return null;
      if (!plan.loop && elapsedMs() >= totalMs) return null;
      const [ll, rl, lr, rr] = routeGraph.crosspoints;
      return readSignalGraph(context, { transportEpoch, requestedRoute: route,
        configuredMatrix: [[ll.gain.value, rl.gain.value], [lr.gain.value, rr.gain.value]],
        requestedVolume: volume, playing: !paused }, master, page);
    },
    getDiscreteMultichannelHost: () => {
      if (!playing || outputNode || !context || context.state === "closed") return null;
      return ensureDiscreteHost(context);
    },
    getOutputLatency,
    get isMonoDestination() {
      return context?.destination.maxChannelCount === 1;
    },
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
