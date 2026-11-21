// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real local-file workspace with explicit new-project save
"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { readExperienceArchive, type ExperienceArchive } from "@/lib/experience-bundle-archive";
import { ExperienceBundles, ExperienceRequestError } from "@/lib/experience-bundle-client";
import { ExperienceFileRefusal } from "@/lib/experience-bundle-contract";
import { retainedExperienceKeys, type ExperienceKeys } from "@/lib/experience-bundle-identity";
import { ExperienceSafetyRefusal, inspectExperienceArchiveSafety, type ExperienceSafetySummary } from "@/lib/experience-bundle-safety";
import type { StudioDocument, StudioProjectRevision } from "@/lib/studio-projects";

/** Subscribe to browser connection observations without claiming server availability. */
function subscribeConnection(observe: () => void): () => void {
  window.addEventListener("online", observe); window.addEventListener("offline", observe);
  return () => { window.removeEventListener("online", observe); window.removeEventListener("offline", observe); };
}
/** One opened immutable original file plus only this component's media URL custody. */
interface OpenExperience {
  /** Fully verified original file and readable project. */
  readonly archive: ExperienceArchive;
  /** Verified local sensory-safety and WAV PCM digest summary. */
  readonly safety: ExperienceSafetySummary;
  /** Original complete audio URL; never autoplayed. */
  readonly audio: string;
  /** Complete verified visual family; the v1 profile always binds preview and poster together. */
  readonly visual: { readonly video: string; readonly poster: string } | null;
}
/** Release exactly one owned URL collection, including abandoned preparation and committed media. */
function revokeExperienceUrls(owned: Set<string>): void {
  for (const url of owned) URL.revokeObjectURL(url);
  owned.clear();
}
/** Open and inspect a local project/media file without editing, autosave or implicit output. */
export function ExperienceBundleWorkspace({ owner }: {
  /** Current verified authenticated account, or null while offline or signed out. */
  owner: string | null;
}) {
  const [opened, setOpened] = useState<OpenExperience | null>(null);
  const online = useSyncExternalStore(subscribeConnection, () => navigator.onLine, () => true);
  const interactive = useSyncExternalStore(subscribeConnection, () => true, () => false);
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<StudioProjectRevision<StudioDocument> | null>(null), [capability, setCapability] = useState<{ owner: string; enabled: boolean } | null>(null);
  const root = useRef<HTMLElement>(null), input = useRef<HTMLInputElement>(null), pending = useRef<AbortController | null>(null), urls = useRef(new Set<string>());
  /** Stop owned output before revoking every old file URL, including on account changes. */
  const release = useCallback(() => {
    root.current?.querySelectorAll<HTMLMediaElement>("audio,video").forEach(media => media.pause());
    revokeExperienceUrls(urls.current);
  }, []);
  useEffect(() => {
    const element = root.current;
    return () => { pending.current?.abort(); element?.querySelectorAll<HTMLMediaElement>("audio,video").forEach(media => media.pause()); release(); };
  }, [release]);
  useEffect(() => {
    const request = new AbortController();
    if (owner && online) void new ExperienceBundles(owner).capabilities(request.signal).then(value => { request.signal.throwIfAborted(); setCapability({ owner, enabled: value.import_enabled }); }).catch(() => { if (!request.signal.aborted) setError("Connected verification is unavailable. You can still open independent original files using retained issuer keys."); });
    return () => request.abort();
  }, [owner, online]);
  /** Verify a user-selected whole file before replacing any previous local workspace. */
  const open = async (file: File) => {
    const request = new AbortController(); pending.current?.abort(); pending.current = request; setBusy(true); setError(null);
    const staged = new Set<string>();
    try {
      let pins: ExperienceKeys;
      try { pins = retainedExperienceKeys(); }
      catch { if (!owner || !online) throw new Error("Retained issuer configuration is unavailable."); pins = {}; }
      if (!Object.keys(pins).length && owner && online) pins = (await new ExperienceBundles(owner).capabilities(request.signal)).trusted_keys;
      const archive = await readExperienceArchive(file, pins, request.signal); request.signal.throwIfAborted();
      const safety = await inspectExperienceArchiveSafety(archive, request.signal);
      /** Create only explicitly owned URLs after complete verification. */
      const url = (blob: Blob) => { const value = URL.createObjectURL(blob); staged.add(value); return value; };
      const visual = archive.visual ? { video: url(archive.visual.preview), poster: url(archive.visual.poster) } : null;
      const next = { archive, safety, audio: url(archive.audio), visual };
      release(); for (const value of staged) urls.current.add(value); staged.clear();
      setOpened(next); setSaved(null);
    } catch (error) { if (!request.signal.aborted) setError(error instanceof ExperienceFileRefusal || error instanceof ExperienceRequestError || error instanceof ExperienceSafetyRefusal ? error.message : "This file could not be verified. Check its issuer, complete bytes and reference expiry. Any previous workspace remains open."); }
    finally { revokeExperienceUrls(staged); if (!request.signal.aborted) setBusy(false); }
  };
  /** Close local file custody without changing any server project or downloaded copy. */
  const close = () => { pending.current?.abort(); release(); setOpened(null); setSaved(null); setError(null); setBusy(false); input.current!.value = ""; input.current!.focus(); };
  /** Save the original immutable file deliberately; uncertain retries retain the same operation key. */
  const save = async (current: OpenExperience, account: string) => {
    const request = new AbortController(); pending.current?.abort(); pending.current = request; setBusy(true); setError(null);
    try {
      const revision = await new ExperienceBundles(account).import(current.archive.source, "experience-import:" + current.archive.envelope_sha256, request.signal); request.signal.throwIfAborted();
      if (revision.sha256 !== current.archive.portable.sha256) throw new Error("Saved project differs from the original file.");
      setSaved(revision);
    } catch (error) { if (!request.signal.aborted) setError(error instanceof ExperienceRequestError ? error.message : "The file could not be saved or its references could not be revalidated. Keep the file; retry uses the same save identity."); }
    finally { if (!request.signal.aborted) setBusy(false); }
  };
  const dependent = Boolean(opened?.archive.rights.references.length);
  const importEnabled = online && capability?.owner === owner && capability.enabled;
  const content = opened?.archive.content;
  return <section ref={root} aria-label="Local experience workspace" className="min-w-0">
    <h2 className="text-xl font-semibold">Open a portable experience</h2>
    <p className="mt-2">Choose your local file. Opening starts no output and makes no server save. Independent original media can be inspected offline after this installation&apos;s public issuer keys have been retained.</p>
    <label className="mt-4 block">Experience ZIP file<input ref={input} type="file" accept="application/zip,.zip" disabled={busy || !interactive} className="mt-1 block w-full min-w-0" onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void open(file); }}/></label>
    <p role="status">{online ? "Connection available; server permission is checked when you explicitly save." : "Offline; reference revocation cannot be checked here."}</p>
    {busy && <p role="status">Verifying or saving the original file…</p>}{error && <p role="alert" className="mt-3">{error}</p>}
    {opened && content && <div className="mt-4 min-w-0 space-y-3 rounded border border-border p-3">
      <h3 className="break-words font-semibold">{content.title}</h3>
      <p>{opened.archive.manifest.projection === "private" ? "Private working file: project text is retained." : "Redacted teaching file: identifying project labels are replaced."}</p>
      <p className="text-sm">Claim stage: {opened.safety.claimBadgeLabel} · Sensory safety checked locally</p>
      <p>{opened.safety.pcmVerification === "verified_wav_pcm" ? "Files, issuer and decoded WAV PCM SHA-256 verified against the signed receipt." : "Files and issuer verified. PCM is the original renderer's signed observation; rerender the saved project to compare it independently."}</p>
      <p className="break-all text-sm">Project SHA-256: {opened.archive.portable.sha256}</p><p className="break-all text-sm">PCM receipt: {opened.archive.receipt.canonical_pcm_sha256}</p>
      <p>{opened.archive.receipt.sample_rate_hz} Hz · {opened.archive.receipt.frame_count} frames · {opened.archive.receipt.master_bit_depth}-bit master</p>
      {content.schema_version === "fluctara.studio-project.v1" ? <section aria-label="Original generator settings"><h4 className="font-semibold">{content.settings.generator} · read only</h4><dl>{Object.entries(content.settings.parameters).map(([key, value]) => <div key={key} className="break-words"><dt className="inline font-medium">{key.replaceAll("_", " ")}: </dt><dd className="inline">{String(value)}</dd></div>)}</dl></section> : <section aria-label="Original timeline"><h4 className="font-semibold">Timeline · read only</h4><ol>{content.scenes.map(scene => <li key={scene.id} className="break-words">{scene.label} · {scene.body.type} · {scene.duration_frames} frames</li>)}</ol><ul>{content.markers.map(marker => <li key={marker.id}>{marker.label} · frame {marker.frame}</li>)}</ul></section>}
      {dependent && <section aria-label="Reference companions"><h4 className="font-semibold">Metadata companions</h4><p>These are not mixed audio or paid media copies. No companion resource is retrieved or played here. Saving while connected checks its current ownership and permission.</p><ul>{opened.archive.rights.references.map((reference, index) => <li key={index} className="break-all">{reference.kind === "workspace" ? `${reference.reference.authority}: ${reference.reference.id} · ${reference.reference.version}` : `Purchase ${reference.purchase_id}: ${reference.asset.asset_id} · licence ${reference.media_licence_version} · reference access until ${reference.expires_at}`}</li>)}</ul></section>}
      {<section aria-label="Manual local playback"><p>Playback is manual. Hardware and background execution are not qualified.</p><audio controls preload="none" className="w-full max-w-full" src={opened.audio} onError={() => setError("This browser could not decode the original audio. Keep the file and use a compatible player.")}/>{opened.visual && <><p><a href={opened.visual.poster} target="_blank" rel="noopener noreferrer" className="underline">Open motionless poster</a></p><video controls muted preload="none" playsInline src={opened.visual.video} poster={opened.visual.poster} className="max-w-full" onError={() => setError("This browser could not decode the original preview. The complete file remains available.")}/></>}</section>}
      <details><summary>Source provenance and explanation</summary><p className="whitespace-pre-wrap break-words">{opened.archive.explanation}</p></details>
      <p>Saving creates an independent Studio project. Keep this original file for its media, receipt and companion context.</p>
      {saved ? <p role="status" className="break-all">Saved independent project {saved.project_id}, revision {saved.revision}. <Link href="/studio" className="underline">Open Studio</Link></p> : <button type="button" disabled={busy || !owner || !importEnabled} onClick={owner && importEnabled ? () => void save(opened, owner) : undefined} className="underline">Verify references and save as a new project</button>}
      {!owner && <p><Link href="/login" className="underline">Sign in</Link> when connected to save a new project. Local opening does not require signing in.</p>}
      <button type="button" onClick={close} className="ml-4 underline">Close local experience</button>
    </div>}
  </section>;
}
