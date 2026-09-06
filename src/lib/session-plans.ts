// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Session plan model + built-in catalogue.
//
// A SessionPlan is an ordered list of Scenes; each scene renders as a binaural /
// isochronic / solfeggio / noise tone for a fixed duration. Scene boundaries
// crossfade so the listener never hears an abrupt frequency jump. The four
// built-in plans are ported verbatim from the legacy runtime's template library
// (carriers on the Monroe convention, beats matching the target band) — the
// frequencies are not invented here.

import type { CrossfadeCurve } from "./crossfade";
import type { ChannelRouteV1 } from "./channel-route";
import type { AmbientPlanConfigV1 } from "./ambient/bed-adapter";

export type SceneType = "binaural" | "isochronic" | "solfeggio" | "noise";

export interface BinauralScene {
  type: "binaural";
  carrierHz: number;
  beatHz: number;
  amplitude: number;
}

export interface IsochronicScene {
  type: "isochronic";
  carrierHz: number;
  pulseHz: number;
  amplitude: number;
  dutyCycle: number;
}

export interface SolfeggioScene {
  type: "solfeggio";
  frequencyHz: number;
  amplitude: number;
}

export interface NoiseScene {
  type: "noise";
  color: "white" | "pink" | "brown";
  amplitude: number;
}

export type SceneBody =
  | BinauralScene
  | IsochronicScene
  | SolfeggioScene
  | NoiseScene;

export interface Scene {
  id: string;
  label: string;
  durationMs: number;
  transitionInMs: number;
  transitionCurve: CrossfadeCurve;
  body: SceneBody;
}

export interface SessionPlan {
  id: string;
  name: string;
  description: string;
  targetLayer: number;
  scenes: Scene[];
  loop: boolean;
  masterVolume: number;
  /** Versioned output routing; omitted means identity-preserving stereo. */
  outputRoute?: ChannelRouteV1;
  /**
   * Versioned ambient bed. Omitted means off, which is the default for every
   * plan authored before this field existed and for every plan that does not
   * ask for a bed: no node is created and the graph is exactly what it was.
   */
  ambient?: AmbientPlanConfigV1;
}

export const DEFAULT_MASTER_VOLUME = 0.8;
export const DEFAULT_CROSSFADE_MS = 2_000;

/** Raised when plan/scene parameters fall outside the engine's accepted ranges. */
export class SceneValidationError extends Error {
  constructor(
    public readonly sceneId: string,
    message: string,
  ) {
    super(`scene "${sceneId}": ${message}`);
    this.name = "SceneValidationError";
  }
}

function assertHz(
  sceneId: string,
  field: string,
  hz: number,
  min: number,
  max: number,
): void {
  if (!Number.isFinite(hz) || hz < min || hz > max) {
    throw new SceneValidationError(
      sceneId,
      `${field} ${hz} out of range [${min}, ${max}] Hz`,
    );
  }
}

function assertAmplitude(sceneId: string, amplitude: number): void {
  if (!Number.isFinite(amplitude) || amplitude < 0 || amplitude > 1) {
    throw new SceneValidationError(
      sceneId,
      `amplitude ${amplitude} outside [0, 1]`,
    );
  }
}

function assertDuty(sceneId: string, duty: number): void {
  if (!Number.isFinite(duty) || duty <= 0 || duty >= 1) {
    throw new SceneValidationError(sceneId, `dutyCycle ${duty} outside (0, 1)`);
  }
}

/** Validate one scene; throws {@link SceneValidationError} on the first fault. */
export function validateScene(scene: Scene): void {
  if (!scene.id) throw new SceneValidationError("<empty>", "id must be non-empty");
  if (!Number.isFinite(scene.durationMs) || scene.durationMs <= 0) {
    throw new SceneValidationError(
      scene.id,
      `durationMs ${scene.durationMs} must be > 0`,
    );
  }
  if (!Number.isFinite(scene.transitionInMs) || scene.transitionInMs < 0) {
    throw new SceneValidationError(
      scene.id,
      `transitionInMs ${scene.transitionInMs} must be >= 0`,
    );
  }
  if (scene.transitionInMs > scene.durationMs) {
    throw new SceneValidationError(
      scene.id,
      `transitionInMs (${scene.transitionInMs}) exceeds durationMs (${scene.durationMs})`,
    );
  }
  const body = scene.body;
  switch (body.type) {
    case "binaural":
      assertHz(scene.id, "carrierHz", body.carrierHz, 20, 20_000);
      assertHz(scene.id, "beatHz", body.beatHz, 0.1, 100);
      assertAmplitude(scene.id, body.amplitude);
      break;
    case "isochronic":
      assertHz(scene.id, "carrierHz", body.carrierHz, 20, 20_000);
      assertHz(scene.id, "pulseHz", body.pulseHz, 0.1, 100);
      assertAmplitude(scene.id, body.amplitude);
      assertDuty(scene.id, body.dutyCycle);
      break;
    case "solfeggio":
      assertHz(scene.id, "frequencyHz", body.frequencyHz, 20, 2_000);
      assertAmplitude(scene.id, body.amplitude);
      break;
    case "noise":
      assertAmplitude(scene.id, body.amplitude);
      break;
  }
}

/**
 * Build a validated scene from shorthand. Defaults: 60 s duration, 2 s
 * raised-cosine transition in. Validation runs before return, so every scene a
 * plan exposes is well-formed.
 */
export function scene(
  id: string,
  label: string,
  body: SceneBody,
  options: { durationMs?: number; transitionInMs?: number } = {},
): Scene {
  const built: Scene = {
    id,
    label,
    durationMs: options.durationMs ?? 60_000,
    transitionInMs: options.transitionInMs ?? DEFAULT_CROSSFADE_MS,
    transitionCurve: "raised-cosine",
    body,
  };
  validateScene(built);
  return built;
}

function minutes(n: number): number {
  return n * 60_000;
}

/** 20-minute alpha focus session (8–12 Hz): warmup → 10 Hz peak → taper. */
export function alphaFocusPlan(): SessionPlan {
  return {
    id: "alpha-focus-20",
    name: "Alpha Focus (20 min)",
    description: "Warmup → 10 Hz alpha peak → taper",
    targetLayer: 7,
    scenes: [
      scene("warmup", "Warmup", { type: "binaural", carrierHz: 200, beatHz: 12, amplitude: 0.6 }, { durationMs: minutes(3) }),
      scene("peak", "Alpha peak", { type: "binaural", carrierHz: 200, beatHz: 10, amplitude: 0.7 }, { durationMs: minutes(14) }),
      scene("taper", "Taper", { type: "binaural", carrierHz: 200, beatHz: 13, amplitude: 0.5 }, { durationMs: minutes(3) }),
    ],
    loop: false,
    masterVolume: DEFAULT_MASTER_VOLUME,
  };
}

/** 40-minute theta meditation (4–7 Hz) with a 528 Hz solfeggio sub-layer. */
export function thetaMeditationPlan(): SessionPlan {
  return {
    id: "theta-meditation-40",
    name: "Theta Meditation (40 min)",
    description: "Deep 6 Hz theta with solfeggio sub-layer",
    targetLayer: 9,
    scenes: [
      scene("warmup", "Warmup", { type: "binaural", carrierHz: 180, beatHz: 10, amplitude: 0.55 }, { durationMs: minutes(5) }),
      scene("descent", "Descent", { type: "binaural", carrierHz: 180, beatHz: 8, amplitude: 0.65 }, { durationMs: minutes(5) }),
      scene("theta", "Theta", { type: "binaural", carrierHz: 180, beatHz: 6, amplitude: 0.75 }, { durationMs: minutes(20) }),
      scene("solfeggio", "528 Hz layer", { type: "solfeggio", frequencyHz: 528, amplitude: 0.4 }, { durationMs: minutes(5) }),
      scene("return", "Return", { type: "binaural", carrierHz: 180, beatHz: 12, amplitude: 0.5 }, { durationMs: minutes(5) }),
    ],
    loop: false,
    masterVolume: DEFAULT_MASTER_VOLUME,
  };
}

/** 5-minute breathing pacer: isochronic pulse at 0.1 Hz (a 10 s breath cycle). */
export function breathPacerPlan(): SessionPlan {
  return {
    id: "breath-pacer-5",
    name: "Breath Pacer (5 min)",
    description: "Box-breathing isochronic pulse — 10 s cycle",
    targetLayer: 4,
    scenes: [
      scene("pacer", "Pacer", { type: "isochronic", carrierHz: 300, pulseHz: 0.1, amplitude: 0.5, dutyCycle: 0.5 }, { durationMs: minutes(5) }),
    ],
    loop: false,
    masterVolume: DEFAULT_MASTER_VOLUME,
  };
}

/** 30-minute gamma focus (40 Hz binaural) closing on a pink-noise taper. */
export function gammaFocusPlan(): SessionPlan {
  return {
    id: "gamma-focus-30",
    name: "Gamma Focus (30 min)",
    description: "40 Hz binaural layered with pink noise",
    targetLayer: 11,
    scenes: [
      scene("warmup", "Warmup", { type: "binaural", carrierHz: 220, beatHz: 20, amplitude: 0.5 }, { durationMs: minutes(5) }),
      scene("gamma", "Gamma", { type: "binaural", carrierHz: 220, beatHz: 40, amplitude: 0.7 }, { durationMs: minutes(20) }),
      scene("taper", "Taper", { type: "noise", color: "pink", amplitude: 0.4 }, { durationMs: minutes(5) }),
    ],
    loop: false,
    masterVolume: DEFAULT_MASTER_VOLUME,
  };
}

/** The built-in plan factories, keyed by stable id. */
export const BUILT_IN_PLANS: Record<string, () => SessionPlan> = {
  "alpha-focus-20": alphaFocusPlan,
  "theta-meditation-40": thetaMeditationPlan,
  "breath-pacer-5": breathPacerPlan,
  "gamma-focus-30": gammaFocusPlan,
};

/** Ordered list of `{ id, name, description }` for a plan picker. */
export const PLAN_CATALOGUE = Object.values(BUILT_IN_PLANS).map((factory) => {
  const plan = factory();
  return { id: plan.id, name: plan.name, description: plan.description };
});

/** Instantiate a built-in plan by id, or null when the id is unknown. */
export function getBuiltInPlan(id: string): SessionPlan | null {
  const factory = BUILT_IN_PLANS[id];
  return factory ? factory() : null;
}
