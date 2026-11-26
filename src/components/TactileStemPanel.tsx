// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Somatic 25–80 Hz tactile transducer controls routed to a secondary audio sink
"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  canRouteTactileStem,
  canSelectAudioOutput,
  deriveTactileStemSpec,
  EMPTY_TACTILE_SCREEN,
  isTactileScreenComplete,
  listTactileOutputSinks,
  promptTactileOutputSink,
  startTactileStem,
  type TactileMuteReason,
  type TactileOutputSink,
  type TactileRhythmInput,
  type TactileScreenConfirmation,
  type TactileStemController,
  type TactileStemEnvironment,
  type TactileStemStatus,
} from "@/lib/tactile-stem";

const noSubscribe = () => () => {};

const SCREEN_ITEMS: readonly {
  key: keyof TactileScreenConfirmation;
  label: string;
}[] = [
  {
    key: "noPacemakerOrImplant",
    label:
      "I do not have a cardiac pacemaker, implanted defibrillator (ICD), neurostimulator or electronic implant.",
  },
  {
    key: "noAcuteThrombosis",
    label: "I do not have acute venous thrombosis or thrombophlebitis.",
  },
  {
    key: "notPregnant",
    label: "I am not pregnant (body-worn vibration contraindication).",
  },
  {
    key: "intactContactSkin",
    label:
      "Skin at the transducer contact site is intact, with no open wounds, acute inflammation or skin condition.",
  },
];

function describeMuteReason(reason: TactileMuteReason): string | null {
  switch (reason) {
    case "tactile_off":
      return "Muted because tactile output is switched off in your accessibility settings.";
    case "page_hidden":
      return "Muted while the page is hidden.";
    case "no_rhythm":
      return "Muted while the current scene has no sub-80 Hz rhythm.";
    case null:
      return null;
  }
}

/** Properties of {@link TactileStemPanel}. */
export interface TactileStemPanelProps {
  /** True while the parent listening session is actively playing (not stopped or paused). */
  readonly sessionPlaying: boolean;
  /** Current session rhythm from which the 25–80 Hz tactile stem is derived. */
  readonly rhythm: TactileRhythmInput;
  /** Optional injectable browser environment for deterministic tests. */
  readonly environment?: TactileStemEnvironment;
}

/**
 * Optional 25–80 Hz somatic tactile stem routed via a secondary `AudioContext` and `setSinkId`
 * to a listener-selected transducer output device, never touching the headphone path.
 *
 * Rendered only on browsers supporting `AudioContext.prototype.setSinkId` (`Chromium`), and
 * gated per session by all four somatic contraindication checks.
 */
export function TactileStemPanel({
  sessionPlaying,
  rhythm,
  environment,
}: TactileStemPanelProps) {
  const mediaDevices = environment?.mediaDevices;
  const supported = useSyncExternalStore(
    noSubscribe,
    () => canRouteTactileStem(environment),
    () => false,
  );
  const canPromptDevice = useSyncExternalStore(
    noSubscribe,
    () => canSelectAudioOutput(mediaDevices),
    () => false,
  );

  const [sinks, setSinks] = useState<TactileOutputSink[]>([]);
  const [selectedSinkId, setSelectedSinkId] = useState<string>("");
  const [screen, setScreen] = useState<TactileScreenConfirmation>(EMPTY_TACTILE_SCREEN);
  const [level, setLevel] = useState(0.7);
  const [starting, setStarting] = useState(false);
  const [status, setStatus] = useState<TactileStemStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [prevSessionPlaying, setPrevSessionPlaying] = useState(sessionPlaying);

  const controllerRef = useRef<TactileStemController | null>(null);

  if (prevSessionPlaying !== sessionPlaying) {
    setPrevSessionPlaying(sessionPlaying);
    if (prevSessionPlaying && !sessionPlaying) {
      setStatus(null);
      setScreen(EMPTY_TACTILE_SCREEN);
    }
  }

  const stopStem = () => {
    const active = controllerRef.current;
    controllerRef.current = null;
    if (active) void active.stop();
    setStatus(null);
  };

  const applyDiscoveredSinks = (discovered: TactileOutputSink[]) => {
    setSinks(discovered);
    setSelectedSinkId((prev) =>
      discovered.some((item) => item.sinkId === prev) ? prev : (discovered[0]?.sinkId ?? ""),
    );
  };

  const refreshSinks = async () => {
    try {
      applyDiscoveredSinks(await listTactileOutputSinks(mediaDevices));
    } catch {
      setError("Could not read secondary audio output devices.");
    }
  };

  useEffect(() => {
    if (!supported) return;
    let active = true;
    listTactileOutputSinks(mediaDevices).then(
      (discovered) => {
        if (active) applyDiscoveredSinks(discovered);
      },
      () => {
        if (active) setError("Could not read secondary audio output devices.");
      },
    );
    return () => {
      active = false;
    };
  }, [supported, mediaDevices]);

  useEffect(
    () => () => {
      const active = controllerRef.current;
      controllerRef.current = null;
      if (active) void active.stop();
    },
    [],
  );

  useEffect(() => {
    controllerRef.current?.setRhythm(rhythm);
  }, [rhythm]);

  useEffect(() => {
    if (sessionPlaying) return;
    const active = controllerRef.current;
    controllerRef.current = null;
    if (active) void active.stop();
  }, [sessionPlaying]);

  if (!supported) return null;

  const chooseDevicePrompt = async () => {
    setError(null);
    try {
      const picked = await promptTactileOutputSink(environment?.mediaDevices);
      if (!picked) {
        setError("Choose a non-default transducer output rather than the primary headphone output.");
        return;
      }
      setSinks((prev) =>
        prev.some((item) => item.sinkId === picked.sinkId) ? prev : [...prev, picked],
      );
      setSelectedSinkId(picked.sinkId);
    } catch (cause) {
      setError(
        cause instanceof Error && cause.message
          ? cause.message
          : "Audio output selection was cancelled.",
      );
    }
  };

  const toggleScreenItem = (key: keyof TactileScreenConfirmation, checked: boolean) => {
    const next: TactileScreenConfirmation = { ...screen, [key]: checked };
    setScreen(next);
    if (!checked) stopStem();
  };

  const changeSink = (sinkId: string) => {
    setSelectedSinkId(sinkId);
    stopStem();
  };

  const changeLevel = (nextPercent: number) => {
    const normalised = Math.min(1, Math.max(0.05, nextPercent / 100));
    setLevel(normalised);
    controllerRef.current?.setLevel(normalised);
  };

  const start = async () => {
    setError(null);
    setStarting(true);
    try {
      const controller = await startTactileStem({
        sinkId: selectedSinkId,
        screen,
        rhythm,
        level,
        onStatus: setStatus,
        env: environment,
      });
      controllerRef.current = controller;
      setStatus(controller.status());
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setStarting(false);
    }
  };

  const screenReady = isTactileScreenComplete(screen);
  const running = Boolean(status?.active);
  const previewSpec = deriveTactileStemSpec(rhythm);
  const muteMessage = status ? describeMuteReason(status.muteReason) : null;
  const canStart =
    sessionPlaying && screenReady && selectedSinkId !== "" && !starting && !running;

  return (
    <section
      aria-labelledby="tactile-stem-heading"
      className="mt-6 rounded-xl border border-border bg-surface p-5 text-sm"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="tactile-stem-heading" className="font-semibold">
          Body-worn tactile stem (25–80 Hz)
        </h3>
        <span className="font-mono text-xs text-muted">
          Separate AudioContext · LR4 80 Hz · ≤ −12 dBFS · 12 ms ramps
        </span>
      </div>
      <p className="mt-1 text-xs text-muted">
        Routes a 25–80 Hz sub-bass stem derived from the active session rhythm to a dedicated
        transducer output device via <code>setSinkId</code>, leaving your primary headphone stream
        untouched. Stop immediately if the vibration feels uncomfortable.
      </p>

      {error && (
        <p
          role="alert"
          className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400"
        >
          {error}
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-end gap-3">
        <label className="min-w-56 flex-1">
          <span className="mb-1 block text-xs text-muted">Tactile output device</span>
          <select
            aria-label="Tactile output device"
            value={selectedSinkId}
            onChange={(event) => changeSink(event.target.value)}
            disabled={sinks.length === 0}
            className="min-h-11 w-full rounded-lg border border-border bg-surface-2 px-3 py-2 text-foreground disabled:opacity-50"
          >
            {sinks.length === 0 ? (
              <option value="">No secondary audio output detected</option>
            ) : (
              sinks.map((sink) => (
                <option key={sink.sinkId} value={sink.sinkId}>
                  {sink.label}
                </option>
              ))
            )}
          </select>
        </label>
        <button
          type="button"
          onClick={() => void refreshSinks()}
          className="min-h-11 rounded-lg border border-border px-3 py-2 text-xs text-muted hover:text-foreground"
        >
          Refresh devices
        </button>
        {canPromptDevice && (
          <button
            type="button"
            onClick={() => void chooseDevicePrompt()}
            className="min-h-11 rounded-lg border border-border px-3 py-2 text-xs text-muted hover:text-foreground"
          >
            Choose output device…
          </button>
        )}
      </div>

      <label className="mt-4 block">
        <span className="text-xs text-muted">
          Tactile level {Math.round(level * 100)} % (capped at −12 dBFS)
        </span>
        <input
          type="range"
          min={5}
          max={100}
          step={5}
          value={Math.round(level * 100)}
          onChange={(event) => changeLevel(Number(event.target.value))}
          aria-label="Tactile level"
          className="mt-1 block w-full accent-accent"
        />
      </label>

      <fieldset className="mt-4 space-y-2 rounded-lg border border-border bg-surface-2 p-3">
        <legend className="px-1 text-xs font-medium text-muted">
          Per-session somatic screening (required before each session)
        </legend>
        {SCREEN_ITEMS.map((item) => (
          <label key={item.key} className="flex items-start gap-3 text-xs">
            <input
              type="checkbox"
              checked={screen[item.key]}
              onChange={(event) => toggleScreenItem(item.key, event.target.checked)}
              className="h-11 w-11 shrink-0 accent-accent"
            />
            <span className="min-w-0 break-words pt-1">{item.label}</span>
          </label>
        ))}
      </fieldset>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {running ? (
          <button
            type="button"
            onClick={stopStem}
            className="min-h-11 rounded-full border border-border px-5 text-sm font-medium text-foreground hover:bg-surface-2"
          >
            Stop tactile stem
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void start()}
            disabled={!canStart}
            className="min-h-11 rounded-full bg-accent px-5 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            {starting ? "Routing tactile stem…" : "Start tactile stem"}
          </button>
        )}
        <p role="status" aria-live="polite" className="text-xs text-muted">
          {running
            ? (muteMessage ?? `Active: ${status!.summary}`)
            : !sessionPlaying
              ? "Start the listening session first to enable tactile output."
              : previewSpec
                ? `Ready (${previewSpec.summary})`
                : "Current scene has no sub-80 Hz rhythm."}
        </p>
      </div>
    </section>
  );
}
