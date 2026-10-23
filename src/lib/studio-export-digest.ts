// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Canonical frozen export manifest integrity
import type { StudioAudioExportManifest, StudioExportSettings } from "./studio-export-contract";

/**
 * Assemble compact object JSON in Python's Unicode key order.
 * UTF-8 byte ordering preserves code-point order, including supplementary characters.
 * Values are already encoded JSON; manual assembly preserves numeric-looking key order.
 * @param fields Exact own field names and encoded JSON values.
 * @returns Compact sorted object JSON without altering encoded values.
 */
export function studioCanonicalObject(fields: Readonly<Record<string, string>>): string {
  const order = (name: string) => Array.from(new TextEncoder().encode(name),
    byte => String.fromCharCode(byte)).join("");
  const keys = Object.keys(fields).sort((left, right) => order(left) < order(right) ? -1 : 1);
  return `{${keys.map(key => `${JSON.stringify(key)}:${fields[key]}`).join(",")}}`;
}

/**
 * Encode the manifest's flat scalar records using validated integer and string values.
 * @param fields Strictly decoded quality, portable envelope or toolchain fields.
 * @returns Compact canonical object JSON with scalar escaping preserved.
 */
function canonicalScalars(fields: Readonly<Record<string, string | number>>): string {
  return studioCanonicalObject(Object.fromEntries(Object.entries(fields).map(
    ([key, value]) => [key, JSON.stringify(value)],
  )));
}

/**
 * Encode an original audio or explicit audiovisual settings variant without adding fields.
 * @param settings Validated quality and, for audiovisual output, exact integer video settings.
 * @returns Compact sorted JSON preserving cue order and the original audio contract.
 */
export function studioExportSettingsJson(settings: StudioExportSettings): string {
  if (settings.format !== "audiovisual") return canonicalScalars({ ...settings });
  return studioCanonicalObject({ format: JSON.stringify(settings.format), bit_depth: JSON.stringify(settings.bit_depth), cycles: JSON.stringify(settings.cycles),
    video: studioCanonicalObject({ width: JSON.stringify(settings.video.width), height: JSON.stringify(settings.video.height),
      frame_rate: canonicalScalars({ ...settings.video.frame_rate }), scenes: `[${settings.video.scenes.map(cue => canonicalScalars({ ...cue })).join(",")}]` }) });
}

/**
 * Hash a verified manifest with the backend's compact sorted UTF-8 representation.
 * The manifest domain contains integers, strings and records; portable content stays opaque.
 * @param manifest Strictly decoded complete frozen rendering declaration.
 * @returns Lowercase SHA-256 matching the backend's manifest identity.
 */
export async function studioExportManifestDigest(manifest: StudioAudioExportManifest): Promise<string> {
  const renderer = studioCanonicalObject({
    renderer: JSON.stringify(manifest.renderer.renderer),
    source_sha256: JSON.stringify(manifest.renderer.source_sha256),
    dependency_sha256: JSON.stringify(manifest.renderer.dependency_sha256),
    toolchain: canonicalScalars(manifest.renderer.toolchain),
  });
  const wire = studioCanonicalObject({
    schema_version: JSON.stringify(manifest.schema_version),
    project_id: JSON.stringify(manifest.project_id), revision: JSON.stringify(manifest.revision),
    portable: canonicalScalars({ ...manifest.portable }), settings: studioExportSettingsJson(manifest.settings),
    renderer, sample_rate_hz: JSON.stringify(manifest.sample_rate_hz),
    frame_count: JSON.stringify(manifest.frame_count), channels: JSON.stringify(manifest.channels),
  });
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(wire)));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}
