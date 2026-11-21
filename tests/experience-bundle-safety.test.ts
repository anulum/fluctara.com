// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Unit qualification for browser sensory-safety veto and WAV PCM digest verification

import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { ExperienceArchive } from "../src/lib/experience-bundle-archive";
import type { ExperienceReceipt } from "../src/lib/experience-bundle-content";
import type { ExperienceRights } from "../src/lib/experience-bundle-rights";
import {
  describeExperienceClaimClassification,
  evaluateExperienceContentSafety,
  ExperienceSafetyRefusal,
  inspectExperienceArchiveSafety,
  verifyExperienceWavPcmSha256,
} from "../src/lib/experience-bundle-safety";
import type { StudioDocument } from "../src/lib/studio-projects";

function makeWavBytes(options: {
  sampleRate?: number;
  frames?: number;
  channels?: number;
  bitDepth?: 16 | 24 | 32;
  extraChunksBefore?: Uint8Array;
  extraChunksAfter?: Uint8Array;
  omitData?: boolean;
  duplicateData?: boolean;
  dataBeforeFmt?: boolean;
  shortFmt?: boolean;
  duplicateFmt?: boolean;
  overrideFormatTag?: number;
  overrideDataSize?: number;
  riffDelta?: number;
  magic?: string;
  waveMagic?: string;
} = {}): { wav: Uint8Array<ArrayBuffer>; pcmSha256: string } {
  const sampleRate = options.sampleRate ?? 44_100;
  const frames = options.frames ?? 64;
  const channels = options.channels ?? 2;
  const bitDepth = options.bitDepth ?? 16;
  const bytesPerSample = bitDepth / 8;
  const blockAlign = channels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const pcm = new Uint8Array(frames * blockAlign);
  for (let index = 0; index < pcm.length; index += 1) pcm[index] = (index * 17 + 3) & 0xff;
  const pcmSha256 = createHash("sha256").update(pcm).digest("hex");

  const fmtSize = options.shortFmt ? 8 : 16;
  const fmtChunk = new Uint8Array(8 + fmtSize);
  const fmtView = new DataView(fmtChunk.buffer);
  fmtChunk.set([0x66, 0x6d, 0x74, 0x20], 0);
  fmtView.setUint32(4, fmtSize, true);
  if (!options.shortFmt) {
    fmtView.setUint16(8, options.overrideFormatTag ?? (bitDepth === 32 ? 3 : 1), true);
    fmtView.setUint16(10, channels, true);
    fmtView.setUint32(12, sampleRate, true);
    fmtView.setUint32(16, byteRate, true);
    fmtView.setUint16(20, blockAlign, true);
    fmtView.setUint16(22, bitDepth, true);
  }

  const declaredDataSize = options.overrideDataSize ?? pcm.length;
  const dataChunk = new Uint8Array(8 + pcm.length);
  const dataView = new DataView(dataChunk.buffer);
  dataChunk.set([0x64, 0x61, 0x74, 0x61], 0);
  dataView.setUint32(4, declaredDataSize, true);
  dataChunk.set(pcm, 8);

  const chunks: Uint8Array[] = [];
  if (options.extraChunksBefore) chunks.push(options.extraChunksBefore);
  if (options.dataBeforeFmt) {
    chunks.push(dataChunk, fmtChunk);
  } else {
    chunks.push(fmtChunk);
    if (options.duplicateFmt) chunks.push(fmtChunk);
    if (!options.omitData) chunks.push(dataChunk);
    if (options.duplicateData) chunks.push(dataChunk);
  }
  if (options.extraChunksAfter) chunks.push(options.extraChunksAfter);

  const bodyLen = 4 + chunks.reduce((sum, part) => sum + part.length, 0);
  const wav = new Uint8Array(new ArrayBuffer(8 + bodyLen));
  const riffText = options.magic ?? "RIFF";
  const waveText = options.waveMagic ?? "WAVE";
  for (let i = 0; i < 4; i += 1) {
    wav[i] = riffText.charCodeAt(i);
    wav[8 + i] = waveText.charCodeAt(i);
  }
  new DataView(wav.buffer).setUint32(4, bodyLen + (options.riffDelta ?? 0), true);
  let offset = 12;
  for (const part of chunks) {
    wav.set(part, offset);
    offset += part.length;
  }
  return { wav, pcmSha256 };
}

function makeReceipt(
  pcmSha256: string,
  overrides: Partial<ExperienceReceipt> = {},
): ExperienceReceipt {
  return {
    schema_version: "fluctara.experience-receipt.v1",
    project_sha256: "a".repeat(64),
    canonical_pcm_sha256: pcmSha256,
    sample_rate_hz: 44_100,
    frame_count: 64,
    channels: 2,
    master_bit_depth: 16,
    settings: { format: "wav", bit_depth: 16, cycles: 1 },
    renderer: {
      renderer: "fluctara.studio-audio-renderer.v1",
      source_sha256: "b".repeat(64),
      dependency_sha256: "c".repeat(64),
      toolchain: { native: "studio-streams.v1" },
    },
    codec: "pcm_16bit",
    mastering: { normalization: "none", sample_peak: 0.4, clipped_samples: 0 },
    ...overrides,
  };
}

function makeRights(claim?: "exploratory" | "cultural"): ExperienceRights {
  return {
    schema_version: "fluctara.experience-rights.v1",
    projection: "private",
    source_class: "original_synthesis",
    source_licence: "no_external_source_material",
    reference_use: "metadata_only_no_execution_grant",
    ...(claim ? { claim_classification: claim } : {}),
    references: [],
  };
}

describe("experience-bundle-safety claim policy and modulation bounds", () => {
  it("resolves default, exploratory and cultural claim classifications", () => {
    expect(describeExperienceClaimClassification(undefined)).toEqual({
      claimClassification: "exploratory",
      claimBadgeLabel: "Exploratory biofeedback / sound study",
    });
    expect(describeExperienceClaimClassification("exploratory").claimClassification).toBe(
      "exploratory",
    );
    expect(describeExperienceClaimClassification("cultural")).toEqual({
      claimClassification: "cultural",
      claimBadgeLabel: "Cultural / contemplative sound art",
    });
  });

  it("screens v1 generator projects and refuses clinical claims, clipping and unsafe rates", () => {
    const safeProject: StudioDocument = {
      schema_version: "fluctara.studio-project.v1",
      title: "432 Hz harmonic triad study",
      settings: {
        generator_schema: "audio-generators.v1",
        generator: "binaural",
        parameters: {
          duration_s: 1,
          sample_rate: 44_100,
          carrier_hz: 432,
          beat_hz: 8,
          flash_hz: 2,
          amplitude: 0.5,
          color: "pink",
          initial_state: [1, 2, 3],
        },
      },
      source_refs: [],
    };
    expect(
      evaluateExperienceContentSafety(safeProject, makeReceipt("d".repeat(64)), makeRights("cultural")),
    ).toEqual({
      claimClassification: "cultural",
      claimBadgeLabel: "Cultural / contemplative sound art",
    });

    // Bounded transient pre-clamp peaks (e.g. binaural/chaos at 1.26, <= 10% clipped) pass:
    expect(
      evaluateExperienceContentSafety(
        safeProject,
        makeReceipt("d".repeat(64), {
          mastering: { normalization: "none", sample_peak: 1.26, clipped_samples: 10 },
        }),
        makeRights(),
      ).claimClassification,
    ).toBe("exploratory");

    expect(() =>
      evaluateExperienceContentSafety(
        safeProject,
        makeReceipt("d".repeat(64), {
          mastering: { normalization: "none", sample_peak: 0.5, clipped_samples: 13 },
        }),
        makeRights(),
      ),
    ).toThrow(ExperienceSafetyRefusal);

    expect(() =>
      evaluateExperienceContentSafety(
        safeProject,
        makeReceipt("d".repeat(64), {
          mastering: { normalization: "none", sample_peak: 2.02, clipped_samples: 0 },
        }),
        makeRights(),
      ),
    ).toThrow(ExperienceSafetyRefusal);

    // Harmless everyday titles like "Weekend treats" pass clinical screening:
    expect(
      evaluateExperienceContentSafety(
        { ...safeProject, title: "Weekend treats ambient mix" },
        makeReceipt("d".repeat(64)),
        makeRights(),
      ).claimClassification,
    ).toBe("exploratory");

    expect(() =>
      evaluateExperienceContentSafety(
        { ...safeProject, title: "Prescribed therapy that cures migraine" },
        makeReceipt("d".repeat(64)),
        makeRights(),
      ),
    ).toThrow(/unverified clinical claim/);

    expect(() =>
      evaluateExperienceContentSafety(
        { ...safeProject, title: "Sound that treats insomnia and anxiety" },
        makeReceipt("d".repeat(64)),
        makeRights(),
      ),
    ).toThrow(/unverified clinical claim/);

    for (const [badKey, badVal] of [
      ["carrier_hz", Number.POSITIVE_INFINITY],
      ["carrier_hz", 12],
      ["base_freq", 19_000],
      ["beat_hz", 0],
      ["pulse_hz", 120],
      ["flash_hz", 20],
      ["amplitude", 0],
      ["amplitude", 1.2],
    ] as const) {
      expect(() =>
        evaluateExperienceContentSafety(
          {
            ...safeProject,
            settings: {
              ...safeProject.settings,
              parameters: { ...safeProject.settings.parameters, [badKey]: badVal },
            },
          },
          makeReceipt("d".repeat(64)),
          makeRights(),
        ),
      ).toThrow(ExperienceSafetyRefusal);
    }
  });

  it("screens v2 timelines across all scene bodies and refuses photoparoxysmal step gating", () => {
    const sr = 8_000;
    const safeTimeline: StudioDocument = {
      schema_version: "fluctara.studio-project.v2",
      title: "Multi-scene exploration",
      sample_rate_hz: 44_100,
      master_volume: 0.8,
      loop: false,
      scenes: [
        {
          id: "s1",
          label: "Binaural",
          duration_frames: 44_100,
          transition_frames: 2_000,
          transition_curve: "linear",
          body: { type: "binaural", carrier_hz: 220, beat_hz: 10, amplitude: 0.4 },
          muted: false,
          solo: false,
          volume: [
            { frame: 0, value: 0, rule: "step" },
            { frame: 5_000, value: 0.5, rule: "step" },
            { frame: 10_000, value: 1.0, rule: "step" },
            { frame: 15_000, value: 0.9, rule: "linear" },
            { frame: 20_000, value: 0.85, rule: "step" },
          ],
        },
        {
          id: "s2",
          label: "Isochronic",
          duration_frames: 44_100,
          transition_frames: 2_000,
          transition_curve: "linear",
          body: { type: "isochronic", carrier_hz: 240, pulse_hz: 12, duty_cycle: 0.5, amplitude: 0.4 },
          muted: false,
          solo: false,
          volume: [
            { frame: 0, value: 0, rule: "step" },
            { frame: 22_050, value: 1, rule: "step" },
            { frame: 44_000, value: 0, rule: "step" },
          ],
        },
        {
          id: "s3",
          label: "Solfeggio",
          duration_frames: 44_100,
          transition_frames: 2_000,
          transition_curve: "linear",
          body: { type: "solfeggio", frequency_hz: 528, amplitude: 0.3 },
          muted: false,
          solo: false,
          volume: [{ frame: 0, value: 1, rule: "step" }],
        },
        {
          id: "s4",
          label: "Noise",
          duration_frames: 88_200,
          transition_frames: 2_000,
          transition_curve: "hold",
          body: { type: "noise", color: "pink", amplitude: 0.2 },
          muted: false,
          solo: false,
          volume: Array.from({ length: 6 }, (_, index) => ({
            frame: index * 22_050,
            value: index % 2 === 0 ? 1 : 0,
            rule: "step" as const,
          })),
        },
      ],
      markers: [{ id: "m1", frame: 44_100, label: "Midpoint" }],
    };
    expect(
      evaluateExperienceContentSafety(safeTimeline, makeReceipt("d".repeat(64)), makeRights()),
    ).toMatchObject({ claimClassification: "exploratory" });

    // Clinical label in marker refused:
    expect(() =>
      evaluateExperienceContentSafety(
        { ...safeTimeline, markers: [{ id: "m1", frame: 100, label: "Clinically proven cure" }] },
        makeReceipt("d".repeat(64)),
        makeRights(),
      ),
    ).toThrow(ExperienceSafetyRefusal);

    // Rendered binaural tones match export_timeline._rates (left = carrier, right = carrier + beat):
    // 20.5 Hz / 22.5 Hz passes and 3,160 + 40 == 3,200 Hz passes at 8 kHz (max_carrier = 3,200 Hz).
    const lowRateReceipt = makeReceipt("d".repeat(64), { sample_rate_hz: sr });
    for (const validBody of [
      { type: "binaural" as const, carrier_hz: 20.5, beat_hz: 2, amplitude: 0.3 },
      { type: "binaural" as const, carrier_hz: 3_160, beat_hz: 40, amplitude: 0.3 },
    ]) {
      expect(
        evaluateExperienceContentSafety(
          {
            ...safeTimeline,
            sample_rate_hz: 44_100,
            scenes: [{ ...safeTimeline.scenes[0], body: validBody }],
          },
          lowRateReceipt,
          makeRights(),
        ).claimClassification,
      ).toBe("exploratory");
    }

    // Invalid scene bodies (including 3,160 + 60 = 3,220 > 3,200 where symmetric +beat/2 would pass):
    for (const badBody of [
      { type: "binaural" as const, carrier_hz: 15, beat_hz: 10, amplitude: 0.3 },
      { type: "binaural" as const, carrier_hz: 3_500, beat_hz: 10, amplitude: 0.3 },
      { type: "binaural" as const, carrier_hz: 200, beat_hz: 0, amplitude: 0.3 },
      { type: "binaural" as const, carrier_hz: 3_160, beat_hz: 60, amplitude: 0.3 },
      { type: "binaural" as const, carrier_hz: 200, beat_hz: 120, amplitude: 0.3 },
      { type: "isochronic" as const, carrier_hz: 15, pulse_hz: 10, duty_cycle: 0.5, amplitude: 0.3 },
      { type: "isochronic" as const, carrier_hz: 3_500, pulse_hz: 10, duty_cycle: 0.5, amplitude: 0.3 },
      { type: "isochronic" as const, carrier_hz: 200, pulse_hz: 0, duty_cycle: 0.5, amplitude: 0.3 },
      { type: "isochronic" as const, carrier_hz: 200, pulse_hz: 120, duty_cycle: 0.5, amplitude: 0.3 },
      { type: "solfeggio" as const, frequency_hz: 12, amplitude: 0.3 },
      { type: "solfeggio" as const, frequency_hz: 2_500, amplitude: 0.3 },
    ]) {
      expect(() =>
        evaluateExperienceContentSafety(
          {
            ...safeTimeline,
            sample_rate_hz: 44_100,
            scenes: [{ ...safeTimeline.scenes[0], body: badBody }],
          },
          lowRateReceipt,
          makeRights(),
        ),
      ).toThrow(ExperienceSafetyRefusal);
    }

    // Audio-only 10 Hz step volume gating is NOT screened as visual photosensitivity:
    const audioIsoVolume = Array.from({ length: 20 }, (_, index) => ({
      frame: index * 2_205,
      value: index % 2 === 0 ? 1 : 0,
      rule: "step" as const,
    }));
    expect(
      evaluateExperienceContentSafety(
        {
          ...safeTimeline,
          scenes: [{ ...safeTimeline.scenes[0], volume: audioIsoVolume }],
        },
        makeReceipt("d".repeat(64)),
        makeRights(),
      ).claimClassification,
    ).toBe("exploratory");

    // Audiovisual scene-cue screening: every cut after frame 0 counts (6 cuts in 1 s pass; 7 fail):
    const makeAvReceipt = (frames: number[]) =>
      makeReceipt("d".repeat(64), {
        sample_rate_hz: 44_100,
        frame_count: 176_400,
        settings: {
          format: "audiovisual",
          bit_depth: 24,
          cycles: 1,
          video: {
            width: 640,
            height: 360,
            frame_rate: { numerator: 30, denominator: 1 },
            scenes: frames.map((start_audio_frame, index) => ({
              start_audio_frame,
              figure: "spiral-right",
              seed: index,
            })),
          },
        },
      });

    // 6 cuts in 1 s (7 cues) and 10 cuts spread across 3 s pass:
    expect(
      evaluateExperienceContentSafety(
        safeTimeline,
        makeAvReceipt(Array.from({ length: 7 }, (_, i) => i * 6_300)),
        makeRights(),
      ).claimClassification,
    ).toBe("exploratory");
    expect(
      evaluateExperienceContentSafety(
        safeTimeline,
        makeAvReceipt(Array.from({ length: 10 }, (_, i) => i * 14_700)),
        makeRights(),
      ).claimClassification,
    ).toBe("exploratory");

    // 7 cuts inside 1 s (8 cues = 3.5 Hz) refused:
    expect(() =>
      evaluateExperienceContentSafety(
        safeTimeline,
        makeAvReceipt(Array.from({ length: 8 }, (_, i) => i * 5_512)),
        makeRights(),
      ),
    ).toThrow(ExperienceSafetyRefusal);

    // Audiovisual frame rates outside [1, 60] fps (0.5 fps and 120 fps) refused:
    for (const frame_rate of [
      { numerator: 1, denominator: 2 },
      { numerator: 120, denominator: 1 },
    ]) {
      const baseAv = makeAvReceipt([0]);
      const avSettings = baseAv.settings;
      if (avSettings.format !== "audiovisual") throw new Error("expected audiovisual");
      expect(() =>
        evaluateExperienceContentSafety(
          safeTimeline,
          {
            ...baseAv,
            settings: {
              ...avSettings,
              video: { ...avSettings.video, frame_rate },
            },
          },
          makeRights(),
        ),
      ).toThrow(ExperienceSafetyRefusal);
    }
  });
});

describe("verifyExperienceWavPcmSha256 and inspectExperienceArchiveSafety", () => {
  it("verifies 16/24/32-bit WAVs, odd RIFF padding, non-WAV containers and refuses opaque WAVs", async () => {
    const signal = new AbortController().signal;
    for (const bitDepth of [16, 24, 32] as const) {
      const oddBefore = new Uint8Array([0x4a, 0x55, 0x4e, 0x4b, 3, 0, 0, 0, 1, 2, 3, 0]);
      const oddAfter = new Uint8Array([0x4a, 0x55, 0x4e, 0x4b, 3, 0, 0, 0, 4, 5, 6]);
      const { wav, pcmSha256 } = makeWavBytes({
        bitDepth,
        extraChunksBefore: oddBefore,
        extraChunksAfter: oddAfter,
      });
      const receipt = makeReceipt(pcmSha256, {
        master_bit_depth: bitDepth,
        settings: { format: "wav", bit_depth: bitDepth, cycles: 1 },
        codec: `pcm_${bitDepth}bit`,
      });
      expect(await verifyExperienceWavPcmSha256(new Blob([wav]), receipt, signal)).toBe(
        "verified_wav_pcm",
      );
    }

    // Non-WAV compressed formats return container_verified_only:
    const flacReceipt = makeReceipt("a".repeat(64), {
      settings: { format: "flac", bit_depth: 16, cycles: 1 },
      codec: "flac",
    });
    expect(await verifyExperienceWavPcmSha256(new Blob(["fLaC"]), flacReceipt, signal)).toBe(
      "container_verified_only",
    );

    // Issuer-supplied opaque prefixes in WAV bundles are unconditionally refused:
    for (const opaque of ["opaque archive role fixture", "opaque-role:audio.wav"]) {
      await expect(
        verifyExperienceWavPcmSha256(new Blob([opaque]), makeReceipt("a".repeat(64)), signal),
      ).rejects.toMatchObject({ code: "pcm" });
    }

    // Full archive safety inspection combines both checks:
    const { wav, pcmSha256 } = makeWavBytes({ bitDepth: 24 });
    const fakeArchive = {
      content: {
        schema_version: "fluctara.studio-project.v1",
        title: "Safe bundle",
        settings: {
          generator_schema: "audio-generators.v1",
          generator: "binaural",
          parameters: { duration_s: 1, sample_rate: 44_100 },
        },
        source_refs: [],
      },
      receipt: makeReceipt(pcmSha256, {
        master_bit_depth: 24,
        settings: {
          format: "audiovisual",
          bit_depth: 24,
          cycles: 1,
          video: {
            width: 640,
            height: 360,
            frame_rate: { numerator: 30, denominator: 1 },
            scenes: [{ start_audio_frame: 0, figure: "spiral-right", seed: 0 }],
          },
        },
      }),
      rights: makeRights("exploratory"),
      audio: new Blob([wav]),
    } as unknown as ExperienceArchive;
    expect(await inspectExperienceArchiveSafety(fakeArchive, signal)).toEqual({
      claimClassification: "exploratory",
      claimBadgeLabel: "Exploratory biofeedback / sound study",
      pcmVerification: "verified_wav_pcm",
    });
  });

  it("refuses malformed WAV headers, chunk bounds and tampered PCM samples", async () => {
    const signal = new AbortController().signal;
    const base = makeWavBytes();
    const receipt = makeReceipt(base.pcmSha256);

    await expect(
      verifyExperienceWavPcmSha256(new Blob([new Uint8Array(20)]), receipt, signal),
    ).rejects.toMatchObject({ code: "pcm" });

    for (const bad of [
      makeWavBytes({ magic: "XXXX" }).wav,
      makeWavBytes({ waveMagic: "XXXX" }).wav,
      makeWavBytes({ riffDelta: 4 }).wav,
      makeWavBytes({ shortFmt: true }).wav,
      makeWavBytes({ duplicateFmt: true }).wav,
      makeWavBytes({ overrideFormatTag: 99 }).wav,
      makeWavBytes({ dataBeforeFmt: true }).wav,
      makeWavBytes({ duplicateData: true }).wav,
      makeWavBytes({ overrideDataSize: 4 }).wav,
      makeWavBytes({ omitData: true }).wav,
    ]) {
      await expect(verifyExperienceWavPcmSha256(new Blob([bad]), receipt, signal)).rejects.toThrow(
        ExperienceSafetyRefusal,
      );
    }

    // Individual fmt header field mismatches (channels, sampleRate, byteRate, blockAlign, bitDepth):
    for (const byteOffset of [22, 24, 28, 32, 34]) {
      const badFmtField = base.wav.slice();
      badFmtField[byteOffset] ^= 0x01;
      await expect(
        verifyExperienceWavPcmSha256(new Blob([badFmtField]), receipt, signal),
      ).rejects.toThrow(ExperienceSafetyRefusal);
    }

    // Trailing < 8 byte orphan chunk tail and chunkSize overflowing raw.byteLength:
    const orphanTail = new Uint8Array(base.wav.length + 4);
    orphanTail.set(base.wav);
    new DataView(orphanTail.buffer).setUint32(4, orphanTail.length - 8, true);
    await expect(
      verifyExperienceWavPcmSha256(new Blob([orphanTail]), receipt, signal),
    ).rejects.toThrow(ExperienceSafetyRefusal);

    const overflowChunk = base.wav.slice();
    new DataView(overflowChunk.buffer).setUint32(40, 999_999, true);
    await expect(
      verifyExperienceWavPcmSha256(new Blob([overflowChunk]), receipt, signal),
    ).rejects.toThrow(ExperienceSafetyRefusal);

    // Single flipped PCM bit fails canonical_pcm_sha256:
    const tampered = base.wav.slice();
    tampered[44] ^= 0x01;
    await expect(
      verifyExperienceWavPcmSha256(new Blob([tampered]), receipt, signal),
    ).rejects.toThrow(/decoded WAV audio differs/);
  });
});
