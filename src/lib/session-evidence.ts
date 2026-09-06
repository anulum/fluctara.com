// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Evidence graphs bound to one exact delivery receipt state.
"use client";

import { useEffect, useState } from "react";
import { api, type DeliveryReceipt, type EvidenceGraphEnvelope } from "./api";

/** Whether the evidence for the current receipt state is settled, and how. */
export type EvidenceState = "ready" | "loading" | "unavailable";

/** Evidence graphs for a receipt, and how far their lookup has got. */
export interface SessionEvidence {
  graphs: EvidenceGraphEnvelope[];
  state: EvidenceState;
}

/**
 * Identify a receipt together with how many checkpoints it has accepted.
 *
 * Evidence is bound to the receipt *state*, not merely to the receipt: appending
 * a checkpoint changes what the graphs should say, so the count is part of the
 * identity and a stale answer can never be presented against a newer receipt.
 *
 * @param receipt Receipt currently held, or null before one exists.
 * @returns A stable key for the receipt state, or null when there is no receipt.
 */
export function evidenceKeyFor(receipt: DeliveryReceipt | null): string | null {
  return receipt ? `${receipt.receipt_id}:${receipt.event_count}` : null;
}

/**
 * Look up the evidence graphs that link to the current delivery receipt.
 *
 * A lookup in flight for a superseded receipt state is ignored rather than
 * cancelled, so a late answer cannot overwrite a newer one. Until the answer for
 * the current state arrives the projection reports `loading`, never an empty
 * `ready` result that would read as "no evidence exists".
 *
 * @param receipt Receipt currently held, or null before one exists.
 * @returns Graphs for the current receipt state and that lookup's state.
 */
export function useSessionEvidence(receipt: DeliveryReceipt | null): SessionEvidence {
  const [lookup, setLookup] = useState<{
    key: string | null;
    graphs: EvidenceGraphEnvelope[];
    state: Exclude<EvidenceState, "loading">;
  }>({ key: null, graphs: [], state: "ready" });
  const key = evidenceKeyFor(receipt);
  const receiptId = receipt?.receipt_id;

  useEffect(() => {
    if (!receiptId || !key) return;
    let current = true;
    api
      .evidenceGraphsForDelivery(receiptId)
      .then((graphs) => {
        if (!current) return;
        setLookup({ key, graphs, state: "ready" });
      })
      .catch(() => {
        if (!current) return;
        setLookup({ key, graphs: [], state: "unavailable" });
      });
    return () => {
      current = false;
    };
  }, [key, receiptId]);

  return {
    graphs: lookup.key === key ? lookup.graphs : [],
    state: !key ? "ready" : lookup.key === key ? lookup.state : "loading",
  };
}
