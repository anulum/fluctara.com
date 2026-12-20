// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Browser audio-quality oracle tests.
import { describe, expect, it } from "vitest";
import { cycleAlignmentError, inspectWavBlob } from "./audio-quality";

/** Encode equal-length integer channels as an interleaved 16-bit PCM WAVE file. */
function pcm16(channels: number[][], sampleRate: number): Blob {
  const blockAlign = channels.length * 2;
  const frames = channels[0].length;
  const dataSize = frames * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const put = (offset: number, value: string) => {
    for (let index = 0; index < value.length; index++) bytes[offset + index] = value.charCodeAt(index);
  };
  put(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  put(8, "WAVE");
  put(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels.length, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  put(36, "data");
  view.setUint32(40, dataSize, true);
  for (let frame = 0; frame < frames; frame++) {
    channels.forEach((samples, channel) => view.setInt16(44 + frame * blockAlign + channel * 2, samples[frame], true));
  }
  return new Blob([buffer], { type: "audio/wav" });
}

function pcm16Stereo(left: number[], right: number[], sampleRate: number): Blob {
  return pcm16([left, right], sampleRate);
}

describe("inspectWavBlob", () => {
  it("reports the shared sample and slope seam fixture", async () => {
    const integers = [0, 3277, 6554, 26214, 22938, 19661];
    const report = await inspectWavBlob(pcm16Stereo(integers, integers.map((value) => -value), 100), [3]);
    expect(report.schemaVersion).toBe("fluctara.audio-quality-report.v1");
    expect(report.channelOrder).toEqual(["left", "right"]);
    expect(report.frames).toBe(6);
    expect(report.seams[0].channels[0].sampleJump).toBeCloseTo(0.6, 4);
    expect(report.seams[0].channels[0].slopeJump).toBeCloseTo(-0.2, 4);
    expect(report.truePeakDbtp).toBeNull();
    expect(report.authority).toContain("not an audibility");
  });

  it("numbers the channels of a non-stereo file that names no order", async () => {
    const report = await inspectWavBlob(pcm16([[16384, 16384], [0, 0], [-16384, -16384]], 8_000));
    expect(report.channelCount).toBe(3);
    expect(report.channelOrder).toEqual(["channel_0", "channel_1", "channel_2"]);
    expect(report.channels.map((channel) => channel.label)).toEqual(report.channelOrder);
    expect(report.channels.map((channel) => channel.dcOffset)).toEqual([0.5, 0, -0.5]);
  });

  it("fails closed on ambiguous channel order", async () => {
    const blob = pcm16Stereo([0, 1, 2, 3], [0, 1, 2, 3], 8_000);
    await expect(inspectWavBlob(blob, [], ["same", "same"])).rejects.toThrow("one unique label");
  });
});

describe("cycleAlignmentError", () => {
  it("keeps metadata phase alignment separate from human audibility", () => {
    expect(cycleAlignmentError([200, 210], 44_100, 44_100)).toBe(0);
    expect(cycleAlignmentError([200.25], 44_100, 44_100)).toBeCloseTo(0.25);
  });
});
