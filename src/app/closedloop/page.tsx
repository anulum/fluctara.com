// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Closed-loop biofeedback: a simulated HRV source drives the
// server's adaptation rules, whose frequency_update retunes a live tone.
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { bandForBeat } from "@/lib/bands";
import { AppHeader } from "@/components/AppHeader";
import {
  closedLoopUrl,
  simulateEegFrame,
  simulateRrInterval,
  type ClosedLoopMessage,
} from "@/lib/closedloop";
import {
  createEntrainmentTone,
  type EntrainmentTone,
} from "@/lib/entrainment-tone";
import {
  connectBleHeartRateSensor,
  detectBrowserSensorSupport,
  type BrowserSensorSession,
  type NavigatorBluetoothLike,
  type ProjectedChannelSummary,
} from "@/lib/sensor-bus";

const CARRIER_HZ = 200;
const INITIAL_BEAT_HZ = 10;
const INGEST_INTERVAL_MS = 1000;
const RECONNECT_MS = 1000;
const MAX_LOG = 8;

interface Adaptation {
  targetHz: number;
  at: number;
}

export default function ClosedLoopPage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();
  const [running, setRunning] = useState(false);
  const [coherence, setCoherence] = useState(0.6);
  const [targetHz, setTargetHz] = useState(INITIAL_BEAT_HZ);
  const [lastRr, setLastRr] = useState<number | null>(null);
  const [log, setLog] = useState<Adaptation[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [bleSession, setBleSession] = useState<BrowserSensorSession | null>(null);
  const [liveProjection, setLiveProjection] = useState<ProjectedChannelSummary | null>(null);
  const [bleSupported] = useState(() => detectBrowserSensorSupport().webBluetooth);

  const wsRef = useRef<WebSocket | null>(null);
  const bleSessionRef = useRef<BrowserSensorSession | null>(null);
  const toneRef = useRef<EntrainmentTone | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const reconnectRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wantRunningRef = useRef(false);
  const connectRef = useRef<(() => void) | null>(null);
  const coherenceRef = useRef(coherence);
  const tickRef = useRef(0);

  useEffect(() => {
    coherenceRef.current = coherence;
  }, [coherence]);

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  const teardown = useCallback(() => {
    // Clearing the intent first means the socket's own close handler resets to
    // idle instead of scheduling a reconnect.
    wantRunningRef.current = false;
    if (reconnectRef.current) {
      clearTimeout(reconnectRef.current);
      reconnectRef.current = null;
    }
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.onmessage = null;
      try {
        wsRef.current.close();
      } catch {
        /* already closing */
      }
      wsRef.current = null;
    }
    toneRef.current?.dispose();
    toneRef.current = null;
    if (bleSessionRef.current) {
      void bleSessionRef.current.disconnect();
      bleSessionRef.current = null;
    }
  }, []);

  useEffect(() => () => teardown(), [teardown]);

  const handleMessage = useCallback((msg: ClosedLoopMessage) => {
    if (msg.type === "frequency_update") {
      const hz = (msg as { target_hz: number }).target_hz;
      toneRef.current?.setBeat(hz);
      setTargetHz(hz);
      tickRef.current += 1;
      setLog((entries) =>
        [{ targetHz: hz, at: tickRef.current }, ...entries].slice(0, MAX_LOG),
      );
    } else if (msg.type === "ingested" || msg.type === "adaptation") {
      const proj = (msg as { projection?: { channels?: ProjectedChannelSummary[] } | null })
        .projection;
      if (proj?.channels?.[0]) {
        setLiveProjection(proj.channels[0]);
      }
    } else if (msg.type === "error") {
      setError((msg as { msg: string }).msg);
    }
  }, []);

  const tick = useCallback(() => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN || bleSessionRef.current) return;
    tickRef.current += 1;
    const t = tickRef.current;
    const rr = simulateRrInterval(coherenceRef.current, t);
    setLastRr(rr);
    ws.send(
      JSON.stringify({
        action: "ingest",
        data: { hr_rr_ms: rr, eeg_channels: [simulateEegFrame(t)] },
      }),
    );
  }, []);

  const pairBleSensor = useCallback(async () => {
    setError(null);
    const nav = navigator as unknown as { bluetooth?: NavigatorBluetoothLike };
    if (!nav.bluetooth) {
      setError("Web Bluetooth is not available in this browser");
      return;
    }
    try {
      const session = await connectBleHeartRateSensor({
        bluetooth: nav.bluetooth,
        streamId: "ble.hr",
        onFrame: (frame, parsed) => {
          const latestRr = parsed.rrIntervalsMs.at(-1) ?? (parsed.heartRateBpm > 0 ? 60000 / parsed.heartRateBpm : null);
          if (latestRr !== null) setLastRr(latestRr);
          const ws = wsRef.current;
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ action: "ingest", frame }));
          }
        },
      });
      bleSessionRef.current = session;
      setBleSession(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not connect BLE sensor");
    }
  }, []);

  const unplugBleSensor = useCallback(async () => {
    const current = bleSessionRef.current;
    bleSessionRef.current = null;
    setBleSession(null);
    setLiveProjection(null);
    if (current) {
      await current.disconnect();
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ action: "unplug_sensor", stream_id: current.streamId }));
      }
    }
  }, []);

  // Open the socket and wire its handlers. A drop while the user still wants to
  // run (a flaky network, an idle timeout) reconnects transparently rather than
  // ending the session; an explicit stop clears the intent so it does not.
  const connect = useCallback(
    () => {
      const ws = new WebSocket(closedLoopUrl());
      wsRef.current = ws;
      ws.onopen = () => {
        ws.send(JSON.stringify({ action: "start" }));
        setRunning(true);
        if (!timerRef.current) {
          timerRef.current = setInterval(tick, INGEST_INTERVAL_MS);
        }
      };
      ws.onmessage = (e: MessageEvent) =>
        handleMessage(JSON.parse(e.data) as ClosedLoopMessage);
      ws.onerror = () => setError("Connection error");
      ws.onclose = () => {
        if (timerRef.current) {
          clearInterval(timerRef.current);
          timerRef.current = null;
        }
        wsRef.current = null;
        if (wantRunningRef.current) {
          reconnectRef.current = setTimeout(
            () => connectRef.current?.(),
            RECONNECT_MS,
          );
        } else {
          setRunning(false);
        }
      };
    },
    [handleMessage, tick],
  );

  useEffect(() => {
    connectRef.current = connect;
  }, [connect]);

  const start = useCallback(async () => {
    setError(null);
    wantRunningRef.current = true;
    const tone = createEntrainmentTone(CARRIER_HZ, targetHz);
    toneRef.current = tone;
    await tone?.start(0.4);
    connect();
  }, [connect, targetHz]);

  const stop = useCallback(() => {
    wantRunningRef.current = false;
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ action: "stop" }));
    }
    teardown();
    setRunning(false);
  }, [teardown]);

  if (!hydrated || !user) {
    return (
      <div className="flex-1 flex items-center justify-center text-muted">Loading…</div>
    );
  }

  const heartRate = lastRr ? Math.round(60000 / lastRr) : null;

  return (
    <div className="flex-1">
      <AppHeader />

      <main className="mx-auto max-w-3xl px-6 py-8">
        <h2 className="text-xl font-semibold">Closed-loop biofeedback</h2>
        <p className="mt-1 text-sm text-muted">
          A simulated heart-rate source streams HRV to the engine; its adaptation
          rules retune the live entrainment tone in real time. Connect real
          hardware over BLE to replace the simulator.
        </p>

        {error && (
          <p className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
            {error}
          </p>
        )}

        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-border bg-surface p-4">
            <p className="font-mono text-2xl">{targetHz.toFixed(2)}</p>
            <p className="text-[10px] uppercase tracking-wide text-muted">Target beat Hz</p>
          </div>
          <div className="rounded-xl border border-border bg-surface p-4">
            <p className="font-mono text-2xl">{bandForBeat(targetHz)}</p>
            <p className="text-[10px] uppercase tracking-wide text-muted">Band</p>
          </div>
          <div className="rounded-xl border border-border bg-surface p-4">
            <p className="font-mono text-2xl">{heartRate ?? "—"}</p>
            <p className="text-[10px] uppercase tracking-wide text-muted">
              {bleSession ? `Live HR bpm (${bleSession.label})` : "Sim. HR bpm"}
            </p>
          </div>
        </div>

        <div className="mt-6 rounded-xl border border-border bg-surface p-5">
          <label className="flex items-center gap-3 text-sm text-muted">
            <span className="w-24 shrink-0">Coherence</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={coherence}
              onChange={(e) => setCoherence(Number(e.target.value))}
              aria-label="Coherence"
              className="flex-1 accent-accent"
            />
            <span className="w-10 text-right font-mono">{Math.round(coherence * 100)}%</span>
          </label>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              onClick={() => (running ? stop() : void start())}
              className="rounded-full bg-gradient-to-r from-accent to-accent-2 px-6 py-2.5 text-sm font-medium text-white"
            >
              {running ? "Stop session" : "Start session"}
            </button>
            {bleSession ? (
              <button
                type="button"
                onClick={() => void unplugBleSensor()}
                className="rounded-full border border-border px-4 py-2 text-xs font-medium text-muted hover:text-foreground"
              >
                Unplug BLE sensor
              </button>
            ) : (
              <button
                type="button"
                disabled={!bleSupported}
                onClick={() => void pairBleSensor()}
                className="rounded-full border border-border px-4 py-2 text-xs font-medium text-foreground hover:border-accent disabled:opacity-40"
              >
                Connect BLE heart rate
              </button>
            )}
          </div>
          {liveProjection && (
            <p className="mt-3 font-mono text-xs text-muted">
              Sensor bus: {liveProjection.tier} · φ {liveProjection.phase_rad.toFixed(2)} rad · q{" "}
              {Math.round(liveProjection.quality * 100)}%
            </p>
          )}
        </div>

        <section className="mt-8">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
            Adaptations
          </h3>
          {log.length === 0 ? (
            <p className="mt-3 text-sm text-muted">No adaptations yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-border overflow-hidden rounded-xl border border-border">
              {log.map((a) => (
                <li
                  key={a.at}
                  className="flex items-center justify-between px-4 py-2 text-sm"
                >
                  <span className="font-mono">{a.targetHz.toFixed(2)} Hz</span>
                  <span className="rounded-full bg-accent/15 px-2 py-0.5 text-xs text-accent">
                    {bandForBeat(a.targetHz)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
