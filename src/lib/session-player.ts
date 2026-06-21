// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Session plan player (Web Audio crossfading engine).
//
// Plays a SessionPlan by looping each scene's pre-rendered chunk and crossfading
// at scene boundaries with the timeline's raised-cosine, constant-power curve.
// A coarse driver tick reads the pure timeline position; when it crosses into a
// new scene the engine schedules an exact `setValueCurveAtTime` crossfade (no
// per-frame ramp approximation), so the summed power stays flat through the
// boundary. AudioContext, the scene renderer and the clock are injectable so the
// engine is unit-testable without Web Audio.

import { fadeCurveTable } from "./crossfade";
import {
  DEFAULT_RENDER_QUALITY,
  renderScene,
  type RenderQuality,
} from "./scene-render";
import type { SceneBody, SessionPlan } from "./session-plans";
import {
  positionAt,
  totalPlanDurationMs,
  type PlanPosition,
} from "./session-timeline";

const DEFAULT_TICK_MS = 200;
const MIN_FADE_S = 0.02;
const CLEANUP_TAIL_MS = 60;

/** Injectable seams; every field defaults to the real browser implementation. */
export interface SessionPlayerDeps {
  /** Build the AudioContext (default `window.AudioContext`). */
  contextFactory?: () => AudioContext;
  /** Render a scene body to a loop chunk (default {@link renderScene}). */
  render?: (body: SceneBody, quality: RenderQuality) => Promise<Blob>;
  /** Decode a chunk to an AudioBuffer (default `ctx.decodeAudioData`). */
  decode?: (ctx: AudioContext, blob: Blob) => Promise<AudioBuffer>;
  /** Millisecond clock for elapsed time (default `performance.now`). */
  now?: () => number;
  /** Driver tick period in ms (default 200). */
  intervalMs?: number;
  /** Render quality for scene chunks. */
  quality?: RenderQuality;
  /** Called every tick with the current timeline position. */
  onPosition?: (position: PlanPosition) => void;
  /** Called once when a non-looping plan reaches its end. */
  onEnded?: () => void;
}

export interface SessionPlayer {
  start(): Promise<void>;
  stop(): void;
  dispose(): void;
  setVolume(volume: number): void;
  getPosition(): PlanPosition | null;
  getWaveform(): Float32Array | null;
  readonly isPlaying: boolean;
  readonly volume: number;
}

interface ActiveScene {
  index: number;
  source: AudioBufferSourceNode;
  gain: GainNode;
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

function clampVolume(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.min(1, Math.max(0, v));
}

/**
 * Create a player for one plan. The plan is fixed for the player's lifetime;
 * build a new player to switch plans. Nothing is rendered or sounded until
 * {@link SessionPlayer.start}.
 */
export function createSessionPlayer(
  plan: SessionPlan,
  deps: SessionPlayerDeps = {},
): SessionPlayer {
  const now = deps.now ?? (() => performance.now());
  const intervalMs = deps.intervalMs ?? DEFAULT_TICK_MS;
  const render = deps.render ?? renderScene;
  const decode =
    deps.decode ??
    ((ctx: AudioContext, blob: Blob) =>
      blob.arrayBuffer().then((bytes) => ctx.decodeAudioData(bytes)));
  const makeContext = deps.contextFactory ?? defaultContextFactory;
  const quality = deps.quality ?? DEFAULT_RENDER_QUALITY;
  const total = totalPlanDurationMs(plan);

  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let analyser: AnalyserNode | null = null;
  let buffers: (AudioBuffer | null)[] = plan.scenes.map(() => null);
  let active: ActiveScene | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let startTime = 0;
  let playing = false;
  let transitioning = false;
  let volume = clampVolume(plan.masterVolume);

  function elapsedMs(): number {
    return now() - startTime;
  }

  async function ensureBuffer(i: number): Promise<AudioBuffer> {
    const cached = buffers[i];
    if (cached) return cached;
    const blob = await render(plan.scenes[i].body, quality);
    const buf = await decode(ctx!, blob);
    buffers[i] = buf;
    return buf;
  }

  function attachSource(buf: AudioBuffer, time: number): ActiveScene["source"] {
    const source = ctx!.createBufferSource();
    source.buffer = buf;
    source.loop = true;
    source.start(time);
    return source;
  }

  function playInitialScene(buf: AudioBuffer): void {
    const t = ctx!.currentTime;
    const gain = ctx!.createGain();
    const fadeS = Math.max(MIN_FADE_S, plan.scenes[0].transitionInMs / 1000);
    gain.gain.setValueAtTime(0, t);
    gain.gain.setValueCurveAtTime(
      fadeCurveTable(plan.scenes[0].transitionCurve, false),
      t,
      fadeS,
    );
    const source = attachSource(buf, t);
    source.connect(gain);
    gain.connect(master!);
    active = { index: 0, source, gain };
  }

  async function crossfadeTo(index: number): Promise<void> {
    const buf = await ensureBuffer(index);
    if (!ctx || !master || !active || !playing) return;
    const previous = active;
    const sceneNode = plan.scenes[index];
    const fadeS = Math.max(MIN_FADE_S, sceneNode.transitionInMs / 1000);
    const t = ctx.currentTime;

    previous.gain.gain.cancelScheduledValues(t);
    previous.gain.gain.setValueAtTime(1, t);
    previous.gain.gain.setValueCurveAtTime(
      fadeCurveTable(sceneNode.transitionCurve, true),
      t,
      fadeS,
    );

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.setValueCurveAtTime(
      fadeCurveTable(sceneNode.transitionCurve, false),
      t,
      fadeS,
    );
    const source = attachSource(buf, t);
    source.connect(gain);
    gain.connect(master);
    active = { index, source, gain };

    const old = previous;
    setTimeout(() => {
      try {
        old.source.stop();
      } catch {
        /* already stopped */
      }
      old.source.disconnect();
      old.gain.disconnect();
    }, Math.ceil(fadeS * 1000) + CLEANUP_TAIL_MS);
  }

  function pump(): void {
    if (!playing) return;
    const e = elapsedMs();
    if (!plan.loop && e >= total) {
      deps.onEnded?.();
      stop();
      return;
    }
    const pos = positionAt(plan, e);
    if (!pos) return;
    deps.onPosition?.(pos);
    if (pos.sceneIndex !== active?.index && !transitioning) {
      transitioning = true;
      void crossfadeTo(pos.sceneIndex).finally(() => {
        transitioning = false;
      });
    }
  }

  function teardownGraph(): void {
    if (active) {
      try {
        active.source.stop();
      } catch {
        /* already stopped */
      }
      active.source.disconnect();
      active.gain.disconnect();
      active = null;
    }
    if (analyser) {
      analyser.disconnect();
      analyser = null;
    }
    if (master) {
      master.disconnect();
      master = null;
    }
  }

  function stop(): void {
    playing = false;
    transitioning = false;
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    teardownGraph();
  }

  async function start(): Promise<void> {
    if (playing) return;
    ctx = makeContext();
    if (ctx.state === "suspended") await ctx.resume();
    master = ctx.createGain();
    master.gain.value = volume;
    analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    master.connect(analyser);
    analyser.connect(ctx.destination);

    const first = await ensureBuffer(0);
    // Warm the remaining scenes so the boundary crossfade never stalls.
    for (let i = 1; i < plan.scenes.length; i++) {
      void ensureBuffer(i).catch(() => {
        /* retried at the boundary */
      });
    }
    playing = true;
    startTime = now();
    playInitialScene(first);
    timer = setInterval(pump, intervalMs);
  }

  function dispose(): void {
    stop();
    if (ctx && ctx.state !== "closed") void ctx.close();
    ctx = null;
    buffers = plan.scenes.map(() => null);
  }

  function setVolume(v: number): void {
    volume = clampVolume(v);
    if (master) master.gain.value = volume;
  }

  function getPosition(): PlanPosition | null {
    if (!playing) return null;
    return positionAt(plan, elapsedMs());
  }

  function getWaveform(): Float32Array | null {
    if (!analyser) return null;
    const data = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(data);
    return data;
  }

  return {
    start,
    stop,
    dispose,
    setVolume,
    getPosition,
    getWaveform,
    get isPlaying() {
      return playing;
    },
    get volume() {
      return volume;
    },
  };
}
