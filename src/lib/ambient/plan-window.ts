// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Derive the plan window a capture can be attested by
//
// The backend contract `fluctara.ambient-plan-window.v1` decides whether an
// observation may be run against a capture: it reads the scenes a window claims
// to contain and refuses one whose occurrences do not tile it, whose frames do
// not follow from its own milliseconds, or whose seek disagrees with its first
// occurrence. This module produces that window from the plan the player was
// actually given.
//
// It derives only. There is deliberately no mirrored validator here: the window
// travels one way, from this producer to the backend that consumes it, so a
// second implementation of the semantic checks would add a place to drift
// without adding a place that catches anything. `contracts.ts` validates because
// the application *receives* chunk headers; this does not, because it does not.

import {
  buildCyclePhaseMap,
  isTonalBody,
  ratesForBody,
  ZERO_PHASE_CURSOR,
  type OscillatorRates,
  type PhaseCursor,
} from "../tonal-phase";
import { sceneOffsets, totalPlanDurationMs } from "../session-timeline";
import type { NoiseScene, SessionPlan } from "../session-plans";
import type { CrossfadeCurve } from "../crossfade";
import type { ChannelRouteReceipt } from "../channel-route";

/** Schema identifier of the window this module emits. */
export const PLAN_WINDOW_VERSION = "fluctara.ambient-plan-window.v1" as const;
/** Capture schema the backend contract is pinned to. */
export const PLAN_CAPTURE_SCHEMA = "fluctara.browser-plan-capture.v1" as const;
/**
 * Shortest fade the player will schedule, from `session-player.ts` MIN_FADE_S.
 * A scene's ring-out is never shorter than this even when the next scene asks
 * for no entry transition, so a tail derived from `transitionInMs` alone would
 * under-declare every abrupt boundary.
 */
export const MIN_FADE_MS = 20;

/** Sample rates the tonal engine and the ambient route both support. */
export type PlanWindowRate = 44100 | 48000;

/** Seek evidence, narrowed to the fields the window contract binds. */
export interface PlanWindowSeek {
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

/** Everything the window binds that this module cannot derive from the plan. */
export interface PlanWindowInput {
  plan: SessionPlan;
  sampleRateHz: PlanWindowRate;
  /** Captured window length in frames. */
  frameCount: number;
  /** Context frame the capture began at. */
  contextStartFrame: number;
  /** Plan content frame the capture began at; 0 for an ordinary start. */
  contentStartFrame: number;
  workletIdentity: string;
  route: ChannelRouteReceipt;
  seek?: PlanWindowSeek;
  pcmSha256: string;
  captureMetadataSha256: string;
}

interface PhaseAnchor extends OscillatorRates {
  leftRad: number;
  rightRad: number;
  pulseRad: number;
}

interface SceneOccurrence {
  scene_index: number;
  cycle: number;
  window_start_frame: number;
  active_frames: number;
  tail_frames: number;
  content_start_frame: number;
  phase: {
    left_rad: number;
    right_rad: number;
    pulse_rad: number;
    left_hz: number;
    right_hz: number;
    pulse_hz: number;
  };
}

/** One scene body, keyed as the backend contract's discriminated union reads it. */
type PlanWindowBody =
  | { type: "binaural"; carrier_hz: number; beat_hz: number; amplitude: number }
  | {
      type: "isochronic";
      carrier_hz: number;
      pulse_hz: number;
      amplitude: number;
      duty_cycle: number;
    }
  | { type: "solfeggio"; frequency_hz: number; amplitude: number }
  | { type: "noise"; color: NoiseScene["color"]; amplitude: number };

/**
 * One scene of the plan this window was produced from.
 *
 * `transition_curve` is deliberately `CrossfadeCurve` and not a second literal
 * union written out here: this field is a straight copy of `scene.transitionCurve`,
 * so restating its members would only create a copy able to drift from the
 * original. The backend contract carried such a copy and it did drift — it named
 * a curve nothing can schedule and dropped two a scene may be authored with.
 */
interface PlanWindowScene {
  scene_id: string;
  duration_ms: number;
  transition_in_ms: number;
  transition_curve: CrossfadeCurve;
  body: PlanWindowBody;
}

/** The window document, keyed as the backend contract reads it. */
export interface AmbientPlanWindow {
  schema_version: typeof PLAN_WINDOW_VERSION;
  capture_schema_version: typeof PLAN_CAPTURE_SCHEMA;
  plan_id: string;
  sample_rate_hz: PlanWindowRate;
  context_start_frame: number;
  frame_count: number;
  master_volume: number;
  worklet_identity: string;
  scenes: PlanWindowScene[];
  occurrences: SceneOccurrence[];
  route: {
    mode: ChannelRouteReceipt["route"]["mode"];
    pan: number;
    matrix: readonly [readonly [number, number], readonly [number, number]];
    transport_epoch: number;
    applied_at_frame: number | null;
  };
  origin:
    | { kind: "start" }
    | {
        kind: "seek";
        transport_epoch: number;
        requested_ms: number;
        resolved_plan_ms: number;
        plan_frame: number;
        absolute_frame: number;
        audio_start_frame: number;
        cycle: number;
        scene_index: number;
        seek_ramp_frames: number;
      };
  pcm_sha256: string;
  capture_metadata_sha256: string;
}

/**
 * Convert milliseconds to frames the way the player does.
 *
 * `Math.round` is the player's own conversion in `seek` and `armScene`; the
 * backend contract reimplements it deliberately rather than using Python's
 * round-half-to-even, so this must stay the reference both sides agree on.
 */
export function quantiseFrames(milliseconds: number, sampleRateHz: number): number {
  return Math.round((milliseconds * sampleRateHz) / 1_000);
}

/** Rates in force at a scene: its own if tonal, else the last tonal scene's. */
function ratesAtScene(plan: SessionPlan, sceneIndex: number): OscillatorRates {
  for (let index = sceneIndex; index >= 0; index--) {
    const body = plan.scenes[index].body;
    if (isTonalBody(body)) return ratesForBody(body);
  }
  return { leftHz: 0, rightHz: 0, pulseHz: 0 };
}

/**
 * Ring-out a scene leaves behind, before the window clamps it.
 *
 * `armScene` holds the gain at 1 until the scene boundary and only then runs a
 * fade-out whose length is the NEXT scene's entry transition, floored at
 * MIN_FADE_S. A final scene of a non-looping plan is silenced at its boundary
 * and rings on for nothing.
 */
function tailFramesFor(plan: SessionPlan, sceneIndex: number, sampleRateHz: number): number {
  const hasNext = sceneIndex + 1 < plan.scenes.length || plan.loop;
  if (!hasNext) return 0;
  const next = plan.scenes[(sceneIndex + 1) % plan.scenes.length];
  return quantiseFrames(Math.max(MIN_FADE_MS, next.transitionInMs), sampleRateHz);
}

/**
 * Derive the plan window a capture may be attested by.
 *
 * Occurrences abut exactly, because the player starts each scene at the previous
 * scene's boundary; the ring-out is carried on the earlier occurrence's tail
 * rather than by starting the next one early. Every declared frame is inside the
 * capture: the final occurrence is truncated to the window and every tail is
 * clamped to what remains after its own active span, which is what the backend
 * contract requires and what makes the window an attestation rather than a
 * description of what the plan would have played given longer.
 *
 * @throws when the plan is empty, the window is not positive, or a looping
 * position cannot be resolved — a window that cannot be derived must not be
 * approximated.
 */
export function derivePlanWindow(input: PlanWindowInput): AmbientPlanWindow {
  const { plan, sampleRateHz, frameCount, contentStartFrame } = input;
  if (plan.scenes.length === 0) throw new Error("plan window needs at least one scene");
  if (!Number.isSafeInteger(frameCount) || frameCount <= 0) {
    throw new Error("plan window needs a positive frame count");
  }
  if (!Number.isSafeInteger(contentStartFrame) || contentStartFrame < 0) {
    throw new Error("plan window needs a non-negative content start frame");
  }

  const cycleFrames = quantiseFrames(totalPlanDurationMs(plan), sampleRateHz);
  if (cycleFrames <= 0) throw new Error("plan window needs a plan with duration");
  const offsetsMs = sceneOffsets(plan);
  const sceneStartFrames = offsetsMs.map((ms) => quantiseFrames(ms, sampleRateHz));

  let cycle = Math.floor(contentStartFrame / cycleFrames);
  if (!plan.loop && cycle > 0) throw new Error("content start is past a non-looping plan");
  let withinCycle = contentStartFrame - cycle * cycleFrames;
  // Walked rather than searched with a sentinel: `withinCycle` is always below
  // the cycle length once the empty-plan guard above has run, so a "not found"
  // branch would be unreachable code pretending to be a safety net.
  let sceneIndex = 0;
  while (
    sceneIndex + 1 < plan.scenes.length &&
    withinCycle >= sceneStartFrames[sceneIndex + 1]
  ) {
    sceneIndex += 1;
  }

  // Phase maps are carried forward cycle by cycle: each cycle inherits the
  // previous cycle's terminal cursor, which is what makes a looped window's
  // anchors continuous instead of restarting at zero.
  let cursor: PhaseCursor = { ...ZERO_PHASE_CURSOR };
  for (let earlier = 0; earlier < cycle; earlier++) {
    cursor = buildCyclePhaseMap(plan, cursor, sampleRateHz, earlier).end;
  }
  let phaseMap = buildCyclePhaseMap(plan, cursor, sampleRateHz, cycle);

  const occurrences: SceneOccurrence[] = [];
  let windowStart = 0;
  while (windowStart < frameCount) {
    const remainingInScene = sceneStartFrames[sceneIndex + 1] - withinCycle;
    const active = Math.min(frameCount - windowStart, remainingInScene);
    const rates = ratesAtScene(plan, sceneIndex);
    const anchor: PhaseAnchor = { ...phaseMap.starts[sceneIndex], ...rates };
    const windowEnd = windowStart + active;
    occurrences.push({
      scene_index: sceneIndex,
      cycle,
      window_start_frame: windowStart,
      active_frames: active,
      tail_frames: Math.min(
        tailFramesFor(plan, sceneIndex, sampleRateHz),
        frameCount - windowEnd,
      ),
      content_start_frame: cycle * cycleFrames + withinCycle,
      phase: {
        left_rad: anchor.leftRad,
        right_rad: anchor.rightRad,
        pulse_rad: anchor.pulseRad,
        left_hz: anchor.leftHz,
        right_hz: anchor.rightHz,
        pulse_hz: anchor.pulseHz,
      },
    });
    windowStart = windowEnd;
    if (windowStart >= frameCount) break;
    sceneIndex += 1;
    withinCycle = sceneStartFrames[sceneIndex];
    if (sceneIndex >= plan.scenes.length) {
      if (!plan.loop) throw new Error("window outlasts a non-looping plan");
      sceneIndex = 0;
      withinCycle = 0;
      cycle += 1;
      cursor = phaseMap.end;
      phaseMap = buildCyclePhaseMap(plan, cursor, sampleRateHz, cycle);
    }
  }

  return {
    schema_version: PLAN_WINDOW_VERSION,
    capture_schema_version: PLAN_CAPTURE_SCHEMA,
    plan_id: plan.id,
    sample_rate_hz: sampleRateHz,
    context_start_frame: input.contextStartFrame,
    frame_count: frameCount,
    master_volume: plan.masterVolume,
    worklet_identity: input.workletIdentity,
    scenes: plan.scenes.map((scene) => ({
      scene_id: scene.id,
      duration_ms: scene.durationMs,
      transition_in_ms: scene.transitionInMs,
      transition_curve: scene.transitionCurve,
      body: planWindowBody(scene.body),
    })),
    occurrences,
    route: {
      mode: input.route.route.mode,
      pan: input.route.route.pan,
      matrix: input.route.matrix,
      transport_epoch: input.route.transportEpoch,
      applied_at_frame: input.route.appliedAtFrame,
    },
    origin: input.seek
      ? {
          kind: "seek",
          transport_epoch: input.seek.transportEpoch,
          requested_ms: input.seek.requestedMs,
          resolved_plan_ms: input.seek.resolvedPlanMs,
          plan_frame: input.seek.planFrame,
          absolute_frame: input.seek.absoluteFrame,
          audio_start_frame: input.seek.audioStartFrame,
          cycle: input.seek.cycle,
          scene_index: input.seek.sceneIndex,
          seek_ramp_frames: input.seek.seekRampFrames,
        }
      : { kind: "start" },
    pcm_sha256: input.pcmSha256,
    capture_metadata_sha256: input.captureMetadataSha256,
  };
}

/** Re-key one scene body into the contract's snake-case discriminated union. */
function planWindowBody(body: SessionPlan["scenes"][number]["body"]): PlanWindowBody {
  switch (body.type) {
    case "binaural":
      return {
        type: "binaural",
        carrier_hz: body.carrierHz,
        beat_hz: body.beatHz,
        amplitude: body.amplitude,
      };
    case "isochronic":
      return {
        type: "isochronic",
        carrier_hz: body.carrierHz,
        pulse_hz: body.pulseHz,
        amplitude: body.amplitude,
        duty_cycle: body.dutyCycle,
      };
    case "solfeggio":
      return { type: "solfeggio", frequency_hz: body.frequencyHz, amplitude: body.amplitude };
    default:
      return { type: "noise", color: body.color, amplitude: body.amplitude };
  }
}
