// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Studio timeline public compiler qualification
import { describe, expect, it } from "vitest";
import fixture from "../../tests/fixtures/studio-timeline.json";
import { compileStudioTimeline, inspectStudioTimeline, newTimelineScene, parseStudioTimeline, timelineSceneBody } from "./studio-timeline";

describe("Studio timeline contract and real player compilation", () => {
  it("preserves exact frame boundaries, step/linear rules and identity stereo without ambient", () => {
    const content = parseStudioTimeline(fixture), compiled = compileStudioTimeline(content);
    expect(compiled.plan.scenes.map(scene => scene.durationMs)).toEqual([1000, 1000]);
    expect(compiled.plan.scenes[0].body).toEqual({ type: "binaural", carrierHz: 220, beatHz: 10, amplitude: 0.25 });
    expect(compiled.plan.outputRoute?.mode).toBe("stereo-identity");
    expect(compiled.plan.ambient).toBeUndefined();
    expect(inspectStudioTimeline(content, 11025).gain).toBe(0.625);
    expect(inspectStudioTimeline(content, 44100).sceneIndex).toBe(1);
    expect(inspectStudioTimeline(content, 44100).phase?.leftRad).toBe(0);
    expect(inspectStudioTimeline(content, 1).sceneFrame).toBe(1);
    expect(inspectStudioTimeline(content, 1).phase?.rightRad).toBeCloseTo(Math.PI * 2 * 230 / 44100);
    for (const invalid of [-1, 88200, 1.5, NaN]) expect(() => inspectStudioTimeline(content, invalid)).toThrow("inside");
  });

  it.each([44100, 48000] as const)("supports qualified pulse extremes at %i Hz", rate => {
    for (const pulse of [0.1, 1.6, 100]) {
      const content = parseStudioTimeline({ ...fixture, sample_rate_hz: rate, scenes: fixture.scenes.map(scene => ({ ...scene, body: scene.body.type === "binaural" ? { ...scene.body, beat_hz: pulse } : { ...scene.body, pulse_hz: pulse } })) });
      expect(compileStudioTimeline(content).plan.scenes[0].durationMs).toBe(44100 * 1000 / rate);
    }
  });

  it("mute/solo retain oscillator bodies, time and annotations while changing only multipliers", () => {
    const original = parseStudioTimeline(fixture);
    const muted = { ...original, scenes: original.scenes.map((scene, index) => ({ ...scene, muted: index === 0, solo: index === 1 })) };
    const compiled = compileStudioTimeline(muted);
    expect(compiled.plan).toEqual(compileStudioTimeline(original).plan);
    expect(compiled.sceneVolume[0]).toEqual([{ frame: 0, value: 0, rule: "step" }]);
    expect(compiled.sceneVolume[1]).toEqual(original.scenes[1].volume);
    const solo = { ...original, scenes: original.scenes.map((scene, index) => ({ ...scene, solo: index === 0 })) };
    expect(compileStudioTimeline(solo).sceneVolume[1][0].value).toBe(0);
  });

  it("compiles every supported renderer body and deterministic carrier defaults", () => {
    for (const kind of ["binaural", "isochronic", "solfeggio", "noise"] as const) {
      const scene = newTimelineScene(48000, kind);
      const content = parseStudioTimeline({ ...fixture, sample_rate_hz: 48000, scenes: [scene], markers: [] });
      expect(timelineSceneBody(scene.body).type).toBe(kind);
      expect(compileStudioTimeline(content).plan.scenes[0].durationMs).toBe(30000);
      expect(inspectStudioTimeline(content, 0).phase === null).toBe(kind === "noise");
      expect(inspectStudioTimeline(content, 0).renderer).toBe(kind === "noise" ? "fluctara-noise-stream-v1" : "fluctara-tonal-stream-v1");
    }
    expect(newTimelineScene(44100).body.type).toBe("binaural");
  });

  it.each([null, [], 42, {}, { ...fixture, ambient: {} }, { ...fixture, scenes: null }, { ...fixture, markers: null },
    { ...fixture, scenes: [] }, { ...fixture, scenes: Array(65).fill(fixture.scenes[0]) }, { ...fixture, markers: Array(129).fill(fixture.markers[0]) }])("refuses malformed or unqualified lane documents %#", value => {
    expect(() => parseStudioTimeline(value)).toThrow();
  });

  it.each([
    ["schema_version", "future"], ["sample_rate_hz", 22050], ["title", 7], ["title", " "], ["title", "bad\u0000text"], ["title", "\nouter\n"], ["title", "\ud800"], ["title", "x".repeat(161)],
    ["master_volume", -1], ["master_volume", 2], ["master_volume", NaN], ["master_volume", true], ["loop", 1],
  ])("refuses malformed root %s=%s", (field, value) => {
    expect(() => parseStudioTimeline({ ...fixture, [field as string]: value })).toThrow();
  });

  it.each([
    ["id", "note"], ["id", "bad id"], ["id", 2], ["label", ""], ["duration_frames", 0], ["duration_frames", -1], ["duration_frames", 1.5], ["duration_frames", "44100"], ["duration_frames", 48000 * 6 * 3600 + 1],
    ["duration_frames", 48000 * 6 * 3600], ["transition_frames", 1], ["transition_frames", 44101], ["transition_curve", "equal-power"], ["muted", 0], ["solo", "yes"],
    ["body", null], ["body", { type: "future" }], ["body", { type: "noise", color: "pink", amplitude: 0 }],
    ["body", { type: "noise", color: "violet", amplitude: 0.2 }], ["body", { type: "binaural", carrier_hz: "220", beat_hz: 10, amplitude: 0.2 }],
    ["body", { type: "binaural", carrier_hz: Infinity, beat_hz: 10, amplitude: 0.2 }], ["body", { type: "isochronic", carrier_hz: 220, pulse_hz: 1.6, duty_cycle: 1, amplitude: 0.2 }],
    ["volume", null], ["volume", []], ["volume", Array(129).fill({ frame: 0, value: 1, rule: "step" })],
    ["volume", [{ frame: 0, value: 1, rule: "easing" }]], ["volume", [{ frame: 1, value: 1, rule: "step" }]],
    ["volume", [{ frame: 0, value: 1, rule: "step" }, { frame: 0, value: 0.5, rule: "linear" }]],
    ["volume", [{ frame: 0, value: 1, rule: "step" }, { frame: 44101, value: 0.5, rule: "linear" }]],
  ])("refuses malformed scene %s=%s", (field, value) => {
    expect(() => parseStudioTimeline({ ...fixture, scenes: [{ ...fixture.scenes[0], [field as string]: value }, fixture.scenes[1]] })).toThrow();
  });

  it("refuses unreachable annotations and portable UTF-8 byte overflow", () => {
    expect(() => parseStudioTimeline({ ...fixture, markers: [{ ...fixture.markers[0], frame: 88201 }] })).toThrow("Annotation");
    expect(() => parseStudioTimeline({ ...fixture, scenes: Array.from({ length: 64 }, (_, i) => ({ ...fixture.scenes[0], id: `scene-${i}`, label: "😀".repeat(160) })), markers: Array.from({ length: 128 }, (_, i) => ({ id: `note-${i}`, frame: 0, label: "😀".repeat(160) })) })).toThrow("byte budget");
    const content = parseStudioTimeline({ ...fixture, title: "  😀 composition  ", markers: [] });
    expect(content.title).toBe("😀 composition");
    expect(parseStudioTimeline({ ...fixture, title: "\u0085Unicode title\u0085" }).title).toBe("Unicode title");
  });
});
