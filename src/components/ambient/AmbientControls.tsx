// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Accessible procedural ambient bed controls, bounded preview, and opt-in preference
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  MIN_BED_GAIN_DB,
  PLAN_AMBIENT_VERSION,
  createBedAdapter,
  type AmbientPlanConfigV1,
  type BedAdapter,
} from "@/lib/ambient/bed-adapter";
import {
  PINNED_AMBIENT_CATALOGUE,
  activeAmbientSources,
  fetchAmbientCatalogue,
  type AmbientCatalogueEntry,
  type AmbientHorizon,
} from "@/lib/ambient/catalogue";
import type { AmbientStatus } from "@/lib/ambient/controller";
import type { AmbientSource } from "@/lib/ambient/contracts";
import type { BedAdmission } from "@/lib/ambient/headroom";
import {
  readAmbientPreference,
  removeAmbientPreference,
  writeAmbientPreference,
} from "@/lib/ambient/preferences";

/** Maximum duration of an explicit standalone or in-session ambient preview. */
export const AMBIENT_PREVIEW_DURATION_MS = 8_000;

/** Distinct UI states surfaced without progress-tick live-region spam. */
export type AmbientUiState =
  | "off"
  | "preparing"
  | "playing"
  | "paused"
  | "switching"
  | "recovering"
  | "unavailable"
  | "window-ended";

/** Props governing one mounted session or standalone ambient control surface. */
export interface AmbientControlsProps {
  /** Authenticated account identifier for opt-in preference scoping. */
  accountId: string | undefined;
  /** Whether a carrier session is currently active. */
  running: boolean;
  /** Whether the active carrier session is paused. */
  paused?: boolean;
  /** Whether a transport seek is in flight (disables preview to avoid collision). */
  seeking?: boolean;
  /** Live ambient custody status reported by `SessionPlayer`. */
  status: AmbientStatus | null;
  /** Latest carrier-headroom admission verdict reported by `SessionPlayer`. */
  admission: BedAdmission | null;
  /** Apply or clear the ambient configuration on the active `SessionPlayer`. */
  onChange: (config: AmbientPlanConfigV1 | null) => void;
  /**
   * Background the running session already plays (`null` for none), read once when the
   * controls mount: they show it instead of the stored preference and do not report it back.
   * Omitted when no session runs.
   */
  current?: AmbientPlanConfigV1 | null;
  /** Optional opt-in to query `/api/v1/audio/soundscape-library` on mount. */
  refreshCatalogueOnMount?: boolean;
}

function resolveUiState(
  selected: AmbientSource | null,
  running: boolean,
  paused: boolean,
  switching: boolean,
  previewing: boolean,
  status: AmbientStatus | null,
  admission: BedAdmission | null,
): AmbientUiState {
  if (!selected && !previewing) return "off";
  if (admission?.outcome === "refused") return "unavailable";
  if (status?.message?.includes("no longer preserves channel identity")) return "unavailable";
  if (status?.state === "ended") return "window-ended";
  if (status?.state === "error") return "recovering";
  if (switching) return "switching";
  if (paused || status?.state === "interrupted") return "paused";
  if (previewing || status?.state === "playing") return "playing";
  if (running || status?.state === "buffering") return "preparing";
  return "off";
}

function describeUiState(uiState: AmbientUiState, running: boolean): string {
  switch (uiState) {
    case "off":
      return "Background off.";
    case "preparing":
      return "Preparing optional background…";
    case "playing":
      return "Optional background playing.";
    case "paused":
      return "Optional background paused.";
    case "switching":
      return "Switching optional background…";
    case "recovering":
      return running
        ? "Background could not load. Your session is still playing."
        : "Background preview could not load.";
    case "unavailable":
      return "This background is unavailable at the current settings.";
    case "window-ended":
      return "Background ended after its supported duration.";
  }
}

/** Render accessible procedural background selection, bounded 8 s preview, and dB trim. */
export function AmbientControls({
  accountId,
  running,
  paused = false,
  seeking = false,
  status,
  admission,
  onChange,
  current,
  refreshCatalogueOnMount = false,
}: AmbientControlsProps) {
  const [entries, setEntries] = useState<readonly AmbientCatalogueEntry[]>(
    PINNED_AMBIENT_CATALOGUE,
  );
  const [horizon, setHorizon] = useState<AmbientHorizon>("standard_30m");
  const initialPref = useMemo(
    () => readAmbientPreference(accountId, activeAmbientSources(PINNED_AMBIENT_CATALOGUE)),
    [accountId],
  );
  // A remount beside a running session shows the background that session plays.
  const [adopted] = useState(current);
  const startingSource = adopted === undefined ? initialPref.source : adopted?.source;
  const [selectedKey, setSelectedKey] = useState<string>(
    startingSource ? `${startingSource.source_id}@${startingSource.source_version}` : "off",
  );
  const [requestedGainDb, setRequestedGainDb] = useState<number>(
    adopted?.gainDb ?? initialPref.requestedGainDb,
  );
  const [remember, setRemember] = useState<boolean>(initialPref.remembered);
  const [prefNotice, setPrefNotice] = useState<string | null>(
    initialPref.rejectedReason === "stale"
      ? "Saved background was cleared because that version is no longer available."
      : null,
  );
  const [switchingFromStatus, setSwitchingFromStatus] = useState<AmbientStatus | null | undefined>(
    undefined,
  );
  const [previewing, setPreviewing] = useState(false);
  const [previewStatus, setPreviewStatus] = useState<AmbientStatus | null>(null);

  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const previewCleanupRef = useRef<(() => void) | null>(null);
  const selectionVersionRef = useRef(0);

  const selectedEntry = useMemo(
    () => entries.find((entry) => entry.key === selectedKey && entry.lifecycle === "active") ?? null,
    [entries, selectedKey],
  );

  // Sync initial preference configuration upward once without auto-starting audio; a
  // background adopted from the running session is already the session's.
  const didInitSyncRef = useRef(false);
  useEffect(() => {
    if (didInitSyncRef.current) return;
    didInitSyncRef.current = true;
    if (adopted !== undefined) return;
    if (selectedEntry) {
      onChangeRef.current({
        version: PLAN_AMBIENT_VERSION,
        source: selectedEntry.source,
        gainDb: requestedGainDb,
      });
    } else {
      onChangeRef.current(null);
    }
  }, [adopted, requestedGainDb, selectedEntry]);

  // Optional catalogue lifecycle refresh when explicitly requested by the host surface.
  useEffect(() => {
    if (!refreshCatalogueOnMount) return undefined;
    const abort = new AbortController();
    void fetchAmbientCatalogue(abort.signal)
      .then((fresh) => {
        if (!abort.signal.aborted) setEntries(fresh);
      })
      .catch(() => undefined);
    return () => abort.abort();
  }, [refreshCatalogueOnMount]);

  const releaseExternalPreview = useCallback(() => {
    const cleanup = previewCleanupRef.current;
    previewCleanupRef.current = null;
    if (cleanup) cleanup();
  }, []);

  const stopPreview = useCallback(
    (restoreSession = true) => {
      // A stopped preview's bed may still report once; a new version makes that report stale.
      selectionVersionRef.current += 1;
      releaseExternalPreview();
      setPreviewing(false);
      setPreviewStatus(null);
      if (!restoreSession) return;
    },
    [releaseExternalPreview],
  );

  useEffect(() => () => releaseExternalPreview(), [releaseExternalPreview]);

  // Tear down external preview audio graph if a transport seek begins.
  useEffect(() => {
    if (seeking) releaseExternalPreview();
  }, [seeking, releaseExternalPreview]);

  const persistIfOptedIn = useCallback(
    (nextSource: AmbientSource | null, nextGainDb: number, optedIn: boolean) => {
      if (!accountId) return;
      if (optedIn) {
        writeAmbientPreference(accountId, nextSource, nextGainDb);
      } else {
        removeAmbientPreference(accountId);
      }
    },
    [accountId],
  );

  const applySelection = useCallback(
    (nextKey: string, nextGainDb: number) => {
      selectionVersionRef.current += 1;
      stopPreview(false);
      setPrefNotice(null);
      const entry =
        entries.find((item) => item.key === nextKey && item.lifecycle === "active") ?? null;
      setSelectedKey(entry ? entry.key : "off");
      if (running && entry && selectedKey !== "off" && selectedKey !== entry.key) {
        setSwitchingFromStatus(status);
      } else {
        setSwitchingFromStatus(undefined);
      }
      const config: AmbientPlanConfigV1 | null = entry
        ? { version: PLAN_AMBIENT_VERSION, source: entry.source, gainDb: nextGainDb }
        : null;
      onChangeRef.current(config);
      persistIfOptedIn(entry ? entry.source : null, nextGainDb, remember);
    },
    [entries, persistIfOptedIn, remember, running, selectedKey, status, stopPreview],
  );

  const onGainSlider = useCallback(
    (nextGainDb: number) => {
      const clamped = Math.min(0, Math.max(MIN_BED_GAIN_DB, nextGainDb));
      setRequestedGainDb(clamped);
      const config: AmbientPlanConfigV1 | null = selectedEntry
        ? { version: PLAN_AMBIENT_VERSION, source: selectedEntry.source, gainDb: clamped }
        : null;
      onChangeRef.current(config);
      persistIfOptedIn(selectedEntry ? selectedEntry.source : null, clamped, remember);
    },
    [persistIfOptedIn, remember, selectedEntry],
  );

  const onToggleRemember = useCallback(
    (checked: boolean) => {
      setRemember(checked);
      setPrefNotice(null);
      persistIfOptedIn(selectedEntry ? selectedEntry.source : null, requestedGainDb, checked);
    },
    [persistIfOptedIn, requestedGainDb, selectedEntry],
  );

  const startBoundedPreview = useCallback(async () => {
    /* v8 ignore if -- @preserve the preview button is disabled without a selection or during a seek. */
    if (!selectedEntry || seeking) return;
    if (previewing) {
      stopPreview(true);
      return;
    }
    const token = ++selectionVersionRef.current;
    setPreviewing(true);

    if (running && !paused) {
      // Temporary in-session replacement for at most 8 seconds.
      const previousConfig: AmbientPlanConfigV1 = {
        version: PLAN_AMBIENT_VERSION,
        source: selectedEntry.source,
        gainDb: requestedGainDb,
      };
      onChangeRef.current({
        version: PLAN_AMBIENT_VERSION,
        source: selectedEntry.source,
        gainDb: requestedGainDb,
      });
      const timer = setTimeout(() => {
        /* v8 ignore else -- @preserve stopping or replacing a preview clears this timer before it can fire. */
        if (selectionVersionRef.current === token) {
          setPreviewing(false);
          onChangeRef.current(previousConfig);
        }
      }, AMBIENT_PREVIEW_DURATION_MS);
      previewCleanupRef.current = () => clearTimeout(timer);
      return;
    }

    // Idle disposable bed-only preview (at most 8 s, no listening slot consumed).
    const w = window as unknown as {
      AudioContext?: typeof AudioContext;
      webkitAudioContext?: typeof AudioContext;
    };
    const Ctor = w.AudioContext ?? w.webkitAudioContext;
    if (!Ctor) {
      setPreviewStatus({
        state: "error",
        message: "Web Audio API is unavailable",
        reservedBytes: 0,
        pendingRequests: 0,
      });
      setPreviewing(false);
      return;
    }
    let ctx: AudioContext | null = null;
    let adapter: BedAdapter | null = null;
    try {
      ctx = new Ctor({ sampleRate: 48_000 });
      if (ctx.state === "suspended") await ctx.resume();
      const master = ctx.createGain();
      master.gain.value = 1;
      master.connect(ctx.destination);
      adapter = createBedAdapter(
        ctx,
        { version: PLAN_AMBIENT_VERSION, source: selectedEntry.source, gainDb: requestedGainDb },
        (st) => {
          if (selectionVersionRef.current === token) setPreviewStatus(st);
        },
      );
      const timer = setTimeout(() => {
        /* v8 ignore else -- @preserve stopping or replacing a preview clears this timer before it can fire. */
        if (selectionVersionRef.current === token) stopPreview(false);
      }, AMBIENT_PREVIEW_DURATION_MS);
      previewCleanupRef.current = () => {
        clearTimeout(timer);
        adapter?.dispose();
        master.disconnect();
        if (ctx && ctx.state !== "closed") void ctx.close().catch(() => undefined);
      };
      await adapter.attach(master, { contextFrame: 0, contentFrame: 0 }, 1, 1);
    } catch {
      adapter?.dispose();
      if (ctx && ctx.state !== "closed") void ctx.close().catch(() => undefined);
      if (selectionVersionRef.current === token) {
        setPreviewing(false);
        setPreviewStatus({
          state: "error",
          message: "Preview failed",
          reservedBytes: 0,
          pendingRequests: 0,
        });
      }
    }
  }, [paused, previewing, requestedGainDb, running, seeking, selectedEntry, stopPreview]);

  const visibleEntries = useMemo(
    () =>
      entries.filter(
        (entry) => entry.horizon === horizon || entry.lifecycle !== "active" || entry.key === selectedKey,
      ),
    [entries, horizon, selectedKey],
  );

  const activePreview = previewing && !seeking;
  const isSwitching = switchingFromStatus !== undefined && status === switchingFromStatus;
  const effectiveStatus = running ? status : previewStatus;
  const uiState = resolveUiState(
    selectedEntry?.source ?? null,
    running,
    paused,
    isSwitching,
    activePreview,
    effectiveStatus,
    running ? admission : null,
  );
  const statusCopy = describeUiState(uiState, running);
  const appliedGainDb =
    admission && admission.outcome === "clamped" ? admission.gainDb : requestedGainDb;

  // Nothing to choose: say so plainly instead of offering a list of disabled textures.
  if (!entries.some((entry) => entry.lifecycle === "active")) {
    return (
      <section
        aria-label="Optional ambient background"
        className="mt-5 rounded-xl border border-border bg-surface-2/60 p-4"
      >
        <h3 className="text-sm font-semibold text-foreground">Optional ambient background</h3>
        <p data-testid="ambient-unavailable" className="mt-1 text-xs text-muted">
          No background texture is available for listening yet. Sessions play without one.
        </p>
        <p
          role="status"
          aria-live="polite"
          data-ambient-state={uiState}
          className="mt-2 text-xs text-muted"
        >
          {statusCopy}
        </p>
        {prefNotice && <p className="mt-1 text-xs text-amber-400">{prefNotice}</p>}
      </section>
    );
  }

  return (
    <section
      aria-label="Optional ambient background"
      className="mt-5 rounded-xl border border-border bg-surface-2/60 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Optional ambient background</h3>
          <p className="text-xs text-muted">
            Repository-owned procedural textures mixed below the carrier without altering carrier phase.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            aria-pressed={horizon === "standard_30m"}
            onClick={() => setHorizon("standard_30m")}
            className={`rounded-md border px-2.5 py-1 ${
              horizon === "standard_30m"
                ? "border-accent bg-accent/15 text-foreground"
                : "border-border text-muted"
            }`}
          >
            30 min window
          </button>
          <button
            type="button"
            aria-pressed={horizon === "extended_8h"}
            onClick={() => setHorizon("extended_8h")}
            className={`rounded-md border px-2.5 py-1 ${
              horizon === "extended_8h"
                ? "border-accent bg-accent/15 text-foreground"
                : "border-border text-muted"
            }`}
          >
            8 h continuous
          </button>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
        <label className="block min-w-0 text-sm text-muted">
          <span className="mb-1 block text-xs">Background texture</span>
          <select
            aria-label="Optional background"
            value={selectedKey}
            onChange={(e) => applySelection(e.target.value, requestedGainDb)}
            className="w-full min-w-0 rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground"
          >
            <option value="off">Off</option>
            {visibleEntries.map((entry) => (
              <option
                key={entry.key}
                value={entry.key}
                disabled={entry.lifecycle !== "active"}
              >
                {entry.label}
              </option>
            ))}
          </select>
        </label>

        <div className="flex min-w-0 items-end">
          <button
            type="button"
            disabled={!selectedEntry || seeking}
            onClick={() => void startBoundedPreview()}
            className="min-w-0 max-w-full break-words rounded-lg border border-border bg-surface px-3.5 py-2 text-xs font-medium text-foreground hover:border-accent disabled:opacity-50"
          >
            {activePreview ? "Stop preview" : "Preview background (8 s)"}
          </button>
        </div>
      </div>

      <label className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
        <span className="basis-full text-xs sm:basis-auto sm:w-28 sm:shrink-0">Background level</span>
        <input
          type="range"
          min={MIN_BED_GAIN_DB}
          max={0}
          step={0.5}
          value={requestedGainDb}
          disabled={!selectedEntry}
          onChange={(e) => onGainSlider(Number(e.target.value))}
          aria-label="Background level (dB)"
          className="min-w-0 flex-1 accent-accent disabled:opacity-50"
        />
        <span className="shrink-0 text-right font-mono text-xs">
          {requestedGainDb.toFixed(1)} dB
        </span>
      </label>

      {selectedEntry && admission?.outcome === "clamped" && (
        <p data-testid="ambient-clamped-gain" className="mt-1 text-xs text-amber-400">
          Applied level: {appliedGainDb.toFixed(1)} dB (clamped from {requestedGainDb.toFixed(1)} dB to preserve carrier headroom).
        </p>
      )}

      {accountId && (
        <label className="mt-3 flex items-center gap-2 text-xs text-muted">
          <input
            type="checkbox"
            checked={remember}
            onChange={(e) => onToggleRemember(e.target.checked)}
            aria-label="Remember background on this device"
            className="h-[44px] w-[44px] shrink-0 accent-accent"
          />
          <span className="min-w-0 break-words">Remember on this device (account-scoped; never starts playback automatically)</span>
        </label>
      )}

      <p
        role="status"
        aria-live="polite"
        data-ambient-state={uiState}
        className="mt-2 text-xs text-muted"
      >
        {statusCopy}
      </p>

      {prefNotice && <p className="mt-1 text-xs text-amber-400">{prefNotice}</p>}

      {selectedEntry && (
        <p className="mt-1 text-[11px] text-muted">
          Optional background — no claim of equal biological effect.
        </p>
      )}
    </section>
  );
}
