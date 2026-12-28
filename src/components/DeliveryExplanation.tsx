// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Privacy-minimised explanation and delivery-receipt experience.
"use client";

import { summariseRequestEvidence, type RequestEvidence } from "@/lib/session-projection";
import type {
  DeliveryReceipt,
  EvidenceGraphEnvelope,
  PersonalConstraintResult,
  QualificationClaim,
  ReadinessInputs,
} from "@/lib/api";

/** Identity-only record of what the owner asked the compiler to evaluate. */
export interface CompileRequestSnapshot {
  requested_at: string;
  candidate_id: string;
  candidate_display_name: string;
  programme_id: string;
  programme_version: string;
  profile_revision: number;
  context_revision: number;
  device_id: string;
}

/** Inputs needed to explain one compile and its optional delivery evidence. */
export interface DeliveryExplanationProps {
  request: CompileRequestSnapshot;
  /** Preserved display labels for the original request, excluded from the JSON export. */
  requestEvidence?: RequestEvidence | null;
  qualification: QualificationClaim | null;
  readiness: ReadinessInputs | null;
  compiled: PersonalConstraintResult;
  receipt: DeliveryReceipt | null;
  receiptError: string | null;
  evidenceGraphs: EvidenceGraphEnvelope[];
  evidenceState: "loading" | "ready" | "unavailable";
}

/** Privacy-bounded JSON export for owner download; raw profile/context values are omitted. */
export function buildDeliveryExplanationExport(
  input: DeliveryExplanationProps,
  generatedAt = new Date().toISOString(),
) {
  return {
    schema: "fluctara.delivery-explanation-export.v1",
    generated_at: generatedAt,
    evidence_ceiling:
      "This record distinguishes requested, compiled, and observed delivery states. It does not infer an outcome or prove benefit.",
    request: input.request,
    compile: {
      compiled_at: input.compiled.compile_at,
      selected_candidate_id: input.compiled.selected_candidate_id,
      programme_id: input.compiled.programme_id,
      programme_version: input.compiled.programme_version,
      profile_revision: input.compiled.profile_revision,
      context_revision: input.compiled.context_revision,
      capability_id: input.compiled.capability_id,
      capability_revision: input.compiled.capability_revision,
      qualification_id: input.compiled.qualification_id,
      qualification_version: input.compiled.qualification_version,
      modalities: input.compiled.modalities,
      routes: input.compiled.routes,
      substitutions: input.compiled.substitutions,
      calibration_requirements: input.compiled.calibration_requirements,
      warnings: input.compiled.warnings,
      explanation: input.compiled.explanation,
      constraint_sha256: input.compiled.constraint_sha256,
      package_sha256: input.compiled.compilation.package_sha256,
      inputs_sha256: input.compiled.compilation.inputs_sha256,
      ir_sha256: input.compiled.compilation.ir_sha256,
    },
    delivery: input.receipt
      ? {
          receipt_id: input.receipt.receipt_id,
          ir_id: input.receipt.ir_id,
          ir_digest: input.receipt.ir_digest,
          expected_channel_ids: input.receipt.expected_channel_ids,
          event_count: input.receipt.event_count,
          events: input.receipt.events,
          reconciliation: input.receipt.reconciliation,
        }
      : null,
    delivery_limitation: input.receiptError,
    evidence: input.evidenceGraphs.map(({ graph, revision_digest, summary }) => ({
      graph_id: graph.graph_id,
      revision: graph.revision,
      recorded_at: graph.recorded_at,
      correction_reason: graph.correction_reason,
      causal_conclusion: graph.causal_conclusion,
      revision_digest,
      summary,
    })),
  };
}

function words(value: string): string {
  return value.replaceAll("_", " ");
}

function eventTime(ticks: number): string | null {
  const date = new Date(ticks);
  return Number.isNaN(date.valueOf()) ? null : date.toISOString();
}

function downloadExport(input: DeliveryExplanationProps): void {
  const payload = JSON.stringify(buildDeliveryExplanationExport(input), null, 2);
  const href = URL.createObjectURL(new Blob([`${payload}\n`], { type: "application/json" }));
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.download = `fluctara-delivery-${input.receipt?.receipt_id ?? "unconfirmed"}.json`;
  anchor.click();
  URL.revokeObjectURL(href);
}

/** Explain request, compile, observed delivery, and evidence limits without causal inference. */
export function DeliveryExplanation(input: DeliveryExplanationProps) {
  const { request, compiled, receipt } = input;
  const { sensorConfidence, qualification } =
    input.requestEvidence ?? summariseRequestEvidence(input.readiness, input.qualification);
  const safetyEvents = receipt?.events.filter(
    (event) => event.checkpoint === "stopped" || event.reason_code !== null,
  );
  const missingEventDetails = Math.max(
    0,
    (receipt?.event_count ?? 0) - (receipt?.events.length ?? 0),
  );
  const changed = compiled.substitutions.length > 0;

  return (
    <section className="mt-6 border-t border-border pt-6" aria-labelledby="delivery-explanation-title">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 id="delivery-explanation-title" className="text-lg font-semibold">
            What happened
          </h2>
          <p className="mt-1 max-w-3xl text-sm text-muted">
            Requested, compiled, and observed delivery are separate. This record does not
            infer what you experienced or prove that the session caused an outcome.
          </p>
        </div>
        <button
          type="button"
          onClick={() => downloadExport(input)}
          className="min-h-11 rounded-full border border-border px-5 text-sm hover:border-accent"
        >
          Export this record
        </button>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-border bg-surface-2 p-4">
          <p className="text-xs uppercase tracking-wide text-muted">Requested</p>
          <p className="mt-2 font-medium">{request.candidate_display_name}</p>
          <p className="mt-1 text-sm text-muted">
            Programme {request.programme_version} · Profile revision {request.profile_revision}
            {" · "}Context revision {request.context_revision}
          </p>
        </div>
        <div className="rounded-lg border border-border bg-surface-2 p-4">
          <p className="text-xs uppercase tracking-wide text-muted">Compiled</p>
          <p className="mt-2 font-medium">
            {compiled.routes.length} route{compiled.routes.length === 1 ? "" : "s"}
          </p>
          <p className="mt-1 text-sm text-muted">
            {changed
              ? `${compiled.substitutions.length} documented substitution${compiled.substitutions.length === 1 ? "" : "s"}.`
              : "No compiler substitution was recorded."}
          </p>
        </div>
        <div className="rounded-lg border border-border bg-surface-2 p-4">
          <p className="text-xs uppercase tracking-wide text-muted">Observed delivery</p>
          <p className="mt-2 font-medium">
            {receipt ? words(receipt.reconciliation.status) : "Not confirmed"}
          </p>
          <p className="mt-1 text-sm text-muted">
            {receipt
              ? `${receipt.event_count} server-custodied checkpoint${receipt.event_count === 1 ? "" : "s"}.`
              : "Compilation exists, but no server receipt is available."}
          </p>
        </div>
      </div>

      <div className="mt-5 rounded-lg border border-border p-4">
        <h3 className="font-medium">Session evidence timeline</h3>
        <ol className="mt-3 space-y-4 border-s border-border ps-5" aria-label="Session evidence timeline">
          <li>
            <p className="font-medium">Setup requested</p>
            <time className="text-xs text-muted" dateTime={request.requested_at}>
              {request.requested_at}
            </time>
          </li>
          <li>
            <p className="font-medium">Route compiled</p>
            <time className="text-xs text-muted" dateTime={compiled.compile_at}>
              {compiled.compile_at}
            </time>
          </li>
          {receipt?.events.map((event) => {
            const observedAt = eventTime(event.observed_at.ticks);
            return (
              <li key={`${event.sequence}-${event.event_id}`}>
                <p className="font-medium">
                  {words(event.checkpoint)} · {words(event.channel_id)}
                </p>
                <p className="text-sm text-muted">
                  {words(event.availability)} by {words(event.observation_layer)}
                  {event.reason_code ? ` · ${words(event.reason_code)}` : ""}
                </p>
                {observedAt && (
                  <time className="text-xs text-muted" dateTime={observedAt}>
                    {observedAt}
                  </time>
                )}
              </li>
            );
          })}
          {receipt && missingEventDetails > 0 && (
            <li>
              <p className="font-medium">Checkpoint details unavailable</p>
              <p className="text-sm text-muted">
                {missingEventDetails} server-custodied checkpoint
                {missingEventDetails === 1 ? " is" : "s are"} not included in this response.
              </p>
            </li>
          )}
          {!receipt && (
            <li>
              <p className="font-medium">Delivery evidence unavailable</p>
              <p className="text-sm text-muted">No observed checkpoint is claimed.</p>
            </li>
          )}
        </ol>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-border p-4">
          <h3 className="font-medium">Confidence and safety</h3>
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-muted">Sensor confidence at request</dt>
              <dd>{sensorConfidence}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted">Qualification at request</dt>
              <dd>{qualification}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted">Safety interventions</dt>
              <dd>{safetyEvents?.length ?? 0}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted">Safety warnings</dt>
              <dd>{compiled.warnings.length}</dd>
            </div>
          </dl>
          {(safetyEvents?.length ?? 0) === 0 && compiled.warnings.length === 0 && (
            <p className="mt-3 text-sm text-muted">No safety intervention was recorded.</p>
          )}
        </div>

        <div className="rounded-lg border border-border p-4">
          <h3 className="font-medium">Evidence ceiling</h3>
          {input.evidenceState === "loading" && (
            <p role="status" className="mt-3 text-sm text-muted">
              Checking linked evidence…
            </p>
          )}
          {input.evidenceState === "unavailable" && (
            <p role="alert" className="mt-3 text-sm text-muted">
              Linked evidence is unavailable. Delivery remains separate from outcome evidence.
            </p>
          )}
          {input.evidenceState === "ready" && input.evidenceGraphs.length === 0 && (
            <p className="mt-3 text-sm text-muted">
              No evidence graph currently links this receipt. Delivery is not evidence of an outcome.
            </p>
          )}
          {input.evidenceGraphs.map(({ graph, summary }) => (
            <div key={graph.graph_id} className="mt-3 text-sm">
              <p>
                Outcome inference: <strong>{words(graph.causal_conclusion)}</strong>
              </p>
              <p className="mt-1 text-muted">
                Revision {graph.revision}
                {graph.correction_reason ? ` · corrected: ${words(graph.correction_reason)}` : ""}
              </p>
              <p className="mt-1 text-muted">
                Missing {summary.missing_object_ids.length} · withdrawn{" "}
                {summary.withdrawn_object_ids.length} · contradictory claims{" "}
                {summary.contradictory_claim_ids.length}
              </p>
            </div>
          ))}
        </div>
      </div>

      <details className="mt-5 rounded-lg border border-border p-4">
        <summary className="cursor-pointer font-medium">Why these settings?</summary>
        <div className="mt-3 space-y-3 text-sm">
          {compiled.explanation.length > 0 ? (
            <ul className="space-y-2">
              {compiled.explanation.map((item, index) => (
                <li key={`${item.code}-${index}`}>
                  <strong>{words(item.code)}:</strong> {item.detail}
                  <span className="text-muted"> · source {words(item.source)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted">
              The compiler returned no additional narrative. The selected programme, recorded
              revisions, setup, routes, substitutions, and warnings above are the
              complete available explanation.
            </p>
          )}
          {compiled.substitutions.length > 0 && (
            <p>Changes from the request: {compiled.substitutions.join("; ")}</p>
          )}
          {compiled.warnings.length > 0 && (
            <p role="alert">Safety warnings: {compiled.warnings.join("; ")}</p>
          )}
        </div>
      </details>

      <details className="mt-3 rounded-lg border border-border p-4">
        <summary className="cursor-pointer font-medium">Technical receipt details</summary>
        <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted">Candidate</dt>
            <dd className="break-all">{request.candidate_id}</dd>
          </div>
          <div>
            <dt className="text-muted">Constraint digest</dt>
            <dd className="break-all">{compiled.constraint_sha256}</dd>
          </div>
          <div>
            <dt className="text-muted">Receipt</dt>
            <dd className="break-all">{receipt?.receipt_id ?? "Unavailable"}</dd>
          </div>
          <div>
            <dt className="text-muted">IR digest</dt>
            <dd className="break-all">{receipt?.ir_digest ?? compiled.compilation.ir_sha256}</dd>
          </div>
        </dl>
      </details>
    </section>
  );
}
