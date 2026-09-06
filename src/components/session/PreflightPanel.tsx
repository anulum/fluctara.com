// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Presentation of the live preflight verdict and the compile control.
"use client";

import type {
  CapabilityDescriptor,
  ConstraintCandidateSummary,
  QualificationClaim,
  ReadinessInputs,
} from "@/lib/api";
import type { PreflightAssessment } from "@/lib/session-projection";

/** Context field the cockpit surfaces as the current sensor quality. */
const SENSOR_QUALITY_FIELD = "CTX-SENSOR-QUALITY";

/** Everything the preflight panel renders and reports back. */
export interface PreflightPanelProps {
  loading: boolean;
  preflight: PreflightAssessment;
  error: string | null;
  candidates: ConstraintCandidateSummary[];
  selectedCandidateId: string | null;
  capability: CapabilityDescriptor | null;
  qualification: QualificationClaim | null;
  readiness: ReadinessInputs | null;
  compiling: boolean;
  onSelectCandidate: (candidateId: string) => void;
  onCompile: () => void;
}

/**
 * Render the live preflight verdict, the registered setups and the compile control.
 *
 * Every unavailable authority is named as unavailable rather than defaulted, so a
 * missing device, qualification or sensor reading is never presented as a passing
 * check. The compile control follows the preflight verdict alone.
 *
 * @param props The preflight verdict, the live authorities and the two actions.
 * @returns The preflight panel.
 */
export function PreflightPanel({
  loading,
  preflight,
  error,
  candidates,
  selectedCandidateId,
  capability,
  qualification,
  readiness,
  compiling,
  onSelectCandidate,
  onCompile,
}: PreflightPanelProps) {
  if (loading) {
    return (
      <div className="mt-5 rounded-xl border border-border bg-surface p-5">
        <p role="status" className="text-sm text-muted">
          Checking profile, live context, device, and qualification…
        </p>
      </div>
    );
  }
  return (
    <div className="mt-5 rounded-xl border border-border bg-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-wide text-muted">Preflight</p>
          <p role="status" className="mt-1 font-medium" data-state={preflight.kind}>
            {preflight.title}
          </p>
          <p className="mt-1 text-sm text-muted">{preflight.detail}</p>
        </div>
        <span className="rounded-full bg-accent/15 px-3 py-1 text-xs uppercase tracking-wide text-accent">
          {preflight.kind.replaceAll("_", " ")}
        </span>
      </div>

      {error && (
        <p role="alert" className="mt-3 text-sm text-red-400">
          {error}
        </p>
      )}

      {candidates.length > 0 && (
        <div className="mt-5">
          <p id="compiled-setup-label" className="text-xs uppercase tracking-wide text-muted">
            Approved setup
          </p>
          <div
            role="group"
            aria-labelledby="compiled-setup-label"
            className="mt-2 flex flex-wrap gap-2"
          >
            {candidates.map((candidate) => (
              <button
                key={candidate.candidate_id}
                type="button"
                aria-pressed={candidate.candidate_id === selectedCandidateId}
                onClick={() => onSelectCandidate(candidate.candidate_id)}
                className="min-h-11 rounded-lg border border-border px-4 text-left text-sm aria-pressed:border-accent aria-pressed:bg-surface-2"
              >
                {candidate.display_name}
              </button>
            ))}
          </div>
        </div>
      )}

      <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-xs uppercase tracking-wide text-muted">Device</dt>
          <dd className="mt-1">
            {capability
              ? `${capability.identity.model_name ?? capability.descriptor_id} · ${capability.state}`
              : "Not connected"}
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-muted">Qualification</dt>
          <dd className="mt-1">
            {qualification?.status.replaceAll("_", " ") ?? "Unavailable"}
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-muted">Sensor quality</dt>
          <dd className="mt-1">
            {readiness?.fields
              .find((field) => field.field_id === SENSOR_QUALITY_FIELD)
              ?.quality.replaceAll("_", " ") ?? "Unavailable"}
          </dd>
        </div>
      </dl>

      {qualification?.limitations.length ? (
        <p className="mt-4 text-sm text-amber-300">
          Limits: {qualification.limitations.join("; ")}
        </p>
      ) : null}

      <button
        type="button"
        onClick={onCompile}
        disabled={!preflight.canCompile || compiling}
        className="mt-5 min-h-11 rounded-full bg-gradient-to-r from-accent to-accent-2 px-6 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-40"
      >
        {compiling ? "Compiling current setup…" : "Compile current setup"}
      </button>
    </div>
  );
}
