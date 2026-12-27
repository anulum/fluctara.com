// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Reported journal

import { useState } from "react";
import { INTENTS } from "@/lib/sleep/contracts";
import type { CueReceipt, DreamRecord, Intent } from "@/lib/sleep/contracts";
import type { Messages } from "@/lib/sleep/messages";
import type { Action } from "./useWorkspace";

/** Retain complete personal narratives and distinguish cue intention from emitted output. */
export function DreamJournal({ rows, value, receipt, m, busy, disabled, run, choose }: {
  /** Actual newest at most100 account journal records. */ rows: DreamRecord[];
  /** Selected actual journal snapshot. */ value: DreamRecord | null;
  /** Latest explicitly recorded intention, independent of an emitted signal. */ receipt: CueReceipt | null;
  /** Current translated labels. */ m: Messages;
  /** Pending transport prevents changing document selection. */ busy: boolean;
  /** Unconfirmed writes also disable appends. */ disabled: boolean;
  /** Freeze the intent before transport. */ run: (action: Action) => void;
  /** Choose only a document present in the admitted owner list. */ choose: (row: DreamRecord) => void;
}) {
  const [invalid, setInvalid] = useState(false);
  return <section aria-label={m.dreams} className="space-y-4 rounded-xl border border-border bg-surface p-5">
    <h2 className="text-xl font-semibold">{m.dreams}</h2>
    <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
      event.preventDefault(); run({ kind: "startDream", intent: new FormData(event.currentTarget).get("intent") as Intent });
    }}><label className="min-w-0 max-w-full">{m.intent}<select name="intent" className="block min-h-11 w-full min-w-0 max-w-full rounded border border-border p-2" disabled={disabled}>
      {INTENTS.map((intent) => <option value={intent} key={intent}>{m[intent]}</option>)}
    </select></label><button className="min-h-11 rounded border border-border px-4" disabled={disabled}>{m.startDream}</button></form>
    {!rows.length && <p>{m.emptyDreams}</p>}
    <label>{m.chooseDream}<select className="mt-1 block min-h-11 max-w-full rounded border border-border p-2" value={value?.session_id ?? ""} disabled={busy} onChange={(event) => {
      const row = rows.find((row) => row.session_id === event.target.value); if (row) { setInvalid(false); choose(row); }
    }}><option value="">{m.select}</option>{rows.map((row) => <option key={row.session_id} value={row.session_id}>{row.started_at} · {m[row.protocol]} · {m[row.measurement_source]}</option>)}</select></label>
    {value && <article aria-label={value.session_id} className="space-y-3">
      <dl className="space-y-2"><div><dt>{m.source}</dt><dd>{m[value.measurement_source]}</dd></div>
        <div><dt>{m.intent}</dt><dd>{m[value.protocol]}</dd></div><div><dt>{m.started}</dt><dd><time dateTime={value.started_at}>{value.started_at}</time></dd></div>
        <div><dt>{m.ended}</dt><dd>{value.ended_at ? <time dateTime={value.ended_at}>{value.ended_at}</time> : m.open}</dd></div>
        <div><dt>{m.requested}</dt><dd>{value.cue_requests}</dd></div><div><dt>{m.emitted}</dt><dd>0 · {m.noOutput}</dd></div>
        <div><dt>{m.frequency}</dt><dd>{value.target_frequency} Hz · {m[value.frequency_source]}</dd></div><div><dt>{m.rem}</dt><dd>{m.unavailable}</dd></div>
      </dl><p lang="en" translate="no">{m.cueNote}</p>
      {value.ended_at === null ? <div className="space-y-3">
        <button type="button" className="min-h-11 rounded border border-border px-4" disabled={disabled} onClick={() => run({ kind: "cue", id: value.session_id })}>{m.cue}</button>
        <form key={value.session_id} className="space-y-3" onSubmit={(event) => {
          event.preventDefault(); const narrative = String(new FormData(event.currentTarget).get("narrative"));
          if (Array.from(narrative).length > 8000) { setInvalid(true); return; }
          setInvalid(false); run({ kind: "stopDream", id: value.session_id, narrative });
        }}><label className="block">{m.narrative}<textarea name="narrative" defaultValue={value.dream_report} maxLength={16000} rows={5} className="mt-1 block w-full rounded border border-border p-2" disabled={disabled} /></label>
          <p className="text-sm text-muted">{m.narrativeLimit}</p>{invalid && <p role="alert">{m.invalid}</p>}
          <button className="min-h-11 rounded border border-border px-4" disabled={disabled}>{m.finishDream}</button>
        </form></div> : <div><h3 className="font-medium">{m.narrative}</h3><p className="whitespace-pre-wrap break-words">{value.dream_report}</p></div>}
      {receipt && <p role="status">{receipt.cue_requests} · {m.requested} · {m.noOutput} · {receipt.reason}</p>}
    </article>}
  </section>;
}
