// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Reported morning recall for a single learning plan

import { useState } from "react";
import type { TmrPlanRecord } from "@/lib/sleep/contracts";
import type { Messages } from "@/lib/sleep/messages";

/** Own one plan's draft. Closing the journal or switching plans unmounts this form. */
export function MorningRecall({ plan, m, busy, save }: {
  /** Selected plan and the admitted morning history. */ plan: TmrPlanRecord;
  /** Labels in the active language. */ m: Messages;
  /** Prevent concurrent edits while reading or saving the plan. */ busy: boolean;
  /** Return true only after the server confirms the report and the refreshed plan. */
  save: (id: string, notes: string, confidence: number, disrupted: boolean) => Promise<boolean>;
}) {
  const [recallNotes, setRecallNotes] = useState("");
  const [confidence, setConfidence] = useState(3);
  const [disrupted, setDisrupted] = useState(false);

  /** Retain the current draft on a transport error. A refusal closes the entire form. */
  const submit = async () => {
    if (await save(plan.plan_id, recallNotes, confidence, disrupted)) {
      setRecallNotes("");
      setConfidence(3);
      setDisrupted(false);
    }
  };
  return (
    <>
      <form onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        <fieldset className="min-w-0 space-y-2" disabled={busy}>
          <label className="block">
            {m.tmrRecallNotes}
            <textarea
              rows={3}
              value={recallNotes}
              maxLength={8000}
              onChange={(event) => setRecallNotes(event.target.value)}
              className="mt-1 block w-full rounded border border-border p-2"
            />
          </label>
          <div className="flex flex-wrap items-baseline gap-3">
            <label>
              {m.tmrConfidence}
              <select className="ml-2 min-h-11 rounded border border-border p-2" value={confidence} onChange={(event) => setConfidence(Number(event.target.value))}>
                {[1, 2, 3, 4, 5].map((rating) => <option key={rating} value={rating}>{rating}</option>)}
              </select>
            </label>
            <label className="flex min-h-11 items-baseline gap-2">
              <input type="checkbox" checked={disrupted} onChange={(event) => setDisrupted(event.target.checked)} />
              {m.tmrDisrupted}
            </label>
            <button type="submit" className="min-h-11 rounded border border-border px-4">{m.tmrLogRecall}</button>
          </div>
        </fieldset>
      </form>
      {plan.recall_logs.length === 0 ? <p className="text-sm text-muted">{m.tmrRecallEmpty}</p>
        : <ul className="space-y-1 text-sm">{plan.recall_logs.map((entry) => <li key={entry.log_id}>{entry.confidence_rating}/5 · {entry.recall_notes}</li>)}</ul>}
    </>
  );
}
