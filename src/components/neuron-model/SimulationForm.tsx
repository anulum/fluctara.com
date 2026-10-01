// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Complete single-neuron and frequency-grid controls
"use client";

import { useState } from "react";
import type { ModelPreferences, SimulationControls } from "@/lib/neuron-model-contracts";
import type { ModelMessages } from "@/lib/neuron-model-messages";

type NumericControl = Exclude<keyof SimulationControls, "seed">;
const CONTROLS: { key: NumericControl; min: number; max: number; step: string }[] = [
  { key: "entrainment_freq_hz", min: 0.1, max: 100, step: "any" },
  { key: "duration_s", min: 0.1, max: 10, step: "any" },
  { key: "amplitude", min: 0, max: 1, step: "any" },
  { key: "tau_mem", min: 5, max: 100, step: "any" },
  { key: "noise_std", min: 0, max: 0.5, step: "any" },
  { key: "dt_ms", min: 0, max: 100, step: "any" },
];
const INPUT = "mt-2 min-h-11 w-full rounded-lg border border-border bg-background px-3 text-foreground focus-visible:outline-2 focus-visible:outline-accent";

function NumberControl({ value, min, max, step, onChange }: {
  value: number; min: number; max: number; step: string; onChange: (value: number) => void;
}) {
  const [edit, setEdit] = useState({ numeric: value, text: String(value) });
  if (!Object.is(edit.numeric, value)) setEdit({ numeric: value, text: Number.isFinite(value) ? String(value) : "" });
  return <input className={INPUT} type="number" required min={min} max={max} step={step} value={edit.text}
    onChange={(event) => {
      const text = event.target.value, numeric = text === "" ? NaN : Number(text);
      setEdit({ numeric, text }); onChange(numeric);
    }} />;
}

/** Bounded controls, with lossless text entry for the whole unsigned 64-bit seed. */
export function SimulationForm({ preferences, messages, disabled, onChange, onSimulate }: {
  preferences: ModelPreferences; messages: ModelMessages; disabled: boolean;
  onChange: (preferences: ModelPreferences) => void; onSimulate: () => void;
}) {
  return (
    <form onSubmit={(event) => { event.preventDefault(); onSimulate(); }}>
      <fieldset disabled={disabled} className="rounded-xl border border-border bg-surface p-5 disabled:opacity-70">
        <legend className="px-2 text-lg font-semibold">{messages.controls}</legend>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {CONTROLS.map(({ key, min, max, step }) => (
            <label key={key} className="text-sm text-muted">
              {messages.fields[key]}
              <NumberControl min={min} max={max} step={step} value={preferences.simulation[key]}
                onChange={(value) => onChange({ ...preferences, simulation: { ...preferences.simulation, [key]: value } })} />
            </label>
          ))}
          <label className="text-sm text-muted sm:col-span-2 lg:col-span-3">
            {messages.seed}
            <input className={INPUT} type="text" inputMode="numeric" pattern="[0-9]{1,20}" required maxLength={20}
              value={preferences.simulation.seed} aria-describedby="model-seed-hint"
              onChange={(event) => onChange({ ...preferences, simulation: { ...preferences.simulation, seed: event.target.value } })} />
          </label>
        </div>
        <p id="model-seed-hint" className="mt-3 text-xs leading-5 text-muted">{messages.seedHint}</p>
        <p className="mt-2 text-xs leading-5 text-muted">{messages.clockHint}</p>
        <button className="mt-4 min-h-11 rounded-lg bg-accent px-4 font-medium text-background disabled:opacity-50" type="submit">{messages.simulate}</button>
        <h2 className="mt-6 font-semibold">{messages.sweep}</h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-3">
          {([
            { key: "min_freq", label: messages.min, min: 0.1, max: 50, step: "any" },
            { key: "max_freq", label: messages.max, min: 1, max: 100, step: "any" },
            { key: "steps", label: messages.samples, min: 5, max: 50, step: "1" },
          ] as const).map(({ key, label, min, max, step }) => (
            <label key={key} className="text-sm text-muted">{label}
              <NumberControl min={min} max={max} step={step} value={preferences[key]}
                onChange={(value) => onChange({ ...preferences, [key]: value })} />
            </label>
          ))}
        </div>
      </fieldset>
    </form>
  );
}
