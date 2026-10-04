// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Exact-frame scene and volume editing
"use client";
import { newTimelineScene, type TimelineScene } from "@/lib/studio-timeline";
import { volumeAt } from "@/lib/studio-automation";

/** Edit a single scene; frame trimming retains the value of an interrupted ramp. */
export function TimelineSceneEditor({ scene, rate, onChange }: {
  scene: TimelineScene; rate: 44100 | 48000; onChange: (next: TimelineScene) => void;
}) {
  const number = (key: string, value: string) => onChange({ ...scene, body: { ...scene.body, [key]: Number(value) } });
  const body = scene.body;
  return <fieldset className="min-w-0 space-y-3" aria-label="Selected scene">
    <label className="block">Scene title<input className="block w-full rounded border border-border bg-surface p-2" value={scene.label} onChange={event => onChange({ ...scene, label: event.target.value })}/></label>
    <label className="block">Scene type<select value={body.type} className="block w-full bg-surface p-2" onChange={event => onChange({ ...scene, body: newTimelineScene(rate, event.target.value as typeof body.type).body })}>
      <option value="binaural">Binaural</option><option value="isochronic">Isochronic</option><option value="solfeggio">Solfeggio</option><option value="noise">Noise</option>
    </select></label>
    <div className="grid gap-3 sm:grid-cols-2">
    <label>Duration (frames)<input className="block w-full bg-surface p-2" type="number" min={rate / 50} step="1" value={scene.duration_frames} onChange={event => {
      const duration = Number(event.target.value);
      const volume = scene.volume.filter(point => point.frame === 0 || point.frame <= duration);
      if (duration > 0 && scene.volume.some(point => point.frame > duration) && volume.at(-1)!.frame < duration) volume.push({ frame: duration, value: volumeAt(scene.volume, duration), rule: "linear" });
      onChange({ ...scene, duration_frames: duration, transition_frames: Math.min(scene.transition_frames, duration), volume });
    }}/></label>
    <label>Transition (frames)<input className="block w-full bg-surface p-2" type="number" min={rate / 50} max={scene.duration_frames} step="1" value={scene.transition_frames} onChange={event => onChange({ ...scene, transition_frames: Number(event.target.value) })}/></label>
    <label>Boundary curve<select className="block w-full bg-surface p-2" value={scene.transition_curve} onChange={event => onChange({ ...scene, transition_curve: event.target.value as TimelineScene["transition_curve"] })}>
      {["linear", "logarithmic", "raised-cosine", "hold"].map(curve => <option key={curve}>{curve}</option>)}
    </select></label>
    {Object.entries(body).filter(([key]) => key !== "type" && key !== "color").map(([key, value]) => <label key={key}>{key.replaceAll("_", " ")}<input aria-label={key.replaceAll("_", " ")} className="block w-full bg-surface p-2" type="number" step="any" value={value} onChange={event => number(key, event.target.value)}/></label>)}
    {body.type === "noise" && <label>Noise color<select className="block bg-surface p-2" value={body.color} onChange={event => onChange({ ...scene, body: { ...body, color: event.target.value as typeof body.color } })}>{["white", "pink", "brown"].map(color => <option key={color}>{color}</option>)}</select></label>}
    </div>
    <label className="mr-4"><input type="checkbox" checked={scene.muted} onChange={event => onChange({ ...scene, muted: event.target.checked })}/> Mute scene</label>
    <label><input type="checkbox" checked={scene.solo} onChange={event => onChange({ ...scene, solo: event.target.checked })}/> Solo scene</label>
    <fieldset className="min-w-0 rounded border border-border p-3"><legend>Volume automation</legend>
      <p className="text-sm text-muted">Step holds the previous level until the point. Linear ramps into the point. Gain 1 preserves the carrier level.</p>
      {scene.volume.map((point, index) => <div key={index} className="mt-3 grid gap-2 sm:grid-cols-4">
        <label>Point {index + 1} frame<input className="block w-full bg-surface p-2" type="number" step="1" disabled={index === 0} value={point.frame} onChange={event => onChange({ ...scene, volume: scene.volume.map((value, i) => i === index ? { ...value, frame: Number(event.target.value) } : value) })}/></label>
        <label>Point {index + 1} gain<input className="block w-full bg-surface p-2" type="number" min="0" max="1" step="0.01" value={point.value} onChange={event => onChange({ ...scene, volume: scene.volume.map((value, i) => i === index ? { ...value, value: Number(event.target.value) } : value) })}/></label>
        <label>Point {index + 1} rule<select className="block w-full bg-surface p-2" value={point.rule} onChange={event => onChange({ ...scene, volume: scene.volume.map((value, i) => i === index ? { ...value, rule: event.target.value as "step" | "linear" } : value) })}><option>step</option><option>linear</option></select></label>
        <button type="button" disabled={index === 0} aria-label={`Remove volume point ${index + 1}`} onClick={() => onChange({ ...scene, volume: scene.volume.filter((_, i) => i !== index) })}>Remove point</button>
      </div>)}
      <button type="button" className="mt-3 underline" disabled={scene.volume.length >= 128 || scene.volume.at(-1)!.frame >= scene.duration_frames} onClick={() => onChange({ ...scene, volume: [...scene.volume, { frame: scene.duration_frames, value: 1, rule: "linear" }] })}>Add volume point</button>
    </fieldset>
  </fieldset>;
}
