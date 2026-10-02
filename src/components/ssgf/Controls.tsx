// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Complete geometry controls
"use client";

import { useId } from "react";
import type { Preferences } from "@/lib/ssgf/contracts";
import type { SsgfMessages } from "@/lib/ssgf/messages";

/** Label every native control while preserving invalid drafts for deliberate correction. */
export function Controls({ preferences, messages, disabled, onChange }: {
  preferences: Preferences; messages: SsgfMessages; disabled: boolean; onChange: (preferences: Preferences) => void;
}) {
  const seedHint = useId();
  const fields = [
    { key: "lr_z", label: messages.learning, min: 0, max: 1, step: 0.001 },
    { key: "n_micro", label: messages.micro, min: 1, max: 100, step: 1 },
    { key: "noise_amp", label: messages.noise, min: 0, max: 1, step: 0.001 },
    { key: "n_outer", label: messages.outer, min: 1, max: 100, step: 1 },
  ] as const;
  return <fieldset disabled={disabled} className="rounded-xl border border-border bg-surface p-5">
    <legend className="px-2 font-semibold">{messages.controls}</legend>
    <p className="mb-4 text-sm text-muted">{messages.layers}</p>
    <div className="grid gap-4 sm:grid-cols-2">
      {fields.map(({ key, label, min, max, step }) => <label key={key} className="text-sm">
        <span className="mb-2 block">{label}</span>
        <input className="min-h-11 w-full rounded-lg border border-border bg-background px-3" type="number" min={min} max={max} step={step}
          value={Number.isFinite(preferences[key]) ? preferences[key] : ""}
          onChange={(event) => onChange({ ...preferences, [key]: event.currentTarget.valueAsNumber })} />
      </label>)}
      <div className="text-sm sm:col-span-2"><label><span className="mb-2 block">{messages.seed}</span>
          <input className="min-h-11 w-full rounded-lg border border-border bg-background px-3 font-mono" type="text" inputMode="numeric" maxLength={20}
            value={preferences.seed_decimal} aria-describedby={seedHint} onChange={(event) => onChange({ ...preferences, seed_decimal: event.currentTarget.value })} />
        </label>
        <span id={seedHint} className="mt-2 block text-xs leading-5 text-muted">{messages.seedHint}</span>
      </div>
      <label className="flex min-h-11 items-center gap-3 text-sm sm:col-span-2">
        <input type="checkbox" checked={preferences.pgbo_enabled} onChange={(event) => onChange({ ...preferences, pgbo_enabled: event.currentTarget.checked })} />
        {messages.pgbo}
      </label>
    </div>
  </fieldset>;
}
