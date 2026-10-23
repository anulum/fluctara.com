// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Dedicated portable experience source qualification
import { describe, expect, it } from "vitest";
import vectorText from "./fixtures/experience-bundles.json?raw";
import { canonicalExperienceProject, parseExperienceProject } from "../src/lib/experience-bundle-project";
import { experienceSha256 } from "../src/lib/experience-bundle-wire";
import { parseStudioProjectContent, type PortableStudioProject } from "../src/lib/studio-projects";
const vectors: { projects: { generator: string; projection: string; portable: PortableStudioProject }[]; archives: { project_json: string }[] } = JSON.parse(vectorText);
/** Bind actual altered wire text so semantic refusal is exercised after successful SHA verification. */
async function wire(text: string, schema_version = "fluctara.studio-export.v1") { return { schema_version, content_json: text, sha256: await experienceSha256(new TextEncoder().encode(text).buffer) }; }
describe("native portable project lexical and renderer parity", () => {
  it("opens every original six-generator, optional vector and teaching native envelope", async () => {
    for (const row of vectors.projects) {
      const parsed = await parseExperienceProject(row.portable);
      expect(canonicalExperienceProject(parsed.content), row.generator + row.projection).toBe(row.portable.content_json);
      expect(parsed.portable.sha256).toBe(row.portable.sha256);
    }
    for (const row of vectors.archives) {
      const parsed = await parseExperienceProject(JSON.parse(row.project_json));
      expect(canonicalExperienceProject(parsed.content)).toBe(parsed.portable.content_json);
    }
  });
  it("refuses unknown, missing, out-of-bound and silently normalized settings", async () => {
    const original = vectors.projects[0].portable;
    const content = parseStudioProjectContent(JSON.parse(original.content_json));
    for (const parameters of [{ ...content.settings.parameters, hidden: 1 }, { duration_s: 0.2 }, { ...content.settings.parameters, amplitude: -0.1 }, { ...content.settings.parameters, amplitude: "0.5" }, { ...content.settings.parameters, sample_rate: 44100.5 }, { ...content.settings.parameters, bit_depth: 17 }, { ...content.settings.parameters, duration_s: 3600, sample_rate: 192000, bit_depth: 32 }]) {
      const text = JSON.stringify({ ...content, settings: { ...content.settings, parameters } });
      await expect(parseExperienceProject(await wire(text))).rejects.toThrow();
    }
    const noise = vectors.projects.find(row => row.generator === "noise")!;
    const noisy = parseStudioProjectContent(JSON.parse(noise.portable.content_json));
    await expect(parseExperienceProject(await wire(JSON.stringify({ ...noisy, settings: { ...noisy.settings, parameters: { ...noisy.settings.parameters, color: "future" } } })))).rejects.toThrow();
    const chaos = vectors.projects.find(row => row.generator === "chaos")!;
    const chaotic = parseStudioProjectContent(JSON.parse(chaos.portable.content_json));
    await expect(parseExperienceProject(await wire(JSON.stringify({ ...chaotic, settings: { ...chaotic.settings, parameters: { ...chaotic.settings.parameters, attractor_type: "future" } } })))).rejects.toThrow();
    await expect(parseExperienceProject(await wire(original.content_json.replace('"phase_offset":0.0', '"phase_offset":0')))).rejects.toThrow(/canonical/);
    await expect(parseExperienceProject(await wire(JSON.stringify(JSON.parse(original.content_json), null, 2)))).rejects.toThrow(/canonical/);
    await expect(parseExperienceProject({ ...original, extra: "private" })).rejects.toThrow();
    const extra = { ...content, extra: "private" }; await expect(parseExperienceProject(await wire(JSON.stringify(extra)))).rejects.toThrow();
    const settings = { ...content, settings: { ...content.settings, extra: "private" } }; await expect(parseExperienceProject(await wire(JSON.stringify(settings)))).rejects.toThrow();
  });
  it("retains Python-compatible Unicode titles including a meaningful BOM", () => {
    const content = parseStudioProjectContent(JSON.parse(vectors.projects[0].portable.content_json));
    expect(parseStudioProjectContent({ ...content, title: "\u0085 original \u0085" }).title).toBe("original");
    expect(parseStudioProjectContent({ ...content, title: "\ufefforiginal\ufeff" }).title).toBe("\ufefforiginal\ufeff");
    expect(() => parseStudioProjectContent({ ...content, title: "\u0085" })).toThrow();
  });
});

it("matches original Python stripping before the visible-title control check", () => {
  const content = parseStudioProjectContent(JSON.parse(vectors.projects[0].portable.content_json));
  expect(parseStudioProjectContent({ ...content, title: "\t\u001coriginal\u001f\r" }).title).toBe("original");
  expect(() => parseStudioProjectContent({ ...content, title: "original\u001ctitle" })).toThrow();
});
