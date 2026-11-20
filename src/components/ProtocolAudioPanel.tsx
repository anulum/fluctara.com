// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — One protocol's render form: details, parameters, queued render, playback and download.
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AudioPlayer } from "@/components/AudioPlayer";
import { AudioGeneration } from "@/lib/audio-generation";
import { calibrationMessages } from "@/lib/calibration-messages";
import { calibrationPassportApi } from "@/lib/calibration-passport-api";
import { protocolSuggestion } from "@/lib/calibration-values";
import { compensationSummary, interauralCompensation, personalisationGranted } from "@/lib/calibration-compensation";
import type { CalibrationPassport } from "@/lib/calibration-passport-contracts";
import { api } from "@/lib/api";
import { renderProgressMessage } from "@/lib/audio-render-queue";
import { downloadBlob } from "@/lib/mixer";
import {
  PROTOCOL_AUDIO_SPECS,
  defaultProtocolValues,
  fetchProtocolInfo,
  fieldApplies,
  needsHeadphones,
  protocolFileName,
  protocolRenderRequest,
  type ProtocolAudioKind,
  type ProtocolInfo,
  type ProtocolValues,
} from "@/lib/protocol-audio";

/** Properties of {@link ProtocolAudioPanel}. */
export interface ProtocolAudioPanelProps {
  /** Protocol rendered by this panel. */
  kind: ProtocolAudioKind;
  /** Account that owns queued renders. */
  owner: string;
}

function message(failure: unknown, fallback: string): string {
  return failure instanceof Error ? failure.message : fallback;
}

/** Form, queued render and result of one gamma, HRV or tinnitus protocol. */
export function ProtocolAudioPanel({ kind, owner }: ProtocolAudioPanelProps) {
  const spec = PROTOCOL_AUDIO_SPECS[kind];
  const [values, setValues] = useState<ProtocolValues>(() => defaultProtocolValues(kind));
  const [minutes, setMinutes] = useState(10);
  const [info, setInfo] = useState<ProtocolInfo | null>(null);
  const [infoFailed, setInfoFailed] = useState(false);
  const [passport, setPassport] = useState<CalibrationPassport | null>(null);
  const [personalise, setPersonalise] = useState<boolean | null>(null);
  const [balanceEars, setBalanceEars] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rendering, setRendering] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [rendered, setRendered] = useState<{ url: string; blob: Blob; name: string } | null>(null);
  const generation = useMemo(() => new AudioGeneration(owner), [owner]);
  const renderAbort = useRef<AbortController | null>(null);
  const urlRef = useRef<string | null>(null);

  useEffect(() => {
    let current = true;
    fetchProtocolInfo(kind).then(
      (details) => current && setInfo(details),
      () => current && setInfoFailed(true),
    );
    return () => {
      current = false;
    };
  }, [kind]);

  useEffect(() => {
    const controller = new AbortController();
    // The passport is optional here: without one (or when it cannot be read) the form keeps its defaults.
    // The personalisation choice is read only when the passport could balance the ears.
    calibrationPassportApi.read(controller.signal)
      .then(async (stored) => {
        if (stored === null) return;
        setPassport(stored);
        if (interauralCompensation(stored.components.hearing) === null) return;
        const decisions = await api.privacyConsents();
        if (!controller.signal.aborted) setPersonalise(personalisationGranted(decisions));
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  const suggestion = protocolSuggestion(kind, passport);
  const compensation = personalise && passport ? interauralCompensation(passport.components.hearing) : null;
  const monoDownmix = passport?.components.headphones?.mono_downmix_detected === true;

  useEffect(
    () => () => {
      renderAbort.current?.abort();
      generation.cancel();
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    [generation],
  );

  const setValue = (key: string, value: number | string | boolean) => setValues((current) => ({ ...current, [key]: value }));

  const render = async () => {
    setError(null);
    const seconds = minutes * 60;
    let body: Record<string, unknown>;
    try {
      body = protocolRenderRequest(kind, values, seconds);
    } catch (failure) {
      setError(message(failure, "These settings cannot be rendered."));
      return;
    }
    const name = protocolFileName(kind, values, seconds);
    const controller = new AbortController();
    renderAbort.current = controller;
    setRendering(true);
    try {
      const blob = await generation.generate(spec.path, body, controller.signal, (update) => setProgress(renderProgressMessage(update)));
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      const url = URL.createObjectURL(blob);
      urlRef.current = url;
      setRendered({ url, blob, name });
    } catch (failure) {
      if (!controller.signal.aborted) setError(message(failure, "The render failed."));
    } finally {
      renderAbort.current = null;
      setRendering(false);
      setProgress(null);
    }
  };

  const id = (key: string) => `${kind}-${key}`;

  return (
    <section id={kind} aria-labelledby={`${kind}-title`} className="mt-6 rounded-xl border border-border bg-surface p-5">
      <h3 id={`${kind}-title`} className="text-lg font-semibold">
        {spec.title}
      </h3>
      <p className="mt-1 text-sm text-muted">{spec.signal}</p>

      {info?.name && (
        <p className="mt-3 text-xs text-muted">
          {info.name}
          {info.durationMinutes !== undefined && ` · suggested ${info.durationMinutes} min`}
        </p>
      )}
      {info && info.contraindications.length > 0 && (
        <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-400">
          <p className="font-medium">Do not use if you have</p>
          <ul className="mt-1 list-disc pl-5">
            {info.contraindications.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      )}
      {info && info.references.length > 0 && (
        <p className="mt-2 text-xs text-muted">Cited: {info.references.join("; ")}</p>
      )}
      {infoFailed && <p className="mt-3 text-xs text-muted">Protocol details are unavailable right now.</p>}
      {suggestion && (
        <p className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-border px-3 py-2 text-sm">
          <span>
            Your calibration passport: {suggestion.value} {suggestion.unit} ({calibrationMessages("en").provenance[suggestion.provenance]},{" "}
            {suggestion.measuredAt.slice(0, 10)})
          </span>
          <button
            type="button"
            disabled={values[suggestion.key] === suggestion.value}
            className="min-h-11 rounded-lg border border-border px-3 disabled:opacity-50"
            onClick={() => setValue(suggestion.key, suggestion.value)}
          >
            Use this value
          </button>
        </p>
      )}

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {spec.fields.map((field) => {
          if (field.type === "choice") {
            return (
              <fieldset key={field.key} className="sm:col-span-2">
                <legend className="text-sm text-muted">{field.label}</legend>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {field.options.map((option) => (
                    <label key={option.value} className="flex cursor-pointer gap-3 rounded-lg border border-border p-3 text-sm has-[:checked]:border-accent">
                      <input
                        type="radio"
                        name={id(field.key)}
                        value={option.value}
                        checked={values[field.key] === option.value}
                        onChange={() => setValue(field.key, option.value)}
                      />
                      <span>
                        <span className="font-medium">{option.label}</span>
                        <span className="mt-1 block text-xs text-muted">{option.description}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
            );
          }
          if (field.type === "toggle") {
            return (
              <label key={field.key} className="flex items-start gap-3 text-sm sm:col-span-2">
                <input type="checkbox" checked={values[field.key] === true} onChange={(event) => setValue(field.key, event.target.checked)} />
                <span>
                  <span className="font-medium">{field.label}</span>
                  <span className="block text-xs text-muted">{field.hint}</span>
                </span>
              </label>
            );
          }
          const applies = fieldApplies(kind, field.key, values);
          return (
            <label key={field.key} className="flex flex-col gap-1 text-sm">
              <span className="text-muted">
                {field.label}
                {field.unit && ` (${field.unit})`} · {field.min}–{field.max}
              </span>
              <input
                type="number"
                min={field.min}
                max={field.max}
                step={field.step}
                value={values[field.key] as number}
                disabled={!applies}
                onChange={(event) => setValue(field.key, event.target.value === "" ? Number.NaN : Number(event.target.value))}
                className="rounded-lg border border-border bg-surface-2 px-2 py-1 text-foreground disabled:opacity-50"
              />
            </label>
          );
        })}
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted">Duration (minutes) · 1–60</span>
          <input
            type="number"
            min={1}
            max={60}
            step={1}
            value={minutes}
            onChange={(event) => setMinutes(Math.min(60, Math.max(1, Math.round(Number(event.target.value)) || 1)))}
            className="rounded-lg border border-border bg-surface-2 px-2 py-1 text-foreground"
          />
        </label>
      </div>

      {needsHeadphones(kind, values) && (
        <p className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-400">
          Headphones required for the binaural layer: over speakers the two tones mix in the air.
        </p>
      )}
      {needsHeadphones(kind, values) && monoDownmix && (
        <p role="alert" className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-400">
          Your last headphone check found a mono downmix: this output plays both channels in both ears, so the binaural
          layer cannot work. Turn off mono audio in your system settings and check again on the Calibration page.
        </p>
      )}
      {compensation && (
        <label className="mt-3 flex items-start gap-3 text-sm">
          <input type="checkbox" checked={balanceEars} onChange={(event) => setBalanceEars(event.target.checked)} />
          <span>
            <span className="font-medium">Balance my ears from my hearing thresholds</span>
            <span className="block text-xs text-muted">
              Cuts only, never boosts: {compensationSummary(compensation)}. Applied to playback of this render.
            </span>
          </span>
        </label>
      )}
      {personalise === false && (
        <p className="mt-3 text-xs text-muted">
          Your passport could balance your ears for playback; that needs the personalisation choice under Privacy and data.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400">
          {error}
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void render()}
          disabled={rendering}
          className="rounded-full bg-gradient-to-r from-accent to-accent-2 px-6 py-2.5 text-sm font-medium text-white disabled:opacity-50"
        >
          {rendering ? "Rendering…" : `Render ${minutes} min WAV`}
        </button>
        {rendering && (
          <button type="button" onClick={() => renderAbort.current?.abort()} className="text-sm text-muted underline">
            Stop waiting
          </button>
        )}
      </div>
      {rendering && progress && (
        <p role="status" className="mt-2 text-sm text-muted">
          {progress}
        </p>
      )}

      {rendered && (
        <div className="mt-4 space-y-2">
          <p className="font-mono text-xs text-muted">{rendered.name}</p>
          <AudioPlayer src={rendered.url} earCompensation={balanceEars ? compensation : null} mediaTitle={spec.title} />
          <button type="button" onClick={() => downloadBlob(rendered.blob, rendered.name)} className="rounded-lg border border-border px-3 py-1.5 text-sm">
            Download WAV
          </button>
        </div>
      )}
    </section>
  );
}
