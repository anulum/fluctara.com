// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Deliberate reported metadata and subjective ratings
import { useState } from "react";
import { numeric } from "@/lib/arsis/admission";
import type { Protocol, SessionReport } from "@/lib/arsis/contracts";
import type { Messages } from "@/lib/arsis/messages";

/** Require separate explicit actions for a self-report and a subjective rating. */
export function Observation({ protocol, m, disabled, record, rate }: {
  protocol: Protocol; m: Messages; disabled: boolean; record: (report: SessionReport) => void; rate: (score: number) => void;
}) {
  const [duration, setDuration] = useState(String(protocol.duration_minutes)); const [completed, setCompleted] = useState(false);
  const [score, setScore] = useState(""); const [error, setError] = useState(false);
  return <section aria-label={m.report} className="space-y-5 rounded-xl border border-border bg-surface p-5">
    <h2 className="text-xl font-semibold">{m.report}</h2><p lang="en" translate="no" className="text-sm text-muted">{m.reportNote}</p>{error && <p role="alert">{m.invalid}</p>}
    <form className="space-y-3" onSubmit={(event) => {
      event.preventDefault();
      try { if (!duration.trim()) throw new Error(m.invalid); record({ protocol, duration_minutes: numeric(Number(duration), 1, 60, true), completed }); setError(false); } catch { setError(true); }
    }}><fieldset disabled={disabled} className="space-y-3">
      <label className="grid max-w-xs gap-2 text-sm"><span>{m.minutes}</span><input className="min-h-11 rounded border border-border bg-background px-3" type="number" min={1} max={60} step={1} required value={duration} onChange={(event) => setDuration(event.target.value)} /></label>
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={completed} onChange={(event) => setCompleted(event.target.checked)} />{m.reportedComplete}</label>
      <button type="submit" className="min-h-11 rounded border border-border px-4">{m.record}</button>
    </fieldset></form>
    <form className="space-y-3 border-t border-border pt-5" onSubmit={(event) => {
      event.preventDefault();
      try { if (!score) throw new Error(m.invalid); rate(numeric(Number(score), 0, 1)); setError(false); } catch { setError(true); }
    }}><h3 className="font-medium">{m.rating}</h3><p lang="en" translate="no" className="text-sm text-muted">{m.ratingNote}</p>
      <fieldset disabled={disabled} className="space-y-3"><label className="grid max-w-xs gap-2 text-sm"><span>{m.rating}</span><select aria-label={m.rating} className="min-h-11 rounded border border-border bg-background px-3" required value={score} onChange={(event) => setScore(event.target.value)}><option value="">{m.chooseRating}</option>{[0, 0.25, 0.5, 0.75, 1].map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
        <button type="submit" className="min-h-11 rounded border border-border px-4">{m.rate}</button>
      </fieldset>
    </form>
  </section>;
}
