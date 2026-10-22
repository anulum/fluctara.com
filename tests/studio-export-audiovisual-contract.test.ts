// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Exact audiovisual clock and canonical wire parity
import { expect, it } from "vitest";
import { parseStudioExportManifest, parseStudioExportSettings } from "../src/lib/studio-export-contract";
import { studioExportManifestDigest, studioExportSettingsJson } from "../src/lib/studio-export-digest";
import { parseStudioAudiovisualCapabilities, parseStudioVideoSettings, studioVideoAudioFrame, studioVideoFrameCount, studioVideoScenePosition, validateStudioVideoAudio } from "../src/lib/studio-export-video-contract";
import vectors from "./studio-export-audiovisual-vectors.json";

const valid = vectors.clock_vectors[0].settings;
const capabilities = { schema_version: "fluctara.studio-audiovisual-capabilities.v1", available: true, reason: "Available for owned saved input",
  minimum_width: 640, minimum_height: 360, maximum_width: 1920, maximum_height: 1080,
  maximum_package_bytes: 256 * 2 ** 20, field_turn_seconds: 16,
  figures: [{ id: "future-server-field", title: "Current server field" }] };

it.each(vectors.clock_vectors)("matches Python's original $sample_rate_hz Hz rational clock and seeks", vector => {
  const video = parseStudioVideoSettings(vector.settings);
  expect(studioVideoFrameCount(video, vector.audio_frames, vector.sample_rate_hz)).toBe(vector.video_frames);
  for (const position of [...vector.positions].reverse()) {
    expect(studioVideoAudioFrame(video, position.video_frame, vector.audio_frames, vector.sample_rate_hz)).toBe(position.audio_frame);
    const actual = studioVideoScenePosition(video, position.video_frame, vector.audio_frames, vector.sample_rate_hz);
    expect(actual.cue).toEqual(position.cue);
    expect(actual.angleRad).toBeCloseTo(position.angle_rad, 14);
  }
});

it("matches the actual Python canonical audiovisual manifest digest without changing audio settings", async () => {
  const manifest = await parseStudioExportManifest(vectors.manifest);
  expect(await studioExportManifestDigest(manifest)).toBe(vectors.manifest_sha256);
  expect(JSON.parse(vectors.manifest_json)).toEqual(manifest);
  expect(studioExportSettingsJson(manifest.settings)).toBe(JSON.stringify(JSON.parse(vectors.manifest_json).settings));
  expect(studioExportSettingsJson(parseStudioExportSettings({ format: "wav", bit_depth: 24, cycles: 1 }))).toBe('{"bit_depth":24,"cycles":1,"format":"wav"}');
});

it("keeps six-hour frame positions exact near the final original audio sample", () => {
  const video = parseStudioVideoSettings({ ...valid, frame_rate: { numerator: 60000, denominator: 1001 }, scenes: [valid.scenes[0]] });
  const frames = 96000 * 21600, total = studioVideoFrameCount(video, frames, 96000);
  expect(total).toBe(1294706);
  expect(studioVideoAudioFrame(video, total - 1, frames, 96000)).toBe(Number(BigInt(total - 1) * BigInt(96000 * 1001) / BigInt(60000)));
});

it.each(["schema", "renderer"])("refuses audiovisual settings paired with an audio %s", async field => {
  const altered = structuredClone(vectors.manifest);
  if (field === "schema") altered.schema_version = "fluctara.studio-audio-export.v1";
  else altered.renderer.renderer = "fluctara.studio-audio-renderer.v1";
  await expect(parseStudioExportManifest(altered)).rejects.toThrow("Export schema or renderer differs from its selected format.");
});

it.each([null, [], {}, { ...valid, other: true }, { ...valid, width: 641 }, { ...valid, width: 638 },
  { ...valid, height: 361 }, { ...valid, height: 1082 }, { ...valid, width: "640" }, { ...valid, height: true },
  { ...valid, frame_rate: { numerator: 0, denominator: 1 } }, { ...valid, frame_rate: { numerator: 2, denominator: 2 } },
  { ...valid, frame_rate: { numerator: 61, denominator: 1 } }, { ...valid, frame_rate: { numerator: 1, denominator: 2 } },
  { ...valid, scenes: [] }, { ...valid, scenes: Array(65).fill(valid.scenes[0]) },
  { ...valid, scenes: [{ ...valid.scenes[0], start_audio_frame: 1 }] },
  { ...valid, scenes: [valid.scenes[0], valid.scenes[0]] },
  ...["", "x".repeat(65), "private\u0000field", 5].map(figure => ({ ...valid, scenes: [{ ...valid.scenes[0], figure }] })),
  ...[-1, 2 ** 32, 1.5, "1"].map(seed => ({ ...valid, scenes: [{ ...valid.scenes[0], seed }] })),
])("refuses invalid video structure before constructing an export: %j", value => {
  expect(() => parseStudioVideoSettings(value)).toThrow();
});

it.each([0, -1, 1.5, NaN, Infinity, 192000 * 21600 + 1])("refuses unsupported original frame count %s", frames => {
  expect(() => studioVideoFrameCount(parseStudioVideoSettings(valid), frames, 44100)).toThrow();
});

it.each([7999, 10000, 96001, 44100.5])("refuses implicit AAC resampling at %s Hz", rate => {
  expect(() => validateStudioVideoAudio(parseStudioVideoSettings(valid), 100000, rate)).toThrow();
});

it.each([-1, 1000, 0.1, NaN])("refuses nonexistent video frame %s", frame => {
  expect(() => studioVideoAudioFrame(parseStudioVideoSettings(valid), frame, 100000, 44100)).toThrow();
});

it.each([1, 4409, 4410])("refuses an original-clock cue that never occupies a video frame at %s", boundary => {
  const scenes = [valid.scenes[0], { ...valid.scenes[1], start_audio_frame: boundary }];
  if (boundary === 1) scenes.push({ ...valid.scenes[1], start_audio_frame: 2 });
  const video = parseStudioVideoSettings({ ...valid, frame_rate: { numerator: 30, denominator: 1 }, scenes });
  expect(() => validateStudioVideoAudio(video, 4410, 44100)).toThrow();
});

it("preserves dynamic server figure choices and an unavailable admission result", () => {
  expect(parseStudioAudiovisualCapabilities(capabilities)).toEqual(capabilities);
  expect(parseStudioAudiovisualCapabilities({ ...capabilities, available: false }).available).toBe(false);
});

it.each([null, [], {}, { ...capabilities, unknown: true }, { ...capabilities, schema_version: "future" },
  { ...capabilities, available: 1 }, { ...capabilities, minimum_width: 64 }, { ...capabilities, minimum_height: 64 },
  { ...capabilities, maximum_width: 3840 }, { ...capabilities, maximum_height: 2160 }, { ...capabilities, field_turn_seconds: 1 },
  { ...capabilities, figures: [] }, { ...capabilities, figures: Array(33).fill(capabilities.figures[0]) },
  { ...capabilities, figures: [...capabilities.figures, ...capabilities.figures] },
  { ...capabilities, figures: [{ ...capabilities.figures[0], title: "" }] },
  { ...capabilities, maximum_package_bytes: 256 * 2 ** 20 + 1 },
])("refuses malformed or ambiguous server capability %j", value => {
  expect(() => parseStudioAudiovisualCapabilities(value)).toThrow();
});
