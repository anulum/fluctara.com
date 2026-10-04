// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Frame-domain Studio timeline compiler
import type { CrossfadeCurve } from "./crossfade";
import { DEFAULT_CHANNEL_ROUTE } from "./channel-route";
import { validateScene, type SceneBody, type SessionPlan } from "./session-plans";
import { buildCyclePhaseMap, phaseAtSceneOffset, isTonalBody, ZERO_PHASE_CURSOR } from "./tonal-phase";
import { volumeAt, type VolumePoint } from "./studio-automation";

/** A deliberately authored timeline refusal, safe to display without interpreter details. */
export class StudioTimelineRefusal extends Error {}

/** Persisted carrier vocabulary shared with the backend scene contracts. */
export type TimelineBody =
  | {
    /** Two stereo carriers separated by the authored beat. */
    readonly type: "binaural";
    /** Left carrier frequency in Hz. */
    readonly carrier_hz: number;
    /** Right-minus-left carrier difference in Hz. */
    readonly beat_hz: number;
    /** Carrier peak amplitude before automation and master gain. */
    readonly amplitude: number;
  }
  | {
    /** One carrier with a pulse envelope. */
    readonly type: "isochronic";
    /** Oscillator frequency in Hz. */
    readonly carrier_hz: number;
    /** Envelope repetition frequency in Hz. */
    readonly pulse_hz: number;
    /** Fraction of each pulse cycle admitted by the envelope. */
    readonly duty_cycle: number;
    /** Carrier peak amplitude before automation and master gain. */
    readonly amplitude: number;
  }
  | {
    /** Single-frequency tonal carrier. */
    readonly type: "solfeggio";
    /** Oscillator frequency in Hz. */
    readonly frequency_hz: number;
    /** Carrier peak amplitude before automation and master gain. */
    readonly amplitude: number;
  }
  | {
    /** Procedural noise from the existing noise renderer. */
    readonly type: "noise";
    /** Supported spectral colour. */
    readonly color: "white" | "pink" | "brown";
    /** Noise amplitude before automation and master gain. */
    readonly amplitude: number;
  };

/** An ordered, contiguous scene with exact duration and boundary-ramp frames. */
export interface TimelineScene {
  /** Stable portable scene identity. */
  readonly id: string;
  /** Visible scene title. */
  readonly label: string;
  /** Positive number of sample frames. */
  readonly duration_frames: number;
  /** Entry ramp, at least 20 ms and inside this scene. */
  readonly transition_frames: number;
  /** Existing player crossfade semantics. */
  readonly transition_curve: CrossfadeCurve;
  /** Authoritative supported carrier body. */
  readonly body: TimelineBody;
  /** Silence output while preserving the scene's time and phase. */
  readonly muted: boolean;
  /** When any scene is soloed, silence all other scenes. */
  readonly solo: boolean;
  /** Scene-relative, ordered step/linear gain points starting at zero. */
  readonly volume: readonly VolumePoint[];
}

/** Exact global annotation, with no audio or source authority. */
export interface TimelineMarker {
  /** Stable portable annotation identity, unique across scenes and markers. */
  readonly id: string;
  /** Frame in the complete composition, including its end boundary. */
  readonly frame: number;
  /** Visible annotation text. */
  readonly label: string;
}

/** Independent carrier composition; no ambient or visual admission is implied. */
export interface StudioTimelineContent {
  /** Supported version, separate from saved generator projects. */
  readonly schema_version: "fluctara.studio-project.v2";
  /** Visible library title. */
  readonly title: string;
  /** Authored sample rate; playback must use the same rate. */
  readonly sample_rate_hz: 44100 | 48000;
  /** Explicit master gain, never adjusted to accommodate an unavailable bed. */
  readonly master_volume: number;
  /** Repeat the composition with the player's continuous phase custody. */
  readonly loop: boolean;
  /** Ordered carrier lane, bounded to 64 scenes. */
  readonly scenes: readonly TimelineScene[];
  /** Global annotation lane, bounded to 128 entries. */
  readonly markers: readonly TimelineMarker[];
}

/** Refuse unknown fields and non-object values at every persisted boundary. */
function record(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new StudioTimelineRefusal("Invalid timeline object.");
  const row = value as Record<string, unknown>;
  if (Object.keys(row).length !== keys.length || keys.some(key => !Object.hasOwn(row, key))) throw new StudioTimelineRefusal("Unknown or missing timeline fields.");
  return row;
}

/** Match Python's Unicode code-point bound and visible UTF-8 title semantics. */
function text(value: unknown, maximum = 160): string {
  if (typeof value !== "string" || Array.from(value).length > maximum || /[\u0000-\u001F\uD800-\uDFFF]/u.test(value)) throw new StudioTimelineRefusal("Invalid timeline text.");
  const trimmed = value.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, "");
  if (!trimmed) throw new StudioTimelineRefusal("Invalid timeline text.");
  return trimmed;
}

/** Refuse booleans, fractional frames and values outside the bounded frame domain. */
function frame(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0 || value > 48000 * 6 * 3600) throw new StudioTimelineRefusal("Invalid timeline frame.");
  return value;
}

/** Decode an attenuation-only finite gain. */
function gain(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1) throw new StudioTimelineRefusal("Invalid timeline gain.");
  return value;
}

/** Decode a strict boolean without allowing numeric truthiness. */
function flag(value: unknown): boolean {
  if (typeof value !== "boolean") throw new StudioTimelineRefusal("Invalid timeline flag.");
  return value;
}

/** Decode an identity safe for stable scene and marker selection. */
function id(value: unknown): string {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(value)) throw new StudioTimelineRefusal("Invalid timeline identity.");
  return value;
}

/** Convert the shared wire body into the existing renderer vocabulary. */
export function timelineSceneBody(body: TimelineBody): SceneBody {
  switch (body.type) {
    case "binaural": return { type: body.type, carrierHz: body.carrier_hz, beatHz: body.beat_hz, amplitude: body.amplitude };
    case "isochronic": return { type: body.type, carrierHz: body.carrier_hz, pulseHz: body.pulse_hz, dutyCycle: body.duty_cycle, amplitude: body.amplitude };
    case "solfeggio": return { type: body.type, frequencyHz: body.frequency_hz, amplitude: body.amplitude };
    case "noise": return { ...body };
  }
}

/** Validate supported body fields before invoking the existing scene validator. */
function body(value: unknown): TimelineBody {
  if (!value || typeof value !== "object") throw new StudioTimelineRefusal("Invalid carrier body.");
  const kind = (value as Record<string, unknown>).type;
  const extra = kind === "binaural" ? ["carrier_hz", "beat_hz"] : kind === "isochronic" ? ["carrier_hz", "pulse_hz", "duty_cycle"] : kind === "solfeggio" ? ["frequency_hz"] : kind === "noise" ? ["color"] : null;
  if (!extra) throw new StudioTimelineRefusal("Unsupported carrier body.");
  const row = record(value, ["type", "amplitude", ...extra]);
  if (kind === "noise" && (typeof row.color !== "string" || !["white", "pink", "brown"].includes(row.color))) throw new StudioTimelineRefusal("Unsupported noise color.");
  for (const key of extra.filter(key => key !== "color")) {
    if (typeof row[key] !== "number") throw new StudioTimelineRefusal("Invalid carrier parameter.");
  }
  if (gain(row.amplitude) === 0) throw new StudioTimelineRefusal("Use mute or volume automation for silence.");
  return structuredClone(row) as unknown as TimelineBody;
}

/** Decode and revalidate the whole composition before saving, loading or replacing playback. */
export function parseStudioTimeline(value: unknown): StudioTimelineContent {
  const row = record(value, ["schema_version", "title", "sample_rate_hz", "master_volume", "loop", "scenes", "markers"]);
  if (row.schema_version !== "fluctara.studio-project.v2" || (row.sample_rate_hz !== 44100 && row.sample_rate_hz !== 48000)) throw new StudioTimelineRefusal("Unsupported timeline version or sample rate.");
  const rate = row.sample_rate_hz;
  if (!Array.isArray(row.scenes) || row.scenes.length < 1 || row.scenes.length > 64 || !Array.isArray(row.markers) || row.markers.length > 128) throw new StudioTimelineRefusal("Invalid timeline lane bounds.");
  const scenes: TimelineScene[] = row.scenes.map(value => {
    const scene = record(value, ["id", "label", "duration_frames", "transition_frames", "transition_curve", "body", "muted", "solo", "volume"]);
    const duration = frame(scene.duration_frames), transition = frame(scene.transition_frames);
    if (!duration || transition < rate / 50 || transition > duration) throw new StudioTimelineRefusal("Scene ramp must fit its duration and span at least 20 ms.");
    if (typeof scene.transition_curve !== "string" || !["linear", "logarithmic", "raised-cosine", "hold"].includes(scene.transition_curve)) throw new StudioTimelineRefusal("Unsupported transition curve.");
    if (!Array.isArray(scene.volume) || !scene.volume.length || scene.volume.length > 128) throw new StudioTimelineRefusal("Invalid volume automation bounds.");
    const volume: VolumePoint[] = scene.volume.map(value => {
      const point = record(value, ["frame", "value", "rule"]);
      if (point.rule !== "step" && point.rule !== "linear") throw new StudioTimelineRefusal("Unsupported volume interpolation.");
      return { frame: frame(point.frame), value: gain(point.value), rule: point.rule };
    });
    if (volume[0].frame !== 0 || volume.some((point, index) => point.frame > duration || (index > 0 && point.frame <= volume[index - 1].frame))) throw new StudioTimelineRefusal("Volume points must start at zero and strictly increase within the scene.");
    const parsed: TimelineScene = { id: id(scene.id), label: text(scene.label), duration_frames: duration, transition_frames: transition,
      transition_curve: scene.transition_curve as CrossfadeCurve, body: body(scene.body), muted: flag(scene.muted), solo: flag(scene.solo), volume };
    validateScene({ id: parsed.id, label: parsed.label, durationMs: duration * 1000 / rate, transitionInMs: transition * 1000 / rate, transitionCurve: parsed.transition_curve, body: timelineSceneBody(parsed.body) });
    return parsed;
  });
  const total = scenes.reduce((sum, scene) => sum + scene.duration_frames, 0);
  if (total > rate * 6 * 3600) throw new StudioTimelineRefusal("Timeline exceeds six hours.");
  const markers = row.markers.map(value => {
    const marker = record(value, ["id", "frame", "label"]);
    const at = frame(marker.frame);
    if (at > total) throw new StudioTimelineRefusal("Annotation exceeds timeline duration.");
    return { id: id(marker.id), frame: at, label: text(marker.label) };
  });
  const ids = [...scenes, ...markers].map(item => item.id);
  if (new Set(ids).size !== ids.length) throw new StudioTimelineRefusal("Timeline identities must be unique.");
  const result: StudioTimelineContent = { schema_version: "fluctara.studio-project.v2", title: text(row.title), sample_rate_hz: rate,
    master_volume: gain(row.master_volume), loop: flag(row.loop), scenes, markers };
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > 65536) throw new StudioTimelineRefusal("Timeline exceeds portable content byte budget.");
  return result;
}

/** Compile into the single existing player; no new oscillator or implicit attenuation. */
export function compileStudioTimeline(content: StudioTimelineContent): {
  /** Existing single-player schedule with exact authored scene lengths. */
  plan: SessionPlan;
  /** Per-scene automation, including explicit mute and solo attenuation. */
  sceneVolume: readonly (readonly VolumePoint[])[];
} {
  const valid = parseStudioTimeline(content);
  const solo = valid.scenes.some(scene => scene.solo);
  return {
    plan: { id: "studio-timeline", name: valid.title, description: "Saved Studio composition", targetLayer: 0,
      masterVolume: valid.master_volume, loop: valid.loop, outputRoute: { ...DEFAULT_CHANNEL_ROUTE },
      scenes: valid.scenes.map(scene => ({ id: scene.id, label: scene.label, durationMs: scene.duration_frames * 1000 / valid.sample_rate_hz,
        transitionInMs: scene.transition_frames * 1000 / valid.sample_rate_hz, transitionCurve: scene.transition_curve, body: timelineSceneBody(scene.body) })) },
    sceneVolume: valid.scenes.map(scene => scene.muted || (solo && !scene.solo) ? [{ frame: 0, value: 0, rule: "step" }] : scene.volume),
  };
}

/** Read-only evidence for one authored frame, with no playback side effects. */
export interface TimelineInspection {
  /** Authored scene containing the selected frame. */
  scene: TimelineScene;
  /** Zero-based scene position in the carrier lane. */
  sceneIndex: number;
  /** Exact scene-relative sample frame. */
  sceneFrame: number;
  /** Automation multiplier, including mute and solo policy. */
  gain: number;
  /** Registered renderer identity used by the existing player. */
  renderer: "fluctara-tonal-stream-v1" | "fluctara-noise-stream-v1";
  /** Carrier and pulse phases, or null for procedural noise. */
  phase: ReturnType<typeof phaseAtSceneOffset> | null;
  /** The player's explicit stereo channel route. */
  route: SessionPlan["outputRoute"];
  /** Visible admission status of this independent composition. */
  qualification: string;
}

/** Inspect one exact authored frame without creating an audio context or starting sound. */
export function inspectStudioTimeline(content: StudioTimelineContent, selectedFrame: number): TimelineInspection {
  const compiled = compileStudioTimeline(content);
  const total = content.scenes.reduce((sum, scene) => sum + scene.duration_frames, 0);
  if (!Number.isSafeInteger(selectedFrame) || selectedFrame < 0 || selectedFrame >= total) throw new StudioTimelineRefusal("Inspect a frame inside the timeline.");
  let offset = 0, index = 0;
  while (offset + content.scenes[index].duration_frames <= selectedFrame) offset += content.scenes[index++].duration_frames;
  const scene = content.scenes[index], elapsed = selectedFrame - offset;
  const rendered = compiled.plan.scenes[index].body;
  return { scene, sceneIndex: index, sceneFrame: elapsed, gain: volumeAt(compiled.sceneVolume[index], elapsed),
    renderer: isTonalBody(rendered) ? "fluctara-tonal-stream-v1" : "fluctara-noise-stream-v1",
    phase: isTonalBody(rendered) ? phaseAtSceneOffset(compiled.plan, buildCyclePhaseMap(compiled.plan, { ...ZERO_PHASE_CURSOR }, content.sample_rate_hz), index, elapsed * 1000 / content.sample_rate_hz, content.sample_rate_hz) : null,
    route: compiled.plan.outputRoute, qualification: "Independent carrier; ambient and visuals unavailable" };
}

/** Create an editable carrier scene with deliberate defaults, never an ambient source. */
export function newTimelineScene(rate: 44100 | 48000, kind: TimelineBody["type"] = "binaural"): TimelineScene {
  const body: TimelineBody = kind === "binaural" ? { type: kind, carrier_hz: 220, beat_hz: 10, amplitude: 0.25 }
    : kind === "isochronic" ? { type: kind, carrier_hz: 220, pulse_hz: 1.6, duty_cycle: 0.5, amplitude: 0.25 }
    : kind === "solfeggio" ? { type: kind, frequency_hz: 528, amplitude: 0.25 }
    : { type: kind, color: "pink", amplitude: 0.25 };
  return { id: crypto.randomUUID(), label: "New scene", duration_frames: rate * 30, transition_frames: rate / 20,
    transition_curve: "raised-cosine", body, muted: false, solo: false, volume: [{ frame: 0, value: 1, rule: "step" }] };
}
