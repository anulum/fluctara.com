// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Presentation of one compiled route and its custody records.
"use client";

import { useCallback, useRef } from "react";
import Link from "next/link";
import type { RequestEvidence } from "@/lib/session-projection";
import type {
  CapabilityDescriptor,
  DeliveryReceipt,
  EvidenceGraphEnvelope,
  PersonalConstraintResult,
  QualificationClaim,
  ReadinessInputs,
  VisualCalibrationProfile,
} from "@/lib/api";
import type { AudioClockReader, VisualDoseEvidence } from "@/lib/visual-dose";
import { AudioPlayer } from "@/components/AudioPlayer";
import { VisualDoseRuntime } from "@/components/VisualDoseRuntime";
import {
  DeliveryExplanation,
  type CompileRequestSnapshot,
} from "@/components/DeliveryExplanation";

/** Modalities whose delivery is observed by the browser visual runtime. */
const VISUAL_MODALITIES = ["visual_display", "optical_emitter"];

/** Everything the compiled-route panel renders and reports back. */
export interface CompiledRoutePanelProps {
  compiled: PersonalConstraintResult;
  compiledSrc: string | null;
  receipt: DeliveryReceipt | null;
  receiptError: string | null;
  historyId: string | null;
  historyError: string | null;
  /** Outcome of the latest reward request for this session, or null before one. */
  awardNotice: string | null;
  deliveryStatus: string;
  compileRequest: CompileRequestSnapshot | null;
  /** Captured labels keep this record accessible if the setup leaves the catalogue. */
  requestEvidence?: RequestEvidence | null;
  hasCandidate: boolean;
  capability: CapabilityDescriptor | null;
  qualification: QualificationClaim | null;
  readiness: ReadinessInputs | null;
  visualCalibrations: VisualCalibrationProfile[];
  evidenceGraphs: EvidenceGraphEnvelope[];
  evidenceState: "ready" | "loading" | "unavailable";
  /** Account the player is bound to, so a sign-in change remounts its view. */
  accountId: string;
  /**
   * Optical scale from the safety dose. The default is inactive (open loop).
   * A governed session passes the pending or decided scale.
   */
  safetyOpticalScale?: number;
  onVisualDelivered: (channelId: string, evidence: VisualDoseEvidence) => Promise<void>;
  onVisualStopped: (
    channelId: string,
    evidence: VisualDoseEvidence | null,
    reason: string,
  ) => Promise<void>;
}

/** Historical labels survive catalogue changes. Legacy callers still need a known setup. */
function canExplain(
  request: CompileRequestSnapshot | null,
  hasCandidate: boolean,
  labels: RequestEvidence | null | undefined,
): request is CompileRequestSnapshot {
  return request !== null && (hasCandidate || labels != null);
}

/**
 * Render a compiled route together with the custody records derived from it.
 *
 * Compilation and delivery are presented as separate facts: the route is shown
 * as compiled, while the receipt, its history record and the persistent shared
 * player slot each report their own state. Audio play, stop and natural completion
 * are reported directly by the shared-player store to `session-delivery`, never
 * through this mounted component.
 *
 * @param props The compiled route, its custody records and the visual callbacks.
 * @returns The compiled-route panel.
 */
export function CompiledRoutePanel({
  compiled,
  compiledSrc,
  receipt,
  receiptError,
  historyId,
  historyError,
  awardNotice,
  deliveryStatus,
  compileRequest,
  requestEvidence,
  hasCandidate,
  capability,
  qualification,
  readiness,
  visualCalibrations,
  evidenceGraphs,
  evidenceState,
  accountId,
  safetyOpticalScale = 1,
  onVisualDelivered,
  onVisualStopped,
}: CompiledRoutePanelProps) {
  const audioClockRef = useRef<AudioClockReader | null>(null);
  const handleAudioClock = useCallback((reader: AudioClockReader | null) => {
    audioClockRef.current = reader;
  }, []);
  const readAudioClock = useCallback<AudioClockReader>(
    () => audioClockRef.current?.() ?? null,
    [],
  );

  return (
    <div className="mt-5 rounded-xl border border-accent/40 bg-surface p-5">
      <h2 className="font-medium">Compiled route</h2>
      <p className="mt-1 text-sm text-muted">
        {(compiled.duration_ns / 60_000_000_000).toFixed(1)} min ·{" "}
        {compiled.modalities.join(", ")}
      </p>
      <ul className="mt-3 space-y-2 text-sm">
        {compiled.routes.map((route) => (
          <li key={route.channel_id}>
            {route.modality_id.replaceAll("_", " ")} at {route.site_id.replaceAll("_", " ")}
            {route.physical_channel_ids.length
              ? ` via ${route.physical_channel_ids.join(", ")}`
              : ""}
          </li>
        ))}
      </ul>
      {compiled.substitutions.length > 0 && (
        <p className="mt-3 text-sm">Substitutions: {compiled.substitutions.join(", ")}</p>
      )}
      {compiled.warnings.length > 0 && (
        <p role="alert" className="mt-3 text-sm text-amber-300">
          Warnings: {compiled.warnings.join(", ")}
        </p>
      )}
      <p aria-live="polite" className="mt-4 text-sm font-medium">
        {deliveryStatus}
      </p>
      {receipt && (
        <p className="mt-1 text-xs text-muted">
          Receipt {receipt.reconciliation.status} · {receipt.event_count} events
        </p>
      )}
      {receiptError && (
        <p role="alert" className="mt-2 text-sm text-red-400">
          {receiptError}
        </p>
      )}
      {historyId && (
        <p className="mt-2 text-sm">
          Saved as an original record.{" "}
          <Link href={`/history#${historyId}`} className="text-accent hover:underline">
            Open history
          </Link>
        </p>
      )}
      {historyError && (
        <p role="alert" className="mt-2 text-sm text-amber-300">
          {historyError}
        </p>
      )}
      {awardNotice && (
        <p aria-live="polite" className="mt-2 text-sm">
          {awardNotice}{" "}
          <Link href="/rewards" className="text-accent hover:underline">
            Rewards
          </Link>
        </p>
      )}
      {compiledSrc ? (
        <div className="mt-4">
          <AudioPlayer
            key={`${accountId}:${compiledSrc}`}
            sessionSlot="session-compiled"
            src={compiledSrc}
            onAudioClock={handleAudioClock}
            mediaTitle="Compiled session"
          />
        </div>
      ) : (
        <p className="mt-4 text-sm text-muted">
          No digest-bound local player is available for this package. Compilation does not
          imply delivery.
        </p>
      )}
      {compiled.modalities.some((modality) => VISUAL_MODALITIES.includes(modality)) && (
        <VisualDoseRuntime
          result={compiled}
          capability={capability}
          qualification={qualification}
          profiles={visualCalibrations}
          audioClock={readAudioClock}
          safetyOpticalScale={safetyOpticalScale}
          onDelivered={onVisualDelivered}
          onStopped={onVisualStopped}
        />
      )}
      {canExplain(compileRequest, hasCandidate, requestEvidence) && (
        <DeliveryExplanation
          request={compileRequest}
          requestEvidence={requestEvidence}
          qualification={qualification}
          readiness={readiness}
          compiled={compiled}
          receipt={receipt}
          receiptError={receiptError}
          evidenceGraphs={evidenceGraphs}
          evidenceState={evidenceState}
        />
      )}
    </div>
  );
}
