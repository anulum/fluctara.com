// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Exact portable project semantics and normalized numeric identity
import { experienceRecord, experienceFloat } from "./experience-bundle-wire";
import { studioCanonicalObject } from "./studio-export-digest";
import { parsePortableStudioProject, parseStudioDocument, type PortableStudioProject, type StudioDocument } from "./studio-projects";
/** Require effective known six-generator settings, not a silent unknown-parameter downgrade. */
function verifyGenerator(content: Extract<StudioDocument, { schema_version: "fluctara.studio-project.v1" }>): void {
  const shared = ["duration_s", "sample_rate", "bit_depth"];
  const fields: Readonly<Record<string, readonly string[]>> = { binaural: ["carrier_hz", "beat_hz", "amplitude", "phase_offset"], isochronic: ["carrier_hz", "pulse_hz", "amplitude", "duty_cycle", "edge_samples"], noise: ["color", "amplitude", "seed"], chaos: ["attractor_type", "dt"], "binaural/chaos": ["carrier_hz", "beat_hz", "amplitude", "phase_offset", "chaos_type", "chaos_intensity"], "isochronic/chaos": ["carrier_hz", "pulse_hz", "amplitude", "duty_cycle", "edge_samples", "chaos_type", "chaos_intensity"] };
  const values = content.settings.parameters, optional = content.settings.generator === "chaos" && Object.hasOwn(values, "initial_state") ? ["initial_state"] : [];
  experienceRecord(values, [...shared, ...fields[content.settings.generator], ...optional]);
  const bounds: Readonly<Record<string, readonly [number, number]>> = { duration_s: [0.1, 3600], sample_rate: [8000, 192000], carrier_hz: [20, 20000], beat_hz: [0.1, 100], pulse_hz: [0.1, 100], amplitude: [0, 1], duty_cycle: [0, 1], edge_samples: [0, 4410], chaos_intensity: [0, 1], dt: [0.0001, 1], seed: [0, Number.MAX_SAFE_INTEGER] };
  const attractors = ["lorenz", "rossler", "chen", "sprott", "chua", "halvorsen", "thomas", "aizawa"];
  for (const [key, value] of Object.entries(values)) {
    if (key === "initial_state") continue; // The original strict project reader owns the exact finite vector.
    if (key === "color" || key === "attractor_type" || key === "chaos_type") {
      if (typeof value !== "string" || !(key === "color" ? ["white", "pink", "brown", "blue", "violet"] : attractors).includes(value)) throw new Error("Unsupported experience generator choice.");
    } else {
      if (typeof value !== "number" || !Number.isFinite(value) || (Object.hasOwn(bounds, key) && (value < bounds[key][0] || value > bounds[key][1])) || (["sample_rate", "edge_samples", "seed", "bit_depth"].includes(key) && !Number.isSafeInteger(value)) || (key === "bit_depth" && ![16, 24, 32].includes(value))) throw new Error("Unsupported experience generator parameters.");
    }
  }
  if (Math.max(1, Math.floor(Number(values.sample_rate) * Number(values.duration_s))) * 2 * (Number(values.bit_depth) / 8) > 0xffffffff - 36) throw new Error("Experience generator exceeds its original WAV bound.");
}
/** Portable project read from an experience file, with its hashed text and the document parsed from it. */
export interface ParsedExperienceProject {
  /** Portable record exactly as stored in the file; its content text is the hashed form. */
  portable: PortableStudioProject;
  /** Studio document parsed from the portable record's content text. */
  content: StudioDocument;
}
/** Parse exact portable fields and original closed project variants without rewriting hashed text. */
export async function parseExperienceProject(value: unknown): Promise<ParsedExperienceProject> {
  const portable = await parsePortableStudioProject(experienceRecord(value, ["schema_version", "content_json", "sha256"]));
  const raw: unknown = JSON.parse(portable.content_json), content = parseStudioDocument(raw);
  if (content.schema_version === "fluctara.studio-project.v1") {
    experienceRecord(raw, ["schema_version", "title", "settings", "source_refs"]);
    const settings = experienceRecord(raw, ["schema_version", "title", "settings", "source_refs"]).settings;
    experienceRecord(settings, ["generator_schema", "generator", "parameters"]);
    verifyGenerator(content);
  }
  if (canonicalExperienceProject(content) !== portable.content_json) throw new Error("Experience project is not canonical or differs from normalized renderer settings.");
  return { portable, content };
}

/** Encode supported normalized project content exactly as the original native portable owner. */
export function canonicalExperienceProject(content: StudioDocument): string {
  const object = studioCanonicalObject;
  if (content.schema_version === "fluctara.studio-project.v1") {
    const parameters = object(Object.fromEntries(Object.entries(content.settings.parameters).map(([key, value]) => [key,
      typeof value === "string" ? JSON.stringify(value) : typeof value === "number" ? ["sample_rate", "bit_depth", "edge_samples", "seed"].includes(key) ? JSON.stringify(value) : experienceFloat(value) : `[${value.map(experienceFloat).join(",")}]`])));
    return object({ schema_version: JSON.stringify(content.schema_version), title: JSON.stringify(content.title), settings: object({ generator_schema: JSON.stringify(content.settings.generator_schema), generator: JSON.stringify(content.settings.generator), parameters }), source_refs: `[${content.source_refs.map(reference => object(Object.fromEntries(Object.entries(reference).map(([key, value]) => [key, JSON.stringify(value)])))).join(",")}]` });
  }
  return object({ schema_version: JSON.stringify(content.schema_version), title: JSON.stringify(content.title), sample_rate_hz: JSON.stringify(content.sample_rate_hz), master_volume: experienceFloat(content.master_volume), loop: JSON.stringify(content.loop),
    scenes: `[${content.scenes.map(scene => object({ id: JSON.stringify(scene.id), label: JSON.stringify(scene.label), duration_frames: JSON.stringify(scene.duration_frames), transition_frames: JSON.stringify(scene.transition_frames), transition_curve: JSON.stringify(scene.transition_curve), muted: JSON.stringify(scene.muted), solo: JSON.stringify(scene.solo), body: object(Object.fromEntries(Object.entries(scene.body).map(([key, value]) => [key, typeof value === "number" ? experienceFloat(value) : JSON.stringify(value)]))), volume: `[${scene.volume.map(point => object({ frame: JSON.stringify(point.frame), value: experienceFloat(point.value), rule: JSON.stringify(point.rule) })).join(",")}]` })).join(",")}]`,
    markers: `[${content.markers.map(marker => object({ id: JSON.stringify(marker.id), frame: JSON.stringify(marker.frame), label: JSON.stringify(marker.label) })).join(",")}]` });
}
