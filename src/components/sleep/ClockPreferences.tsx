// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Reported journal

import { useState } from "react";
import { CHRONOTYPES } from "@/lib/sleep/contracts";
import type { ClockInput, ClockProfile, ClockSuggestion } from "@/lib/sleep/contracts";
import { clockInput } from "@/lib/sleep/admission";
import type { Messages } from "@/lib/sleep/messages";
import type { Action } from "./useWorkspace";

/** Restore declared civil preferences and inspect the exact selected clock rule, including midnight. */
export function ClockPreferences({ value, rule, m, busy, disabled, run }: {
  /** Actual saved owner profile; null remains explicitly unsaved. */ value: ClockProfile | null;
  /** Last admitted rule result, never inferred from a draft. */ rule: ClockSuggestion | null;
  /** Current translated text. */ m: Messages;
  /** Pending reads prevent concurrent rule requests. */ busy: boolean;
  /** Writes also wait for uncertainty readback. */ disabled: boolean;
  /** Submit immutable declared inputs. */ run: (action: Action) => void;
}) {
  const [invalid, setInvalid] = useState(false);
  return <section aria-label={m.clock} className="space-y-4 rounded-xl border border-border bg-surface p-5">
    <h2 className="text-xl font-semibold">{m.clock}</h2><p lang="en" translate="no">{m.clockNote}</p>
    {value ? <p>{m.source}: {m[value.measurement_source]}</p> : <p>{m.unsaved}</p>}
    <form key={value ? JSON.stringify([value.chronotype, value.wake_time, value.sleep_time]) : "unsaved"} className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
      event.preventDefault(); const input = new FormData(event.currentTarget);
      try {
        const declared = clockInput({ chronotype: input.get("chronotype") as ClockInput["chronotype"], wake_time: String(input.get("wake")), sleep_time: String(input.get("sleep")) });
        setInvalid(false); run({ kind: "saveClock", value: declared });
      } catch { setInvalid(true); }
    }}>
      <label>{m.chronotype}<select name="chronotype" defaultValue={value?.chronotype ?? "intermediate"} className="block min-h-11 rounded border border-border p-2" disabled={disabled}>
        {CHRONOTYPES.map((key) => <option key={key} value={key}>{m[key]}</option>)}
      </select></label>
      <label>{m.wake}<input name="wake" type="time" required defaultValue={value?.wake_time ?? "07:00"} className="block min-h-11 rounded border border-border p-2" disabled={disabled} /></label>
      <label>{m.bedtime}<input name="sleep" type="time" required defaultValue={value?.sleep_time ?? "23:00"} className="block min-h-11 rounded border border-border p-2" disabled={disabled} /></label>
      <button className="min-h-11 rounded border border-border px-4" disabled={disabled}>{m.saveClock}</button>
    </form>{invalid && <p role="alert">{m.invalid}</p>}<p>{m.hormones}: {m.unavailable}</p>
    <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
      event.preventDefault(); const form = event.currentTarget, raw = String(new FormData(form).get("hour")), hour = Number(raw);
      if (!form.checkValidity() || raw.trim() === "" || !Number.isInteger(hour) || hour < 0 || hour > 23) { setInvalid(true); return; }
      setInvalid(false); run({ kind: "recommend", hour });
    }}><label>{m.hour}<input name="hour" type="number" min="0" max="23" required defaultValue="0" className="block min-h-11 w-28 rounded border border-border p-2" disabled={busy} /></label>
      <button className="min-h-11 rounded border border-border px-4" disabled={busy}>{m.recommend}</button>
    </form>
    {rule && <article aria-label={m.clockResult} className="space-y-2">
      <h3 className="font-medium">{m.clockResult} · {rule.hour}:00</h3>
      <p>{m.source}: {m[rule.profile_source]}</p><p>{m.phase}: {rule.phase}</p><p>{m.frequency}: {rule.frequency} Hz · {m[rule.frequency_source]}</p>
      <p>{m.wake}: {rule.wake_time} · {m.bedtime}: {rule.sleep_time}</p>
      <p>{m.elapsed}: {rule.elapsed_since_wake_min} · {m.span}: {rule.declared_awake_span_min}</p>
      <p>{m.rule}: {rule.rule_id}</p><p>{rule.description}</p>
    </article>}
  </section>;
}
