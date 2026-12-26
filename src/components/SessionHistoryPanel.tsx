// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Session history, comparison and recovery panel
"use client";

import Link from "next/link";
import { failureText } from "@/lib/failure-text";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { historyQueueEpoch, subscribeHistoryStorage, prepareHistorySync, loadHistoryQueue, updateHistoryQueue, type QueuedOperation } from "@/lib/history-offline-queue";
import {
  api,
  type SessionHistoryAnnotationInput,
  type SessionHistoryComparison,
  type SessionHistoryEntry,
  type SessionHistoryPage,
  type SessionHistoryReplay,
} from "@/lib/api";

interface AnnotationDraft {
  historyId: string;
  revision: number;
  kind: "outcome" | "adverse" | "note";
  summary: string;
  correctionOf?: string;
}

function newIdentity(prefix: string): string {
  return `${prefix}-${Date.now()}-${crypto.randomUUID()}`;
}

function canQueue(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return navigator.onLine === false || /failed to fetch|timed out|network/i.test(message);
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

/** Say how many stored records lie before the history that the plan shows. */
function OlderRecords({ count }: { count: number | undefined }) {
  if (!count) return null;
  return (
    <p className="mt-6 text-sm text-muted">
      {count === 1 ? "1 older record is" : `${count} older records are`} kept beyond the history your plan shows.
      The export includes {count === 1 ? "it" : "them"}.{" "}
      <Link href="/membership" prefetch={false} className="underline">Compare the plans</Link>
    </p>
  );
}

/** Render retained originals, conservative reconstruction and offline recovery. */
export function SessionHistoryPanel({ ownerId }: { ownerId: string }) {
  const epoch = useSyncExternalStore(subscribeHistoryStorage, historyQueueEpoch, () => "initial");
  const scope = `${ownerId}:${epoch}`;
  const [mountedScope, setMountedScope] = useState(scope);
  const [unsaved, setUnsaved] = useState(false);
  const [discarded, setDiscarded] = useState(false);
  if (mountedScope !== scope) {
    // Clearing local notes (in any tab) or switching account remounts the panel and drops its draft.
    setMountedScope(scope);
    if (unsaved) {
      setUnsaved(false);
      setDiscarded(true);
    }
  }
  return (
    <>
      {discarded && (
        <p role="status" className="mb-4 rounded-md border border-amber-400 p-3 text-sm">
          An observation you were writing was not kept in this browser because local notes were cleared or the
          account changed. Check the record and add it again if it is missing.{" "}
          <button type="button" onClick={() => setDiscarded(false)} className="text-accent underline">
            Dismiss
          </button>
        </p>
      )}
      <OwnedSessionHistoryPanel key={scope} ownerId={ownerId} epoch={epoch} onUnsavedChange={setUnsaved} />
    </>
  );
}

/** Remount all account-specific UI state when the authenticated owner changes. */
function OwnedSessionHistoryPanel({
  ownerId,
  epoch,
  onUnsavedChange,
}: {
  ownerId: string;
  epoch: string;
  onUnsavedChange: (unsaved: boolean) => void;
}) {
  const [items, setItems] = useState<SessionHistoryEntry[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [older, setOlder] = useState<number>();
  const showPage = useCallback((page: SessionHistoryPage) => {
    setCursor(page.next_cursor);
    setOlder(page.older_entries);
  }, []);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [comparison, setComparison] = useState<SessionHistoryComparison | null>(null);
  const [reconstruction, setReconstruction] = useState<SessionHistoryReplay | null>(null);
  const [draft, setDraftState] = useState<AnnotationDraft | null>(null);
  const setDraft = (next: AnnotationDraft | null) => {
    setDraftState(next);
    onUnsavedChange(Boolean(next?.summary.trim()));
  };
  const [queue, setQueue] = useState<QueuedOperation[]>(() =>
    typeof window === "undefined" ? [] : loadHistoryQueue(ownerId),
  );
  const [deleteTarget, setDeleteTarget] = useState<SessionHistoryEntry | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const page = await api.sessionHistory(null, 20);
      setItems(page.items);
      showPage(page);
    } catch (cause) {
      setError(failureText(cause, "Session history is unavailable"));
    } finally {
      setLoading(false);
    }
  }, [showPage]);

  useEffect(() => {
    let active = true;
    void api
      .sessionHistory(null, 20)
      .then((page) => {
        if (!active) return;
        setItems(page.items);
        showPage(page);
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setError(failureText(cause, "Session history is unavailable"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [showPage]);

  useEffect(() => {
    const anchor = decodeURIComponent(window.location.hash.slice(1));
    if (anchor) document.getElementById(anchor)?.scrollIntoView({ block: "center" });
  }, [items]);

  const selectedEntries = useMemo(
    () => selected.map((id) => items.find((item) => item.history_id === id)).filter(Boolean),
    [items, selected],
  );

  const loadOlder = async () => {
    if (!cursor) return;
    setBusy("older");
    try {
      const page = await api.sessionHistory(cursor, 20);
      setItems((current) => [...current, ...page.items]);
      showPage(page);
    } catch (cause) {
      setError(failureText(cause, "Older history is unavailable"));
    } finally {
      setBusy(null);
    }
  };

  const toggleSelected = (historyId: string) => {
    setComparison(null);
    setSelected((current) =>
      current.includes(historyId)
        ? current.filter((id) => id !== historyId)
        : [...current.slice(-1), historyId],
    );
  };

  const compare = async () => {
    if (selected.length !== 2) return;
    setBusy("compare");
    setError(null);
    try {
      setComparison(await api.compareSessionHistory(selected[0], selected[1]));
    } catch (cause) {
      setError(failureText(cause, "Comparison is unavailable"));
    } finally {
      setBusy(null);
    }
  };

  const replay = async (entry: SessionHistoryEntry) => {
    setBusy(`replay-${entry.history_id}`);
    setError(null);
    setReconstruction(null);
    try {
      setReconstruction(await api.replaySessionHistory(entry.history_id));
    } catch (cause) {
      setError(failureText(cause, "Reconstruction was refused"));
      await load();
    } finally {
      setBusy(null);
    }
  };

  const updateEntry = (next: SessionHistoryEntry) => {
    setItems((current) =>
      current.map((item) => (item.history_id === next.history_id ? next : item)),
    );
  };

  const submitAnnotation = async () => {
    if (!draft?.summary.trim() || epoch !== historyQueueEpoch()) return;
    const annotation: SessionHistoryAnnotationInput = {
      idempotency_key: newIdentity("history-note"),
      kind: draft.kind,
      summary: draft.summary.trim(),
      observed_at: new Date().toISOString(),
      ...(draft.kind === "adverse" ? { severity: "moderate" as const } : {}),
      ...(draft.correctionOf ? { correction_of: draft.correctionOf } : {}),
    };
    setBusy(`note-${draft.historyId}`);
    setError(null);
    try {
      updateEntry(
        await api.annotateSessionHistory(draft.historyId, draft.revision, annotation),
      );
      setDraft(null);
    } catch (cause) {
      if (!canQueue(cause)) {
        setError(failureText(cause, "The note was not accepted"));
      } else {
        try {
          const kept = await updateHistoryQueue(ownerId, epoch, (current) => [
            ...current,
            {
              operation_id: newIdentity("history-operation"),
              history_id: draft.historyId,
              action: "add_annotation" as const,
              expected_revision: draft.revision,
              annotation,
            },
          ]);
          // A clear since this panel mounted refused the note; the remount reports the discarded draft.
          if (!kept) return;
          setQueue(loadHistoryQueue(ownerId));
          setDraft(null);
        } catch (storageFailure) {
          setError(failureText(storageFailure, "The note could not be retained. Retry online."));
        }
      }
    } finally {
      setBusy(null);
    }
  };

  const synchronise = async () => {
    if (queue.length === 0) return;
    setBusy("sync");
    setError(null);
    try {
      const prepared = await prepareHistorySync(ownerId, epoch);
      if (!prepared) {
        setQueue(loadHistoryQueue(ownerId));
        return;
      }
      const result = await api.syncSessionHistory(prepared);
      const accepted = new Set(
        result.acknowledgements
          .filter((item) => item.status === "applied" || item.status === "replayed")
          .map((item) => item.operation_id),
      );
      const saved = await updateHistoryQueue(ownerId, epoch, (current) =>
        current.filter((item) => !accepted.has(item.operation_id)),
      );
      if (!saved) return;
      setQueue(loadHistoryQueue(ownerId));
      setItems(result.page.items);
      showPage(result.page);
      const conflict = result.acknowledgements.find((item) => item.status === "conflict");
      if (conflict) setError(`Offline change needs review: ${conflict.detail}`);
    } catch (cause) {
      setError(failureText(cause, "Offline changes remain queued"));
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setBusy(`delete-${deleteTarget.history_id}`);
    setError(null);
    try {
      await api.deleteSessionHistory(
        deleteTarget.history_id,
        deleteTarget.revision,
        newIdentity("history-delete"),
      );
      setItems((current) =>
        current.filter((item) => item.history_id !== deleteTarget.history_id),
      );
      setSelected((current) => current.filter((id) => id !== deleteTarget.history_id));
      setComparison(null);
      if (reconstruction?.source_history_id === deleteTarget.history_id) {
        setReconstruction(null);
      }
      setDeleteTarget(null);
    } catch (cause) {
      setError(failureText(cause, "History deletion failed"));
    } finally {
      setBusy(null);
    }
  };

  const exportHistory = async () => {
    setBusy("export");
    try {
      const value = await api.exportSessionHistory();
      const blob = new Blob([JSON.stringify(value, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "fluctara-session-history.json";
      link.click();
      URL.revokeObjectURL(url);
    } catch (cause) {
      setError(failureText(cause, "History export failed"));
    } finally {
      setBusy(null);
    }
  };

  if (loading) return <p aria-live="polite">Loading session history…</p>;

  return (
    <div>
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={compare}
          disabled={selected.length !== 2 || busy === "compare"}
          className="min-h-11 rounded-md bg-accent px-4 py-2 text-background disabled:opacity-50"
        >
          Compare two selected records
        </button>
        <button
          type="button"
          onClick={exportHistory}
          className="min-h-11 rounded-md border border-border px-4 py-2"
        >
          Export history
        </button>
        {queue.length > 0 && (
          <button
            type="button"
            onClick={synchronise}
            className="min-h-11 rounded-md border border-amber-400 px-4 py-2"
          >
            Sync {queue.length} offline {queue.length === 1 ? "change" : "changes"}
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-4 rounded-md border border-red-500/50 p-3 text-red-300">
          {error}
        </p>
      )}

      {comparison && (
        <section className="mt-6 rounded-xl border border-accent/40 bg-surface p-5" aria-live="polite">
          <h2 className="font-medium">Comparison only</h2>
          {comparison.differences.length ? (
            <ul className="mt-3 space-y-2 text-sm">
              {comparison.differences.map((difference) => (
                <li key={difference.field}>
                  {difference.field.replaceAll("_", " ")}: {difference.left} → {difference.right}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-muted">No retained setup fields differ.</p>
          )}
          <p className="mt-3 text-sm text-muted">
            Retrospective comparison does not show which setting caused an outcome and is not efficacy proof.
          </p>
        </section>
      )}

      {reconstruction && (
        <section className="mt-6 rounded-xl border border-emerald-500/40 bg-surface p-5" aria-live="polite">
          <h2 className="font-medium">Reconstructed — not replayed through a device</h2>
          <p className="mt-2 text-sm">
            Exact compiler digest match for {reconstruction.result.programme_id} {reconstruction.result.programme_version}.
            No playback or physical output started.
          </p>
        </section>
      )}

      {draft && (
        <section className="mt-6 rounded-xl border border-border bg-surface p-5" aria-labelledby="annotation-title">
          <h2 id="annotation-title" className="font-medium">
            {draft.correctionOf ? "Correct annotation" : "Add observation"}
          </h2>
          <label className="mt-4 block text-sm" htmlFor="history-kind">Type</label>
          <select
            id="history-kind"
            value={draft.kind}
            onChange={(event) => setDraft({ ...draft, kind: event.target.value as AnnotationDraft["kind"] })}
            className="mt-1 min-h-11 rounded-md border border-border bg-background px-3"
          >
            <option value="note">Note</option>
            <option value="outcome">Outcome</option>
            <option value="adverse">Adverse response</option>
          </select>
          <label className="mt-4 block text-sm" htmlFor="history-summary">Observation</label>
          <textarea
            id="history-summary"
            value={draft.summary}
            onChange={(event) => setDraft({ ...draft, summary: event.target.value })}
            maxLength={2000}
            rows={4}
            className="mt-1 w-full rounded-md border border-border bg-background p-3"
          />
          <div className="mt-4 flex gap-3">
            <button type="button" onClick={submitAnnotation} className="min-h-11 rounded-md bg-accent px-4 py-2 text-background">
              Save observation
            </button>
            <button type="button" onClick={() => setDraft(null)} className="min-h-11 rounded-md border border-border px-4 py-2">
              Cancel
            </button>
          </div>
        </section>
      )}

      {deleteTarget && (
        <section
          role="alertdialog"
          aria-labelledby="delete-history-title"
          aria-describedby="delete-history-description"
          className="mt-6 rounded-xl border border-red-500/50 bg-surface p-5"
        >
          <h2 id="delete-history-title" className="font-medium">Delete this history record?</h2>
          <p id="delete-history-description" className="mt-2 text-sm text-muted">
            The encrypted snapshot and annotations will be redacted. The delivery receipt and source programme/profile/context authorities have separate retention controls.
          </p>
          <div className="mt-4 flex gap-3">
            <button
              type="button"
              onClick={remove}
              disabled={busy === `delete-${deleteTarget.history_id}`}
              className="min-h-11 rounded-md bg-red-600 px-4 py-2 text-white disabled:opacity-50"
            >
              Confirm deletion
            </button>
            <button type="button" onClick={() => setDeleteTarget(null)} className="min-h-11 rounded-md border border-border px-4 py-2">Cancel</button>
          </div>
        </section>
      )}

      <div className="mt-8 space-y-5">
        {items.length === 0 ? (
          <p className="rounded-xl border border-border bg-surface p-5 text-muted">
            No compiled sessions have been retained yet.
          </p>
        ) : (
          items.map((entry) => (
            <article id={entry.history_id} key={entry.history_id} className="scroll-mt-4 rounded-xl border border-border bg-surface p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs uppercase tracking-wide text-accent">Original record</p>
                  <h2 className="mt-1 font-medium">{entry.programme_id} · {entry.programme_version}</h2>
                  <p className="mt-1 text-sm text-muted">Compiled {formatDate(entry.compile_at)} · receipt {entry.receipt_status}</p>
                </div>
                <label className="inline-flex min-h-11 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={selected.includes(entry.history_id)}
                    onChange={() => toggleSelected(entry.history_id)}
                  />
                  Select for comparison
                </label>
              </div>
              <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
                <div><dt className="text-muted">Profile/context versions</dt><dd>{entry.profile_revision} / {entry.context_revision}</dd></div>
                <div><dt className="text-muted">Qualification version</dt><dd>{entry.qualification_id} · {entry.qualification_version}</dd></div>
                <div><dt className="text-muted">Device capability</dt><dd>{entry.device_id} · {entry.capability_revision}</dd></div>
                <div><dt className="text-muted">Receipt</dt><dd>{entry.receipt_id}</dd></div>
              </dl>
              <p className={`mt-4 text-sm ${entry.replay.eligible ? "text-emerald-300" : "text-amber-300"}`}>
                {entry.replay.eligible
                  ? "Exact reconstruction is currently eligible."
                  : `Reconstruction refused: ${entry.replay.reasons.join(", ").replaceAll("_", " ")}`}
              </p>
              {entry.annotations.length > 0 && (
                <ul className="mt-4 space-y-2" aria-label="Current annotations">
                  {entry.annotations.map((annotation) => (
                    <li key={annotation.annotation_id} className="rounded-md bg-background/60 p-3 text-sm">
                      <span className="capitalize text-muted">{annotation.kind}</span>: {annotation.summary}
                      <button
                        type="button"
                        onClick={() => setDraft({
                          historyId: entry.history_id,
                          revision: entry.revision,
                          kind: annotation.kind,
                          summary: annotation.summary,
                          correctionOf: annotation.annotation_id,
                        })}
                        className="ml-3 min-h-11 px-2 text-accent hover:underline"
                      >
                        Correct
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {entry.annotation_history.some((annotation) => annotation.corrected_by) && (
                <p className="mt-3 text-xs text-muted">
                  Corrected observations remain visible in the exported revision history.
                </p>
              )}
              <div className="mt-4 flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={!entry.replay.eligible || busy === `replay-${entry.history_id}`}
                  onClick={() => replay(entry)}
                  className="min-h-11 rounded-md border border-accent px-4 py-2 disabled:opacity-50"
                >
                  Reconstruct safely
                </button>
                <button
                  type="button"
                  onClick={() => setDraft({ historyId: entry.history_id, revision: entry.revision, kind: "note", summary: "" })}
                  className="min-h-11 rounded-md border border-border px-4 py-2"
                >
                  Add observation
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(entry)}
                  className="min-h-11 rounded-md border border-red-500/60 px-4 py-2 text-red-300"
                >
                  Delete history
                </button>
              </div>
            </article>
          ))
        )}
      </div>

      {cursor && (
        <button
          type="button"
          onClick={loadOlder}
          disabled={busy === "older"}
          className="mt-6 min-h-11 rounded-md border border-border px-4 py-2"
        >
          Load older records
        </button>
      )}
      <OlderRecords count={older} />
      <p className="mt-8 text-sm text-muted">
        History records show retrospective associations only. They do not prove benefit, efficacy or causation.
      </p>
      <span className="sr-only">{selectedEntries.length} records selected</span>
    </div>
  );
}
