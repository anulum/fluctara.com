// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Explicit goal and caller-supplied context
import { useState } from "react";
import { selection } from "@/lib/arsis/admission";
import { CONTEXT_FIELDS, type Goal, type Selection as Request } from "@/lib/arsis/contracts";
import { label, type Messages } from "@/lib/arsis/messages";

/** Leave unknown numeric context blank rather than filling it with an inferred measurement. */
export function Selection({ goals, m, disabled, choose }: { goals: readonly Goal[]; m: Messages; disabled: boolean; choose: (value: Request) => void }) {
  const [goal, setGoal] = useState(""); const [count, setCount] = useState("3");
  const [context, setContext] = useState<Record<string, string>>({}); const [error, setError] = useState(false);
  return <form className="space-y-4 rounded-xl border border-border bg-surface p-5" onSubmit={(event) => {
    event.preventDefault();
    try { const input = selection(goal, count, context, goals); setError(false); choose(input); } catch { setError(true); }
  }}>
    <h2 className="text-xl font-semibold">{m.choose}</h2>{error && <p role="alert">{m.invalid}</p>}
    <fieldset disabled={disabled} className="grid gap-4 sm:grid-cols-2">
      <label className="grid gap-2 text-sm"><span>{m.goal}</span><select aria-label={m.goal} className="min-h-11 rounded border border-border bg-background px-3" value={goal} onChange={(event) => setGoal(event.target.value)}><option value="">{m.automatic}</option>{goals.map((aim) => <option key={aim.id} value={aim.id}>{label(m, aim.id)}</option>)}</select></label>
      <label className="grid gap-2 text-sm"><span>{m.count}</span><input className="min-h-11 rounded border border-border bg-background px-3" type="number" min={1} max={10} step={1} required value={count} onChange={(event) => setCount(event.target.value)} /></label>
    </fieldset>
    <details><summary className="min-h-11 cursor-pointer">{m.context}</summary><p className="mb-4 text-sm text-muted"><span lang="en" translate="no">{m.contextNote}</span></p>
      <fieldset disabled={disabled} className="grid gap-3 sm:grid-cols-2">{CONTEXT_FIELDS.map((field) => <label key={field.key} className="grid gap-2 text-sm"><span>{m[field.key]} · {field.unit}</span><input className="min-h-11 rounded border border-border bg-background px-3" type="number" min={0} max={field.max} step="any" value={context[field.key] ?? ""} onChange={(event) => setContext({ ...context, [field.key]: event.target.value })} /></label>)}</fieldset>
    </details>
    <button type="submit" disabled={disabled} className="min-h-11 rounded-lg bg-accent px-4 font-medium text-background disabled:opacity-50">{m.choose}</button>
  </form>;
}
