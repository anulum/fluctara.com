// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Multi-carrier mixer: layer carriers into one stereo mix or split
// them into per-channel WAVs (multichannel ZIP).
"use client";

import { failureText } from "@/lib/failure-text";
import { useEffect, useMemo, useRef, useState } from "react";
import { renderProgressMessage, type AudioRenderProgress } from "@/lib/audio-render-queue";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { AudioGeneration } from "@/lib/audio-generation";
import { AppHeader } from "@/components/AppHeader";
import { AudioResources } from "@/components/AudioResources";
import { AudioPlayer } from "@/components/AudioPlayer";
import { QUALITY_PRESETS, type Quality } from "@/lib/generators";
import {
  downloadBlob,
  mixBody,
  newCarrier,
  MAX_CARRIERS,
  MIX_DEFAULTS,
  type CarrierType,
  type MixCarrier,
} from "@/lib/mixer";

const CARRIER_TYPES: readonly CarrierType[] = ["binaural", "isochronic"];

/** Per-type numeric fields shown for a carrier row, beyond the shared three. */
const TYPE_FIELDS: Record<CarrierType, readonly { key: keyof MixCarrier; label: string; min: number; max: number; step: number }[]> = {
  binaural: [],
  isochronic: [
    { key: "duty_cycle", label: "Duty", min: 0, max: 1, step: 0.05 },
    { key: "edge_samples", label: "Edge", min: 0, max: 4410, step: 1 },
  ],
};

export default function MixerPage() {
  const { user, hydrated } = useAuth();
  const generation = useMemo(() => new AudioGeneration(user?.id), [user?.id]);
  useEffect(() => () => generation.cancel(), [generation]);
  const router = useRouter();
  const [carriers, setCarriers] = useState<MixCarrier[]>(() => [
    newCarrier("binaural"),
    newCarrier("isochronic"),
  ]);
  const [master, setMaster] = useState<number>(MIX_DEFAULTS.master_amplitude);
  const [ramp, setRamp] = useState<number>(MIX_DEFAULTS.ramp_seconds);
  // An emptied duration stays empty while editing and is sent as one second.
  const [durationS, setDurationS] = useState<number | "">(30);
  const [quality, setQuality] = useState<Quality>(QUALITY_PRESETS[0]);
  const [audioResult, setAudioResult] = useState<{ owner: string; src: string } | null>(null);
  const src = audioResult && audioResult.owner === user?.id ? audioResult.src : null;
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"mix" | "zip" | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const reportProgress = (update: AudioRenderProgress) =>
    setProgress(renderProgressMessage(update));
  const urlRef = useRef<string | null>(null);

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    [],
  );

  const addCarrier = (type: CarrierType) =>
    setCarriers((cs) => [...cs, newCarrier(type)]);
  const removeCarrier = (id: string) =>
    setCarriers((cs) => cs.filter((c) => c.id !== id));
  const patchCarrier = (id: string, patch: Partial<MixCarrier>) =>
    setCarriers((cs) => cs.map((c) => (c.id === id ? { ...c, ...patch } : c)));

  const settings = {
    master_amplitude: master,
    ramp_seconds: ramp,
    duration_s: durationS === "" ? 1 : durationS,
    sample_rate: quality.sample_rate,
    bit_depth: quality.bit_depth,
  };

  const renderMix = async (owner: string) => {
    setError(null);
    setBusy("mix");
    try {
      const blob = await generation.generate(
        "mix",
        mixBody(carriers, settings),
        undefined,
        reportProgress,
      );
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      const url = URL.createObjectURL(blob);
      urlRef.current = url;
      setAudioResult({ owner, src: url });
    } catch (e) {
      setError(failureText(e, "Mix failed"));
    } finally {
      setBusy(null);
      setProgress(null);
    }
  };

  const renderChannels = async () => {
    setError(null);
    setBusy("zip");
    try {
      const blob = await generation.generate(
        "multichannel",
        mixBody(carriers, settings),
        undefined,
        reportProgress,
      );
      downloadBlob(blob, "multichannel.zip");
    } catch (e) {
      setError(failureText(e, "Multichannel render failed"));
    } finally {
      setBusy(null);
      setProgress(null);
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
        <h2 className="text-xl font-semibold">Mixer</h2>
        <AudioResources key={user.id} owner={user.id} />
        <p className="mt-1 text-sm text-muted">
          Layer up to {MAX_CARRIERS} binaural and isochronic carriers into one
          stereo mix, or split every carrier into its own channel as a
          multichannel ZIP.
        </p>

        {error && (
          <p role="alert" className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
            {error}
          </p>
        )}

        <ol className="mt-6 space-y-3">
          {carriers.map((c, i) => (
            <li
              key={c.id}
              className="rounded-xl border border-border bg-surface p-4"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="font-mono text-xs text-muted">Carrier {i + 1}</span>
                <div className="flex items-center gap-2">
                  <select
                    value={c.type}
                    onChange={(e) =>
                      patchCarrier(c.id, { type: e.target.value as CarrierType })
                    }
                    aria-label={`Carrier ${i + 1} type`}
                    className="rounded-lg border border-border bg-surface-2 px-2 py-1 text-xs text-foreground"
                  >
                    {CARRIER_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={() => removeCarrier(c.id)}
                    disabled={carriers.length <= 1}
                    aria-label={`Remove carrier ${i + 1}`}
                    className="rounded-lg border border-border px-2 py-1 text-xs text-muted hover:text-foreground disabled:opacity-40"
                  >
                    ✕
                  </button>
                </div>
              </div>

              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <label className="flex flex-col gap-1 text-xs text-muted">
                  Carrier (Hz)
                  <input
                    type="number"
                    value={c.carrier_hz}
                    min={20}
                    max={20000}
                    step={1}
                    onChange={(e) =>
                      patchCarrier(c.id, { carrier_hz: Number(e.target.value) })
                    }
                    aria-label={`Carrier ${i + 1} frequency`}
                    className="rounded-lg border border-border bg-surface-2 px-2 py-1 text-foreground"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs text-muted">
                  {c.type === "isochronic" ? "Pulse (Hz)" : "Beat (Hz)"}
                  <input
                    type="number"
                    value={c.beat_hz}
                    min={0.1}
                    max={100}
                    step={0.1}
                    onChange={(e) =>
                      patchCarrier(c.id, { beat_hz: Number(e.target.value) })
                    }
                    aria-label={`Carrier ${i + 1} beat`}
                    className="rounded-lg border border-border bg-surface-2 px-2 py-1 text-foreground"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs text-muted">
                  Amplitude
                  <input
                    type="number"
                    value={c.amplitude}
                    min={0}
                    max={1}
                    step={0.05}
                    onChange={(e) =>
                      patchCarrier(c.id, { amplitude: Number(e.target.value) })
                    }
                    aria-label={`Carrier ${i + 1} amplitude`}
                    className="rounded-lg border border-border bg-surface-2 px-2 py-1 text-foreground"
                  />
                </label>
                {TYPE_FIELDS[c.type].map((f) => (
                  <label key={f.key} className="flex flex-col gap-1 text-xs text-muted">
                    {f.label}
                    <input
                      type="number"
                      value={c[f.key] as number}
                      min={f.min}
                      max={f.max}
                      step={f.step}
                      onChange={(e) =>
                        patchCarrier(c.id, { [f.key]: Number(e.target.value) })
                      }
                      aria-label={`Carrier ${i + 1} ${f.label}`}
                      className="rounded-lg border border-border bg-surface-2 px-2 py-1 text-foreground"
                    />
                  </label>
                ))}
              </div>
            </li>
          ))}
        </ol>

        <div className="mt-3 flex gap-2">
          {CARRIER_TYPES.map((t) => (
            <button
              key={t}
              onClick={() => addCarrier(t)}
              disabled={carriers.length >= MAX_CARRIERS}
              className="rounded-lg border border-border bg-surface px-3 py-1.5 text-sm text-muted hover:text-foreground disabled:opacity-40"
            >
              + {t}
            </button>
          ))}
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted">Master amplitude</span>
            <input
              type="number"
              min={0}
              max={1}
              step={0.05}
              value={master}
              onChange={(e) => setMaster(Number(e.target.value))}
              className="rounded-lg border border-border bg-surface px-3 py-1.5 text-foreground"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted">Ramp (s)</span>
            <input
              type="number"
              min={0}
              max={30}
              step={0.5}
              value={ramp}
              onChange={(e) => setRamp(Number(e.target.value))}
              className="rounded-lg border border-border bg-surface px-3 py-1.5 text-foreground"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted">Duration (s)</span>
            <input
              type="number"
              min={1}
              max={3600}
              step={1}
              value={durationS}
              onChange={(e) =>
                setDurationS(e.target.value === "" ? "" : Number(e.target.value))
              }
              className="rounded-lg border border-border bg-surface px-3 py-1.5 text-foreground"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted">Quality</span>
            <select
              value={quality.label}
              onChange={(e) =>
                setQuality(
                  QUALITY_PRESETS.find((q) => q.label === e.target.value) ??
                    QUALITY_PRESETS[0],
                )
              }
              className="rounded-lg border border-border bg-surface px-3 py-1.5 text-foreground"
            >
              {QUALITY_PRESETS.map((q) => (
                <option key={q.label} value={q.label}>
                  {q.label} · {(q.sample_rate / 1000).toFixed(1)} kHz / {q.bit_depth}-bit
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="mt-8 flex flex-wrap gap-3">
          <button
            onClick={() => void renderMix(user.id)}
            disabled={busy !== null}
            className="rounded-full bg-gradient-to-r from-accent to-accent-2 px-6 py-2.5 text-sm font-medium text-white disabled:opacity-50"
          >
            {busy === "mix" ? "Mixing…" : "Render mix"}
          </button>
          <button
            onClick={() => void renderChannels()}
            disabled={busy !== null}
            className="rounded-full border border-border px-6 py-2.5 text-sm font-medium text-foreground hover:bg-surface-2 disabled:opacity-50"
          >
            {busy === "zip" ? "Rendering…" : "Render channels (ZIP)"}
          </button>
        </div>
        {busy && progress && (
          <p role="status" className="mt-3 text-sm text-muted">
            {progress}
          </p>
        )}

        {src && (
          <div className="mt-6">
            <AudioPlayer src={src} autoPlay />
          </div>
        )}
      </main>
    </div>
  );
}
