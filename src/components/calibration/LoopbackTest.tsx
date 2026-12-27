// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Guided Golay/MLS acoustic round-trip loopback calibration card
"use client";

import { useEffect, useRef, useState } from "react";
import type { CalibrationMessages } from "@/lib/calibration-messages";
import { failureText } from "@/lib/failure-text";
import type {
  AudioLoopbackComponent,
  AudioLoopbackProbeKind,
} from "@/lib/calibration-passport-contracts";
import {
  buildLoopbackProbeStimulus,
  isConcreteAudioSinkId,
  listAudioOutputSinks,
  runGuidedAcousticLoopback,
  supportsBrowserLoopbackCapture,
  supportsExplicitAudioSinkBinding,
  type AudioOutputSinkInfo,
  type GuidedLoopbackOptions,
} from "@/lib/loopback-calibration";

/** Runner signature injected in tests or backed by {@link runGuidedAcousticLoopback}. */
export type LoopbackRunner = (options: GuidedLoopbackOptions) => Promise<AudioLoopbackComponent>;

/** Props for the guided acoustic round-trip loopback qualification card. */
export interface LoopbackTestProps {
  /** Interface messages in the active UI language. */
  messages: CalibrationMessages;
  /** Latest saved loopback component from the passport, if any. */
  current: AudioLoopbackComponent | null;
  /** Whether a passport save is currently in flight. */
  busy: boolean;
  /** Receives the completed user-attested loopback component to save into the passport. */
  onDone: (component: AudioLoopbackComponent) => void;
  /** Whether browser Web Audio + microphone capture is available (replaceable in tests). */
  supported?: boolean;
  /** Guided capture runner (defaults to {@link runGuidedAcousticLoopback}). */
  runLoopback?: LoopbackRunner;
  /** Optional injectable output sink enumerator (defaults to {@link listAudioOutputSinks}). */
  enumerateSinks?: () => Promise<AudioOutputSinkInfo[]>;
  /** Optional override for whether the browser supports explicit `setSinkId` binding. */
  sinkBindingSupported?: boolean;
  /** Optional injectable plan-duration resolver (defaults to querying the Rust WASM plan). */
  resolvePlanDurationS?: (probeKind: AudioLoopbackProbeKind) => Promise<number>;
}

async function defaultResolvePlanDurationS(probeKind: AudioLoopbackProbeKind): Promise<number> {
  try {
    const stim = await buildLoopbackProbeStimulus({ sampleRateHz: 48_000, probeKind });
    return stim.durationS;
  } catch {
    return 3.0;
  }
}

/**
 * Guided complementary Golay / MLS acoustic loopback check.
 *
 * Binds playback to a concrete browser `audiooutput` sink via `setSinkId` when supported,
 * derives the displayed test duration directly from the Rust/WASM probe plan, supports
 * cancellation and unmount teardown, and records the user-attested upper-bound receipt.
 */
export function LoopbackTest({
  messages,
  current,
  busy,
  onDone,
  supported,
  runLoopback = runGuidedAcousticLoopback,
  enumerateSinks = listAudioOutputSinks,
  sinkBindingSupported,
  resolvePlanDurationS = defaultResolvePlanDurationS,
}: LoopbackTestProps) {
  const [browserSupported] = useState<boolean>(
    () => supported ?? supportsBrowserLoopbackCapture(),
  );
  const [canBindSink] = useState<boolean>(
    () => sinkBindingSupported ?? supportsExplicitAudioSinkBinding(),
  );
  const [sinks, setSinks] = useState<AudioOutputSinkInfo[]>([]);
  const [selectedSinkId, setSelectedSinkId] = useState<string>(
    isConcreteAudioSinkId(current?.output_sink_id) ? current.output_sink_id : "",
  );
  const [deviceLabel, setDeviceLabel] = useState(current?.output_device_label ?? "");
  const [probeKind, setProbeKind] = useState<AudioLoopbackProbeKind>(
    current?.probe_kind ?? "golay_pair_2048",
  );
  const [planDurationS, setPlanDurationS] = useState<number>(3.0);
  const [running, setRunning] = useState(false);
  const [latest, setLatest] = useState<AudioLoopbackComponent | null>(current);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const concreteSinks = sinks.filter((s) => s.concrete);
  const selectedSink = concreteSinks.find((s) => s.deviceId === selectedSinkId) ?? null;
  const effectiveLabel = selectedSink ? selectedSink.label : deviceLabel.trim();
  const displayResult = latest ?? current;

  useEffect(() => {
    if (!browserSupported) return;
    let active = true;
    const refresh = () => {
      void enumerateSinks()
        .then((list) => {
          if (!active) return;
          setSinks(list);
          const concrete = list.filter((s) => s.concrete);
          if (concrete.length > 0) {
            setSelectedSinkId((prev) => {
              if (prev && concrete.some((s) => s.deviceId === prev)) return prev;
              if (
                isConcreteAudioSinkId(current?.output_sink_id) &&
                concrete.some((s) => s.deviceId === current.output_sink_id)
              ) {
                return current.output_sink_id;
              }
              return concrete[0].deviceId;
            });
          } else {
            setSelectedSinkId("");
          }
        })
        .catch(() => {
          if (active) setSinks([]);
        });
    };
    refresh();
    const md = navigator.mediaDevices;
    md?.addEventListener?.("devicechange", refresh);
    return () => {
      active = false;
      md?.removeEventListener?.("devicechange", refresh);
    };
  }, [browserSupported, current?.output_sink_id, enumerateSinks]);

  useEffect(() => {
    let active = true;
    void resolvePlanDurationS(probeKind).then((dur) => {
      if (active && Number.isFinite(dur) && dur > 0) {
        setPlanDurationS(dur);
      }
    });
    return () => {
      active = false;
    };
  }, [probeKind, resolvePlanDurationS]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, []);

  async function start() {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setError(null);
    try {
      const measured = await runLoopback({
        outputDeviceLabel: effectiveLabel,
        outputSinkId: canBindSink && selectedSink ? selectedSink.deviceId : null,
        probeKind,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setLatest(measured);
      onDone(measured);
    } catch (err) {
      if (controller.signal.aborted) return;
      const detail = failureText(err, "Reload the page and try again.");
      setError(`${messages.loopbackFailed} ${detail}`);
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setRunning(false);
      }
    }
  }

  function cancel() {
    abortRef.current?.abort();
    abortRef.current = null;
    setRunning(false);
  }

  function statusSummary(result: AudioLoopbackComponent): string {
    if (result.upper_bound_admitted) {
      return messages.loopbackAdmitted(
        result.round_trip_latency_ms,
        result.jitter_ms,
        result.peak_to_sidelobe_db,
      );
    }
    if (result.refusal_reason === "insufficient_snr") {
      return messages.loopbackRefusedSnr(result.peak_to_sidelobe_db);
    }
    if (result.refusal_reason === "excessive_jitter") {
      return messages.loopbackRefusedJitter(result.jitter_ms);
    }
    return messages.loopbackRefusedLatency(result.round_trip_latency_ms);
  }

  return (
    <section aria-labelledby="loopback-check" className="rounded-xl border border-border bg-surface p-5">
      <h2 id="loopback-check" className="text-lg font-semibold">{messages.loopbackTitle}</h2>
      <p className="mt-2 text-sm text-muted">{messages.loopbackHint}</p>
      <p className="mt-2 rounded-lg border border-border/70 bg-background/40 p-3 text-xs leading-5 text-muted">
        <span lang="en" translate="no">{messages.loopbackGuidance}</span>
      </p>
      {!browserSupported ? (
        <p className="mt-3 text-sm text-muted">{messages.loopbackNoMic}</p>
      ) : (
        <div className="mt-4 space-y-3">
          {canBindSink && concreteSinks.length > 0 ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm">
                <span>{messages.loopbackSinkSelectLabel}</span>
                <select
                  value={selectedSinkId}
                  disabled={running || busy}
                  onChange={(event) => setSelectedSinkId(event.target.value)}
                  className="mt-1 min-h-11 w-full rounded-lg border border-border bg-background px-3 text-sm"
                >
                  {concreteSinks.map((sink) => (
                    <option key={sink.deviceId} value={sink.deviceId}>
                      {sink.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-sm">
                <span>{messages.loopbackProbeLabel}</span>
                <select
                  value={probeKind}
                  disabled={running || busy}
                  onChange={(event) => setProbeKind(event.target.value as AudioLoopbackProbeKind)}
                  className="mt-1 min-h-11 w-full rounded-lg border border-border bg-background px-3 text-sm"
                >
                  <option value="golay_pair_2048">{messages.loopbackProbeGolay}</option>
                  <option value="mls_2047">{messages.loopbackProbeMls}</option>
                </select>
              </label>
            </div>
          ) : (
            <>
              <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs leading-5 text-amber-200">
                <span lang="en" translate="no">{messages.loopbackUnpinnedSinkWarning}</span>
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm">
                  <span>{messages.loopbackDeviceLabel}</span>
                  <input
                    type="text"
                    value={deviceLabel}
                    maxLength={64}
                    disabled={running || busy}
                    placeholder="Wired Studio Headphones"
                    onChange={(event) => setDeviceLabel(event.target.value)}
                    className="mt-1 min-h-11 w-full rounded-lg border border-border bg-background px-3 text-sm"
                  />
                </label>
                <label className="block text-sm">
                  <span>{messages.loopbackProbeLabel}</span>
                  <select
                    value={probeKind}
                    disabled={running || busy}
                    onChange={(event) => setProbeKind(event.target.value as AudioLoopbackProbeKind)}
                    className="mt-1 min-h-11 w-full rounded-lg border border-border bg-background px-3 text-sm"
                  >
                    <option value="golay_pair_2048">{messages.loopbackProbeGolay}</option>
                    <option value="mls_2047">{messages.loopbackProbeMls}</option>
                  </select>
                </label>
              </div>
            </>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={running || busy || effectiveLabel.length === 0}
              className="min-h-11 rounded-lg bg-accent px-4 font-medium text-background disabled:opacity-50"
              onClick={() => void start()}
            >
              {running
                ? messages.loopbackMeasuring
                : messages.loopbackStartForDuration(planDurationS)}
            </button>
            {running ? (
              <button
                type="button"
                onClick={cancel}
                className="min-h-11 rounded-lg border border-border px-4 text-sm font-medium text-foreground"
              >
                {messages.loopbackCancel}
              </button>
            ) : null}
          </div>

          {running ? (
            <p role="status" className="text-sm text-muted">{messages.loopbackMeasuring}</p>
          ) : null}

          {error ? (
            <p role="alert" className="text-sm text-red-400">{error}</p>
          ) : null}

          {displayResult ? (
            <div className="rounded-lg border border-border p-3 text-sm">
              <p className="font-medium">
                {displayResult.output_device_label} · {displayResult.sample_rate_hz} Hz
                {isConcreteAudioSinkId(displayResult.output_sink_id) ? " · pinned sink" : " · unpinned"}
              </p>
              <p
                role="status"
                className={displayResult.upper_bound_admitted ? "mt-1 text-emerald-400" : "mt-1 text-amber-400"}
              >
                {statusSummary(displayResult)}
              </p>
              <p className="mt-1 text-xs text-muted">{messages.loopbackTrustNote}</p>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}
