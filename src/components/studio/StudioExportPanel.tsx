// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Saved-revision durable audio export controls
"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { StudioAudioExportError, StudioAudioExports } from "@/lib/studio-export-client";
import { parseStudioExportSettings, type StudioAudioExportJob, type StudioExportDepth, type StudioExportContainer, type StudioExportSettings } from "@/lib/studio-export-contract";
import { studioExportSettingsJson } from "@/lib/studio-export-digest";
import { validateStudioVideoAudio, type StudioAudiovisualCapabilities } from "@/lib/studio-export-video-contract";
import { parseStudioDocument, type StudioDocument, type StudioProjectRevision } from "@/lib/studio-projects";
import { StudioExportHistory } from "./StudioExportHistory";
import { ExperienceBundleExport } from "./ExperienceBundleExport";
import { StudioExportVideoControls } from "./StudioExportVideoControls";
import { StudioExportVideoPreview } from "./StudioExportVideoPreview";

/** Inputs for one currently mounted account's explicit saved audio export. */
interface StudioExportPanelProps {
  /** Exact committed revision; unsaved input is never implicitly submitted. */
  revision: StudioProjectRevision<StudioDocument> | null;
  /** Save/editor state currently prevents new submission. */
  disabled: boolean;
  /** Expected currently mounted account. */
  owner?: string;
}

/** One uncertain intent, distinguished from a confirmed terminal job before deliberate retry. */
interface ExportIntent {
  /** Stable request identity kept across an uncertain network outcome. */
  key: string;
  /** Original operation only after a validated response, otherwise null. */
  confirmed: string | null;
}

/** Reset private state and pending work immediately when the mounted account changes. */
export function StudioExportPanel(props: StudioExportPanelProps) {
  return <OwnedStudioExportPanel key={props.owner ?? "current-account"} {...props}/>;
}

/** Own frozen saved input, actual job status and verified download URLs for one account. */
function OwnedStudioExportPanel({ revision, disabled, owner }: StudioExportPanelProps) {
  const formatId = useId(), depthId = useId();
  const api = useMemo(() => new StudioAudioExports(owner), [owner]);
  const [settings, setSettings] = useState<StudioExportSettings>({ format: "wav", bit_depth: 24, cycles: 1 });
  const [videoCapabilities, setVideoCapabilities] = useState<StudioAudiovisualCapabilities | null>(null);
  const [videoDraftValid, setVideoDraftValid] = useState(true);
  const [job, setJob] = useState<StudioAudioExportJob | null>(null);
  const receipt = job?.receipt;
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const pending = useRef<AbortController | null>(null);
  const intents = useRef(new Map<string, ExportIntent>());
  const downloads = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const active = job?.state === "queued" || job?.state === "running";
  const operation = job?.operation_id;
  useEffect(() => {
    const ownedDownloads = downloads.current;
    return () => {
      pending.current?.abort();
      for (const [url, timer] of ownedDownloads) { clearTimeout(timer); URL.revokeObjectURL(url); }
      ownedDownloads.clear();
    };
  }, []);
  useEffect(() => {
    if (operation === undefined || !active) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    /** Observe durable progress with no fake percentage and stop polling on refusal. */
    const poll = async () => {
      try {
        const update = await api.read(operation, controller.signal);
        controller.signal.throwIfAborted();
        setJob(update);
        if (update.state === "queued" || update.state === "running") timer = setTimeout(() => void poll(), 500);
      } catch {
        if (!controller.signal.aborted) setError("Could not refresh this export. Retry its status.");
      }
    };
    timer = setTimeout(() => void poll(), 500);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [api, operation, active, refresh]);

  /** Own one native button action; busy controls prevent a second action until settlement. */
  const perform = async (action: (signal: AbortSignal) => Promise<void>) => {
    const controller = new AbortController();
    pending.current = controller; setBusy(true); setError(null);
    try { await action(controller.signal); }
    catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof StudioAudioExportError ? failure.message : "The export action could not be completed. Retry without changing its original settings.");
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  };
  /** Freeze the exact committed revision and quality while retaining an uncertain intent. */
  const submit = (saved: StudioProjectRevision<StudioDocument>) => {
    const original = structuredClone(saved), quality = { ...settings };
    const identity = JSON.stringify([original.project_id, original.revision, original.sha256,
      studioExportSettingsJson(quality)]);
    let intent = intents.current.get(identity);
    if (job && intent?.confirmed === job.operation_id) intent = undefined;
    intent ??= { key: crypto.randomUUID(), confirmed: null };
    const key = intent.key;
    intents.current.set(identity, intent);
    void perform(async signal => {
      const result = await api.submit(original, quality, key, signal);
      signal.throwIfAborted();
      intents.current.set(identity, { key, confirmed: result.operation_id });
      setJob(result);
    });
  };
  /** Obtain renewed permission and save only a fully verified owned completed file. */
  const download = (original: StudioAudioExportJob, filename: string) => {
    void perform(async signal => {
      const blob = await api.download(original, signal);
      signal.throwIfAborted();
      const url = URL.createObjectURL(blob), anchor = document.createElement("a");
      anchor.href = url; anchor.download = filename; anchor.click();
      const timer = setTimeout(() => { URL.revokeObjectURL(url); downloads.current.delete(url); }, 1000);
      downloads.current.set(url, timer);
    });
  };
  const looping = revision?.content.schema_version === "fluctara.studio-project.v2" && revision.content.loop;
  const savedRate = revision?.content.schema_version === "fluctara.studio-project.v2"
    ? revision.content.sample_rate_hz : revision?.content.settings.parameters.sample_rate;
  const mp3Supported = typeof savedRate === "number" && [32000, 44100, 48000].includes(savedRate);
  const savedFrames = !revision || typeof savedRate !== "number" ? 0 : revision.content.schema_version === "fluctara.studio-project.v2"
    ? revision.content.scenes.reduce((sum, scene) => sum + scene.duration_frames, 0) * settings.cycles
    : Math.max(1, Math.floor(savedRate * Number(revision.content.settings.parameters.duration_s)));
  let videoSupported = true;
  if (settings.format === "audiovisual") {
    try {
      validateStudioVideoAudio(settings.video, savedFrames, Number(savedRate));
      if (settings.video.scenes.some(cue => !videoCapabilities?.figures.some(figure => figure.id === cue.figure))) videoSupported = false;
    }
    catch { videoSupported = false; }
  }
  /** Discover actual server choices before constructing a distinct audiovisual request. */
  const prepareVideo = () => void perform(async signal => {
    const capabilities = await api.audiovisualCapabilities(signal);
    signal.throwIfAborted(); setVideoCapabilities(capabilities);
    if (!capabilities.available) { setError(capabilities.reason); return; }
    setSettings(previous => previous.format === "audiovisual" ? previous : parseStudioExportSettings({ format: "audiovisual", bit_depth: previous.bit_depth, cycles: previous.cycles,
      video: { width: 1280, height: 720, frame_rate: { numerator: 30, denominator: 1 },
        scenes: [{ start_audio_frame: 0, figure: capabilities.figures[0].id, seed: 0 }] } }));
    if (settings.format !== "audiovisual") setVideoDraftValid(true);
  });
  const audiovisual = settings.format === "audiovisual";
  return <section aria-label={audiovisual ? "Audiovisual exports" : "Audio exports"} className="mt-6 min-w-0 break-words rounded-xl border border-border p-4">
    <h3 className="font-semibold">{audiovisual ? "Export a saved audiovisual package" : "Export saved audio"}</h3>
    <p className="mt-2 text-sm">{revision ? `Saved revision ${revision.revision} · ${revision.content.title}` : "Save a project before exporting its audio."}</p>
    <fieldset disabled={busy || active || disabled || !revision} className="mt-3 flex min-w-0 max-w-full flex-wrap gap-4">
      <legend className="sr-only">{audiovisual ? "Audiovisual export quality" : "Audio export quality"}</legend>
      <div className="min-w-0 max-w-full"><label htmlFor={formatId}>Format</label><select id={formatId} value={settings.format} className="mt-1 block w-full min-w-0 max-w-full rounded border border-border bg-surface p-2" onChange={event => {
        const format = event.target.value as StudioExportContainer;
        if (format === "audiovisual") { prepareVideo(); return; }
        setSettings(previous => ({ format, bit_depth: format === "flac" && previous.bit_depth === 32 ? 24 : previous.bit_depth, cycles: previous.cycles }));
        setVideoDraftValid(true);
      }}><option value="wav">WAV</option><option value="flac">FLAC</option><option value="mp3" disabled={!mp3Supported}>MP3 · 320 kbps</option>{videoCapabilities && <option value="audiovisual" disabled={!videoCapabilities.available}>Audiovisual review package</option>}</select></div>
      <div className="min-w-0 max-w-full"><label htmlFor={depthId}>Master precision</label><select id={depthId} value={settings.bit_depth} className="mt-1 block w-full min-w-0 max-w-full rounded border border-border bg-surface p-2" onChange={event => setSettings(previous => ({ ...previous, bit_depth: Number(event.target.value) as StudioExportDepth }))}>
        <option value="16">16-bit integer</option><option value="24">24-bit integer</option>{settings.format !== "flac" && <option value="32">32-bit float</option>}
      </select></div>
      <label className="min-w-0 max-w-full">Loop cycles<input className="mt-1 block w-20 max-w-full rounded border border-border bg-surface p-2" type="number" min="1" max={looping ? 32 : 1} step="1" value={settings.cycles} onChange={event => setSettings(previous => ({ ...previous, cycles: Number(event.target.value) }))}/></label>
      {settings.format === "audiovisual" && videoCapabilities && revision && typeof savedRate === "number" && <StudioExportVideoControls settings={settings.video} capabilities={videoCapabilities} frameCount={savedFrames} sampleRateHz={savedRate}
        onChange={video => setSettings({ ...settings, video })} onValidityChange={setVideoDraftValid}/>}
    </fieldset>
    <p className="mt-2 text-sm text-muted">Stereo at the saved sample rate. MP3 requires a saved rate of 32000, 44100 or 48000 Hz and compresses the declared master. Unqualified source stems are unavailable.</p>
    <button type="button" disabled={busy || active || disabled || !revision} onClick={prepareVideo} className="mt-3 mr-3 min-h-11 max-w-full rounded border border-border px-3 py-2">Check audiovisual export availability</button>
    {audiovisual && (!videoSupported || !videoDraftValid) && <p role="alert" className="mt-2 text-sm">Review video cues, frame rate and the current saved audio rate before submitting this audiovisual draft.</p>}
    <button type="button" disabled={busy || active || disabled || !revision || (settings.format === "mp3" && !mp3Supported) || (audiovisual && (!videoDraftValid || !videoSupported || !videoCapabilities?.available)) || !Number.isInteger(settings.cycles) || settings.cycles < 1 || settings.cycles > (looping ? 32 : 1)} onClick={revision ? () => submit(revision) : undefined} className="mt-3 min-h-11 rounded border border-border px-3 py-2">{audiovisual ? "Create audiovisual export" : "Create audio export"}</button>
    {job && <div className="mt-4">
      <p role="status" aria-live="polite">{job.state === "queued" ? "Export queued" : job.state === "running" ? "Export running" : job.state === "succeeded" ? "Export completed" : job.state === "cancelled" ? "Export cancelled" : "Export failed"}{job.cancellation_requested && active ? " · cancellation requested, awaiting worker confirmation" : ""}</p>
      <p className="text-sm">{parseStudioDocument(JSON.parse(job.manifest.portable.content_json)).title} · original revision {job.manifest.revision} · {job.manifest.settings.format.toUpperCase()} · {job.manifest.frame_count} frames at {job.manifest.sample_rate_hz} Hz</p>
      {job.failure && <p role="alert">{job.failure}</p>}
      {active && <button type="button" disabled={busy || job.cancellation_requested} className="mt-2 underline" onClick={() => void perform(async signal => { const update = await api.cancel(job.operation_id, signal); signal.throwIfAborted(); setJob(update); })}>Cancel export</button>}
      {receipt && <><p className="mt-2 break-all text-sm">File SHA-256: {receipt.artifact.artifact_sha256}</p><p className="break-all text-sm">PCM SHA-256: {receipt.canonical_pcm_sha256}</p><p className="text-sm">{receipt.artifact.byte_length} bytes · sample peak {receipt.mastering.sample_peak} · {receipt.mastering.clipped_samples} clipped samples</p><button type="button" disabled={busy} className="mt-2 underline" onClick={() => download(job, receipt.artifact.filename)}>{job.manifest.settings.format === "audiovisual" ? "Download verified review package" : "Download verified audio"}</button>{job.manifest.settings.format === "audiovisual" && <StudioExportVideoPreview key={job.operation_id} api={api} job={job}/>}</>}
    </div>}
    {busy && <p role="status">Working on your export request…</p>}
    {error && <><p role="alert" className="mt-3">{error}</p>{active && <button type="button" disabled={busy} className="mt-2 underline" onClick={() => { setError(null); setRefresh(value => value + 1); }}>Retry export status</button>}</>}
    {owner && job?.state === "succeeded" && job.receipt && <ExperienceBundleExport key={job.operation_id} owner={owner} job={{ ...job, state: "succeeded", receipt: job.receipt }}/>}
    <StudioExportHistory api={api} changed={`${job?.operation_id ?? ""}:${job?.state ?? ""}`} onOpen={setJob}/>
  </section>;
}
