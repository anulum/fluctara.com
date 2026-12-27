// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Somatic 25–80 Hz tactile transducer controls (discrete multichannel or secondary sink)
"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { DiscreteMultichannelHost } from "@/lib/audio-graph";
import { failureText } from "@/lib/failure-text";
import {
  availableStereoChannelPairs,
  MULTICHANNEL_ROUTE_VERSION,
  type StereoChannelPair,
} from "@/lib/channel-route";
import {
  attachDiscreteMultichannelTactileStem,
  createTactileDoseLimiter,
  canRouteTactileStem,
  canSelectAudioOutput,
  deriveTactileStemSpec,
  getTactileTransducerProfile,
  EMPTY_TACTILE_SCREEN,
  isTactileScreenComplete,
  listTactileOutputSinks,
  probeHardwareMaxChannelCount,
  promptTactileOutputSink,
  startTactileStem,
  type TactileMuteReason,
  type TactileOutputSink,
  type TactileRhythmInput,
  type TactileRoutingMode,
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

function pairKey(pair: StereoChannelPair): string {
  return `${pair[0]}:${pair[1]}`;
}

function pairLabel(pair: StereoChannelPair): string {
  return `Channels ${pair[0] + 1}–${pair[1] + 1}`;
}

/** Properties of {@link TactileStemPanel}. */
export interface TactileStemPanelProps {
  /** True while the parent listening session is actively playing (not stopped or paused). */
  readonly sessionPlaying: boolean;
  /** Current session rhythm from which the 25–80 Hz tactile stem is derived. */
  readonly rhythm: TactileRhythmInput;
  /** Optional primary Web Audio host enabling sample-clock-locked discrete multichannel routing (`>= 4` ch). */
  readonly audioGraph?: DiscreteMultichannelHost | null;
  /** Optional injectable browser environment for deterministic tests. */
  readonly environment?: TactileStemEnvironment;
}

/**
 * Optional 25–80 Hz somatic tactile stem routed either onto disjoint discrete channels
 * (`Ch 3–4` etc.) of a 4–8 channel hardware audio interface sharing the primary sample clock,
 * or via a secondary `AudioContext` and `setSinkId` to a dedicated transducer output device.
 *
 * Never mixes tactile energy into the dichotic headphone pair, and enforces all four
 * per-session somatic contraindication checks alongside the independent `data-tactile-output` axis.
 */
export function TactileStemPanel({
  sessionPlaying,
  rhythm,
  audioGraph = null,
  environment,
}: TactileStemPanelProps) {
  const mediaDevices = environment?.mediaDevices;
  const secondarySupported = useSyncExternalStore(
    noSubscribe,
    () => canRouteTactileStem(environment),
    () => false,
  );
  const hardwareMaxChannels = useSyncExternalStore(
    noSubscribe,
    () =>
      audioGraph
        ? audioGraph.maxChannelCount
        : environment?.maxChannelCount !== undefined
          ? probeHardwareMaxChannelCount(environment)
          : 2,
    () => 2,
  );
  const canPromptDevice = useSyncExternalStore(
    noSubscribe,
    () => canSelectAudioOutput(mediaDevices),
    () => false,
  );

  const effectiveMaxChannels = audioGraph ? audioGraph.maxChannelCount : hardwareMaxChannels;
  const discreteSupported = effectiveMaxChannels >= 4;
  const supported = secondarySupported || discreteSupported;

  const stereoPairs = useMemo(
    () => availableStereoChannelPairs(Math.min(8, effectiveMaxChannels)),
    [effectiveMaxChannels],
  );

  const [routingMode, setRoutingMode] = useState<TactileRoutingMode>(() =>
    discreteSupported && !secondarySupported ? "discrete-multichannel" : "secondary-sink",
  );
  const [headphonePairKey, setHeadphonePairKey] = useState<string>("0:1");
  const [tactilePairKey, setTactilePairKey] = useState<string>("2:3");
  const [sinks, setSinks] = useState<TactileOutputSink[]>([]);
  const [selectedSinkId, setSelectedSinkId] = useState<string>("");
  const [screen, setScreen] = useState<TactileScreenConfirmation>(EMPTY_TACTILE_SCREEN);
  const [level, setLevel] = useState(0.7);
  const [starting, setStarting] = useState(false);
  const [status, setStatus] = useState<TactileStemStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [prevSessionPlaying, setPrevSessionPlaying] = useState(sessionPlaying);

  interface ActiveTactileRun {
    readonly controller: TactileStemController;
    readonly host: DiscreteMultichannelHost | null;
    readonly ownerToken: symbol | null;
  }

  const activeRunRef = useRef<ActiveTactileRun | null>(null);
  const startAbortRef = useRef<AbortController | null>(null);
  const startEpochRef = useRef(0);
  const mountedRef = useRef(true);
  const sessionPlayingRef = useRef(sessionPlaying);
  const screenReadyRef = useRef(false);
  const selectedSinkIdRef = useRef(selectedSinkId);

  const activeMode: TactileRoutingMode =
    discreteSupported && (!secondarySupported || routingMode === "discrete-multichannel")
      ? "discrete-multichannel"
      : secondarySupported
        ? "secondary-sink"
        : "discrete-multichannel";

  const selectedHeadphonePair: StereoChannelPair =
    stereoPairs.find((p) => pairKey(p) === headphonePairKey) ?? stereoPairs[0] ?? [0, 1];
  const tactileCandidates = stereoPairs.filter(
    (p) => p[0] !== selectedHeadphonePair[0] && p[1] !== selectedHeadphonePair[1],
  );
  const selectedTactilePair: StereoChannelPair =
    tactileCandidates.find((p) => pairKey(p) === tactilePairKey) ??
    tactileCandidates[0] ??
    [2, 3];

  const screenReady = isTactileScreenComplete(screen);

  useEffect(() => {
    sessionPlayingRef.current = sessionPlaying;
    screenReadyRef.current = screenReady;
    selectedSinkIdRef.current = selectedSinkId;
  }, [sessionPlaying, screenReady, selectedSinkId]);

  if (prevSessionPlaying !== sessionPlaying) {
    setPrevSessionPlaying(sessionPlaying);
    if (prevSessionPlaying && !sessionPlaying) {
      setStatus(null);
      setStarting(false);
      setScreen(EMPTY_TACTILE_SCREEN);
    }
  }

  const releaseOwnedRun = useCallback((run: ActiveTactileRun | null) => {
    if (!run) return;
    const { controller, host, ownerToken } = run;
    void controller.stop().finally(() => {
      if (host && ownerToken) {
        host.setDiscreteMultichannelRoute(null, ownerToken);
      }
    });
  }, []);

  const stopStem = useCallback(() => {
    startEpochRef.current += 1;
    const pendingAbort = startAbortRef.current;
    startAbortRef.current = null;
    pendingAbort?.abort();
    const active = activeRunRef.current;
    activeRunRef.current = null;
    releaseOwnedRun(active);
    setStarting(false);
    setStatus(null);
  }, [releaseOwnedRun]);

  const selectSink = useCallback(
    (nextSinkId: string, forceStop = false) => {
      const changed = nextSinkId !== selectedSinkIdRef.current;
      selectedSinkIdRef.current = nextSinkId;
      setSelectedSinkId(nextSinkId);
      // A discrete multichannel run never uses the secondary sink, so a late device-list
      // refresh must not stop it; only an explicit user sink change does.
      const discreteRunActive = activeRunRef.current?.host != null;
      if (forceStop || (changed && !discreteRunActive)) {
        stopStem();
      }
    },
    [stopStem],
  );

  const applyDiscoveredSinks = useCallback(
    (discovered: TactileOutputSink[]) => {
      setSinks(discovered);
      const current = selectedSinkIdRef.current;
      const next = discovered.some((item) => item.sinkId === current)
        ? current
        : (discovered[0]?.sinkId ?? "");
      if (next !== current) {
        selectSink(next);
      }
    },
    [selectSink],
  );

  const refreshSinks = async () => {
    try {
      applyDiscoveredSinks(await listTactileOutputSinks(mediaDevices));
    } catch {
      setError("Could not read secondary audio output devices.");
    }
  };

  useEffect(() => {
    if (!secondarySupported) return;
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
  }, [secondarySupported, mediaDevices, applyDiscoveredSinks]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      startEpochRef.current += 1;
      const pendingAbort = startAbortRef.current;
      startAbortRef.current = null;
      pendingAbort?.abort();
      const active = activeRunRef.current;
      activeRunRef.current = null;
      if (active) {
        const { controller, host, ownerToken } = active;
        void controller.stop().finally(() => {
          if (host && ownerToken) {
            host.setDiscreteMultichannelRoute(null, ownerToken);
          }
        });
      }
    };
  }, []);

  useEffect(() => {
    activeRunRef.current?.controller.setRhythm(rhythm);
  }, [rhythm]);

  useEffect(() => {
    if (sessionPlaying) return;
    startEpochRef.current += 1;
    const pendingAbort = startAbortRef.current;
    startAbortRef.current = null;
    pendingAbort?.abort();
    const active = activeRunRef.current;
    activeRunRef.current = null;
    if (active) {
      const { controller, host, ownerToken } = active;
      void controller.stop().finally(() => {
        if (host && ownerToken) {
          host.setDiscreteMultichannelRoute(null, ownerToken);
        }
      });
    }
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
      selectSink(picked.sinkId);
    } catch (cause) {
      setError(failureText(cause, "Audio output selection was cancelled."));
    }
  };

  const toggleScreenItem = (key: keyof TactileScreenConfirmation, checked: boolean) => {
    const next: TactileScreenConfirmation = { ...screen, [key]: checked };
    setScreen(next);
    if (!checked) stopStem();
  };

  const changeMode = (nextMode: TactileRoutingMode) => {
    setRoutingMode(nextMode);
    setError(null);
    stopStem();
  };

  const changeSink = (sinkId: string) => {
    selectSink(sinkId, true);
  };

  const changeHeadphonePair = (nextKey: string) => {
    setHeadphonePairKey(nextKey);
    stopStem();
  };

  const changeTactilePair = (nextKey: string) => {
    setTactilePairKey(nextKey);
    stopStem();
  };

  const changeLevel = (nextPercent: number) => {
    const normalised = Math.min(1, Math.max(0.05, nextPercent / 100));
    setLevel(normalised);
    activeRunRef.current?.controller.setLevel(normalised);
  };

  const start = async () => {
    const epoch = ++startEpochRef.current;
    startAbortRef.current?.abort();
    const abortController = new AbortController();
    startAbortRef.current = abortController;
    setError(null);
    setStarting(true);
    let installedHost: DiscreteMultichannelHost | null = null;
    let installedOwnerToken: symbol | null = null;
    try {
      if (activeMode === "discrete-multichannel") {
        if (!audioGraph) {
          throw new Error(
            "Start audio playback on the primary multichannel interface before enabling discrete channel routing.",
          );
        }
        const totalChannels = Math.min(8, audioGraph.maxChannelCount);
        const route = {
          version: MULTICHANNEL_ROUTE_VERSION,
          totalChannels,
          headphoneChannels: selectedHeadphonePair,
          tactileChannels: selectedTactilePair,
          pan: 0,
        };
        const ownerToken = Symbol("tactile-discrete-run");
        audioGraph.setDiscreteMultichannelRoute(route, ownerToken);
        const discreteOut = audioGraph.getDiscreteMultichannelOutput();
        if (!discreteOut) {
          throw new Error("Discrete multichannel output graph could not be initialised.");
        }
        installedHost = audioGraph;
        installedOwnerToken = ownerToken;
        const profile = getTactileTransducerProfile("generic_bounded_25_80hz");
        const doseLimiter = await (environment?.createDoseLimiter
          ? environment.createDoseLimiter(discreteOut.context, profile)
          : createTactileDoseLimiter(discreteOut.context, profile, environment));
        if (abortController.signal.aborted || startEpochRef.current !== epoch || !mountedRef.current) {
          doseLimiter.stop();
          const cancelled = new Error("Tactile stem startup cancelled.");
          cancelled.name = "AbortError";
          throw cancelled;
        }
        let createdController: TactileStemController | null = null;
        const controller = attachDiscreteMultichannelTactileStem({
          context: discreteOut.context,
          merger: discreteOut.merger,
          route,
          doseLimiter,
          screen,
          rhythm,
          level,
          host: audioGraph,
          onStatus: (nextStatus) => {
            if (
              mountedRef.current &&
              createdController !== null &&
              activeRunRef.current?.controller === createdController
            ) {
              setStatus(nextStatus);
            }
          },
          env: environment,
        });
        createdController = controller;
        const run: ActiveTactileRun = {
          controller,
          host: installedHost,
          ownerToken: installedOwnerToken,
        };
        activeRunRef.current = run;
        installedHost = null;
        installedOwnerToken = null;
        setStatus(controller.status());
      } else {
        const requestedSinkId = selectedSinkIdRef.current;
        let createdController: TactileStemController | null = null;
        const controller = await startTactileStem({
          sinkId: requestedSinkId,
          screen,
          rhythm,
          level,
          signal: abortController.signal,
          onStatus: (nextStatus) => {
            if (
              mountedRef.current &&
              createdController !== null &&
              activeRunRef.current?.controller === createdController
            ) {
              setStatus(nextStatus);
            }
          },
          env: environment,
        });
        createdController = controller;
        if (
          !mountedRef.current ||
          startEpochRef.current !== epoch ||
          abortController.signal.aborted ||
          !sessionPlayingRef.current ||
          !screenReadyRef.current ||
          selectedSinkIdRef.current !== requestedSinkId
        ) {
          await controller.stop();
          return;
        }
        activeRunRef.current = {
          controller,
          host: null,
          ownerToken: null,
        };
        setStatus(controller.status());
      }
    } catch (cause) {
      if (installedHost && installedOwnerToken) {
        installedHost.setDiscreteMultichannelRoute(null, installedOwnerToken);
      }
      const isCancelled =
        abortController.signal.aborted ||
        startEpochRef.current !== epoch ||
        !mountedRef.current ||
        (cause instanceof Error && cause.name === "AbortError");
      if (!isCancelled) {
        setError(failureText(cause, "The tactile output could not be started. Reload the page and try again."));
      }
    } finally {
      if (startAbortRef.current === abortController) {
        startAbortRef.current = null;
      }
      if (mountedRef.current && startEpochRef.current === epoch) {
        setStarting(false);
      }
    }
  };
  const running = Boolean(status?.active);
  const previewSpec = deriveTactileStemSpec(rhythm);
  const muteMessage = status ? describeMuteReason(status.muteReason) : null;
  const routeReady =
    activeMode === "discrete-multichannel"
      ? Boolean(audioGraph && tactileCandidates.length > 0)
      : selectedSinkId !== "";
  const canStart = sessionPlaying && screenReady && routeReady && !starting && !running;

  return (
    <section
      aria-labelledby="tactile-stem-heading"
      className="mt-6 rounded-xl border border-border bg-surface p-5 text-sm"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="tactile-stem-heading" className="font-semibold">
          Body-worn tactile stem (25–80 Hz)
        </h3>
        <span className="min-w-0 max-w-full break-words font-mono text-xs text-muted">
          {activeMode === "discrete-multichannel"
            ? `Discrete ${Math.min(8, effectiveMaxChannels)} ch · clock-locked · LR4 80 Hz · ≤ −12 dBFS`
            : "Separate AudioContext · LR4 80 Hz · ≤ −12 dBFS · 12 ms ramps"}
        </span>
      </div>
      <p className="mt-1 text-xs text-muted">
        {activeMode === "discrete-multichannel"
          ? "Routes dichotic headphones and the 25–80 Hz tactile stem to disjoint discrete channels on the same multichannel hardware sample clock with zero cross-channel bleed."
          : "Routes a 25–80 Hz sub-bass stem derived from the active session rhythm to a dedicated transducer output device via setSinkId, leaving your primary headphone stream untouched."}{" "}
        Stop immediately if the vibration feels uncomfortable.
      </p>

      {error && (
        <p
          role="alert"
          className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400"
        >
          {error}
        </p>
      )}

      {discreteSupported && secondarySupported && (
        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Tactile routing mode">
          <button
            type="button"
            aria-pressed={activeMode === "discrete-multichannel"}
            onClick={() => changeMode("discrete-multichannel")}
            className={`min-h-11 rounded-lg border px-3 py-1.5 text-xs ${
              activeMode === "discrete-multichannel"
                ? "border-accent bg-surface-2 text-foreground"
                : "border-border text-muted hover:text-foreground"
            }`}
          >
            Discrete multichannel ({Math.min(8, effectiveMaxChannels)} ch)
          </button>
          <button
            type="button"
            aria-pressed={activeMode === "secondary-sink"}
            onClick={() => changeMode("secondary-sink")}
            className={`min-h-11 rounded-lg border px-3 py-1.5 text-xs ${
              activeMode === "secondary-sink"
                ? "border-accent bg-surface-2 text-foreground"
                : "border-border text-muted hover:text-foreground"
            }`}
          >
            Secondary audio device
          </button>
        </div>
      )}

      {activeMode === "discrete-multichannel" ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-xs text-muted">Headphone stereo pair</span>
            <select
              aria-label="Headphone stereo pair"
              value={pairKey(selectedHeadphonePair)}
              onChange={(event) => changeHeadphonePair(event.target.value)}
              className="min-h-11 w-full rounded-lg border border-border bg-surface-2 px-3 py-2 text-foreground"
            >
              {stereoPairs.map((pair) => (
                <option key={pairKey(pair)} value={pairKey(pair)}>
                  {pairLabel(pair)}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-muted">Tactile stereo pair (isolated)</span>
            <select
              aria-label="Tactile stereo pair"
              value={pairKey(selectedTactilePair)}
              onChange={(event) => changeTactilePair(event.target.value)}
              className="min-h-11 w-full rounded-lg border border-border bg-surface-2 px-3 py-2 text-foreground"
            >
              {tactileCandidates.map((pair) => (
                <option key={pairKey(pair)} value={pairKey(pair)}>
                  {pairLabel(pair)}
                </option>
              ))}
            </select>
          </label>
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="min-w-0 grow basis-56">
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
      )}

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

      <fieldset className="mt-4 min-w-0 space-y-2 rounded-lg border border-border bg-surface-2 p-3">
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
