// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Workspace reference wire validation
/** An authored workspace-contract refusal without parser or transport diagnostics. */
export class WorkspaceReferenceRefusal extends Error {}

/** Existing custody domains; a namespace never grants execution permission. */
export type WorkspaceAuthority = "soundscape" | "cosmic-lab" | "session-history";

/** Immutable domain pointer. Versions and hashes are exact, never latest aliases. */
export interface WorkspaceReference {
  /** Closed wire schema version. */
  readonly schema_version: "fluctara.workspace-reference.v1";
  /** Domain-specific kind, checked against authority. */
  readonly kind: "source" | "project" | "render";
  /** Existing domain custody namespace. */
  readonly authority: WorkspaceAuthority;
  /** Stable domain identity. */
  readonly id: string;
  /** Exact source version, project revision, or original history version 1. */
  readonly version: string;
  /** Lowercase SHA-256 of authority-defined original content. */
  readonly sha256: string;
}

/** Metadata-only inspection; resolution never starts or qualifies output. */
export interface WorkspaceInspection {
  /** Exact supported inspector schema. */
  readonly schema_version: "fluctara.workspace-inspection.v1";
  /** Validated immutable pointer. */
  readonly reference: WorkspaceReference;
  /** Administrative state, independent of evidence maturity. */
  readonly lifecycle: "active" | "withdrawn" | "superseded";
  /** Content category; compiled_ir is not a downloadable audio file. */
  readonly artifact: "procedural_source" | "exploration_revision" | "compiled_ir";
  /** Positive decimal nanoseconds, or null for a project with no implied duration. */
  readonly duration_ns: string | null;
  /** Always false; other authorities govern execution. */
  readonly execution_authorised: false;
}

const kinds = { soundscape: "source", "cosmic-lab": "project", "session-history": "render" } as const;
const artifacts = { soundscape: "procedural_source", "cosmic-lab": "exploration_revision", "session-history": "compiled_ir" } as const;
const identifier = /^[A-Za-z0-9][A-Za-z0-9._:/+-]{0,127}$/;

function record(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).length !== keys.length || keys.some((key) => !Object.hasOwn(value, key))) {
    throw new WorkspaceReferenceRefusal("Invalid workspace contract fields.");
  }
  return value as Record<string, unknown>;
}

/** Validate the actual wire shape and freeze a canonical reference without coercion. */
export function parseWorkspaceReference(value: unknown): WorkspaceReference {
  const row = record(value, ["schema_version", "kind", "authority", "id", "version", "sha256"]);
  if (row.schema_version !== "fluctara.workspace-reference.v1" || typeof row.authority !== "string" ||
      !Object.hasOwn(kinds, row.authority) || typeof row.id !== "string" || !identifier.test(row.id) ||
      typeof row.version !== "string" || !identifier.test(row.version) ||
      typeof row.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(row.sha256)) {
    throw new WorkspaceReferenceRefusal("Unsupported workspace reference.");
  }
  const authority = row.authority as WorkspaceAuthority;
  if (row.kind !== kinds[authority] ||
      (authority === "cosmic-lab" && (!/^[1-9][0-9]*$/.test(row.version) || !Number.isSafeInteger(Number(row.version)))) ||
      (authority === "session-history" && row.version !== "1")) {
    throw new WorkspaceReferenceRefusal("Workspace reference authority or version does not match.");
  }
  return Object.freeze({ schema_version: "fluctara.workspace-reference.v1", kind: kinds[authority],
    authority, id: row.id, version: row.version, sha256: row.sha256 });
}

/** Refuse inconsistent projection metadata and preserve nanoseconds without Number rounding. */
export function parseWorkspaceInspection(value: unknown): WorkspaceInspection {
  const row = record(value, ["schema_version", "reference", "lifecycle", "artifact", "duration_ns", "execution_authorised"]);
  const reference = parseWorkspaceReference(row.reference);
  if (row.schema_version !== "fluctara.workspace-inspection.v1" || row.execution_authorised !== false ||
      (row.lifecycle !== "active" && row.lifecycle !== "withdrawn" && row.lifecycle !== "superseded") ||
      row.artifact !== artifacts[reference.authority] ||
      (reference.authority !== "soundscape" && row.lifecycle !== "active") ||
      (reference.authority === "cosmic-lab" ? row.duration_ns !== null :
        typeof row.duration_ns !== "string" || !/^[1-9][0-9]{0,127}$/.test(row.duration_ns))) {
    throw new WorkspaceReferenceRefusal("Workspace inspection metadata does not match its reference.");
  }
  return Object.freeze({ schema_version: "fluctara.workspace-inspection.v1", reference,
    lifecycle: row.lifecycle, artifact: artifacts[reference.authority],
    duration_ns: row.duration_ns as string | null, execution_authorised: false });
}
