// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Digest-bound evidence comparison wire contract

/** Availability stored with a graph object in one immutable revision. */
export type EvidenceState = "present" | "missing" | "withdrawn";
/** A stage can also lack any recorded source reference. */
export type Availability = EvidenceState | "unavailable";
const CHANGED_FIELDS = new Set([
  "kind", "version", "state", "digest", "recorded_at", "unit_ucum",
  "parameter_status", "parameter_value", "route_ref", "interval",
]);

/** Source-field allowlist shown only to the authenticated graph owner. */
export interface EvidenceValue {
  kind: string;
  version: string;
  state: EvidenceState;
  digest: string | null;
  recorded_at: string;
  unit_ucum: string | null;
  parameter_status: "recorded" | "unavailable";
  route_ref: string | null;
  interval: { start: string; end: string } | null;
}

/** Before/after difference for one stable graph-local object reference. */
export interface EvidenceChange {
  source_ref: string;
  base: EvidenceValue | null;
  target: EvidenceValue | null;
  changed_fields: string[];
  old_evidence_transfer: "not_affected" | "requires_new_evidence";
  qualification_implication: "recheck_required" | "not_assessed";
}

/** Exact two-revision comparison bound to the currently verified graph head. */
export interface EvidenceComparison {
  schema: "fluctara.evidence-comparison.v1";
  base_revision: number;
  base_revision_digest: string;
  target_revision: number;
  target_revision_digest: string;
  current_revision: number;
  current_revision_digest: string;
  causal_conclusion: "not_inferred";
  inference_status: "unavailable";
  source_state_basis: "recorded_graph_only";
  delivery: Record<string, {
    availability: Availability;
    source_refs: string[];
    exact_intervals: { start: string; end: string }[];
    interval_status: "recorded" | "unavailable";
  }>;
  evidence: {
    supports: string[];
    contradicts: string[];
    unavailable: string[];
    adverse_events: string[];
    outcomes: string[];
  };
  objects: EvidenceChange[];
  relations: {
    relation_id: string;
    base: [string, string, string] | null;
    target: [string, string, string] | null;
  }[];
}

/** Anonymised machine-readable diff safe to download without private source fields. */
export interface EvidenceComparisonExport {
  schema: "fluctara.evidence-comparison-export.v1";
  base_revision: number;
  base_revision_digest: string;
  target_revision: number;
  target_revision_digest: string;
  current_revision: number;
  current_revision_digest: string;
  causal_conclusion: "not_inferred";
  inference_status: "unavailable";
  source_state_basis: "recorded_graph_only";
  delivery: Record<string, { availability: Availability; source_count: number; interval_status: "recorded" | "unavailable" }>;
  evidence: { supports: number; contradicts: number; unavailable: number; adverse_events: number; outcomes: number };
  objects: {
    handle: string;
    kind: string;
    changed_fields: string[];
    base_state: EvidenceState | null;
    target_state: EvidenceState | null;
    base_digest: string | null;
    target_digest: string | null;
    old_evidence_transfer: "not_affected" | "requires_new_evidence";
    qualification_implication: "recheck_required" | "not_assessed";
  }[];
  changed_relation_count: number;
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function digest(value: unknown): value is string {
  return typeof value === "string" && /^sha256:[0-9a-f]{64}$/.test(value);
}

function state(value: unknown): value is EvidenceState {
  return value === "present" || value === "missing" || value === "withdrawn";
}

function interval(value: unknown): value is { start: string; end: string } {
  return record(value) && typeof value.start === "string" && typeof value.end === "string" &&
    /(Z|[+-]\d{2}:\d{2})$/.test(value.start) && /(Z|[+-]\d{2}:\d{2})$/.test(value.end) &&
    Number.isFinite(Date.parse(value.start)) && Number.isFinite(Date.parse(value.end)) &&
    Date.parse(value.start) < Date.parse(value.end);
}

function evidenceValue(value: unknown): value is EvidenceValue {
  return record(value) && typeof value.kind === "string" && value.kind.length <= 128 &&
    typeof value.version === "string" && value.version.length <= 128 &&
    state(value.state) && (value.digest === null || digest(value.digest)) &&
    (value.state === "missing") === (value.digest === null) &&
    typeof value.recorded_at === "string" && /(Z|[+-]\d{2}:\d{2})$/.test(value.recorded_at) &&
    (value.unit_ucum === null || typeof value.unit_ucum === "string") &&
    (value.parameter_status === "recorded" || value.parameter_status === "unavailable") &&
    (value.route_ref === null || typeof value.route_ref === "string") &&
    (value.interval === null || interval(value.interval));
}

function strings(value: unknown): value is string[] {
  return Array.isArray(value) && value.length <= 512 && value.every((item) =>
    typeof item === "string" && item.length > 0 && item.length <= 256 && !/[\x00-\x1f\x7f-\x9f]/.test(item));
}

function changedFields(value: unknown): value is string[] {
  return strings(value) && value.every((item) => CHANGED_FIELDS.has(item));
}

/** Copy only approved comparison fields before they enter account-keyed UI state. */
export function parseEvidenceComparison(value: unknown): EvidenceComparison {
  if (!record(value) || value.schema !== "fluctara.evidence-comparison.v1" ||
      !Number.isInteger(value.base_revision) || !Number.isInteger(value.target_revision) ||
      !Number.isInteger(value.current_revision) || Number(value.base_revision) < 1 ||
      Number(value.base_revision) >= Number(value.target_revision) ||
      Number(value.target_revision) > Number(value.current_revision) ||
      !digest(value.base_revision_digest) || !digest(value.target_revision_digest) ||
      !digest(value.current_revision_digest) || value.causal_conclusion !== "not_inferred" ||
      value.inference_status !== "unavailable" || value.source_state_basis !== "recorded_graph_only" ||
      !record(value.delivery) || !record(value.evidence) ||
      !Array.isArray(value.objects) || value.objects.length > 512 ||
      !Array.isArray(value.relations) || value.relations.length > 512) {
    throw new Error("Evidence comparison contract is unavailable or out of date");
  }
  const delivery: EvidenceComparison["delivery"] = {};
  for (const stage of ["programme", "compiler", "qualification", "receipt", "observation"]) {
    const raw = value.delivery[stage];
    if (!record(raw) || !(state(raw.availability) || raw.availability === "unavailable") ||
        !strings(raw.source_refs) || !Array.isArray(raw.exact_intervals) ||
        raw.exact_intervals.length > 256 || !raw.exact_intervals.every(interval) ||
        !(raw.interval_status === "recorded" || raw.interval_status === "unavailable")) {
      throw new Error("Evidence comparison contains an invalid delivery stage");
    }
    delivery[stage] = {
      availability: raw.availability, source_refs: [...raw.source_refs],
      exact_intervals: raw.exact_intervals.map((item: { start: string; end: string }) => ({ ...item })),
      interval_status: raw.interval_status,
    };
  }
  const evidence = value.evidence;
  if (!strings(evidence.supports) || !strings(evidence.contradicts) ||
      !strings(evidence.unavailable) || !strings(evidence.adverse_events) ||
      !strings(evidence.outcomes)) {
    throw new Error("Evidence comparison contains an invalid evidence lens");
  }
  const seen = new Set<string>();
  const objects: EvidenceChange[] = value.objects.map((raw: unknown) => {
    if (!record(raw) || typeof raw.source_ref !== "string" || seen.has(raw.source_ref) ||
        !(raw.base === null || evidenceValue(raw.base)) ||
        !(raw.target === null || evidenceValue(raw.target)) ||
        (raw.base === null && raw.target === null) || !changedFields(raw.changed_fields) ||
        !(raw.old_evidence_transfer === "not_affected" || raw.old_evidence_transfer === "requires_new_evidence") ||
        !(raw.qualification_implication === "recheck_required" || raw.qualification_implication === "not_assessed")) {
      throw new Error("Evidence comparison contains an invalid object");
    }
    seen.add(raw.source_ref);
    return {
      source_ref: raw.source_ref,
      base: raw.base === null ? null : { ...raw.base, interval: raw.base.interval === null ? null : { ...raw.base.interval } },
      target: raw.target === null ? null : { ...raw.target, interval: raw.target.interval === null ? null : { ...raw.target.interval } },
      changed_fields: [...raw.changed_fields], old_evidence_transfer: raw.old_evidence_transfer,
      qualification_implication: raw.qualification_implication,
    };
  });
  const relations = value.relations.map((raw: unknown) => {
    if (!record(raw) || typeof raw.relation_id !== "string" ||
        !(raw.base === null || (Array.isArray(raw.base) && raw.base.length === 3 && raw.base.every((part) => typeof part === "string"))) ||
        !(raw.target === null || (Array.isArray(raw.target) && raw.target.length === 3 && raw.target.every((part) => typeof part === "string")))) {
      throw new Error("Evidence comparison contains an invalid relation");
    }
    return {
      relation_id: raw.relation_id,
      base: raw.base === null ? null : [raw.base[0], raw.base[1], raw.base[2]] as [string, string, string],
      target: raw.target === null ? null : [raw.target[0], raw.target[1], raw.target[2]] as [string, string, string],
    };
  });
  return {
    schema: "fluctara.evidence-comparison.v1", base_revision: Number(value.base_revision),
    base_revision_digest: value.base_revision_digest,
    target_revision: Number(value.target_revision), target_revision_digest: value.target_revision_digest,
    current_revision: Number(value.current_revision), current_revision_digest: value.current_revision_digest,
    causal_conclusion: "not_inferred", inference_status: "unavailable", source_state_basis: "recorded_graph_only",
    delivery, evidence: {
      supports: [...evidence.supports], contradicts: [...evidence.contradicts],
      unavailable: [...evidence.unavailable], adverse_events: [...evidence.adverse_events],
      outcomes: [...evidence.outcomes],
    }, objects, relations,
  };
}

/** Refuse a stale or private-key-bearing share projection before download. */
export function parseEvidenceComparisonExport(value: unknown): EvidenceComparisonExport {
  if (!record(value) || value.schema !== "fluctara.evidence-comparison-export.v1" ||
      !digest(value.base_revision_digest) || !digest(value.target_revision_digest) ||
      !digest(value.current_revision_digest) || !Number.isInteger(value.base_revision) ||
      !Number.isInteger(value.target_revision) || !Number.isInteger(value.current_revision) ||
      Number(value.base_revision) < 1 || Number(value.base_revision) >= Number(value.target_revision) ||
      Number(value.target_revision) > Number(value.current_revision) ||
      value.causal_conclusion !== "not_inferred" || value.inference_status !== "unavailable" ||
      value.source_state_basis !== "recorded_graph_only" || !record(value.delivery) ||
      !record(value.evidence) || !Array.isArray(value.objects) || value.objects.length > 512 ||
      !Number.isInteger(value.changed_relation_count) || Number(value.changed_relation_count) < 0 ||
      Number(value.changed_relation_count) > 512) {
    throw new Error("Redacted comparison export is unavailable or out of date");
  }
  const delivery: EvidenceComparisonExport["delivery"] = {};
  for (const stage of ["programme", "compiler", "qualification", "receipt", "observation"]) {
    const raw = value.delivery[stage];
    if (!record(raw) || !(state(raw.availability) || raw.availability === "unavailable") ||
        !Number.isInteger(raw.source_count) || Number(raw.source_count) < 0 || Number(raw.source_count) > 256 ||
        !(raw.interval_status === "recorded" || raw.interval_status === "unavailable")) {
      throw new Error("Redacted comparison export contains an invalid stage");
    }
    delivery[stage] = { availability: raw.availability, source_count: Number(raw.source_count), interval_status: raw.interval_status };
  }
  const counts: EvidenceComparisonExport["evidence"] = {
    supports: 0, contradicts: 0, unavailable: 0, adverse_events: 0, outcomes: 0,
  };
  for (const key of Object.keys(counts) as (keyof typeof counts)[]) {
    const count = value.evidence[key];
    if (!Number.isInteger(count) || Number(count) < 0 || Number(count) > 512) {
      throw new Error("Redacted comparison export contains an invalid evidence count");
    }
    counts[key] = Number(count);
  }
  const seen = new Set<string>();
  const objects: EvidenceComparisonExport["objects"] = value.objects.map((raw: unknown) => {
    if (!record(raw) || typeof raw.handle !== "string" || !/^object-\d{3}$/.test(raw.handle) ||
        seen.has(raw.handle) || typeof raw.kind !== "string" || !changedFields(raw.changed_fields) ||
        !(raw.base_state === null || state(raw.base_state)) ||
        !(raw.target_state === null || state(raw.target_state)) ||
        !(raw.base_digest === null || digest(raw.base_digest)) ||
        !(raw.target_digest === null || digest(raw.target_digest)) ||
        !(raw.old_evidence_transfer === "not_affected" || raw.old_evidence_transfer === "requires_new_evidence") ||
        !(raw.qualification_implication === "recheck_required" || raw.qualification_implication === "not_assessed")) {
      throw new Error("Redacted comparison export contains an invalid object");
    }
    seen.add(raw.handle);
    return {
      handle: raw.handle, kind: raw.kind, changed_fields: [...raw.changed_fields],
      base_state: raw.base_state, target_state: raw.target_state,
      base_digest: raw.base_digest, target_digest: raw.target_digest,
      old_evidence_transfer: raw.old_evidence_transfer,
      qualification_implication: raw.qualification_implication,
    };
  });
  return {
    schema: "fluctara.evidence-comparison-export.v1",
    base_revision: Number(value.base_revision), base_revision_digest: value.base_revision_digest,
    target_revision: Number(value.target_revision), target_revision_digest: value.target_revision_digest,
    current_revision: Number(value.current_revision), current_revision_digest: value.current_revision_digest,
    causal_conclusion: "not_inferred", inference_status: "unavailable", source_state_basis: "recorded_graph_only",
    delivery, evidence: counts, objects, changed_relation_count: Number(value.changed_relation_count),
  };
}
