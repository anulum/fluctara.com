// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Explicit optional visual choices
"use client";
import type { VisualRuntimeOptions } from "@/lib/visuals/visual-runtime";
import { SIGNAL_FFT_SIZES } from "@/lib/visuals/signal-observer";

/** Typed select whose values are validated against its declared choices. */
function Choice<T extends string>({ label, value, values, change }: {
  label: string; value: T; values: readonly T[]; change: (value: T) => void;
}) {
  return <label className="flex min-w-0 flex-col gap-1">{label}<select className="min-h-11 min-w-0 w-full rounded-lg border border-border bg-surface p-2 text-foreground focus-visible:outline-2 focus-visible:outline-accent" aria-label={label} value={value}
    onChange={event => { const selected = values.find(item => item === event.target.value); if (selected) change(selected); }}>
    {values.map(item => <option key={item} value={item}>{item}</option>)}
  </select></label>;
}

/** Present bounded drawing choices; none of these controls changes the audio stimulus. */
export function VisualControls({ options, change }: {
  options: VisualRuntimeOptions; change: (value: VisualRuntimeOptions) => void;
}) {
  return <fieldset className="grid min-w-0 grid-cols-1 gap-3 text-sm sm:grid-cols-3">
    <legend>Visual settings</legend>
    <Choice label="Visual scene" value={options.scene} values={["waveform", "spectrum", "spectrogram", "lissajous", "wave", "field"]}
      change={scene => change({ ...options, scene })}/>
    <Choice label="Signal channel" value={options.channel} values={["left", "right"]} change={channel => change({ ...options, channel })}/>
    <Choice label="Visual quality" value={options.quality} values={["low", "medium", "high"]} change={quality => change({ ...options, quality })}/>
    <Choice label="Visual palette" value={options.palette} values={["cyan", "amber", "violet"]} change={palette => change({ ...options, palette })}/>
    <Choice label="Artistic binding" value={options.binding} values={["rms", "band", "phase", "elapsed"]} change={binding => change({ ...options, binding })}/>
    <label className="flex min-w-0 flex-col gap-1">FFT window<select className="min-h-11 min-w-0 w-full rounded-lg border border-border bg-surface p-2 text-foreground focus-visible:outline-2 focus-visible:outline-accent" aria-label="FFT window" value={options.fftSize}
      onChange={event => { const fftSize = SIGNAL_FFT_SIZES.find(size => size === Number(event.target.value)); if (fftSize) change({ ...options, fftSize }); }}>
      {SIGNAL_FFT_SIZES.map(size => <option key={size} value={size}>{size} frames</option>)}
    </select></label>
    <label className="flex min-w-0 flex-col gap-1">Artistic seed<input className="min-h-11 min-w-0 w-full rounded-lg border border-border bg-surface p-2 text-foreground focus-visible:outline-2 focus-visible:outline-accent" aria-label="Artistic seed" type="number" min={0} max={0xffffffff} step={1}
      value={options.seed} onChange={event => { const seed = event.target.valueAsNumber;
        if (Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff) change({ ...options, seed }); }}/></label>
    <Choice label="Measured band" value={`${options.lowerHz}:${options.upperHz}`} values={["0:200", "200:2000", "2000:20000"]}
      change={band => { const [lowerHz, upperHz] = band.split(":").map(Number); change({ ...options, lowerHz, upperHz }); }}/>
  </fieldset>;
}
