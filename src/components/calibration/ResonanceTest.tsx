// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Guided resonance breathing test fed by a Bluetooth heart-rate strap
"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { CalibrationMessages } from "@/lib/calibration-messages";
import type { calibrationPassportApi } from "@/lib/calibration-passport-api";
import type { CalibrationPassport } from "@/lib/calibration-passport-contracts";
import { RrBatch, resonanceTestApi, type ResonanceStart, type ResonanceState } from "@/lib/calibration-resonance";
import { failureText, UNEXPLAINED_REFUSAL } from "@/lib/failure-text";
import { BiometricChoiceRequired } from "@/lib/privacy-choice";
import { connectBleHeartRateSensor, detectBrowserSensorSupport, type NavigatorBluetoothLike } from "@/lib/sensor-bus";

/** A connected heart-rate sensor. */
export interface SensorLink {
  /** Name shown to the user. */ label: string;
  /** Ends the connection. */ disconnect: () => Promise<void>;
}

/** Connects a sensor that reports beat-to-beat intervals in milliseconds. */
export type SensorConnect = (onIntervals: (intervalsMs: number[]) => void) => Promise<SensorLink>;

/** Server, sensor and timing dependencies, replaceable in tests. */
export interface ResonanceDependencies {
  /** Test endpoints. */ api: typeof resonanceTestApi;
  /** Reads the passport after the test. */ passports: Pick<typeof calibrationPassportApi, "read">;
  /** Returns the sensor connection, or ``null`` without Web Bluetooth (asked once per mount). */
  connector: () => SensorConnect | null;
  /** Milliseconds between batches sent to the server. */ batchMs: number;
}

/** The browser's Web Bluetooth heart-rate connection, when the browser has one. */
export function browserConnect(): SensorConnect | null {
  if (!detectBrowserSensorSupport().webBluetooth) return null;
  const bluetooth = (navigator as unknown as { bluetooth: NavigatorBluetoothLike }).bluetooth;
  return (onIntervals) => connectBleHeartRateSensor({ bluetooth, onFrame: (_frame, parsed) => onIntervals(parsed.rrIntervalsMs) });
}

type Stage =
  | { kind: "idle" }
  | { kind: "connected" }
  | { kind: "running"; plan: ResonanceStart; state: ResonanceState; coherence: number; since: number }
  | { kind: "complete"; optimumHz: number | null; recorded: boolean };

/** What to do now in a paced breath. */
export interface BreathingCue {
  /** Whether this is the inhale half. */ inhale: boolean;
  /** Whole seconds left in this half, rounded up. */ secondsLeft: number;
}

/** Paced breathing cue for ``elapsedMs`` into a pattern, or ``null`` when no pacing applies. */
export function breathingCue(state: ResonanceState, elapsedMs: number): BreathingCue | null {
  if (state.inhaleS === null || state.exhaleS === null) return null;
  const cycle = (state.inhaleS + state.exhaleS) * 1000;
  const into = ((elapsedMs % cycle) + cycle) % cycle;
  const inhaleMs = state.inhaleS * 1000;
  return into < inhaleMs
    ? { inhale: true, secondsLeft: Math.ceil((inhaleMs - into) / 1000) }
    : { inhale: false, secondsLeft: Math.ceil((cycle - into) / 1000) };
}

/** Wait ``ms``, or reject as soon as ``signal`` aborts. */
export function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

/** Resolve with ``pending``'s value unless ``signal`` aborted meanwhile. */
export async function unlessAborted<T>(pending: Promise<T>, signal: AbortSignal): Promise<T> {
  const value = await pending;
  if (signal.aborted) throw new DOMException("Aborted", "AbortError");
  return value;
}

/** Runs the server's resonance sweep while a strap streams heart-beat intervals. */
export function ResonanceTest({ messages, dependencies, onFinished }: {
  /** Interface messages. */ messages: CalibrationMessages;
  /** Server, sensor and timing dependencies. */ dependencies: ResonanceDependencies;
  /** Receives the passport read after a completed test (``null`` when it could not be read). */ onFinished: (passport: CalibrationPassport | null) => void;
}) {
  const { api, passports, batchMs } = dependencies;
  const [connect] = useState(() => dependencies.connector());
  const [stage, setStage] = useState<Stage>({ kind: "idle" });
  const [label, setLabel] = useState("");
  const [beats, setBeats] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [choiceNeeded, setChoiceNeeded] = useState(false);
  const [busy, setBusy] = useState(false);
  const sensor = useRef<SensorLink | null>(null);
  const batch = useRef(new RrBatch());
  const run = useRef<AbortController | null>(null);

  useEffect(() => () => {
    run.current?.abort();
    void sensor.current?.disconnect();
  }, []);

  useEffect(() => {
    if (stage.kind !== "running") return;
    const since = stage.since;
    const ticker = setInterval(() => setElapsedMs(Date.now() - since), 250);
    return () => clearInterval(ticker);
  }, [stage]);

  /** Send batches until the server completes the sweep; every await stops at an abort. */
  async function sweep(control: AbortController, plan: ResonanceStart, first: ResonanceState) {
    const settled = <T,>(pending: Promise<T>) => unlessAborted(pending, control.signal);
    let state = first;
    let since = Date.now();
    setStage({ kind: "running", plan, state, coherence: 0, since });
    for (;;) {
      await pause(batchMs, control.signal);
      const intervals = batch.current.take();
      if (intervals === null) continue;
      const progress = await settled(api.send(plan.testId, intervals, control.signal));
      if (progress.phase === "complete") {
        const passport = await settled(passports.read(control.signal).catch(() => null));
        const recorded = passport?.components.breath_resonance?.source_record_id === `breath.resonance-test:${plan.testId}`;
        setStage({ kind: "complete", optimumHz: progress.optimumHz, recorded });
        onFinished(passport);
        return;
      }
      if (progress.phase !== state.phase || progress.frequencyIdx !== state.frequencyIdx) {
        state = await settled(api.state(plan.testId, control.signal));
        since = Date.now();
      }
      setStage({ kind: "running", plan, state, coherence: progress.coherence, since });
    }
  }

  async function connectSensor(link: SensorConnect) {
    setBusy(true);
    setError(null);
    setChoiceNeeded(false);
    try {
      const connected = await link((intervals) => {
        batch.current.add(intervals);
        setBeats((count) => count + intervals.length);
      });
      sensor.current = connected;
      setLabel(connected.label);
      setStage({ kind: "connected" });
    } catch (failure) {
      setError(`${messages.resonanceFailed} ${failureText(failure, "Check the sensor and try again.")}`);
    } finally {
      setBusy(false);
    }
  }

  async function start() {
    const control = new AbortController();
    run.current = control;
    setBusy(true);
    setError(null);
    setChoiceNeeded(false);
    try {
      const plan = await unlessAborted(api.start(control.signal), control.signal);
      const state = await unlessAborted(api.state(plan.testId, control.signal), control.signal);
      batch.current.take();
      setBusy(false);
      await sweep(control, plan, state);
    } catch (failure) {
      if (control.signal.aborted) return;
      setBusy(false);
      if (failure instanceof BiometricChoiceRequired) setChoiceNeeded(true);
      else setError(`${messages.resonanceFailed} ${failureText(failure, UNEXPLAINED_REFUSAL)}`);
      setStage({ kind: "connected" });
    }
  }

  async function stop() {
    run.current?.abort();
    run.current = null;
    setBusy(false);
    setStage({ kind: "idle" });
    const link = sensor.current;
    sensor.current = null;
    await link?.disconnect();
  }

  const cue = stage.kind === "running" ? breathingCue(stage.state, elapsedMs) : null;
  return (
    <section aria-labelledby="resonance-test" className="rounded-xl border border-border bg-surface p-5">
      <h2 id="resonance-test" className="text-lg font-semibold">{messages.resonanceTitle}</h2>
      <p className="mt-2 text-sm text-muted"><span lang="en" translate="no">{messages.resonanceHint}</span></p>
      {error ? <p role="alert" className="mt-3 text-sm">{error}</p> : null}
      {choiceNeeded ? (
        <p role="alert" className="mt-3 text-sm">
          <span lang="en" translate="no">{messages.resonanceNeedsChoice}</span> <Link href="/privacy" className="text-accent underline">{messages.privacyLink}</Link>
        </p>
      ) : null}
      {connect === null ? <p className="mt-3 text-sm text-muted">{messages.resonanceNoBluetooth}</p> : stage.kind === "idle" ? (
        <button type="button" disabled={busy} className="mt-4 min-h-11 rounded-lg bg-accent px-4 font-medium text-background disabled:opacity-50" onClick={() => void connectSensor(connect)}>{messages.resonanceConnect}</button>
      ) : (
        <div className="mt-4 space-y-3 text-sm">
          <p>{messages.resonanceConnected(label, beats)}</p>
          {stage.kind === "connected" ? (
            <button type="button" disabled={busy} className="min-h-11 rounded-lg bg-accent px-4 font-medium text-background disabled:opacity-50" onClick={() => void start()}>{messages.resonanceStart}</button>
          ) : null}
          {stage.kind === "running" ? (
            <>
              <p role="status">
                {stage.state.phase === "baseline" && stage.state.breathsPerMin !== null ? messages.resonanceBaseline(stage.state.breathsPerMin)
                  : stage.state.breathsPerMin !== null ? messages.resonanceTesting(stage.state.breathsPerMin, stage.state.frequencyIdx + 1, stage.plan.frequenciesHz.length)
                  : messages.resonanceAnalysing}
              </p>
              {cue ? <p className="text-2xl font-semibold">{cue.inhale ? messages.resonanceIn(cue.secondsLeft) : messages.resonanceOut(cue.secondsLeft)}</p> : null}
              <p className="text-muted">{messages.resonanceCoherence(stage.coherence)}</p>
            </>
          ) : null}
          {stage.kind === "complete" ? (
            <>
              <p role="status">{stage.optimumHz === null ? messages.resonanceNone : messages.resonanceDone(stage.optimumHz * 60)}</p>
              <p>{stage.recorded ? messages.resonanceSaved : <span lang="en" translate="no">{messages.resonanceNotSaved}</span>}</p>
            </>
          ) : null}
          <button type="button" className="min-h-11 rounded-lg border border-border px-4" onClick={() => void stop()}>{messages.resonanceStop}</button>
        </div>
      )}
    </section>
  );
}
