// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Reported journal

import { useState } from "react";
import { STAGES } from "@/lib/sleep/contracts";
import type { Catalogue, SleepRecord, Stage } from "@/lib/sleep/contracts";
import { stageLabel, type Messages } from "@/lib/sleep/messages";
import type { Action } from "./useWorkspace";

/** Display full source-labelled history and accept only deliberate bounded stage reports. */
export function SleepRecords({ rows, value, catalogue, m, busy, disabled, run }: {
  /** Actual newest at most100 owner records. */ rows: SleepRecord[];
  /** Selected actual record snapshot, or no selection. */ value: SleepRecord | null;
  /** Declared server ranges in Hz. */ catalogue: Catalogue;
  /** Current interface labels. */ m: Messages;
  /** Any pending request prevents changing the selected record. */ busy: boolean;
  /** Writes also wait for uncertain-result readback. */ disabled: boolean;
  /** Submit frozen intent to the mounted request owner. */ run: (action: Action) => void;
}) {
  const [invalid, setInvalid] = useState(false);
  return <section aria-label={m.sleep} className="space-y-4 rounded-xl border border-border bg-surface p-5">
    <h2 className="text-xl font-semibold">{m.sleep}</h2>
    <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
      event.preventDefault(); const input = new FormData(event.currentTarget);
      run({ kind: "startSleep", stage: input.get("target") as Stage });
    }}>
      <label>{m.target}<select name="target" defaultValue="n3" className="block min-h-11 rounded border border-border p-2" disabled={disabled}>
        {STAGES.map((stage) => <option key={stage} value={stage}>{stageLabel(stage, m)}</option>)}
      </select></label>
      <button className="min-h-11 rounded border border-border px-4" disabled={disabled}>{m.startSleep}</button>
    </form>
    {!rows.length && <p>{m.emptySleep}</p>}
    <label>{m.chooseSleep}<select className="mt-1 block min-h-11 max-w-full rounded border border-border p-2" disabled={busy} value={value?.session_id ?? ""} onChange={(event) => {
      if (event.target.value) { setInvalid(false); run({ kind: "readSleep", id: event.target.value }); }
    }}><option value="">{m.select}</option>{rows.map((row) => <option value={row.session_id} key={row.session_id}>{row.started_at} · {stageLabel(row.target_stage, m)} · {m[row.measurement_source]}</option>)}</select></label>
    {value && <article className="space-y-4" aria-label={value.session_id}>
      <dl className="space-y-2"><div><dt>{m.source}</dt><dd>{m[value.measurement_source]}</dd></div>
        <div><dt>{m.started}</dt><dd><time dateTime={value.started_at}>{value.started_at}</time></dd></div>
        <div><dt>{m.ended}</dt><dd>{value.ended_at ? <time dateTime={value.ended_at}>{value.ended_at}</time> : m.open}</dd></div>
        <div><dt>{m.deep}</dt><dd>{value.total_deep_min} min</dd></div><div><dt>{m.remMinutes}</dt><dd>{value.total_rem_min} min</dd></div>
        <div><dt>{m.score}</dt><dd>{m.unavailable}</dd></div>
      </dl>
      {value.ended_at === null && <div className="space-y-3"><form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
        event.preventDefault(); const form = event.currentTarget, input = new FormData(form), raw = String(input.get("minutes")), minutes = Number(raw);
        if (!form.checkValidity() || raw.trim() === "" || !Number.isFinite(minutes) || minutes < 0 || minutes > 1440) { setInvalid(true); return; }
        setInvalid(false); run({ kind: "stage", id: value.session_id, stage: input.get("stage") as Stage, minutes });
      }}>
        <label>{m.stage}<select name="stage" defaultValue="n3" className="block min-h-11 rounded border border-border p-2" disabled={disabled}>
          {STAGES.map((stage) => <option key={stage} value={stage}>{stageLabel(stage, m)}</option>)}
        </select></label>
        <label>{m.minutes}<input name="minutes" type="number" required min="0" max="1440" step="any" defaultValue="0" className="block min-h-11 w-36 rounded border border-border p-2" disabled={disabled} /></label>
        <button className="min-h-11 rounded border border-border px-4" disabled={disabled}>{m.append}</button>
      </form>{invalid && <p role="alert">{m.invalid}</p>}
      <button type="button" className="min-h-11 rounded border border-border px-4" disabled={disabled} onClick={() => run({ kind: "stopSleep", id: value.session_id })}>{m.finishSleep}</button></div>}
      <h3 className="font-medium">{m.history} ({value.stages_history.length})</h3>
      <ol className="space-y-2">{value.stages_history.map((row, index) => <li key={index} className="rounded border border-border p-3">
        {stageLabel(row.stage, m)} · {row.duration_min} min · <time dateTime={row.at}>{row.at}</time> · {m[row.measurement_source ?? "legacy_unknown"]}
      </li>)}</ol>
    </article>}
    <details><summary className="min-h-11 cursor-pointer">{m.catalogue}</summary><p lang="en" translate="no">{m.catalogueNote}</p><ul>{STAGES.map((stage) => <li key={stage}>{stageLabel(stage, m)}: {catalogue[stage].low_hz}–{catalogue[stage].high_hz} Hz</li>)}</ul></details>
  </section>;
}
