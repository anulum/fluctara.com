// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Explicit saved-frame audiovisual export controls
"use client";
import { useId, useState } from "react";
import { parseStudioVideoSettings, studioVideoFrameCount, studioVideoScenePosition, validateStudioVideoAudio, type StudioAudiovisualCapabilities, type StudioVideoSettings } from "@/lib/studio-export-video-contract";

/** Editable strings preserve an empty or invalid field without relabelling the last valid plan. */
interface VideoDraft {
  /** Pixel width text, including an unfinished edit. */
  width: string;
  /** Pixel height text, including an unfinished edit. */
  height: string;
  /** Rational frame-rate numerator text. */
  numerator: string;
  /** Rational frame-rate denominator text. */
  denominator: string;
  /** Ordered cue drafts on the original sample clock. */
  scenes: { start: string; figure: string; seed: string }[];
}

/** Exact original input and server-owned choices for one account-mounted export editor. */
interface VideoControlsProps {
  /** Last valid plan, preserved while an unfinished draft disables submission. */
  settings: StudioVideoSettings;
  /** Current authoritative export figure choices and bounds. */
  capabilities: StudioAudiovisualCapabilities;
  /** Original immutable audio frames, including the selected authored cycle count. */
  frameCount: number;
  /** Original immutable PCM sample rate in Hz. */
  sampleRateHz: number;
  /** Replace only a completely validated video plan. */
  onChange: (settings: StudioVideoSettings) => void;
  /** Disable submission immediately for an incomplete or invalid visible draft. */
  onValidityChange: (valid: boolean) => void;
}

/** Edit only actual server fields; these choices never translate a live canvas selection. */
export function StudioExportVideoControls({ settings, capabilities, frameCount, sampleRateHz, onChange, onValidityChange }: VideoControlsProps) {
  const id = useId();
  const [draft, setDraft] = useState<VideoDraft>(() => ({ width: String(settings.width), height: String(settings.height), numerator: String(settings.frame_rate.numerator), denominator: String(settings.frame_rate.denominator),
    scenes: settings.scenes.map(cue => ({ start: String(cue.start_audio_frame), figure: cue.figure, seed: String(cue.seed) })) }));
  const [invalid, setInvalid] = useState(false);
  const cueStep = Math.ceil(sampleRateHz * settings.frame_rate.denominator / settings.frame_rate.numerator);
  let mapping: { count: number; rows: { firstFrame: number; angleRad: number }[] } | null = null;
  try {
    const count = studioVideoFrameCount(settings, frameCount, sampleRateHz);
    const span = BigInt(sampleRateHz) * BigInt(settings.frame_rate.denominator);
    mapping = { count, rows: settings.scenes.map(cue => {
      const firstFrame = Number((BigInt(cue.start_audio_frame) * BigInt(settings.frame_rate.numerator) + span - BigInt(1)) / span);
      return { firstFrame, angleRad: studioVideoScenePosition(settings, firstFrame, frameCount, sampleRateHz).angleRad };
    }) };
  } catch { mapping = null; }
  /** Keep visible text and submit eligibility in the same edit, with no hidden value substitution. */
  const edit = (next: VideoDraft) => {
    setDraft(next);
    try {
      const numeric = [next.width, next.height, next.numerator, next.denominator, ...next.scenes.flatMap(cue => [cue.start, cue.seed])];
      if (numeric.some(value => !/^(0|[1-9][0-9]*)$/.test(value)) || next.scenes.some(cue => !capabilities.figures.some(figure => figure.id === cue.figure))) throw new Error("Incomplete video draft");
      const video = parseStudioVideoSettings({ width: Number(next.width), height: Number(next.height), frame_rate: { numerator: Number(next.numerator), denominator: Number(next.denominator) },
        scenes: next.scenes.map(cue => ({ start_audio_frame: Number(cue.start), figure: cue.figure, seed: Number(cue.seed) })) });
      validateStudioVideoAudio(video, frameCount, sampleRateHz);
      onChange(video); setInvalid(false); onValidityChange(true);
    } catch { setInvalid(true); onValidityChange(false); }
  };
  return <div role="group" aria-label="Audiovisual scene settings" className="basis-full min-w-0 space-y-3 border-t border-border pt-3">
    <p className="text-sm">These export fields use their own server renderer. Live signal analyser and seeded-point scenes are unavailable in this file exporter. Geometry turns once every {capabilities.field_turn_seconds} seconds; this is decorative motion, not a neural or brightness rate.</p>
    <div className="flex flex-wrap gap-3">
      {([ ["width", "Width (pixels)", capabilities.minimum_width, capabilities.maximum_width], ["height", "Height (pixels)", capabilities.minimum_height, capabilities.maximum_height],
        ["numerator", "Frame-rate numerator", 1, 60000], ["denominator", "Frame-rate denominator", 1, 1001] ] as const).map(([key, label, minimum, maximum]) => <label key={key} htmlFor={`${id}-${key}`} className="min-w-0">{label}<input id={`${id}-${key}`} type="number" min={minimum} max={maximum} step={key === "width" || key === "height" ? 2 : 1} value={draft[key]} onChange={event => edit({ ...draft, [key]: event.target.value })} className="mt-1 block min-h-11 w-36 max-w-full rounded border border-border bg-surface p-2"/></label>)}
    </div>
    <p className="text-sm text-muted">Frames per second = numerator ÷ denominator, in the range 1–60. Use a reduced fraction, for example 30000/1001. Cue positions are whole original audio frames at {sampleRateHz} Hz, before frame {frameCount}.</p>
    {!invalid && mapping && <p className="text-sm">Valid plan: {mapping.count} video frames. {mapping.rows.map((row, index) => `Cue ${index + 1}: first video frame ${row.firstFrame}, initial field angle ${row.angleRad.toFixed(4)} radians.`).join(" ")}</p>}
    {draft.scenes.map((cue, index) => <div key={index} className="flex min-w-0 flex-wrap items-end gap-3 rounded border border-border p-3" role="group" aria-label={`Visual cue ${index + 1}`}>
      <label className="min-w-0">Original audio frame<input type="number" min="0" max={frameCount - 1} step="1" disabled={index === 0} value={cue.start} onChange={event => edit({ ...draft, scenes: draft.scenes.map((row, position) => position === index ? { ...row, start: event.target.value } : row) })} className="mt-1 block min-h-11 w-36 max-w-full rounded border border-border bg-surface p-2"/></label>
      <label className="min-w-0">Export field<select value={cue.figure} onChange={event => edit({ ...draft, scenes: draft.scenes.map((row, position) => position === index ? { ...row, figure: event.target.value } : row) })} className="mt-1 block min-h-11 w-44 max-w-full rounded border border-border bg-surface p-2">{capabilities.figures.map(figure => <option key={figure.id} value={figure.id}>{figure.title}</option>)}</select></label>
      <label className="min-w-0">Phase seed<input type="number" min="0" max={2 ** 32 - 1} step="1" value={cue.seed} onChange={event => edit({ ...draft, scenes: draft.scenes.map((row, position) => position === index ? { ...row, seed: event.target.value } : row) })} className="mt-1 block min-h-11 w-36 max-w-full rounded border border-border bg-surface p-2"/></label>
      {index > 0 && <button type="button" onClick={event => {
        event.currentTarget.parentElement!.previousElementSibling!.querySelector<HTMLSelectElement>("select")!.focus();
        edit({ ...draft, scenes: draft.scenes.filter((_, position) => position !== index) });
      }} className="min-h-11 rounded border border-border px-3 py-2">Remove visual cue {index + 1}</button>}
    </div>)}
    <button type="button" disabled={draft.scenes.length >= 64 || Number(draft.scenes[draft.scenes.length - 1].start) + cueStep >= frameCount} onClick={() => edit({ ...draft, scenes: [...draft.scenes, { start: String(Number(draft.scenes[draft.scenes.length - 1].start) + cueStep), figure: capabilities.figures[0].id, seed: "0" }] })} className="min-h-11 rounded border border-border px-3 py-2">Add visual cue</button>
    {invalid && <p role="alert" className="text-sm">Complete whole-number fields, even dimensions and a reduced frame rate. Cues must increase from zero, stay inside this saved audio and each occupy a video frame. The current draft cannot be submitted.</p>}
  </div>;
}
