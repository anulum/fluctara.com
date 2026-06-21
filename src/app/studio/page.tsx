// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Audio studio: configure and render any engine generator
"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { AppHeader } from "@/components/AppHeader";
import {
  GENERATORS,
  QUALITY_PRESETS,
  defaultParams,
  generateAudio,
  type GeneratorSpec,
  type Quality,
} from "@/lib/generators";

export default function StudioPage() {
  const { user } = useAuth();
  const router = useRouter();
  const [gen, setGen] = useState<GeneratorSpec>(GENERATORS[0]);
  const [values, setValues] = useState<Record<string, number | string>>(() =>
    defaultParams(GENERATORS[0]),
  );
  const [durationS, setDurationS] = useState(30);
  const [quality, setQuality] = useState<Quality>(QUALITY_PRESETS[0]);
  const [error, setError] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const urlRef = useRef<string | null>(null);

  useEffect(() => {
    if (!user) router.replace("/login");
  }, [user, router]);

  const selectGenerator = (g: GeneratorSpec) => {
    setGen(g);
    setValues(defaultParams(g));
    setError(null);
  };

  const setParam = (key: string, value: number | string) =>
    setValues((v) => ({ ...v, [key]: value }));

  const stop = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }
    setPlaying(false);
  };

  const generateAndPlay = async () => {
    setError(null);
    stop();
    setGenerating(true);
    try {
      const blob = await generateAudio(gen.endpoint, {
        ...values,
        duration_s: durationS,
        sample_rate: quality.sample_rate,
        bit_depth: quality.bit_depth,
      });
      const url = URL.createObjectURL(blob);
      urlRef.current = url;
      const audio = new Audio(url);
      audio.onended = () => setPlaying(false);
      audioRef.current = audio;
      await audio.play();
      setPlaying(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Generation failed");
    } finally {
      setGenerating(false);
    }
  };

  useEffect(() => () => stop(), []);

  if (!user) {
    return (
      <div className="flex-1 flex items-center justify-center text-muted">Loading…</div>
    );
  }

  return (
    <div className="flex-1">
      <AppHeader />

      <main className="mx-auto max-w-3xl px-6 py-8">
        <h2 className="text-xl font-semibold">Audio studio</h2>
        <p className="mt-1 text-sm text-muted">
          Render raw entrainment audio from the engine — every generator and
          parameter the backend exposes.
        </p>

        <div className="mt-6 flex flex-wrap gap-2">
          {GENERATORS.map((g) => (
            <button
              key={g.id}
              onClick={() => selectGenerator(g)}
              aria-pressed={gen.id === g.id}
              className={`rounded-lg border px-3 py-1.5 text-sm transition-colors ${
                gen.id === g.id
                  ? "border-accent bg-surface-2 text-foreground"
                  : "border-border bg-surface text-muted hover:text-foreground"
              }`}
            >
              {g.label}
            </button>
          ))}
        </div>

        <p className="mt-3 text-sm text-muted">{gen.description}</p>

        {error && (
          <p className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
            {error}
          </p>
        )}

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {gen.params.map((p) => (
            <label key={p.key} className="flex flex-col gap-1 text-sm">
              <span className="text-muted">
                {p.label}
                {p.kind === "number" && p.unit ? ` (${p.unit})` : ""}
              </span>
              {p.kind === "select" ? (
                <select
                  value={String(values[p.key])}
                  onChange={(e) => setParam(p.key, e.target.value)}
                  className="rounded-lg border border-border bg-surface px-3 py-1.5 text-foreground"
                >
                  {p.options.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="number"
                  value={Number(values[p.key])}
                  min={p.min}
                  max={p.max}
                  step={p.step}
                  onChange={(e) =>
                    setParam(p.key, e.target.value === "" ? 0 : Number(e.target.value))
                  }
                  className="rounded-lg border border-border bg-surface px-3 py-1.5 text-foreground"
                />
              )}
            </label>
          ))}
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted">Duration (s)</span>
            <input
              type="number"
              min={1}
              max={3600}
              step={1}
              value={durationS}
              onChange={(e) =>
                setDurationS(e.target.value === "" ? 1 : Number(e.target.value))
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

        <div className="mt-8 flex items-center gap-4">
          <button
            onClick={() => void generateAndPlay()}
            disabled={generating}
            className="rounded-full bg-gradient-to-r from-accent to-accent-2 px-6 py-2.5 text-sm font-medium text-white disabled:opacity-50"
          >
            {generating ? "Generating…" : "Generate & play"}
          </button>
          {playing && (
            <button
              onClick={stop}
              className="rounded-full border border-border px-6 py-2.5 text-sm text-muted hover:text-foreground"
            >
              Stop
            </button>
          )}
          <span className="text-sm text-muted">
            {playing ? "Playing" : generating ? "Rendering from engine…" : "Ready"}
          </span>
        </div>
      </main>
    </div>
  );
}
