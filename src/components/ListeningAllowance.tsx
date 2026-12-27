// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Listening allowance display
"use client";

import { failureText } from "@/lib/failure-text";
import { useEffect, useState } from "react";
import { isConnectionFailure, type ListeningClient, type ListeningStatus } from "@/lib/listening-client";
import type { OfflineLeaseTerms } from "@/lib/offline-listening-lease";

function utc(ms: number): string {
  return `${new Date(ms).toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

/** Properties of {@link ListeningAllowance}. */
export interface ListeningAllowanceProps {
  /** Admission client of the signed-in account, or `null` before there is one. */
  client: ListeningClient | null;
  /**
   * Also say whether a local session can start without a connection, for surfaces that start
   * local sessions; streamed audio never starts offline.
   */
  localStarts?: boolean;
}

/**
 * Display server-counted Free starts and the UTC weekly reset, without playback polling.
 *
 * With `localStarts`, a plan that allows offline use also shows until when this browser's
 * offline lease lets a local session start without a connection, as checked when the display
 * mounted; without a connection it says so instead of asking for one.
 */
export function ListeningAllowance({ client, localStarts = false }: ListeningAllowanceProps) {
  const [status, setStatus] = useState<ListeningStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lost, setLost] = useState(false);
  const [lease, setLease] = useState<OfflineLeaseTerms | null | undefined>(undefined);
  useEffect(() => {
    if (!client) return;
    let active = true;
    // The subscription ends with the effect, so a notification always reaches a mounted display.
    const unsubscribe = client.subscribe(() => {
      setStatus(client.status);
      setError(null);
      setLost(false);
    });
    const checkLease = async () => {
      if (!localStarts) return;
      const terms = await client.offlineLease().catch(() => null);
      if (active) setLease(terms);
    };
    void client.refresh().then(checkLease, (cause: unknown) => {
      if (!active) return;
      setError(failureText(cause, "Allowance unavailable"));
      setLost(isConnectionFailure(cause));
      void checkLease();
    });
    return () => { active = false; unsubscribe(); };
  }, [client, localStarts]);
  const minutes = (terms: OfflineLeaseTerms) => terms.maxDurationS / 60;
  const offline = !status?.policy.offline_allowed || lease === undefined
    ? ""
    : lease
      ? ` Offline start is ready until ${utc(lease.expiresAt)} for local sessions up to ${minutes(lease)} minutes and renews when you are online.`
      : " Offline start after a reload is unavailable in this browser.";
  return (
    <p lang="en" role="status" className="mt-3 text-sm text-muted">
      {error
        ? lost && lease
          ? `No connection: local sessions up to ${minutes(lease)} minutes can still start until ${utc(lease.expiresAt)} with this browser's offline lease.`
          : error
        : status
          ? status.policy.tier === "FREE"
            ? `${status.usage.remaining} of ${status.usage.limit} Free starts remaining. Resets ${status.usage.resets_at.replace("T", " ").replace("+00:00", " UTC")}. Internet required for a new start.`
            : `Up to ${status.policy.max_duration_s / 60} minutes per session. Pause and seek do not count as new starts.${offline}`
          : "Checking listening allowance…"}
    </p>
  );
}
