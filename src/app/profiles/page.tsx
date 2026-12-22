// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Sound Presets: save, preview and delete custom single-tone presets.
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { renderProgressMessage } from "@/lib/audio-render-queue";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { AudioGeneration } from "@/lib/audio-generation";
import { api, type Preset } from "@/lib/api";
import { bandForBeat } from "@/lib/bands";
import { AppHeader } from "@/components/AppHeader";
import { AudioResources } from "@/components/AudioResources";
import { AudioPlayer } from "@/components/AudioPlayer";
import { QUALITY_PRESETS } from "@/lib/generators";

const CATEGORIES = [
  "focus",
  "relaxation",
  "sleep",
  "meditation",
  "experimental",
  "custom",
] as const;

/** Sound presets preview at a fixed length so the generated blob stays small. */
const PREVIEW_SECONDS = 30;

/** Shared implementation for the canonical and legacy compatibility routes. */
export default function SoundPresetsPage() {
  const { user, hydrated } = useAuth();
  const generation = useMemo(() => new AudioGeneration(user?.id), [user?.id]);
  useEffect(() => () => generation.cancel(), [generation]);
  const router = useRouter();
  const [presets, setPresets] = useState<Preset[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<string>(CATEGORIES[0]);
  const [beatHz, setBeatHz] = useState(10);
  const [carrierHz, setCarrierHz] = useState(440);
  // An emptied duration stays empty while editing and is saved as one minute.
  const [durationMin, setDurationMin] = useState<number | "">(20);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [previewing, setPreviewing] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [audioResult, setAudioResult] = useState<{ owner: string; src: string } | null>(null);
  const src = audioResult && audioResult.owner === user?.id ? audioResult.src : null;
  const urlRef = useRef<string | null>(null);
  const accountEpochRef = useRef(0);
  const listEpochRef = useRef(0);
  const previewEpochRef = useRef(0);

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  const refresh = useCallback(() => {
    // Loading starts true and is only cleared in `finally`; re-fetches after a
    // save or delete reuse the same path without a synchronous state write
    // (which would cascade renders when called from the mount effect).
    const epoch = ++listEpochRef.current;
    api
      .listPresets()
      .then((r) => {
        if (listEpochRef.current !== epoch) return;
        setError(null);
        setSaving(false);
        setPreviewing(null);
        setProgress(null);
        setPresets(r.presets);
      })
      .catch((e: unknown) => {
        if (listEpochRef.current !== epoch) return;
        setError(e instanceof Error ? e.message : "Could not load sound presets");
      })
      .finally(() => {
        if (listEpochRef.current === epoch) {
          setLoading(false);
        }
      });
  }, []);

  useEffect(() => {
    if (!user) return;
    accountEpochRef.current += 1;
    previewEpochRef.current += 1;
    refresh();
    return () => {
      accountEpochRef.current += 1;
      listEpochRef.current += 1;
      previewEpochRef.current += 1;
    };
  }, [user, refresh]);

  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    [],
  );

  const mine = presets.filter((p) => p.created_by !== "system");

  const save = async () => {
    const accountEpoch = accountEpochRef.current;
    listEpochRef.current += 1;
    setError(null);
    setSaving(true);
    try {
      await api.createPreset({
        name,
        beat_frequency: beatHz,
        carrier_frequency: carrierHz,
        duration_min: durationMin === "" ? 1 : durationMin,
        category,
      });
      if (accountEpochRef.current !== accountEpoch) return;
      setName("");
      refresh();
    } catch (e) {
      if (accountEpochRef.current !== accountEpoch) return;
      setError(e instanceof Error ? e.message : "Could not save sound preset");
    } finally {
      if (accountEpochRef.current === accountEpoch) {
        setSaving(false);
      }
    }
  };

  const remove = async (preset: Preset) => {
    const accountEpoch = accountEpochRef.current;
    listEpochRef.current += 1;
    setError(null);
    try {
      await api.deletePreset(preset.preset_id);
      if (accountEpochRef.current !== accountEpoch) return;
      refresh();
    } catch (e) {
      if (accountEpochRef.current !== accountEpoch) return;
      setError(e instanceof Error ? e.message : "Could not delete sound preset");
    }
  };

  const preview = async (preset: Preset, owner: string) => {
    const epoch = ++previewEpochRef.current;
    setError(null);
    setPreviewing(preset.preset_id);
    try {
      const blob = await generation.generate(
        "binaural",
        {
          carrier_hz: preset.carrier_frequency,
          beat_hz: preset.beat_frequency,
          amplitude: 0.8,
          phase_offset: 0,
          duration_s: PREVIEW_SECONDS,
          sample_rate: QUALITY_PRESETS[0].sample_rate,
          bit_depth: QUALITY_PRESETS[0].bit_depth,
        },
        undefined,
        (update) => {
          if (previewEpochRef.current === epoch) {
            setProgress(renderProgressMessage(update));
          }
        },
      );
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      const url = URL.createObjectURL(blob);
      urlRef.current = url;
      setAudioResult({ owner, src: url });
    } catch (e) {
      if (previewEpochRef.current !== epoch) return;
      setError(e instanceof Error ? e.message : "Preview failed");
    } finally {
      if (previewEpochRef.current === epoch) {
        setPreviewing(null);
        setProgress(null);
      }
    }
  };

  if (!hydrated || !user) {
    return (
      <div className="flex-1 flex items-center justify-center text-muted">Loading…</div>
    );
  }

  return (
    <div className="flex-1">
      <AppHeader />

      <main className="mx-auto max-w-3xl px-6 py-8">
        <h2 className="text-xl font-semibold">Sound presets</h2>
        <AudioResources key={user.id} owner={user.id} />
        {previewing && progress && (
          <p role="status" className="mt-2 text-sm text-muted">
            {progress}
          </p>
        )}
        <p className="mt-1 text-sm text-muted">
          Save your own carrier and beat configurations, audition them, and
          remove the ones you no longer use.
        </p>

        {error && (
          <p role="alert" className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
            {error}
          </p>
        )}

        <section className="mt-6 rounded-xl border border-border bg-surface p-5">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
            Save a sound preset
          </h3>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted">Name</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Morning focus"
                aria-label="Sound preset name"
                className="rounded-lg border border-border bg-surface-2 px-3 py-1.5 text-foreground"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted">Category</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                aria-label="Category"
                className="rounded-lg border border-border bg-surface-2 px-3 py-1.5 text-foreground"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted">Beat (Hz)</span>
              <input
                type="number"
                min={0.1}
                max={100}
                step={0.1}
                value={beatHz}
                onChange={(e) => setBeatHz(Number(e.target.value))}
                aria-label="Beat frequency"
                className="rounded-lg border border-border bg-surface-2 px-3 py-1.5 text-foreground"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted">Carrier (Hz)</span>
              <input
                type="number"
                min={20}
                max={20000}
                step={1}
                value={carrierHz}
                onChange={(e) => setCarrierHz(Number(e.target.value))}
                aria-label="Carrier frequency"
                className="rounded-lg border border-border bg-surface-2 px-3 py-1.5 text-foreground"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted">Duration (min)</span>
              <input
                type="number"
                min={1}
                max={120}
                step={1}
                value={durationMin}
                onChange={(e) =>
                  setDurationMin(e.target.value === "" ? "" : Number(e.target.value))
                }
                aria-label="Duration minutes"
                className="rounded-lg border border-border bg-surface-2 px-3 py-1.5 text-foreground"
              />
            </label>
          </div>
          <button
            onClick={() => void save()}
            disabled={saving || name.trim() === ""}
            className="mt-4 rounded-full bg-gradient-to-r from-accent to-accent-2 px-6 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save sound preset"}
          </button>
        </section>

        <section className="mt-8">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
            Your sound presets
          </h3>
          {loading ? (
            <p className="mt-3 text-muted">Loading sound presets…</p>
          ) : mine.length === 0 ? (
            <p className="mt-3 text-sm text-muted">No saved sound presets yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-border overflow-hidden rounded-xl border border-border">
              {mine.map((p) => (
                <li key={p.preset_id} className="flex items-center gap-4 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{p.name}</p>
                    <p className="truncate text-xs text-muted">
                      {p.category} · {p.beat_frequency} Hz beat ·{" "}
                      {p.carrier_frequency} Hz carrier · {p.duration_min} min
                    </p>
                  </div>
                  <span className="rounded-full bg-accent/15 px-2 py-0.5 text-xs text-accent">
                    {bandForBeat(p.beat_frequency)}
                  </span>
                  <button
                    onClick={() => void preview(p, user.id)}
                    disabled={previewing !== null}
                    aria-label={`Preview ${p.name}`}
                    className="rounded-lg border border-border px-3 py-1 text-xs text-muted hover:text-foreground disabled:opacity-50"
                  >
                    {previewing === p.preset_id ? "…" : "Preview"}
                  </button>
                  <button
                    onClick={() => void remove(p)}
                    aria-label={`Delete ${p.name}`}
                    className="rounded-lg border border-border px-3 py-1 text-xs text-muted hover:text-red-400"
                  >
                    Delete
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {src && (
          <div className="mt-6">
            <AudioPlayer src={src} autoPlay />
          </div>
        )}
      </main>
    </div>
  );
}
