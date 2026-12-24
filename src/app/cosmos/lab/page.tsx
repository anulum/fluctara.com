// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Private COSMIC Experimental Lab workspace
"use client";

import { failureText } from "@/lib/failure-text";
import { type FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { useAuth } from "@/lib/auth";
import { cosmicLabApi, type LabExploration } from "@/lib/cosmic-lab-api";
import {
  buildLabContent,
  draftFromExploration,
  EMPTY_LAB_DRAFT,
  type LabDraft,
} from "./lab-form";

const LAB_UNAVAILABLE = "Experimental Lab is unavailable";

function identity(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

/** Present the authenticated private Experimental Lab workspace. */
export default function CosmicLabPage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, router, user]);

  if (!hydrated || !user) {
    return <div className="flex flex-1 items-center justify-center text-muted">Loading…</div>;
  }

  return <CosmicLabContent key={user.id} />;
}

function CosmicLabContent() {
  const [items, setItems] = useState<LabExploration[]>([]);
  const [draft, setDraft] = useState<LabDraft>({ ...EMPTY_LAB_DRAFT });
  const [editing, setEditing] = useState<LabExploration | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<LabExploration | null>(null);
  const [busy, setBusy] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const activeRef = useRef(true);
  const editingIdRef = useRef<string | null>(null);

  useEffect(() => {
    activeRef.current = true;
    return () => {
      activeRef.current = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    cosmicLabApi
      .list()
      .then((response) => {
        if (active) setItems(response.items);
      })
      .catch((reason) => {
        if (active) setError(failureText(reason, LAB_UNAVAILABLE));
      });
    return () => {
      active = false;
    };
  }, []);

  const change = (field: keyof LabDraft, value: string) => {
    setDraft((current) => ({ ...current, [field]: value }));
  };

  const reset = () => {
    editingIdRef.current = null;
    setDraft({ ...EMPTY_LAB_DRAFT });
    setEditing(null);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy("save");
    setError("");
    try {
      const content = buildLabContent(draft, new Date().toISOString());
      const saved = editing
        ? await cosmicLabApi.revise(
            editing.exploration_id,
            editing.revision,
            identity("lab-revise"),
            content,
          )
        : await cosmicLabApi.create(identity("lab-create"), content);
      if (!activeRef.current) return;
      setItems((current) =>
        editing
          ? current.map((item) => (item.exploration_id === saved.exploration_id ? saved : item))
          : [saved, ...current],
      );
      setStatus(editing ? "Exploration revision saved" : "Private exploration saved");
      reset();
    } catch (reason) {
      if (activeRef.current) setError(failureText(reason, LAB_UNAVAILABLE));
    } finally {
      if (activeRef.current) setBusy("");
    }
  };

  const edit = (item: LabExploration) => {
    editingIdRef.current = item.exploration_id;
    setEditing(item);
    setDraft(draftFromExploration(item));
    setStatus(`Editing revision ${item.revision}`);
    document.getElementById("lab-editor")!.focus();
  };

  const remove = async (target: LabExploration) => {
    setBusy(`delete-${target.exploration_id}`);
    setError("");
    try {
      await cosmicLabApi.delete(
        target.exploration_id,
        target.revision,
        identity("lab-delete"),
      );
      if (!activeRef.current) return;
      setItems((current) =>
        current.filter((item) => item.exploration_id !== target.exploration_id),
      );
      if (editingIdRef.current === target.exploration_id) {
        reset();
      }
      setStatus("Exploration content deleted; only value-free deletion evidence remains");
      setDeleteTarget(null);
    } catch (reason) {
      if (activeRef.current) setError(failureText(reason, LAB_UNAVAILABLE));
    } finally {
      if (activeRef.current) setBusy("");
    }
  };

  const download = async (item: LabExploration, kind: "audition" | "bundle") => {
    setBusy(`${kind}-${item.exploration_id}`);
    setError("");
    try {
      const blob =
        kind === "audition"
          ? await cosmicLabApi.audition(item.exploration_id)
          : await cosmicLabApi.bundle(item.exploration_id);
      if (!activeRef.current) return;
      saveBlob(blob, `${item.exploration_id}-${kind}.zip`);
      setStatus(`${kind === "audition" ? "Audition" : "Reproducibility bundle"} downloaded`);
    } catch (reason) {
      if (activeRef.current) setError(failureText(reason, LAB_UNAVAILABLE));
    } finally {
      if (activeRef.current) setBusy("");
    }
  };

  const fields: Array<{
    key: keyof LabDraft;
    label: string;
    kind?: "textarea" | "number";
  }> = [
    { key: "title", label: "Exploration title" },
    { key: "question", label: "Falsifiable question", kind: "textarea" },
    { key: "rationale", label: "Rationale", kind: "textarea" },
    { key: "falsification", label: "What would falsify it?", kind: "textarea" },
    { key: "limitations", label: "Known limitations", kind: "textarea" },
    { key: "datasetId", label: "Dataset ID" },
    { key: "datasetVersion", label: "Dataset version" },
    { key: "sourceRecordId", label: "Source record ID" },
    { key: "sourceId", label: "Source ID" },
    { key: "provenanceNote", label: "Provenance note", kind: "textarea" },
    { key: "dimensionId", label: "Mapped dimension" },
    { key: "startValue", label: "Start value", kind: "number" },
    { key: "endValue", label: "End value", kind: "number" },
    { key: "outputMinimum", label: "Minimum pitch (Hz)", kind: "number" },
    { key: "outputMaximum", label: "Maximum pitch (Hz)", kind: "number" },
    { key: "annotation", label: "Optional annotation", kind: "textarea" },
  ];

  return (
    <div className="min-h-full flex-1 bg-[radial-gradient(circle_at_top_left,rgba(139,92,246,0.14),transparent_32%),radial-gradient(circle_at_bottom_right,rgba(245,158,11,0.10),transparent_28%)]">
      <AppHeader />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <header className="max-w-4xl border-l-4 border-dashed border-violet-400 pl-5">
          <p className="text-xs font-semibold uppercase tracking-[0.24em] text-violet-300">
            Experimental Lab · exploratory, not validated
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
            Build a traceable question, not a claim
          </h1>
          <p className="mt-3 max-w-3xl leading-7 text-muted">
            Save hypotheses, exact source custody, bounded values, mappings and notes. Lab artefacts
            cannot become products, programmes or efficacy claims without a separate human review
            and promotion workflow.
          </p>
          <div className="mt-4 flex flex-wrap gap-4 text-sm">
            <Link href="/cosmos" className="inline-flex min-h-11 items-center text-accent hover:underline">
              ← Return to the COSMIC observatory
            </Link>
            <Link href="/evidence/claims" className="inline-flex min-h-11 items-center text-accent hover:underline">
              Read the separate claim-review boundary
            </Link>
          </div>
        </header>

        <div className="mt-6 rounded-xl border border-amber-400/40 bg-amber-400/10 p-4 text-sm text-amber-100">
          Private owner workspace. Public/community sharing is disabled pending moderation and legal
          approval. Auditions never autoplay and represent supplied data only.
        </div>
        <p aria-live="polite" className="mt-3 min-h-6 text-sm text-accent">{status}</p>
        {error && <p role="alert" className="mt-2 rounded-xl border border-red-400/40 bg-red-400/10 p-4 text-sm text-red-200">{error}</p>}

        <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(22rem,0.72fr)]">
          <form onSubmit={submit} className="rounded-2xl border border-violet-400/30 bg-surface/90 p-5 shadow-2xl shadow-violet-950/20">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="lab-editor" tabIndex={-1} className="text-xl font-semibold">
                {editing ? `Revise ${editing.snapshot.content.title}` : "New exploration"}
              </h2>
              {editing && <button type="button" onClick={reset} className="min-h-11 rounded-lg border border-border px-4 text-sm">Cancel edit</button>}
            </div>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {fields.map((field) => (
                <label key={field.key} className={`text-sm ${field.kind === "textarea" ? "sm:col-span-2" : ""}`}>
                  <span className="font-medium">{field.label}</span>
                  {field.kind === "textarea" ? (
                    <textarea required={field.key !== "annotation"} value={draft[field.key]} onChange={(event) => change(field.key, event.target.value)} rows={field.key === "annotation" ? 2 : 3} className="mt-2 w-full rounded-lg border border-border bg-background px-3 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400" />
                  ) : (
                    <input required type={field.kind === "number" ? "number" : "text"} step={field.kind === "number" ? "any" : undefined} value={draft[field.key]} onChange={(event) => change(field.key, event.target.value)} className="mt-2 min-h-11 w-full rounded-lg border border-border bg-background px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400" />
                  )}
                </label>
              ))}
            </div>
            <button type="submit" disabled={busy === "save"} className="mt-6 min-h-11 rounded-lg bg-violet-500 px-5 font-semibold text-white disabled:opacity-50">
              {busy === "save" ? "Saving…" : editing ? "Save immutable revision" : "Save private exploration"}
            </button>
          </form>

          <section aria-labelledby="saved-lab-heading" className="rounded-2xl border border-dashed border-amber-400/35 bg-surface/80 p-5">
            <h2 id="saved-lab-heading" className="text-xl font-semibold">Saved explorations</h2>
            <p className="mt-1 text-sm text-muted">Every change appends a version. Export includes all retained revisions.</p>
            {items.length === 0 ? (
              <p className="mt-5 rounded-xl border border-border p-4 text-sm text-muted">No private explorations yet.</p>
            ) : (
              <div className="mt-5 space-y-4">
                {items.map((item) => (
                  <article key={item.exploration_id} className="rounded-xl border border-border bg-background/80 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wider text-violet-300">exploratory · not validated</p>
                    <h3 className="mt-1 font-semibold">{item.snapshot.content.title}</h3>
                    <p className="mt-2 text-sm text-muted">Revision {item.revision} · {item.snapshot.content.sonification_request.dataset.dataset_id} v{item.snapshot.content.sonification_request.dataset.dataset_version}</p>
                    <p className="mt-2 line-clamp-3 text-sm">{item.snapshot.content.hypothesis.question}</p>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <button type="button" onClick={() => edit(item)} className="min-h-11 rounded-lg border border-border px-3 text-sm">Revise</button>
                      <button type="button" disabled={busy === `audition-${item.exploration_id}`} onClick={() => void download(item, "audition")} className="min-h-11 rounded-lg border border-violet-400/50 px-3 text-sm">Download audition</button>
                      <button type="button" disabled={busy === `bundle-${item.exploration_id}`} onClick={() => void download(item, "bundle")} className="min-h-11 rounded-lg border border-amber-400/50 px-3 text-sm">Export bundle</button>
                      <button type="button" onClick={() => setDeleteTarget(item)} className="min-h-11 rounded-lg border border-red-400/40 px-3 text-sm text-red-200">Delete</button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>

        {deleteTarget && (
          <div role="dialog" aria-modal="true" aria-labelledby="delete-lab-title" className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
            <div className="w-full max-w-md rounded-2xl border border-red-400/40 bg-background p-6 shadow-2xl">
              <h2 id="delete-lab-title" className="text-lg font-semibold">Delete this exploration?</h2>
              <p className="mt-2 text-sm text-muted">All hypotheses, datasets, mappings, annotations and revisions will be erased. Only value-free deletion evidence remains.</p>
              <div className="mt-5 flex gap-3">
                <button type="button" disabled={busy.startsWith("delete-")} onClick={() => void remove(deleteTarget)} className="min-h-11 rounded-lg bg-red-600 px-4 font-semibold text-white">Delete permanently</button>
                <button type="button" onClick={() => setDeleteTarget(null)} className="min-h-11 rounded-lg border border-border px-4">Keep exploration</button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
