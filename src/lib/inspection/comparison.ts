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
  /** Recorded object kind. */
  kind: string;
  /** Recorded source-object version. */
  version: string;
  /** Availability saved in this graph revision. */
  state: EvidenceState;
  /** Evidence digest, absent when the source was missing. */
  digest: string | null;
  /** Instant the graph recorded this object. */
  recorded_at: string;
  /** Unit of a recorded parameter, where present. */
  unit_ucum: string | null;
  /** Whether a parameter value is recorded or unavailable. */
  parameter_status: "recorded" | "unavailable";
  /** Reference to the recorded delivery route, where present. */
  route_ref: string | null;
  /** Source-declared interval, or null when none was recorded. */
  interval: {
    /** Start instant supplied by the source. */
    start: string;
    /** End instant supplied by the source. */
    end: string;
  } | null;
}

/** Before/after difference for one stable graph-local object reference. */
export interface EvidenceChange {
  /** Stable reference shared by both graph revisions. */
  source_ref: string;
  /** Object as recorded in the earlier revision, if present. */
  base: EvidenceValue | null;
  /** Object as recorded in the later revision, if present. */
  target: EvidenceValue | null;
  /** Allowlisted fields whose recorded values differ. */
  changed_fields: string[];
  /** Whether prior evidence can still be used for this changed object. */
  old_evidence_transfer: "not_affected" | "requires_new_evidence";
  /** Qualification work signalled by the comparison, not a verdict. */
  qualification_implication: "recheck_required" | "not_assessed";
}

/** Exact two-revision comparison bound to the currently verified graph head. */
export interface EvidenceComparison {
  /** Versioned comparison wire contract. */
  schema: "fluctara.evidence-comparison.v1";
  /** Earlier revision selected for comparison. */
  base_revision: number;
  /** Digest of the earlier immutable revision. */
  base_revision_digest: string;
  /** Later revision selected for comparison. */
  target_revision: number;
  /** Digest of the later immutable revision. */
  target_revision_digest: string;
  /** Current graph head against which the request was checked. */
  current_revision: number;
  /** Digest of that current graph head. */
  current_revision_digest: string;
  /** No cause is inferred from these recorded differences. */
  causal_conclusion: "not_inferred";
  /** Inference over external source data is unavailable. */
  inference_status: "unavailable";
  /** Source availability comes only from the saved graph. */
  source_state_basis: "recorded_graph_only";
  /** Recorded delivery state per stage. */
  delivery: Record<string, {
    /** Availability saved for this stage. */
    availability: Availability;
    /** Redacted source references saved in the graph. */
    source_refs: string[];
    /** Source-declared intervals; no inferred interval is inserted. */
    exact_intervals: {
      /** Start instant of a declared interval. */
      start: string;
      /** End instant of a declared interval. */
      end: string;
    }[];
    /** Whether an exact interval was recorded for this stage. */
    interval_status: "recorded" | "unavailable";
  }>;
  /** References grouped by the graph's non-causal evidence lens. */
  evidence: {
    /** References recorded as support. */
    supports: string[];
    /** References recorded as contradiction. */
    contradicts: string[];
    /** References whose evidence is unavailable. */
    unavailable: string[];
    /** References to recorded adverse events. */
    adverse_events: string[];
    /** References to recorded outcomes. */
    outcomes: string[];
  };
  /** Changed source objects across the selected revisions. */
  objects: EvidenceChange[];
  /** Changed recorded relations, with absent sides represented by null. */
  relations: {
    /** Stable identifier for a recorded relation. */
    relation_id: string;
    /** Earlier relation tuple, or null when absent. */
    base: [string, string, string] | null;
    /** Later relation tuple, or null when absent. */
    target: [string, string, string] | null;
  }[];
}

/** Anonymised machine-readable diff safe to download without private source fields. */
export interface EvidenceComparisonExport {
  /** Versioned redacted export contract. */
  schema: "fluctara.evidence-comparison-export.v1";
  /** Earlier revision selected for export. */
  base_revision: number;
  /** Digest of the earlier revision. */
  base_revision_digest: string;
  /** Later revision selected for export. */
  target_revision: number;
  /** Digest of the later revision. */
  target_revision_digest: string;
  /** Current head revision used to reject a stale export. */
  current_revision: number;
  /** Digest of that current head. */
  current_revision_digest: string;
  /** This export makes no causal finding. */
  causal_conclusion: "not_inferred";
  /** External source inference is unavailable. */
  inference_status: "unavailable";
  /** Saved graph state is the only availability source. */
  source_state_basis: "recorded_graph_only";
  /** Stage-level availability and counts, with source identifiers removed. */
  delivery: Record<string, {
    /** Availability saved for this stage. */
    availability: Availability;
    /** Number of source references in the stage. */
    source_count: number;
    /** Whether the graph recorded an exact interval. */
    interval_status: "recorded" | "unavailable";
  }>;
  /** Evidence-lens counts with the underlying references removed. */
  evidence: {
    /** Number of supporting references. */
    supports: number;
    /** Number of contradicting references. */
    contradicts: number;
    /** Number of unavailable-evidence references. */
    unavailable: number;
    /** Number of adverse-event references. */
    adverse_events: number;
    /** Number of outcome references. */
    outcomes: number;
  };
  /** Changed objects with graph-local references replaced by export handles. */
  objects: {
    /** Opaque handle scoped to this export. */
    handle: string;
    /** Recorded object kind. */
    kind: string;
    /** Allowlisted fields whose recorded values changed. */
    changed_fields: string[];
    /** Earlier availability, or null if absent. */
    base_state: EvidenceState | null;
    /** Later availability, or null if absent. */
    target_state: EvidenceState | null;
    /** Earlier evidence digest, if recorded. */
    base_digest: string | null;
    /** Later evidence digest, if recorded. */
    target_digest: string | null;
    /** Whether older evidence needs replacement for this object. */
    old_evidence_transfer: "not_affected" | "requires_new_evidence";
    /** Qualification follow-up signal, not a verdict. */
    qualification_implication: "recheck_required" | "not_assessed";
  }[];
  /** Number of relations that changed; relation identifiers are withheld. */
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
