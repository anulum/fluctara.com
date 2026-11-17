// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Exact audiovisual scene settings and original audio clocks
import type { StudioExportDepth } from "./studio-export-contract";

/** Reduced positive progressive video frames per second. */
export interface StudioVideoFrameRate {
  /** Numerator p, from 1 to 60000. */
  readonly numerator: number;
  /** Denominator q, from 1 to 1001; p/q lies in 1..60. */
  readonly denominator: number;
}

/** One server-owned field beginning on the immutable original audio clock. */
export interface StudioVideoScene {
  /** Original audio-frame boundary, zero for the first cue. */
  readonly start_audio_frame: number;
  /** Actual renderer identifier discovered from server capabilities. */
  readonly figure: string;
  /** Unsigned 32-bit initial field-turn fraction, seed / 4294967296. */
  readonly seed: number;
}

/** Complete bounded video input; live analyser/point scenes are not interchangeable. */
export interface StudioVideoSettings {
  /** Even output width, from 640 to 1920 pixels. */
  readonly width: number;
  /** Even output height, from 360 to 1080 pixels. */
  readonly height: number;
  /** Exact rational output-frame clock. */
  readonly frame_rate: StudioVideoFrameRate;
  /** One to 64 ordered cues, beginning at original audio frame zero. */
  readonly scenes: readonly StudioVideoScene[];
}

/** An explicit review package with a lossless master and separately compressed MP4s. */
export interface StudioAudiovisualExportSettings {
  /** Distinct package format; existing standalone audio settings remain unchanged. */
  readonly format: "audiovisual";
  /** Precision of the original PCM master retained in the package. */
  readonly bit_depth: StudioExportDepth;
  /** Authored loop repetition, at most 32 cycles. */
  readonly cycles: number;
  /** Actual server field renderer settings, unrelated to the live observer selection. */
  readonly video: StudioVideoSettings;
}

/** One server palette figure offered for audiovisual export. */
export interface StudioAudiovisualFigure {
  /** Server palette identifier of the figure. */
  readonly id: string;
  /** Title of the figure from its owning visual vocabulary. */
  readonly title: string;
}

/** Cue and field angle reconstructed for one output video frame. */
export interface StudioVideoScenePlacement {
  /** Scene cue in force at the frame's audio position. */
  readonly cue: StudioVideoScene;
  /** Decorative field angle in radians, in [0, 2π). */
  readonly angleRad: number;
}

/** Operator admission and actual server-projected figure choices, without an execution grant. */
export interface StudioAudiovisualCapabilities {
  /** Exact supported discovery contract. */
  readonly schema_version: "fluctara.studio-audiovisual-capabilities.v1";
  /** Operator admission and installed media execution were actually available. */
  readonly available: boolean;
  /** Caller-safe explanation of the observed capability state. */
  readonly reason: string;
  /** Actual server palette identifiers and their owning vocabulary titles. */
  readonly figures: readonly StudioAudiovisualFigure[];
  /** Minimum width preserving the checked field pattern in the MP4 derivative. */
  readonly minimum_width: 640;
  /** Minimum height preserving the checked field pattern in the MP4 derivative. */
  readonly minimum_height: 360;
  /** Current maximum output width in pixels. */
  readonly maximum_width: 1920;
  /** Current maximum output height in pixels. */
  readonly maximum_height: 1080;
  /** Decorative geometry period, distinct from a neural or brightness rate. */
  readonly field_turn_seconds: 16;
  /** Operator whole-package byte ceiling, never more than 256 MiB. */
  readonly maximum_package_bytes: number;
}

/** Refuse nonrecords and unknown fields before decoding a bounded wire value. */
function record(value: unknown, fields: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).some(key => !fields.includes(key))) throw new Error("Unsupported audiovisual record.");
  return value as Record<string, unknown>;
}

/** Require actual safe integer counts, with no coercion from strings or booleans. */
function integer(value: unknown, minimum: number, maximum: number): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < minimum || value > maximum) throw new Error("Unsupported audiovisual count.");
  return value;
}

/** Keep display text finite and printable in Unicode code points. */
function text(value: unknown, maximum: number): string {
  if (typeof value !== "string" || !value || Array.from(value).length > maximum || /[\u0000-\u001f]/.test(value)) throw new Error("Unsupported audiovisual text.");
  return value;
}

/**
 * Decode exact integer clocks, geometry bounds and ordered original-frame cues.
 * @param value Untrusted JSON video record; unknown fields and coerced numbers refuse.
 * @returns A bounded even-pixel plan with reduced FPS and ordered unsigned phase seeds.
 * @throws Error If structure, dimensions, rate or cue ordering are unsupported.
 * Figure admission remains authoritative on the server; controls use current capabilities.
 */
export function parseStudioVideoSettings(value: unknown): StudioVideoSettings {
  const row = record(value, ["width", "height", "frame_rate", "scenes"]);
  const width = integer(row.width, 640, 1920), height = integer(row.height, 360, 1080);
  const clock = record(row.frame_rate, ["numerator", "denominator"]);
  const numerator = integer(clock.numerator, 1, 60000), denominator = integer(clock.denominator, 1, 1001);
  let left = numerator, right = denominator;
  while (right) [left, right] = [right, left % right];
  if (width % 2 || height % 2 || left !== 1 || numerator < denominator || numerator > 60 * denominator) throw new Error("Unsupported audiovisual dimensions or frame rate.");
  if (!Array.isArray(row.scenes) || row.scenes.length < 1 || row.scenes.length > 64) throw new Error("Unsupported audiovisual scene count.");
  const scenes = row.scenes.map((value: unknown): StudioVideoScene => {
    const cue = record(value, ["start_audio_frame", "figure", "seed"]);
    return { start_audio_frame: integer(cue.start_audio_frame, 0, 192000 * 21600), figure: text(cue.figure, 64), seed: integer(cue.seed, 0, 2 ** 32 - 1) };
  });
  if (scenes[0].start_audio_frame !== 0 || scenes.some((cue, index) => index > 0 && cue.start_audio_frame <= scenes[index - 1].start_audio_frame)) throw new Error("Audiovisual cues must begin at zero and strictly increase.");
  return { width, height, frame_rate: { numerator, denominator }, scenes };
}

/**
 * Decode actual server availability and dynamic figure names without a second UI enum.
 * @param value Untrusted authenticated capability response; no execution grant is inferred.
 * @returns Current admission state, exact supported bounds and unique named server fields.
 * @throws Error If the version, bounds, field identities or bounded text are invalid.
 */
export function parseStudioAudiovisualCapabilities(value: unknown): StudioAudiovisualCapabilities {
  const row = record(value, ["schema_version", "available", "reason", "figures", "minimum_width", "minimum_height", "maximum_width", "maximum_height", "field_turn_seconds", "maximum_package_bytes"]);
  if (row.schema_version !== "fluctara.studio-audiovisual-capabilities.v1" || typeof row.available !== "boolean" || row.minimum_width !== 640 || row.minimum_height !== 360 || row.maximum_width !== 1920 || row.maximum_height !== 1080 || row.field_turn_seconds !== 16 || !Array.isArray(row.figures) || row.figures.length < 1 || row.figures.length > 32) throw new Error("Unsupported audiovisual capability contract.");
  const figures = row.figures.map((value: unknown) => {
    const figure = record(value, ["id", "title"]);
    return { id: text(figure.id, 64), title: text(figure.title, 160) };
  });
  if (new Set(figures.map(figure => figure.id)).size !== figures.length) throw new Error("Ambiguous audiovisual figure capabilities.");
  return { schema_version: row.schema_version, available: row.available, reason: text(row.reason, 256), figures,
    minimum_width: 640, minimum_height: 360, maximum_width: 1920, maximum_height: 1080, field_turn_seconds: 16,
    maximum_package_bytes: integer(row.maximum_package_bytes, 2 ** 20, 256 * 2 ** 20) };
}

/**
 * Require an original codec-compatible clock and an actual output frame for every cue.
 * @param video Bounded scene plan; original audio-frame coordinates remain unchanged.
 * @param frameCount Positive whole stereo-frame count of the frozen audio master.
 * @param sampleRateHz Original PCM rate in Hz, with no implicit AAC resampling.
 * @throws Error If counts, rate, cue range or visible-frame occupancy are unsupported.
 */
export function validateStudioVideoAudio(video: StudioVideoSettings, frameCount: number, sampleRateHz: number): void {
  const original = parseStudioVideoSettings(video);
  integer(frameCount, 1, 192000 * 21600);
  integer(sampleRateHz, 8000, 96000);
  if (![8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000, 64000, 88200, 96000].includes(sampleRateHz) || original.scenes[original.scenes.length - 1].start_audio_frame >= frameCount) throw new Error("Audiovisual cues or codec rate differ from the original master.");
  const span = BigInt(sampleRateHz) * BigInt(original.frame_rate.denominator), numerator = BigInt(original.frame_rate.numerator);
  original.scenes.forEach((cue, index) => {
    const first = (BigInt(cue.start_audio_frame) * numerator + span - BigInt(1)) / span;
    const end = index + 1 < original.scenes.length ? original.scenes[index + 1].start_audio_frame : frameCount;
    if (first * span / numerator >= BigInt(end)) throw new Error("Every audiovisual cue must reach an actual video frame.");
  });
}

/**
 * Return ceil(N*p/(R*q)) without rounding the original rational frame clock.
 * @param video Bounded scene plan with reduced p/q frames per second.
 * @param frameCount N, the complete original stereo PCM frame count.
 * @param sampleRateHz R, the original PCM sample rate in Hz.
 * @returns Exact positive output frame count, including the final partial interval.
 * @throws Error If the original clock or any cue cannot be rendered.
 */
export function studioVideoFrameCount(video: StudioVideoSettings, frameCount: number, sampleRateHz: number): number {
  validateStudioVideoAudio(video, frameCount, sampleRateHz);
  const divisor = BigInt(sampleRateHz) * BigInt(video.frame_rate.denominator);
  return Number((BigInt(frameCount) * BigInt(video.frame_rate.numerator) + divisor - BigInt(1)) / divisor);
}

/**
 * Map an output frame to floor(k*R*q/p) on the immutable original audio clock.
 * @param video Validated bounded scene plan.
 * @param videoFrame Zero-based whole output-frame index k, inside the plan.
 * @param frameCount Original stereo PCM frame count N.
 * @param sampleRateHz Original PCM rate R in Hz.
 * @returns Whole original audio-frame coordinate, bounded below N.
 * @throws Error If the original plan or output index is unsupported.
 */
export function studioVideoAudioFrame(video: StudioVideoSettings, videoFrame: number, frameCount: number, sampleRateHz: number): number {
  integer(videoFrame, 0, studioVideoFrameCount(video, frameCount, sampleRateHz) - 1);
  return Math.min(frameCount - 1, Number(BigInt(videoFrame) * BigInt(sampleRateHz) * BigInt(video.frame_rate.denominator) / BigInt(video.frame_rate.numerator)));
}

/**
 * Reconstruct a cue and decorative field angle without playback or seek history.
 * @param video Validated original scene plan, including unsigned phase seeds.
 * @param videoFrame Zero-based whole output-frame index to reconstruct.
 * @param frameCount Original immutable stereo PCM frame count.
 * @param sampleRateHz Original immutable PCM sample rate in Hz.
 * @returns The selected cue and field angle in [0, 2π) radians; no brightness rate.
 * @throws Error If the original plan or output-frame index is unsupported.
 */
export function studioVideoScenePosition(video: StudioVideoSettings, videoFrame: number, frameCount: number, sampleRateHz: number): StudioVideoScenePlacement {
  const frame = studioVideoAudioFrame(video, videoFrame, frameCount, sampleRateHz);
  const cue = [...video.scenes].reverse().find(cue => cue.start_audio_frame <= frame)!;
  const seedScale = BigInt(4294967296), period = BigInt(sampleRateHz * 16);
  const denominator = seedScale * period;
  const turns = Number((BigInt(cue.seed) * period + BigInt(frame - cue.start_audio_frame) * seedScale) % denominator) / Number(denominator);
  return { cue, angleRad: turns * 2 * Math.PI };
}
