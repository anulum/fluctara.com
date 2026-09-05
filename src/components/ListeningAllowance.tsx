// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Listening allowance display
"use client";

import { useEffect, useState } from "react";
import type { ListeningClient, ListeningStatus } from "@/lib/listening-client";

/** Display server-counted Free starts and the UTC weekly reset, without playback polling. */
export function ListeningAllowance({ client }: { client: ListeningClient | null }) {
  const [status, setStatus] = useState<ListeningStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!client) return;
    let active = true;
    const unsubscribe = client.subscribe(() => {
      if (active) { setStatus(client.status); setError(null); }
    });
    void client.refresh().catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : "Allowance unavailable");
    });
    return () => { active = false; unsubscribe(); };
  }, [client]);
  return (
    <p role="status" className="mt-3 text-sm text-muted">
      {error ?? (status
        ? status.policy.tier === "FREE"
          ? `${status.usage.remaining} of ${status.usage.limit} Free starts remaining. Resets ${status.usage.resets_at.replace("T", " ").replace("+00:00", " UTC")}. Internet required for a new start.`
          : `Up to ${status.policy.max_duration_s / 60} minutes per session. Pause and seek do not count as new starts.`
        : "Checking listening allowance…")}
    </p>
  );
}
