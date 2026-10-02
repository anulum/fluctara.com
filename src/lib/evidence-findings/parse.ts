// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Admission of actual evidence finding responses
import { actions, adherenceStates, bases, concerns, directions, kinds, lifecycles, missingnessStates, referenceKeys, sourceTypes } from "./contracts";
import type { Aggregate, Content, Export, Finding, GraphSource, Impact, Integrity, Reference } from "./contracts";

function refuse(): never { throw new Error("Invalid evidence findings response"); }
function object(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) refuse();
  return value as Record<string, unknown>;
}
function string(value: unknown, pattern: RegExp = /^[^\x00-\x1f\x7f-\x9f]{1,128}$/u): string {
  if (typeof value !== "string" || !pattern.test(value)) refuse();
  return value;
}
function digest(value: unknown): string { return string(value, /^sha256:[0-9a-f]{64}$/); }
function mac(value: unknown): string { return string(value, /^[0-9a-f]{64}$/); }
function subject(value: unknown): string { return string(value, /^subject:[0-9a-f]{32}$/); }
function count(value: unknown, minimum: number, maximum: number): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < minimum || value > maximum) refuse();
  return value;
}
function boolean(value: unknown): boolean { if (typeof value !== "boolean") refuse(); return value; }
function code<const T extends readonly string[]>(value: unknown, choices: T): T[number] {
  if (typeof value !== "string" || !choices.includes(value)) refuse();
  return value;
}
function array(value: unknown, maximum: number): unknown[] {
  if (!Array.isArray(value) || value.length > maximum) refuse();
  return value;
}
function optional<T>(value: unknown, parse: (value: unknown) => T): T | null { return value === null ? null : parse(value); }
function timestamp(value: unknown): string {
  const result = string(value, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/);
  const date = result.slice(0, 10);
  if (!Number.isFinite(Date.parse(result)) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) refuse();
  return result;
}
function reference(value: unknown): Reference { const row = object(value); return { object_id: string(row.object_id), version: string(row.version) }; }

/** Admit complete descriptive content, preserving nullable links and semantic constraints.
 * @param value Untrusted wire content or submitted form projection.
 * @returns Only documented bounded fields; no extra identifying content is copied.
 * @throws A fixed refusal for unsupported, malformed or inconsistent content.
 */
export function parseContent(value: unknown): Content {
  const row = object(value), source = object(row.source), graph = object(row.evidence_graph), observation = object(row.observation);
  const kind = code(row.kind, kinds), direction = code(observation.direction, directions), adherence = code(observation.adherence, adherenceStates);
  const contradicts = optional(row.contradicts_finding_id, string);
  if ((kind === "contradictory_replication") !== (contradicts !== null)
    || (kind === "non_adherence" && adherence !== "non_adherent")
    || (kind === "null_result" && direction !== "null")) refuse();
  const refs = Object.fromEntries(referenceKeys.map((key) => [key, optional(row[key], reference)])) as Record<typeof referenceKeys[number], Reference | null>;
  return { ...refs, subject_ref: subject(row.subject_ref), kind, basis: code(row.basis, bases), concern_level: code(row.concern_level, concerns),
    occurred_at: timestamp(row.occurred_at), contradicts_finding_id: contradicts,
    source: { ...reference(source), source_type: code(source.source_type, sourceTypes), sha256: digest(source.sha256) },
    evidence_graph: { graph_id: string(graph.graph_id), revision: count(graph.revision, 1, 2 ** 31 - 1), sha256: digest(graph.sha256) },
    observation: { direction, adherence, missingness: code(observation.missingness, missingnessStates),
      unit: optional(observation.unit, string), expected_category: optional(observation.expected_category, string), observed_category: optional(observation.observed_category, string),
      reason_code: string(observation.reason_code), affects_prespecified_endpoint: boolean(observation.affects_prespecified_endpoint) } };
}

/** Admit one complete finding, optionally requiring the exact requested identity.
 * @param value Untrusted HTTP response.
 * @param expected Exact finding ID when the request names one.
 * @returns Bounded source-labelled revision; MACs remain server receipts.
 * @throws A fixed refusal on schema, identity, lineage or content mismatch.
 */
export function parseFinding(value: unknown, expected?: string): Finding {
  const row = object(value), finding_id = string(row.finding_id), revision = count(row.revision, 1, 2 ** 31 - 1);
  const previous = optional(row.previous_revision_sha256, digest), reason = optional(row.correction_reason, string);
  if (row.schema !== "fluctara.evidence-finding.v1" || (expected !== undefined && expected !== finding_id)
    || (revision === 1) !== (previous === null) || (revision === 1) !== (reason === null)) refuse();
  return { ...parseContent(row), schema: "fluctara.evidence-finding.v1", finding_id, revision, operator_id: string(row.operator_id),
    recorded_at: timestamp(row.recorded_at), previous_revision_sha256: previous, previous_revision_mac: mac(row.previous_revision_mac),
    correction_reason: reason, lifecycle: code(row.lifecycle, lifecycles), finding_sha256: digest(row.finding_sha256), revision_mac: mac(row.revision_mac) };
}

/** Admit a bounded current list; duplicate IDs cannot masquerade as separate findings. */
export function parseFindings(value: unknown): Finding[] {
  const rows = array(value, 200).map((row) => parseFinding(row));
  if (new Set(rows.map((row) => row.finding_id)).size !== rows.length) refuse();
  return rows;
}

/** Admit complete chronological history for the exact requested finding. */
export function parseHistory(value: unknown, id: string): Finding[] {
  const rows = array(value, 256).map((row) => parseFinding(row, id));
  if (rows.length === 0) refuse();
  for (const [index, row] of rows.entries()) {
    if (row.revision !== index + 1 || (index > 0 && (row.previous_revision_sha256 !== rows[index - 1].finding_sha256
      || row.previous_revision_mac !== rows[index - 1].revision_mac))) refuse();
  }
  return rows;
}

/** Admit only actual graph source-selection fields, retaining missing/withdrawn state. */
export function parseGraph(value: unknown, expected?: string): GraphSource {
  const envelope = object(value), row = object(envelope.graph), graph_id = string(row.graph_id);
  if (row.schema !== "fluctara.evidence-graph.v1" || row.causal_conclusion !== "not_inferred" || (expected !== undefined && expected !== graph_id)) refuse();
  const objects = array(row.objects, 256).map((value) => {
    const item = object(value), state = code(item.state, ["present", "missing", "withdrawn"] as const), d = optional(item.digest, digest);
    if ((state === "missing") !== (d === null)) refuse();
    return { ...reference(item), kind: code(item.kind, ["profile", "context", "programme", "protocol_package", "compiler_run", "setup_qualification", "delivery_receipt", "measure", "outcome", "adverse_event", "consent", "claim_state"] as const), state, digest: d };
  });
  if (objects.length === 0 || new Set(objects.map((o) => o.object_id)).size !== objects.length) refuse();
  return { graph_id, revision: count(row.revision, 1, 2 ** 31 - 1), sha256: digest(envelope.revision_digest), subject_ref: subject(row.subject_ref), objects };
}

/** Admit a bounded owned source list, rejecting ambiguous duplicate graph identities. */
export function parseGraphs(value: unknown): GraphSource[] {
  const rows = array(value, 200).map((row) => parseGraph(row));
  if (new Set(rows.map((row) => row.graph_id)).size !== rows.length) refuse();
  return rows;
}

/** Admit only read-only proposed actions; a mutation authority cannot be promoted. */
export function parseImpact(value: unknown): Impact {
  const row = object(value);
  if (row.mutation_authority !== "none") refuse();
  return { finding_ids: array(row.finding_ids, 5000).map((v) => string(v)), actions: array(row.actions, actions.length).map((v) => code(v, actions)), mutation_authority: "none" };
}

/** Admit privacy suppression exactly; hidden values cannot become fake zero counts. */
export function parseAggregate(value: unknown): Aggregate {
  const row = object(value), minimum = count(row.minimum_distinct_subjects, 5, 100), suppressed = boolean(row.suppressed);
  const total = optional(row.total_findings, (v) => count(v, 0, 5000)), subjects = optional(row.total_distinct_subjects, (v) => count(v, 0, 5000));
  const cells = array(row.cells, 5000).map((value) => {
    const item = object(value), hidden = boolean(item.suppressed);
    const n = optional(item.finding_count, (v) => count(v, 0, 5000)), s = optional(item.distinct_subjects, (v) => count(v, 0, 5000));
    const proportion = item.proportion;
    if (proportion !== null && (typeof proportion !== "number" || !Number.isFinite(proportion) || proportion < 0 || proportion > 1)) refuse();
    const protocol = optional(item.protocol_version, string), setup = optional(item.setup_version, string);
    if (hidden ? [protocol, setup, n, s, proportion].some((v) => v !== null)
      : n === null || s === null || proportion === null || s < minimum || s > n || total === null || subjects === null || n > total || s > subjects) refuse();
    return { kind: code(item.kind, kinds), protocol_version: protocol, setup_version: setup, suppressed: hidden, finding_count: n, distinct_subjects: s, proportion };
  });
  if (suppressed ? total !== null || subjects !== null || cells.length !== 0
    : total === null || subjects === null || subjects < minimum || subjects > total) refuse();
  return { minimum_distinct_subjects: minimum, suppressed, total_findings: total, total_distinct_subjects: subjects, cells };
}

/** Admit an actual server integrity receipt for the requested identity. */
export function parseIntegrity(value: unknown, id: string): Integrity {
  const row = object(value);
  if (row.finding_id !== id || row.valid !== true) refuse();
  return { finding_id: id, valid: true, verified_revisions: count(row.verified_revisions, 1, 256), head_sha256: digest(row.head_sha256) };
}

/** Admit an owner export whose bounded complete history agrees with its identity. */
export function parseExport(value: unknown, id: string): Export {
  const row = object(value);
  if (row.finding_id !== id) refuse();
  return { finding_id: id, history: parseHistory(row.history, id) };
}
