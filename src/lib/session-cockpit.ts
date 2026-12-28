// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Live preflight authorities behind the session cockpit.
"use client";

import { useEffect, useRef, useState } from "react";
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

type Snapshot = Omit<SessionCockpit, "refresh" | "selectCandidate" | "setError">;

function emptySnapshot(): Snapshot {
  return {
    candidates: [],
    capabilities: [],
    visualCalibrations: [],
    qualifications: {},
    sovereignty: null,
    readiness: null,
    selectedCandidateId: null,
    loading: true,
    error: null,
  };
}

async function readSnapshot(signal: AbortSignal) {
  signal.throwIfAborted();
  const [nextCandidates, nextCapabilities, nextSovereignty, nextVisualCalibrations] =
    await Promise.all([
      api.constraintCandidates(),
      api.capabilities(),
      api.privacySovereignty(),
      api.visualCalibrations().catch(() => []),
    ]);
  signal.throwIfAborted();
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
  signal.throwIfAborted();
  let nextReadiness: ReadinessInputs | null = null;
  const contextRevision = nextSovereignty.context_profile?.current_revision;
  if (contextRevision) {
    try {
      nextReadiness = await api.readinessInputs(contextRevision);
    } catch {
      nextReadiness = null;
    }
  }
  return {
    candidates: nextCandidates,
    capabilities: nextCapabilities,
    visualCalibrations: nextVisualCalibrations,
    qualifications: nextQualifications,
    sovereignty: nextSovereignty,
    readiness: nextReadiness,
  };
}

function registeredSelection(candidates: ConstraintCandidateSummary[], wanted: string | null) {
  return wanted && candidates.some((candidate) => candidate.candidate_id === wanted)
    ? wanted
    : (candidates[0]?.candidate_id ?? null);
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
 * @param signedIn Whether an authenticated account is present.
 * @param preferredCandidateId Setup identifier of a persistent compiled route to restore on remount.
 * @param ownerId Stable account identity for direct changes between signed-in accounts.
 * @returns The live authorities, the current selection and its load state.
 */
export function useSessionCockpit(
  signedIn: boolean,
  preferredCandidateId: string | null = null,
  ownerId?: string | null,
): SessionCockpit {
  const accountId = signedIn ? (ownerId ?? true) : null;
  const [owner, setOwner] = useState(accountId);
  const [snapshot, setSnapshot] = useState(emptySnapshot);
  const [revision, setRevision] = useState(0);
  const preferredRef = useRef(preferredCandidateId);

  // Reset before rendering children, including on a direct switch between signed-in accounts.
  if (owner !== accountId) {
    setOwner(accountId);
    setSnapshot(emptySnapshot());
  }

  useEffect(() => {
    preferredRef.current = preferredCandidateId;
  }, [preferredCandidateId]);

  useEffect(() => {
    if (accountId === null) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      try {
        const data = await readSnapshot(signal);
        signal.throwIfAborted();
        const preferred = preferredRef.current;
        setSnapshot((current) => ({
          ...data,
          selectedCandidateId: registeredSelection(
            data.candidates,
            current.selectedCandidateId ?? preferred,
          ),
          loading: false,
          error: current.error,
        }));
      } catch (cause) {
        if (signal.aborted) return;
        // Withdraw every authority, but remember which setup the person had chosen.
        setSnapshot((current) => ({
          ...emptySnapshot(),
          selectedCandidateId: current.selectedCandidateId,
          loading: false,
          error: failureText(cause, "Preflight is unavailable"),
        }));
      }
    }
    void Promise.resolve().then(load);
    return () => controller.abort();
  }, [accountId, revision]);

  return {
    ...snapshot,
    selectCandidate: (selectedCandidateId) =>
      setSnapshot((current) => ({ ...current, selectedCandidateId })),
    setError: (error) => setSnapshot((current) => ({ ...current, error })),
    refresh: () => {
      if (accountId === null) return;
      setSnapshot((current) => ({ ...current, loading: true, error: null }));
      setRevision((value) => value + 1);
    },
  };
}
