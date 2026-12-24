// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Live preflight authorities behind the session cockpit.
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { failureText } from "./failure-text";
import {
  api,
  type CapabilityDescriptor,
  type ConstraintCandidateSummary,
  type QualificationClaim,
  type ReadinessInputs,
  type SovereigntySnapshot,
  type VisualCalibrationProfile,
} from "./api";

/** The live authorities a preflight assessment is built from. */
export interface SessionCockpit {
  candidates: ConstraintCandidateSummary[];
  capabilities: CapabilityDescriptor[];
  visualCalibrations: VisualCalibrationProfile[];
  qualifications: Record<string, QualificationClaim>;
  sovereignty: SovereigntySnapshot | null;
  readiness: ReadinessInputs | null;
  selectedCandidateId: string | null;
  selectCandidate: (candidateId: string) => void;
  loading: boolean;
  error: string | null;
  /** Set or clear the one notice slot the cockpit renders. */
  setError: (message: string | null) => void;
  /** Reload every authority and clear the current notice. */
  refresh: () => void;
}

/**
 * Load and hold the registered setups, device capabilities, qualifications,
 * sovereignty snapshot and readiness inputs the cockpit reasons about.
 *
 * A qualification that cannot be read is omitted rather than guessed, and a
 * readiness lookup that fails leaves readiness null so the preflight refuses
 * instead of treating absence as permission. A failure of the whole load clears
 * every authority together: a mixture of fresh and stale evidence would let the
 * screen present a preflight that no single moment ever justified.
 *
 * @param signedIn Whether an authenticated account is present; nothing loads without one.
 * @param preferredCandidateId Setup identifier of a persistent compiled route to restore on remount.
 * @returns The live authorities, the current selection and its load state.
 */
export function useSessionCockpit(
  signedIn: boolean,
  preferredCandidateId: string | null = null,
): SessionCockpit {
  const [candidates, setCandidates] = useState<ConstraintCandidateSummary[]>([]);
  const [capabilities, setCapabilities] = useState<CapabilityDescriptor[]>([]);
  const [visualCalibrations, setVisualCalibrations] = useState<VisualCalibrationProfile[]>(
    [],
  );
  const [qualifications, setQualifications] = useState<Record<string, QualificationClaim>>(
    {},
  );
  const [sovereignty, setSovereignty] = useState<SovereigntySnapshot | null>(null);
  const [readiness, setReadiness] = useState<ReadinessInputs | null>(null);
  const [selectedCandidateId, setSelectedCandidateId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const preferredRef = useRef(preferredCandidateId);
  useEffect(() => {
    preferredRef.current = preferredCandidateId;
  }, [preferredCandidateId]);

  const load = useCallback(async () => {
    try {
      const [nextCandidates, nextCapabilities, nextSovereignty, nextVisualCalibrations] =
        await Promise.all([
          api.constraintCandidates(),
          api.capabilities(),
          api.privacySovereignty(),
          api.visualCalibrations().catch(() => []),
        ]);
      const claimEntries = await Promise.all(
        nextCandidates.map(async (candidate) => {
          try {
            return [
              candidate.qualification_id,
              await api.qualification(candidate.qualification_id),
            ] as const;
          } catch {
            return null;
          }
        }),
      );
      const nextQualifications = Object.fromEntries(
        claimEntries.filter((entry): entry is NonNullable<typeof entry> => entry !== null),
      );
      let nextReadiness: ReadinessInputs | null = null;
      const contextRevision = nextSovereignty.context_profile?.current_revision;
      if (contextRevision) {
        try {
          nextReadiness = await api.readinessInputs(contextRevision);
        } catch {
          nextReadiness = null;
        }
      }
      setCandidates(nextCandidates);
      setCapabilities(nextCapabilities);
      setVisualCalibrations(nextVisualCalibrations);
      setQualifications(nextQualifications);
      setSovereignty(nextSovereignty);
      setReadiness(nextReadiness);
      setSelectedCandidateId((current) => {
        const wanted = current ?? preferredRef.current;
        return wanted && nextCandidates.some((candidate) => candidate.candidate_id === wanted)
          ? wanted
          : (nextCandidates[0]?.candidate_id ?? null);
      });
    } catch (cause) {
      setError(failureText(cause, "Preflight is unavailable"));
      setCandidates([]);
      setCapabilities([]);
      setVisualCalibrations([]);
      setQualifications({});
      setSovereignty(null);
      setReadiness(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (signedIn) void Promise.resolve().then(load);
  }, [signedIn, load]);

  const refresh = () => {
    setLoading(true);
    setError(null);
    void load();
  };

  return {
    candidates,
    capabilities,
    visualCalibrations,
    qualifications,
    sovereignty,
    readiness,
    selectedCandidateId,
    selectCandidate: setSelectedCandidateId,
    loading,
    error,
    setError,
    refresh,
  };
}
