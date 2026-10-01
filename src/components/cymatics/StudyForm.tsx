// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Complete cymatics study controls
import { useState } from "react";
import { defaultStudy, KINDS, PALETTES, type ImageControls, type Study } from "@/lib/cymatics/contracts";
import type { Catalogue, Preset } from "@/lib/cymatics/catalogue";
import type { Messages } from "@/lib/cymatics/messages";

const INPUT = "min-h-11 w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground";

function Numeric({ label, value, min, max, step = "any", change }: { label: string; value: number; min: number; max: number; step?: number | "any"; change: (value: number) => void }) {
  return <label className="grid gap-2 text-sm"><span>{label}</span><input className={INPUT} type="number" value={Number.isNaN(value) ? "" : value} min={min} max={max} step={step} required onChange={(event) => change(event.target.valueAsNumber)} /></label>;
}

function List({ label, value, change }: { label: string; value: number[] | null; change: (value: number[] | null) => void }) {
  const [text, setText] = useState(value?.join(", ") ?? "");
  return <label className="grid gap-2 text-sm"><span>{label}</span><textarea aria-label={label} className={`${INPUT} min-h-20 font-mono text-xs`} maxLength={8 * 1024 * 1024} value={text} onChange={(event) => {
    const next = event.target.value;
    setText(next);
    change(next.trim() === "" ? null : next.split(",").map((item) => item.trim() === "" ? Number.NaN : Number(item)));
  }} /></label>;
}

function presetStudy(value: Study, preset: Preset): Study {
  switch (value.kind) {
    case "chladni": case "faraday": return { ...value, frequency: preset.frequency_hz };
    case "oscilloscope": return { ...value, frequencies: [preset.frequency_hz], amplitudes: null };
    case "spectrum": return { ...value, frequencies: [preset.frequency_hz], signal: null };
    default: return value;
  }
}

function StudyFields({ value, change, m }: { value: Study; change: (value: Study) => void; m: Messages }) {
  switch (value.kind) {
    case "chladni": return <>
      <Numeric label="m" value={value.m} min={1} max={20} step={1} change={(m) => change({ ...value, m })} />
      <Numeric label="n" value={value.n} min={1} max={20} step={1} change={(n) => change({ ...value, n })} />
      <Numeric label={m.frequency} value={value.frequency} min={0} max={20000} change={(frequency) => change({ ...value, frequency })} />
      <Numeric label={m.resolution} value={value.resolution} min={8} max={256} step={1} change={(resolution) => change({ ...value, resolution })} />
    </>;
    case "faraday": return <>
      <Numeric label={m.frequency} value={value.frequency} min={0} max={20000} change={(frequency) => change({ ...value, frequency })} />
      <Numeric label={m.amplitude} value={value.amplitude} min={0} max={1} change={(amplitude) => change({ ...value, amplitude })} />
      <Numeric label={m.viscosity} value={value.viscosity} min={0} max={100} change={(viscosity) => change({ ...value, viscosity })} />
      <Numeric label={m.resolution} value={value.resolution} min={8} max={256} step={1} change={(resolution) => change({ ...value, resolution })} />
    </>;
    case "lissajous": return <>
      <Numeric label={m.freqX} value={value.freq_x} min={Number.MIN_VALUE} max={20000} change={(freq_x) => change({ ...value, freq_x })} />
      <Numeric label={m.freqY} value={value.freq_y} min={Number.MIN_VALUE} max={20000} change={(freq_y) => change({ ...value, freq_y })} />
      <Numeric label={m.phase} value={value.phase} min={-1e6} max={1e6} change={(phase) => change({ ...value, phase })} />
      <Numeric label={m.points} value={value.n_points} min={2} max={4096} step={1} change={(n_points) => change({ ...value, n_points })} />
    </>;
    case "oscilloscope": return <>
      <List label={m.tones} value={value.frequencies} change={(frequencies) => change({ ...value, frequencies: frequencies ?? [] })} />
      <List label={m.weights} value={value.amplitudes} change={(amplitudes) => change({ ...value, amplitudes })} />
      <Numeric label={m.duration} value={value.duration_ms} min={Number.MIN_VALUE} max={1000} change={(duration_ms) => change({ ...value, duration_ms })} />
      <Numeric label={m.rate} value={value.sample_rate} min={2} max={192000} step={1} change={(sample_rate) => change({ ...value, sample_rate })} />
    </>;
    case "spectrum": return <>
      <label className="grid gap-2 text-sm"><span>{m.source}</span><select aria-label={m.source} className={INPUT} value={value.signal === null ? "tones" : "pcm"} onChange={(event) => change(event.target.value === "pcm" ? { ...value, signal: [0, 0], frequencies: null } : { ...value, signal: null, frequencies: [440] })}>
        <option value="tones">{m.generated}</option><option value="pcm">{m.supplied}</option>
      </select></label>
      {value.signal === null ? <List key="tones" label={m.tones} value={value.frequencies} change={(frequencies) => change({ ...value, frequencies: frequencies ?? [] })} /> : <List key="pcm" label={m.pcm} value={value.signal} change={(signal) => change({ ...value, signal: signal ?? [] })} />}
      <Numeric label={m.rate} value={value.sample_rate} min={2} max={192000} step={1} change={(sample_rate) => change({ ...value, sample_rate })} />
    </>;
    case "scpn": return <>
      <Numeric label={m.layer} value={value.layer} min={1} max={16} step={1} change={(layer) => change({ ...value, layer })} />
      <Numeric label={m.phase} value={value.phase} min={-1e6} max={1e6} change={(phase) => change({ ...value, phase })} />
      <Numeric label={m.resolution} value={value.resolution} min={8} max={256} step={1} change={(resolution) => change({ ...value, resolution })} />
    </>;
  }
}

/** Edit every supported study; rendering is explicit and never changes an existing result. */
export function StudyForm({ value, change, catalogue, m, busy, render, cancel, revision }: {
  value: ImageControls; change: (value: ImageControls) => void; catalogue: Catalogue | null; m: Messages;
  busy: boolean; render: () => void; cancel: () => void; revision: number;
}) {
  const [preset, setPreset] = useState("");
  const editable = value.study.kind !== "lissajous" && value.study.kind !== "scpn";
  return <form className="space-y-5 rounded-xl border border-border bg-surface p-5" onSubmit={(event) => { event.preventDefault(); render(); }}>
    <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
      <label className="grid gap-2 text-sm"><span>{m.kind}</span><select aria-label={m.kind} className={INPUT} value={value.study.kind} onChange={(event) => {
        const kind = KINDS.find((kind) => kind === event.target.value);
        if (kind) { setPreset(""); change({ ...value, study: defaultStudy(kind) }); }
      }}>{KINDS.map((kind) => <option key={kind} value={kind}>{m.kinds[kind]}</option>)}</select></label>
      <label className="grid gap-2 text-sm"><span>{m.palette}</span><select aria-label={m.palette} className={INPUT} value={value.colour_scheme} onChange={(event) => {
        const colour_scheme = PALETTES.find((palette) => palette === event.target.value);
        if (colour_scheme) change({ ...value, colour_scheme });
      }}>{PALETTES.map((palette) => <option key={palette} value={palette}>{m.palettes[palette]}</option>)}</select></label>
      <label className="grid gap-2 text-sm sm:col-span-2"><span>{m.preset}</span><select aria-label={m.preset} className={INPUT} disabled={!catalogue || !editable} value={preset} onChange={(event) => {
        const next = catalogue?.presets.find((preset) => preset.id === event.target.value);
        setPreset(event.target.value);
        if (next) change({ ...value, study: presetStudy(value.study, next), colour_scheme: next.colour_scheme });
      }}><option value="">{m.custom}</option>{catalogue?.presets.map((preset) => <option key={preset.id} value={preset.id}>{m.presets[preset.id]} · {preset.frequency_hz} Hz · {preset.basis === "cultural_tradition" ? m.tradition : preset.basis === "nominal_reference" ? m.nominal : m.example}</option>)}</select></label>
      <p className="text-sm leading-6 text-muted sm:col-span-2">{m.semantics[value.study.kind]}</p>
      <StudyFields key={`${value.study.kind}:${revision}:${preset}`} value={value.study} change={(study) => { setPreset(""); change({ ...value, study }); }} m={m} />
      <Numeric label={m.width} value={value.width} min={8} max={1024} step={1} change={(width) => change({ ...value, width })} />
      <Numeric label={m.height} value={value.height} min={8} max={1024} step={1} change={(height) => change({ ...value, height })} />
    </fieldset>
    <div className="flex flex-wrap gap-3"><button className="min-h-11 rounded-lg bg-accent px-4 font-medium text-background" type="submit" disabled={busy}>{busy ? m.busy : m.render}</button>{busy && <button className="min-h-11 rounded-lg border border-border px-4" type="button" onClick={cancel}>{m.cancel}</button>}</div>
  </form>;
}
