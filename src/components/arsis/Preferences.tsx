// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Explicit persisted editorial preferences
import { useState } from "react";
import { numeric, preferenceInput } from "@/lib/arsis/admission";
import { SCHEDULE_KEYS, type Goal, type Preferences as Settings } from "@/lib/arsis/contracts";
import { label, type Messages } from "@/lib/arsis/messages";

/** Edit ordered aims and supported schedule keys while retaining unknown saved fields. */
export function Preferences({ value, goals, m, disabled, save }: {
  value: Settings; goals: readonly Goal[]; m: Messages; disabled: boolean; save: (value: Settings) => void;
}) {
  const [draft, setDraft] = useState(value);
  const [scalars, setScalars] = useState(() => Object.fromEntries(Object.entries(value.sensitivity_profile).map(([key, number]) => [key, String(number)])));
  const [name, setName] = useState(""); const [number, setNumber] = useState(""); const [error, setError] = useState(false);
  const add = () => {
    try {
      const key = name.trim();
      if (!key || key.length > 128 || key in scalars || !number.trim() || Object.keys(scalars).length >= 128) throw new Error(m.invalid);
      numeric(Number(number), -Number.MAX_VALUE, Number.MAX_VALUE);
      setScalars({ ...scalars, [key]: number }); setName(""); setNumber(""); setError(false);
    } catch { setError(true); }
  };
  const submit = () => {
    try {
      const sensitivity_profile = Object.fromEntries(Object.entries(scalars).map(([key, raw]) => {
        if (!raw.trim()) throw new Error(m.invalid);
        return [key, numeric(Number(raw), -Number.MAX_VALUE, Number.MAX_VALUE)];
      }));
      save(preferenceInput({ ...draft, sensitivity_profile })); setError(false);
    } catch { setError(true); }
  };
  return <section className="space-y-4 rounded-xl border border-border bg-surface p-5" aria-label={m.preferences}>
    <h2 className="text-xl font-semibold">{m.preferences}</h2>
    {error && <p role="alert">{m.invalid}</p>}
    <fieldset disabled={disabled} className="space-y-3"><legend>{m.preferred}</legend>
      <div className="flex flex-wrap gap-3">{goals.map((goal) => <label key={goal.id} className="inline-flex min-h-11 items-center gap-2">
        <input type="checkbox" checked={draft.preferred_goals.includes(goal.id)} onChange={(event) => setDraft({ ...draft, preferred_goals: event.target.checked ? [...draft.preferred_goals, goal.id] : draft.preferred_goals.filter((id) => id !== goal.id) })} />{label(m, goal.id)}
      </label>)}</div>
      <ol className="space-y-2">{draft.preferred_goals.map((id, index) => <li key={`${id}:${index}`} className="flex min-h-11 items-center gap-3">
        <span>{index + 1}. {label(m, id)}</span><button type="button" className="min-h-11 rounded border border-border px-3" disabled={index === 0} onClick={() => {
          const next = [...draft.preferred_goals]; [next[index - 1], next[index]] = [next[index], next[index - 1]];
          setDraft({ ...draft, preferred_goals: next });
        }}>{m.up}</button><button type="button" className="min-h-11 rounded border border-border px-3" onClick={() => setDraft({ ...draft, preferred_goals: draft.preferred_goals.filter((_, position) => position !== index) })}>{m.remove}</button>
      </li>)}</ol>
    </fieldset>
    <fieldset disabled={disabled} className="grid gap-3 sm:grid-cols-2"><legend className="mb-3">{m.schedule}</legend>
      {SCHEDULE_KEYS.map((key) => {
        const saved = draft.circadian_preferences[key];
        const chosen = typeof saved === "string" && goals.some((goal) => goal.id === saved) ? saved : saved === null || saved === undefined ? "" : "retained";
        return <label key={key} className="grid gap-2 text-sm"><span>{m[key]}</span><select aria-label={m[key]} className="min-h-11 rounded border border-border bg-background px-3" value={chosen} onChange={(event) => setDraft({ ...draft, circadian_preferences: { ...draft.circadian_preferences, [key]: event.target.value || null } })}>
          <option value="">{m.automatic}</option>{chosen === "retained" && <option value="retained">{m.unknown}</option>}
          {goals.map((goal) => <option key={goal.id} value={goal.id}>{label(m, goal.id)}</option>)}
        </select></label>;
      })}
    </fieldset>
    <details><summary className="min-h-11 cursor-pointer">{m.scalars}</summary><p lang="en" translate="no" className="mb-3 text-sm text-muted">{m.scalarNote}</p>
      <fieldset disabled={disabled} className="space-y-3">
        {Object.entries(scalars).map(([key, raw]) => <label key={key} className="grid gap-2 text-sm"><span>{key}</span><input className="min-h-11 rounded border border-border bg-background px-3" type="number" step="any" value={raw} onChange={(event) => setScalars({ ...scalars, [key]: event.target.value })} /></label>)}
        <div className="grid gap-3 sm:grid-cols-2"><label className="grid gap-2 text-sm"><span>{m.key}</span><input className="min-h-11 rounded border border-border bg-background px-3" maxLength={128} value={name} onChange={(event) => setName(event.target.value)} /></label>
          <label className="grid gap-2 text-sm"><span>{m.value}</span><input className="min-h-11 rounded border border-border bg-background px-3" type="number" step="any" value={number} onChange={(event) => setNumber(event.target.value)} /></label></div>
        <button type="button" className="min-h-11 rounded border border-border px-3" onClick={add}>{m.add}</button>
      </fieldset>
    </details>
    <button type="button" className="min-h-11 rounded-lg bg-accent px-4 font-medium text-background disabled:opacity-50" disabled={disabled} onClick={submit}>{m.save}</button>
  </section>;
}
