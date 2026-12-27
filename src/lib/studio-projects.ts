// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Workspace reference wire validation
import { authenticatedFetch } from "./api";
import { refusalText } from "./failure-text";
import { parseStudioTimeline, StudioTimelineRefusal, type StudioTimelineContent } from "./studio-timeline";
import { GENERATORS } from "./generators";
import { parseWorkspaceReference, WorkspaceReferenceRefusal, type WorkspaceReference } from "./workspace-reference";

/** Scalar generator setting or an exact three-coordinate chaos initial state. */
export type StudioParameter = number | string | readonly [number, number, number];

/** Saved portable settings; backend models remain authoritative for renderer bounds. */
export interface StudioSettings {
  /** Generator catalogue contract the settings were written against. */
  readonly generator_schema: "audio-generators.v1";
  /** Generator endpoint, one of the Studio generators. */
  readonly generator: string;
  /** Request parameters keyed by name, including duration, sample rate and bit depth. */
  readonly parameters: Readonly<Record<string, StudioParameter>>;
}

/** Versioned project content, independent of owner and mutable head. */
export interface StudioProjectContent {
  /** Project content contract version. */
  readonly schema_version: "fluctara.studio-project.v1";
  /** Title shown in the project library. */
  readonly title: string;
  /** Generator and its saved parameters. */
  readonly settings: StudioSettings;
  /** Pinned workspace sources the project links to; linking does not authorise rendering them. */
  readonly source_refs: readonly WorkspaceReference[];
}

/** One server-committed revision; an attempt number never substitutes for revision. */
export type StudioDocument = StudioProjectContent | StudioTimelineContent;

/** A revision whose supported content type is explicit to its editor. */
export interface StudioProjectRevision<Content extends StudioDocument = StudioProjectContent> {
  /** Server-assigned project identifier, `studio-` followed by 32 hex digits. */
  readonly project_id: string;
  /** Positive revision number the server committed. */
  readonly revision: number;
  /** Content exactly as committed in this revision. */
  readonly content: Content;
  /** SHA-256 of the committed canonical content. */
  readonly sha256: string;
}

/** Exact serialized UTF-8 content is retained to avoid cross-language number formatting. */
export interface PortableStudioProject {
  /** Portable export contract version. */
  readonly schema_version: "fluctara.studio-export.v1" | "fluctara.studio-export.v2";
  /** Exact serialised project content. */
  readonly content_json: string;
  /** SHA-256 of `content_json` as UTF-8 bytes. */
  readonly sha256: string;
}

/** A deliberate project validation refusal whose text is intended for the caller. */
export class StudioProjectRefusal extends Error {}

/** Preserve HTTP status for conflict, authentication and unavailable-storage UI states. */
export class StudioProjectError extends StudioProjectRefusal {
  /** HTTP status the project route returned. */
  readonly status: number;

  /** @param status HTTP status the project route returned. */
  constructor(status: number) {
    super(status === 409 ? "This project changed elsewhere. Reload it before saving."
      : status === 503 ? "Project storage is unavailable. Your draft is still here."
      : status === 401 ? "Sign in again to access your projects."
      : status === 404 ? "This project is no longer available."
      : `The project request did not succeed. ${refusalText(status)}`);
    this.status = status;
  }
}

/** Display only explicitly authored refusals, using the caller's fixed text for incidental faults. */
export function studioProjectMessage(failure: unknown, fallback: string): string {
  return failure instanceof StudioProjectRefusal || failure instanceof StudioTimelineRefusal || failure instanceof WorkspaceReferenceRefusal
    ? failure.message : fallback;
}

const base = "/api/v1/studio/projects";
const digest = /^[0-9a-f]{64}$/;
/** Refuse non-object wire values before inspecting project fields. */
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new StudioProjectRefusal("Invalid project document.");
  return value as Record<string, unknown>;
}
/** Decode an exactly representable positive server revision. */
function positive(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) throw new StudioProjectRefusal("Invalid project revision.");
  return value;
}

/** Match Python's Unicode code-point bounds and refuse lone UTF-16 surrogates. */
function portableText(value: unknown, maximum: number): value is string {
  return typeof value === "string" && Array.from(value).length <= maximum && !/[\uD800-\uDFFF]/u.test(value);
}

/** Refuse incompatible or malformed content before it can replace the visible editor. */
export function parseStudioProjectContent(value: unknown): StudioProjectContent {
  const content = object(value);
  const settings = object(content.settings);
  const parameters = object(settings.parameters);
  const title = typeof content.title === "string" ? content.title.replace(/^[\p{White_Space}\u001c-\u001f]+|[\p{White_Space}\u001c-\u001f]+$/gu, "") : "";
  if (content.schema_version !== "fluctara.studio-project.v1" ||
      !portableText(content.title, 160) || !title || /[\u0000-\u001F]/u.test(title) ||
      settings.generator_schema !== "audio-generators.v1" ||
      typeof settings.generator !== "string" || !GENERATORS.some((g) => g.endpoint === settings.generator) ||
      !Array.isArray(content.source_refs) || content.source_refs.length > 32 ||
      !Object.keys(parameters).length || Object.keys(parameters).length > 64) throw new StudioProjectRefusal("Unsupported project document.");
  const scalars: Record<string, StudioParameter> = {};
  for (const [key, scalar] of Object.entries(parameters)) {
    if (!key || !portableText(key, 128)) throw new StudioProjectRefusal("Invalid project parameter.");
    let value: StudioParameter;
    if (Array.isArray(scalar)) {
      if (key !== "initial_state" || scalar.length !== 3 || !scalar.every(portableNumber)) {
        throw new StudioProjectRefusal("Invalid initial-state coordinates.");
      }
      value = Object.freeze([scalar[0], scalar[1], scalar[2]] as [number, number, number]);
    } else {
      if (!portableNumber(scalar) && !portableText(scalar, 256)) {
        throw new StudioProjectRefusal("Invalid project parameter.");
      }
      value = scalar;
    }
    Object.defineProperty(scalars, key, { value, enumerable: true, configurable: true, writable: true });
  }
  return { schema_version: "fluctara.studio-project.v1", title,
    settings: { generator_schema: "audio-generators.v1", generator: settings.generator, parameters: scalars },
    source_refs: content.source_refs.map(parseWorkspaceReference) };
}

/** Dispatch only supported content versions, retaining the legacy v1 parser contract. */
export function parseStudioDocument(value: unknown): StudioDocument {
  const content = object(value);
  return content.schema_version === "fluctara.studio-project.v2" ? parseStudioTimeline(value) : parseStudioProjectContent(value);
}

/** Refuse nonfinite or browser-inexact saved numeric values. */
function portableNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && (!Number.isInteger(value) || Number.isSafeInteger(value));
}

/** Decode a server revision without allowing malformed IDs or counters into requests. */
export function parseStudioProjectRevision(value: unknown): StudioProjectRevision<StudioDocument> {
  const row = object(value);
  if (typeof row.project_id !== "string" || !/^studio-[0-9a-f]{32}$/.test(row.project_id) ||
      typeof row.sha256 !== "string" || !digest.test(row.sha256)) throw new StudioProjectRefusal("Invalid stored project.");
  return { project_id: row.project_id, revision: positive(row.revision),
    content: parseStudioDocument(row.content), sha256: row.sha256 };
}

/** Verify the exact portable text and supported shape before accepting an import/export. */
export async function parsePortableStudioProject(value: unknown): Promise<PortableStudioProject> {
  const wire = object(value);
  if ((wire.schema_version !== "fluctara.studio-export.v1" && wire.schema_version !== "fluctara.studio-export.v2") || !portableText(wire.content_json, 65536) || typeof wire.sha256 !== "string" || !digest.test(wire.sha256)) throw new StudioProjectRefusal("Unsupported portable project.");
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(wire.content_json))),
    (byte) => byte.toString(16).padStart(2, "0")).join("");
  if (hash !== wire.sha256) throw new StudioProjectRefusal("Project content does not match its digest.");
  const content = parseStudioDocument(JSON.parse(wire.content_json));
  if ((wire.schema_version === "fluctara.studio-export.v2") !== (content.schema_version === "fluctara.studio-project.v2")) throw new StudioProjectRefusal("Project and envelope versions differ.");
  return { schema_version: wire.schema_version, content_json: wire.content_json, sha256: wire.sha256 };
}

/** Run one abortable request through the shared authenticated project transport. */
async function request(path: `${typeof base}${string}`, method: "GET" | "PUT" | "POST" | "DELETE", signal: AbortSignal, body?: unknown): Promise<unknown> {
  signal.throwIfAborted();
  const response = await authenticatedFetch(path, { method, signal,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  signal.throwIfAborted();
  if (!response.ok) throw new StudioProjectError(response.status);
  const value: unknown = await response.json();
  signal.throwIfAborted();
  return value;
}

/** Use one shared authentication transport and caller-owned retry keys for all project requests. */
export const studioProjects = {
  /** Read one page of the account's projects, newest first, optionally before a project identifier. */
  list: async (signal: AbortSignal, before?: string): Promise<StudioProjectRevision<StudioDocument>[]> => {
    const value = await request(`${base}${before ? "?before=" + encodeURIComponent(before) : ""}`, "GET", signal);
    if (!Array.isArray(value)) throw new StudioProjectRefusal("Invalid project library.");
    return value.map(parseStudioProjectRevision);
  },
  /** Read the current revision of one project. */
  read: async (id: string, signal: AbortSignal): Promise<StudioProjectRevision<StudioDocument>> =>
    parseStudioProjectRevision(await request(`${base}/${encodeURIComponent(id)}`, "GET", signal)),
  /** Create a project, or save a new revision of `previous` only if it is still the latest. */
  save: async <Content extends StudioDocument>(content: Content, key: string, previous: StudioProjectRevision<StudioDocument> | null,
    signal: AbortSignal): Promise<StudioProjectRevision<Content>> => {
    const body = { content, idempotency_key: key };
    const result = parseStudioProjectRevision(previous
      ? await request(`${base}/${encodeURIComponent(previous.project_id)}`, "PUT", signal, { ...body, expected_revision: previous.revision })
      : await request(base, "POST", signal, body));
    if (result.content.schema_version !== content.schema_version) throw new StudioProjectRefusal("Saved project version changed unexpectedly.");
    return result as StudioProjectRevision<Content>;
  },
  /** Download the portable export of one committed revision. */
  export: async (revision: StudioProjectRevision<StudioDocument>, signal: AbortSignal): Promise<PortableStudioProject> => {
    const portable = await parsePortableStudioProject(await request(`${base}/${encodeURIComponent(revision.project_id)}/export?revision=${positive(revision.revision)}`, "GET", signal));
    signal.throwIfAborted();
    return portable;
  },
  /** Create a project from a verified portable export under a caller-owned retry key. */
  import: async (portable: PortableStudioProject, key: string, signal: AbortSignal): Promise<StudioProjectRevision<StudioDocument>> =>
    parseStudioProjectRevision(await request(`${base}/import`, "POST", signal, { portable, idempotency_key: key })),
  /** Delete a project and all its revisions if `revision` is still the latest. */
  delete: async (revision: StudioProjectRevision<StudioDocument>, key: string, signal: AbortSignal): Promise<void> => {
    const value = object(await request(`${base}/${encodeURIComponent(revision.project_id)}`, "DELETE", signal,
      { expected_revision: revision.revision, idempotency_key: key }));
    if (value.project_id !== revision.project_id || value.revision !== revision.revision) throw new StudioProjectRefusal("Unexpected project deletion acknowledgement.");
  },
};
