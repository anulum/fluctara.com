// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Governed procedural ambient catalogue and lifecycle refresh

import { authenticatedFetch } from "../api";
import { refusalText } from "../failure-text";
import type { AmbientKind, AmbientSource } from "./contracts";
import { isApprovedForListening } from "./listening-approval";

/** Generator identifier shared across all repository-owned procedural sources. */
export const PROCEDURAL_GENERATOR_VERSION = "fluctara-procedural-environment-v1" as const;

/** Horizon tier distinguishing 30-minute standard and 8-hour extended releases. */
export type AmbientHorizon = "standard_30m" | "extended_8h";

/** Catalogue entry surfacing active procedural textures and unavailable history. */
export interface AmbientCatalogueEntry {
  /** Unique `source_id@version` selector key. */
  readonly key: string;
  /** Concise human-readable control label. */
  readonly label: string;
  /** Full descriptive title of the procedural texture. */
  readonly title: string;
  /** Current server/pinned availability state. */
  readonly lifecycle: "active" | "withdrawn" | "superseded";
  /** Approved timeline horizon tier (`30 min` or `8 h`). */
  readonly horizon: AmbientHorizon;
  /** Immutable wire-contract source descriptor. */
  readonly source: AmbientSource;
}

const STANDARD_SPECS: readonly {
  readonly kind: AmbientKind;
  readonly label: string;
  readonly title: string;
  readonly seed: string;
  readonly sha100: string;
  readonly sha110: string;
}[] = [
  {
    kind: "rain",
    label: "Rain",
    title: "Gentle procedural rain",
    seed: "2703024129",
    sha100: "440a65608a664ed241fb6c4d02f4e13c996a2e92bb3a3aed918cb7bfe4a5ccd2",
    sha110: "9dc4e95e43fdfca2d024a780b52f345cebd753470661a88b68b2ba375c2dae20",
  },
  {
    kind: "forest",
    label: "Forest",
    title: "Gentle procedural forest texture",
    seed: "2703024130",
    sha100: "39155e52bead16fcaadaa78a1873b088a9e4dbde506909ba55167ef02c373c9d",
    sha110: "7adb3855deced1bf8d34666f3137ae5bcc674dde0f8b17d742bfe2f7ef9826df",
  },
  {
    kind: "stream",
    label: "Stream",
    title: "Gentle procedural stream",
    seed: "2703024131",
    sha100: "ca6e583cbf4d8986e9b8cb24a93897956d9f1a8ebe3d23298fdff714315aeb3d",
    sha110: "f9d61f92df2d2c2c694fe866ceb273ca99c722a552c7f57ed4a1297475f06f48",
  },
  {
    kind: "ocean",
    label: "Ocean",
    title: "Gentle procedural ocean swell",
    seed: "2703024132",
    sha100: "282993e04705c1f99eadd2ca319fc7e5ce08eff4f88b8100f7f0f32a8090cec6",
    sha110: "094b9814fc35b7044d0cb44c5049c5be2c11c6b613bb1c905f47efe478669682",
  },
  {
    kind: "wind",
    label: "Wind",
    title: "Gentle procedural wind",
    seed: "2703024133",
    sha100: "c3bb5a1907565c9f35f5f7014b39d410febea9d41deae8b1313b7ad2c491ca88",
    sha110: "fdcc8db728da9fbe90943f10056c9df0b2bad918e42a278bcf9b6c12a8b3d58f",
  },
  {
    kind: "fire",
    label: "Fire",
    title: "Gentle procedural hearth texture",
    seed: "2703024134",
    sha100: "934e284a0845befbb6acefa05bdeeb9233edb6d845019c9c6b15347d931bf3e7",
    sha110: "171cc3bb10ac172a1689a902ee098455c38866d0f6f35acb95385c0a8de5bb17",
  },
  {
    kind: "night",
    label: "Night",
    title: "Gentle procedural night texture",
    seed: "2703024135",
    sha100: "118fee8d5db026d8411d872776454072a72fa027260405d3cb3622b01621adcc",
    sha110: "bb8f0f83666f9c41ce7a67ea5137a138f0cf1a189a4c0966a789a053da6bffb9",
  },
];

/**
 * Lifecycle of a pinned procedural version in the application.
 *
 * Only a version approved for listening is `active`. The procedural `1.0.0` and `1.1.0`
 * textures are not approved, so the application lists them as `withdrawn`.
 */
function listeningLifecycle(sourceId: string, sourceVersion: string): "active" | "withdrawn" {
  return isApprovedForListening({ source_id: sourceId, source_version: sourceVersion })
    ? "active"
    : "withdrawn";
}

/** Pinned first-party procedural catalogue (`1.0.0`, `1.1.0` and withdrawn `0.9.0`). */
export const PINNED_AMBIENT_CATALOGUE: readonly AmbientCatalogueEntry[] = [
  ...STANDARD_SPECS.map(
    (spec): AmbientCatalogueEntry => ({
      key: `procedural-gentle-${spec.kind}@1.0.0`,
      label: spec.label,
      title: spec.title,
      lifecycle: listeningLifecycle(`procedural-gentle-${spec.kind}`, "1.0.0"),
      horizon: "standard_30m",
      source: {
        source_id: `procedural-gentle-${spec.kind}`,
        source_version: "1.0.0",
        kind: spec.kind,
        seed: spec.seed,
        generator_version: PROCEDURAL_GENERATOR_VERSION,
        approved_use_window_seconds: 1800,
        source_manifest_sha256: spec.sha100,
      },
    }),
  ),
  ...STANDARD_SPECS.map(
    (spec): AmbientCatalogueEntry => ({
      key: `procedural-gentle-${spec.kind}@1.1.0`,
      label: `${spec.label} (8 h)`,
      title: `${spec.title} · 8 h continuous`,
      lifecycle: listeningLifecycle(`procedural-gentle-${spec.kind}`, "1.1.0"),
      horizon: "extended_8h",
      source: {
        source_id: `procedural-gentle-${spec.kind}`,
        source_version: "1.1.0",
        kind: spec.kind,
        seed: spec.seed,
        generator_version: PROCEDURAL_GENERATOR_VERSION,
        approved_use_window_seconds: 28800,
        source_manifest_sha256: spec.sha110,
      },
    }),
  ),
  {
    key: "procedural-gentle-rain@0.9.0",
    label: "Rain (v0.9.0 — unavailable)",
    title: "Gentle procedural rain (withdrawn release 0.9.0)",
    lifecycle: "withdrawn",
    horizon: "standard_30m",
    source: {
      source_id: "procedural-gentle-rain",
      source_version: "0.9.0",
      kind: "rain",
      seed: "2703024129",
      generator_version: PROCEDURAL_GENERATOR_VERSION,
      approved_use_window_seconds: 1800,
      source_manifest_sha256: "0".repeat(64),
    },
  },
];

/** Return all active `AmbientSource` descriptors for preference validation. */
export function activeAmbientSources(
  entries: readonly AmbientCatalogueEntry[] = PINNED_AMBIENT_CATALOGUE,
): AmbientSource[] {
  return entries
    .filter((entry) => entry.lifecycle === "active")
    .map((entry) => ({ ...entry.source }));
}

/**
 * Refresh lifecycle states from `/api/v1/audio/soundscape-library` without inventing hashes.
 *
 * Only pinned entries with known cryptographic `source_manifest_sha256` digests can remain
 * selectable; any entry reported as `withdrawn` or `superseded` by the server is marked
 * unavailable immediately. The server can withdraw an entry but never re-activate one the
 * pinned catalogue withdraws, so a version not approved for listening stays unavailable.
 */
export async function fetchAmbientCatalogue(
  signal?: AbortSignal,
): Promise<AmbientCatalogueEntry[]> {
  const response = await authenticatedFetch(
    "/api/v1/audio/soundscape-library?include_withdrawn=true&include_extended=true",
    { method: "GET", cache: "no-store", signal },
  );
  if (!response.ok) {
    throw new Error(`The ambient sounds could not be loaded. ${refusalText(response.status)}`);
  }
  const body = (await response.json()) as { sources?: unknown };
  if (!Array.isArray(body.sources)) {
    throw new Error("Invalid ambient catalogue payload");
  }
  const serverLifecycles = new Map<string, "active" | "withdrawn" | "superseded">();
  for (const item of body.sources) {
    if (typeof item === "object" && item !== null) {
      const rec = item as Record<string, unknown>;
      if (
        typeof rec.source_id === "string" &&
        typeof rec.version === "string" &&
        (rec.lifecycle === "active" ||
          rec.lifecycle === "withdrawn" ||
          rec.lifecycle === "superseded")
      ) {
        serverLifecycles.set(`${rec.source_id}@${rec.version}`, rec.lifecycle);
      }
    }
  }
  return PINNED_AMBIENT_CATALOGUE.map((entry) => {
    const server = serverLifecycles.get(entry.key) ?? "withdrawn";
    const lifecycle = entry.lifecycle === "active" ? server : entry.lifecycle;
    return { ...entry, lifecycle };
  });
}
