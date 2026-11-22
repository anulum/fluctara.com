// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Explicit private and teaching portable file sharing
"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { readExperienceArchive } from "@/lib/experience-bundle-archive";
import { ExperienceBundles, type ExperienceCapabilities } from "@/lib/experience-bundle-client";
import type { ExperienceKeys } from "@/lib/experience-bundle-identity";
import type { ExperienceProjection } from "@/lib/experience-bundle-contract";
import type { ExperienceClaimClassification, ExperienceReference, ExperienceReferenceSelection } from "@/lib/experience-bundle-rights";
import type { StudioAudioExportJob, StudioAudioExportReceipt } from "@/lib/studio-export-contract";
import { studioExportSettingsJson } from "@/lib/studio-export-digest";

/** Readable metadata-only companion label; no bearer or asset URL is displayed. */
function referenceLabel(reference: ExperienceReference): string {
  return reference.kind === "workspace" ? `${reference.reference.authority}: ${reference.reference.id} · ${reference.reference.version}` : `Purchase ${reference.purchase_id}: ${reference.asset.asset_id} · licence ${reference.media_licence_version} · reference access until ${reference.expires_at}`;
}
/** Deliberately download a verified complete file from this account's completed original job. */
export function ExperienceBundleExport({ owner, job }: {
  /** Exact currently mounted authenticated account. */
  owner: string;
  /** Existing independently validated original export; never an editor draft. */
  job: StudioAudioExportJob & { readonly state: "succeeded"; readonly receipt: StudioAudioExportReceipt };
}) {
  const api = useMemo(() => new ExperienceBundles(owner), [owner]);
  const [capabilities, setCapabilities] = useState<ExperienceCapabilities | null>(null);
  const [references, setReferences] = useState<readonly ExperienceReference[]>([]);
  const [selected, setSelected] = useState<readonly ExperienceReference[]>([]);
  const [claimChoice, setClaimChoice] = useState<"" | ExperienceClaimClassification>("");
  const [cursor, setCursor] = useState<string | null>(null);
  const [availabilityError, setAvailabilityError] = useState<string | null>(null);
  const [referenceError, setReferenceError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false), [notice, setNotice] = useState<string | null>(null);
  const pending = useRef<AbortController | null>(null), urls = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const request = new AbortController(), owned = urls.current;
    void api.capabilities(request.signal).then(value => { request.signal.throwIfAborted(); setCapabilities(value); setAvailabilityError(null); }).catch(() => { if (!request.signal.aborted) setAvailabilityError("Experience signing or issuer configuration is unavailable. Keep the original export."); });
    void api.references(request.signal).then(page => { request.signal.throwIfAborted(); setReferences(page.references); setCursor(page.next_cursor); }).catch(() => { if (!request.signal.aborted) setReferenceError("Companion choices are unavailable. Independent original media can still be exported."); });
    return () => { request.abort(); pending.current?.abort(); for (const [url, timer] of owned) { clearTimeout(timer); URL.revokeObjectURL(url); } owned.clear(); };
  }, [api]);
  /** Fetch the next bounded page, preserving all selected exact original companions. */
  const more = async (after: string) => {
    const request = new AbortController(); pending.current?.abort(); pending.current = request; setBusy(true);
    try {
      const page = await api.references(request.signal, after); request.signal.throwIfAborted();
      setReferences(previous => [...previous, ...page.references]); setCursor(page.next_cursor); setReferenceError(null);
    } catch { if (!request.signal.aborted) setReferenceError("More companion choices could not be loaded. Retry this page."); }
    finally { if (!request.signal.aborted) setBusy(false); }
  };
  /** Renew permission, verify complete bytes and share only after an explicit user action. */
  const download = async (projection: ExperienceProjection, pins: ExperienceKeys) => {
    const request = new AbortController(); pending.current?.abort(); pending.current = request; setBusy(true); setError(null); setNotice(null);
    const attachments: readonly ExperienceReferenceSelection[] = projection === "teaching" ? [] : selected.map(item => item.kind === "workspace" ? item : { kind: "purchase", purchase_id: item.purchase_id, asset_id: item.asset.asset_id });
    const claimClassification: ExperienceClaimClassification | undefined = claimChoice === "" ? undefined : claimChoice;
    try {
      const blob = await api.export(job.operation_id, projection, attachments, request.signal, claimClassification);
      const bundle = await readExperienceArchive(blob, pins, request.signal); request.signal.throwIfAborted();
      if (bundle.manifest.projection !== projection || bundle.rights.claim_classification !== claimClassification || bundle.receipt.canonical_pcm_sha256 !== job.receipt.canonical_pcm_sha256 || studioExportSettingsJson(bundle.receipt.settings) !== studioExportSettingsJson(job.manifest.settings) || projection === "private" && bundle.portable.sha256 !== job.manifest.portable.sha256) throw new Error("The portable file differs from the selected completed export.");
      const url = URL.createObjectURL(blob);
      const timer = setTimeout(() => { URL.revokeObjectURL(url); urls.current.delete(url); }, 1000); urls.current.set(url, timer);
      const anchor = document.createElement("a"); anchor.href = url; anchor.download = `fluctara-${projection}-experience.zip`; anchor.click();
      setNotice(`${projection === "private" ? "Private working" : "Redacted teaching"} file verified and downloaded.`);
    } catch { if (!request.signal.aborted) setError("The experience file could not be verified or downloaded. Keep the original export and retry."); }
    finally { if (!request.signal.aborted) setBusy(false); }
  };
  return <section aria-label="Portable experience export" className="mt-4 min-w-0 rounded border border-border p-3">
    <h4 className="font-semibold">Take this experience with you</h4>
    <p className="text-sm">Private files retain project text. Teaching files replace identifying titles and scene labels and exclude private companions. Sharing a downloaded copy is deliberate; it cannot be recalled.</p>
    {availabilityError && <p role="status">{availabilityError}</p>}
    {capabilities && !capabilities.export_enabled && <p role="status">New experience export is disabled. Existing files remain readable.</p>}
    <label className="mt-2 block min-w-0 text-sm">Claim classification<select aria-label="Claim classification" value={claimChoice} disabled={busy} onChange={event => setClaimChoice(event.target.value as "" | ExperienceClaimClassification)} className="mt-1 block min-h-11 w-full min-w-0 max-w-full rounded border border-border bg-surface px-2 py-1"><option value="">Default v1 (omitted · exploratory)</option><option value="exploratory">Exploratory biofeedback / sound study</option><option value="cultural">Cultural / contemplative sound art</option></select></label>
    <details className="mt-2"><summary>Optional source and purchase companions</summary>
      <p className="text-sm">Metadata only, never mixed audio or paid file copies. Current source permission is checked again at import. Select up to 32.</p>
      {referenceError && <p role="status">{referenceError}</p>}
      <ul>{references.map(reference => <li key={JSON.stringify(reference)} className="break-words"><label><input type="checkbox" checked={selected.includes(reference)} disabled={busy || !selected.includes(reference) && selected.length >= 32} onChange={event => setSelected(previous => event.target.checked ? [...previous, reference] : previous.filter(item => item !== reference))}/> {referenceLabel(reference)}</label></li>)}</ul>
      {cursor && <button type="button" disabled={busy} onClick={() => void more(cursor)} className="underline">More purchase companions</button>}
    </details>
    <div className="mt-3 flex flex-wrap gap-4"><button type="button" disabled={busy || !capabilities?.export_enabled} onClick={capabilities?.export_enabled ? () => void download("private", capabilities.trusted_keys) : undefined} className="underline">Download private experience</button><button type="button" disabled={busy || !capabilities?.export_enabled} onClick={capabilities?.export_enabled ? () => void download("teaching", capabilities.trusted_keys) : undefined} className="underline">Download redacted teaching experience</button></div>
    {selected.length > 0 && <p className="text-sm">Teaching excludes all selected private companions.</p>}
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    <Link href="/studio/experience" className="mt-3 inline-block underline">Open a portable experience</Link>
  </section>;
}
