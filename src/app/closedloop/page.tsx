// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Closed-loop biofeedback: server macro adaptation and sub-5 ms WebAssembly AudioWorklet actuation.
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { bandForBeat } from "@/lib/bands";
import { AppHeader } from "@/components/AppHeader";
import { calibrationPassportApi } from "@/lib/calibration-passport-api";
import type { AudioLoopbackComponent } from "@/lib/calibration-passport-contracts";
import {
  isConcreteAudioSinkId,
  listAudioOutputSinks,
  type AudioOutputSinkInfo,
} from "@/lib/loopback-calibration";
import { DualLensToggle } from "@/components/DualLensToggle";
import { EvidencePill } from "@/components/EvidencePill";
import {
  resolveReviewedEvidence,
  useReviewedClaimDisclosures,
} from "@/lib/reviewed-evidence";
import {
  closedLoopRouteEligibilityLabel,
  closedLoopTrustGateLabel,
} from "@/lib/cockpit-readiness";
import { usePresentationLens } from "@/lib/presentation-lens";
import type { DiscreteMultichannelHost } from "@/lib/audio-graph";
import { TactileStemPanel } from "@/components/TactileStemPanel";
import { socketRefusedForChoice } from "@/lib/privacy-choice";
import {
  closedLoopUrl,
  simulateRrInterval,
  type ClosedLoopMessage,
} from "@/lib/closedloop";
import {
  startClosedLoopWorkletSession,
  type AudioRouteAssessment,
  type ClosedLoopWorkletMode,
  type ClosedLoopWorkletSession,
  type ClosedLoopWorkletTelemetry,
  type WorkletTrustFault,
} from "@/lib/closedloop-worklet-engine";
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
const WORKLET_PUMP_MS = 40;
const RECONNECT_MS = 1000;
const MAX_LOG = 8;

type EngineChoice = "server_macro" | ClosedLoopWorkletMode;
type RoutePreset = "wired" | "bluetooth_a2dp" | "high_latency_wired";

interface Adaptation {
  targetHz: number;
  at: number;
}

const PARADIGM_OPTIONS: ReadonlyArray<{ id: EngineChoice; label: string }> = [
  { id: "server_macro", label: "Server macro" },
  { id: "sws_plas", label: "SWS PLAS (0.85 Hz)" },
  { id: "theta_gamma_pac", label: "EEG θ–γ PAC (6→40 Hz)" },
  { id: "rsa_baroreflex", label: "0.1 Hz RSA" },
];

function routePresetProfile(preset: RoutePreset): {
  sinkLabel: string;
  transportKind: "wired" | "bluetooth_a2dp";
  outputLatencyOverrideMs: number | null;
} {
  if (preset === "bluetooth_a2dp") {
    return {
      sinkLabel: "Bluetooth A2DP Wireless Headphones",
      transportKind: "bluetooth_a2dp",
      outputLatencyOverrideMs: 140,
    };
  }
  if (preset === "high_latency_wired") {
    return {
      sinkLabel: "Buffered External Output",
      transportKind: "wired",
      outputLatencyOverrideMs: 65,
    };
  }
  return {
    sinkLabel: "Wired Studio Headphones",
    transportKind: "wired",
    outputLatencyOverrideMs: null,
  };
}



/** Closed-loop biofeedback workspace supporting both server macro rules and sub-5 ms AudioWorklet modes. */
export default function ClosedLoopPage() {
  const { user, hydrated } = useAuth();
  const lens = usePresentationLens();
  const router = useRouter();
  const [running, setRunning] = useState(false);
  const [engineChoice, setEngineChoice] = useState<EngineChoice>("server_macro");
  const [routePreset, setRoutePreset] = useState<RoutePreset>("wired");
  const [coherence, setCoherence] = useState(0.6);
  const [targetHz, setTargetHz] = useState(INITIAL_BEAT_HZ);
  const [lastRr, setLastRr] = useState<number | null>(null);
  const [log, setLog] = useState<Adaptation[]>([]);
  const [error, setError] = useState<string | null>(null);
  // The socket took none of the paired sensor's readings because the biometric choice is not given.
  const [choiceNeeded, setChoiceNeeded] = useState(false);
  const [bleSession, setBleSession] = useState<BrowserSensorSession | null>(null);
  const [liveProjection, setLiveProjection] = useState<ProjectedChannelSummary | null>(null);
  const [workletTelemetry, setWorkletTelemetry] = useState<ClosedLoopWorkletTelemetry | null>(null);
  const [trustFault, setTrustFault] = useState<WorkletTrustFault | null>(null);
  const [routeAssessment, setRouteAssessment] = useState<AudioRouteAssessment | null>(null);
  const [workletSharedSab, setWorkletSharedSab] = useState(false);
  const [multichannelHost, setMultichannelHost] = useState<DiscreteMultichannelHost | null>(null);
  const [bleSupported] = useState(() => detectBrowserSensorSupport().webBluetooth);
  const [loopbackCalibration, setLoopbackCalibration] = useState<AudioLoopbackComponent | null>(null);
  const [outputSinks, setOutputSinks] = useState<AudioOutputSinkInfo[]>([]);
  const [selectedSinkId, setSelectedSinkId] = useState<string>("");
  const { items: claimDisclosures, state: claimsState } = useReviewedClaimDisclosures(
    Boolean(user),
    user?.id ?? null,
    { sourceIds: [engineChoice, `closedloop:${engineChoice}`] },
  );

  const wsRef = useRef<WebSocket | null>(null);
  const bleSessionRef = useRef<BrowserSensorSession | null>(null);
  const toneRef = useRef<EntrainmentTone | null>(null);
  const workletRef = useRef<ClosedLoopWorkletSession | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const workletTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const reconnectRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wantRunningRef = useRef(false);
  const activeGenerationRef = useRef<number | null>(null);
  const stoppedGenerationRef = useRef<number>(0);
  const pendingCommandsRef = useRef<
    Array<{ commandId: number; generation: number; targetHz: number }>
  >([]);
  const nextCommandIdRef = useRef<number>(1);
  const lastAppliedCommandIdRef = useRef<number>(0);
  const connectRef = useRef<(() => void) | null>(null);
  const coherenceRef = useRef(coherence);
  const engineChoiceRef = useRef<EngineChoice>(engineChoice);
  const tickRef = useRef(0);
  const sampleCursorRef = useRef(0);

  useEffect(() => {
    coherenceRef.current = coherence;
  }, [coherence]);

  useEffect(() => {
    engineChoiceRef.current = engineChoice;
  }, [engineChoice]);

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  useEffect(() => {
    if (!hydrated || !user) return;
    const controller = new AbortController();
    calibrationPassportApi
      .read(controller.signal)
      .then((passport) => {
        if (!controller.signal.aborted) {
          const lb = passport?.components.audio_loopback ?? null;
          setLoopbackCalibration(lb);
          if (isConcreteAudioSinkId(lb?.output_sink_id)) {
            setSelectedSinkId((prev) => prev || lb.output_sink_id || "");
          }
        }
      })
      .catch(() => {
        // Passport lookup is optional on this screen; uncalibrated routes stay safely fail-closed.
      });
    return () => controller.abort();
  }, [hydrated, user]);

  useEffect(() => {
    let active = true;
    const refreshSinks = () => {
      void listAudioOutputSinks()
        .then((list) => {
          if (!active) return;
          setOutputSinks(list);
          const concrete = list.filter((s) => s.concrete);
          setSelectedSinkId((prev) => {
            if (prev && concrete.some((s) => s.deviceId === prev)) return prev;
            if (
              isConcreteAudioSinkId(loopbackCalibration?.output_sink_id) &&
              concrete.some((s) => s.deviceId === loopbackCalibration.output_sink_id)
            ) {
              return loopbackCalibration.output_sink_id;
            }
            return concrete[0]?.deviceId ?? "";
          });
        })
        .catch(() => {
          if (active) setOutputSinks([]);
        });
    };
    refreshSinks();
    const md = typeof navigator !== "undefined" ? navigator.mediaDevices : undefined;
    md?.addEventListener?.("devicechange", refreshSinks);
    return () => {
      active = false;
      md?.removeEventListener?.("devicechange", refreshSinks);
    };
  }, [loopbackCalibration?.output_sink_id]);

  const teardown = useCallback(() => {
    // Clearing the intent first means the socket's own close handler resets to
    // idle instead of scheduling a reconnect.
    wantRunningRef.current = false;
    activeGenerationRef.current = null;
    pendingCommandsRef.current = [];
    lastAppliedCommandIdRef.current = 0;
    if (reconnectRef.current) {
      clearTimeout(reconnectRef.current);
      reconnectRef.current = null;
    }
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (workletTimerRef.current) {
      clearInterval(workletTimerRef.current);
      workletTimerRef.current = null;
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
    setMultichannelHost(null);
    toneRef.current?.dispose();
    toneRef.current = null;
    if (workletRef.current) {
      void workletRef.current.dispose();
      workletRef.current = null;
    }
    if (bleSessionRef.current) {
      void bleSessionRef.current.disconnect();
      bleSessionRef.current = null;
    }
  }, []);

  useEffect(() => () => teardown(), [teardown]);

  const handleMessage = useCallback((msg: ClosedLoopMessage) => {
    const rawGen = (msg as { command_generation?: unknown }).command_generation;
    const msgGen = typeof rawGen === "number" ? rawGen : undefined;
    if (msg.type === "started") {
      if (wantRunningRef.current && msgGen !== undefined && msgGen > stoppedGenerationRef.current) {
        activeGenerationRef.current = msgGen;
      }
    } else if (msg.type === "stopped") {
      const revoked = (msg as { revoked_generation?: unknown }).revoked_generation;
      const suppressed = (msg as { suppressed_generation?: unknown }).suppressed_generation;
      stoppedGenerationRef.current = Math.max(
        stoppedGenerationRef.current,
        msgGen ?? 0,
        typeof revoked === "number" ? revoked : 0,
        typeof suppressed === "number" ? suppressed : 0,
      );
      activeGenerationRef.current = null;
      pendingCommandsRef.current = [];
      lastAppliedCommandIdRef.current = 0;
      wantRunningRef.current = false;
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      toneRef.current?.dispose();
      toneRef.current = null;
      setRunning(false);
    } else if (msg.type === "command_ack") {
      const ackMsg = msg as {
        accepted?: boolean;
        command_generation?: number;
        command_id?: number;
        target_hz?: number;
      };
      const ackGen = typeof ackMsg.command_generation === "number" ? ackMsg.command_generation : 0;
      if (!ackMsg.accepted) {
        pendingCommandsRef.current = pendingCommandsRef.current.filter(
          (entry) => entry.generation > ackGen,
        );
        stoppedGenerationRef.current = Math.max(stoppedGenerationRef.current, ackGen);
        return;
      }
      if (
        !wantRunningRef.current ||
        ackGen <= stoppedGenerationRef.current ||
        (activeGenerationRef.current !== null && activeGenerationRef.current !== ackGen)
      ) {
        return;
      }
      const pending = pendingCommandsRef.current;
      const matchIdx =
        typeof ackMsg.command_id === "number"
          ? pending.findIndex(
              (entry) => entry.commandId === ackMsg.command_id && entry.generation === ackGen,
            )
          : pending.findIndex(
              (entry) =>
                entry.generation === ackGen &&
                (typeof ackMsg.target_hz !== "number" ||
                  Math.abs(entry.targetHz - ackMsg.target_hz) < 1e-9),
            );
      if (matchIdx < 0) {
        return;
      }
      const [matched] = pending.splice(matchIdx, 1);
      if (matched.commandId <= lastAppliedCommandIdRef.current) {
        return;
      }
      lastAppliedCommandIdRef.current = matched.commandId;
      const hz = typeof ackMsg.target_hz === "number" ? ackMsg.target_hz : matched.targetHz;
      toneRef.current?.setBeat(hz);
      setTargetHz(hz);
      tickRef.current += 1;
      setLog((entries) =>
        [{ targetHz: hz, at: tickRef.current }, ...entries].slice(0, MAX_LOG),
      );
    } else if (msg.type === "frequency_update") {
      const hz = (msg as { target_hz: number }).target_hz;
      if (msgGen === undefined) {
        // Legacy untagged server frame (single-process / backwards-compatible path).
        toneRef.current?.setBeat(hz);
        setTargetHz(hz);
        tickRef.current += 1;
        setLog((entries) =>
          [{ targetHz: hz, at: tickRef.current }, ...entries].slice(0, MAX_LOG),
        );
        return;
      }
      if (
        !wantRunningRef.current ||
        msgGen <= stoppedGenerationRef.current ||
        (activeGenerationRef.current !== null && msgGen !== activeGenerationRef.current)
      ) {
        return;
      }
      if (activeGenerationRef.current === null) {
        activeGenerationRef.current = msgGen;
      }
      // Two-phase application boundary: enqueue each proposal with a monotonic
      // command_id and hold tone retuning until the server confirms this generation
      // is still live under its cross-process side_effect_guard.
      const commandId = nextCommandIdRef.current;
      nextCommandIdRef.current += 1;
      pendingCommandsRef.current.push({ commandId, generation: msgGen, targetHz: hz });
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            action: "command_ack",
            command_generation: msgGen,
            command_id: commandId,
            target_hz: hz,
          }),
        );
      }
    } else if (msg.type === "ingested" || msg.type === "adaptation") {
      setChoiceNeeded(false);
      // A demonstration step names the R-R interval the server made for it.
      const rrMs = (msg as { rr_ms?: unknown }).rr_ms;
      if (typeof rrMs === "number") setLastRr(rrMs);
      const proj = (msg as { projection?: { channels?: ProjectedChannelSummary[] } | null })
        .projection;
      if (proj?.channels?.[0]) {
        setLiveProjection(proj.channels[0]);
      }
    } else if (socketRefusedForChoice(msg, "PUR-BIOMETRIC")) {
      setChoiceNeeded(true);
    } else if (msg.type === "error") {
      setError((msg as { msg: string }).msg);
    }
  }, []);

  const tick = useCallback(() => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN || bleSessionRef.current) return;
    tickRef.current += 1;
    // The demonstration loop's server makes this step's R-R interval and EEG frame; only the
    // coherence setting and the step number are sent.
    ws.send(
      JSON.stringify({ action: "demo_ingest", coherence: coherenceRef.current, step: tickRef.current }),
    );
  }, []);

  const pumpWorkletSensors = useCallback((session: ClosedLoopWorkletSession) => {
    const mode = engineChoiceRef.current;
    if (!bleSessionRef.current) {
      const coh = Math.max(0.1, coherenceRef.current);
      if (mode === "sws_plas") {
        const samples = new Float64Array(10);
        for (let i = 0; i < 10; i += 1) {
          const t = (sampleCursorRef.current + i) / 250;
          samples[i] = 60 * coh * Math.cos(2 * Math.PI * 0.85 * t);
        }
        sampleCursorRef.current += 10;
        session.ingestSamples({ slotIdx: 0, samples, sampleRateHz: 250, clockUncertaintyNs: 500_000 });
      } else if (mode === "theta_gamma_pac") {
        const samples = new Float64Array(10);
        for (let i = 0; i < 10; i += 1) {
          const t = (sampleCursorRef.current + i) / 250;
          samples[i] = 35 * coh * Math.cos(2 * Math.PI * 6.0 * t);
        }
        sampleCursorRef.current += 10;
        session.ingestSamples({ slotIdx: 1, samples, sampleRateHz: 250, clockUncertaintyNs: 500_000 });
      } else {
        sampleCursorRef.current += 1;
        if (sampleCursorRef.current % 25 === 1) {
          const rr = simulateRrInterval(coh, sampleCursorRef.current / 25);
          setLastRr(rr);
          session.ingestSamples({
            slotIdx: 2,
            samples: [rr],
            sampleRateHz: 1,
            clockUncertaintyNs: 1_000_000,
          });
        }
      }
    }
    const snap = session.readTelemetry();
    if (snap) {
      setWorkletTelemetry(snap);
    }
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
          const latestRr =
            parsed.rrIntervalsMs.at(-1) ??
            (parsed.heartRateBpm > 0 ? 60000 / parsed.heartRateBpm : null);
          if (latestRr !== null) setLastRr(latestRr);
          workletRef.current?.ingestSignalFrame(frame);
          const ws = wsRef.current;
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ action: "ingest", frame }));
          }
        },
      });
      // A paired sensor feeds the account's own loop, so leave the demonstration loop.
      const socket = wsRef.current;
      if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ action: "start", command_generation: true }));
      bleSessionRef.current = session;
      setBleSession(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not connect BLE sensor");
    }
  }, []);

  const unplugBleSensor = useCallback(async (current: BrowserSensorSession) => {
    setBleSession(null);
    setChoiceNeeded(false);
    setLiveProjection(null);
    workletRef.current?.unplugSlot(2);
    try {
      await current.disconnect();
    } finally {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ action: "unplug_sensor", stream_id: current.streamId }));
        // Without the sensor the connection returns to the demonstration loop before ticks resume.
        ws.send(JSON.stringify({ action: "start", demo: true, command_generation: true }));
      }
      bleSessionRef.current = null;
    }
  }, []);

  // Open the socket and wire its handlers. A drop while the user still wants to
  // run (a flaky network, an idle timeout) reconnects transparently rather than
  // ending the session; an explicit stop clears the intent so it does not.
  const connect = useCallback(() => {
    const ws = new WebSocket(closedLoopUrl());
    wsRef.current = ws;
    ws.onopen = () => {
      // Without a paired sensor the connection drives the demonstration loop.
      ws.send(JSON.stringify(bleSessionRef.current ? { action: "start", command_generation: true } : { action: "start", demo: true, command_generation: true }));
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
  }, [handleMessage, tick]);

  useEffect(() => {
    connectRef.current = connect;
  }, [connect]);

  const selectParadigm = useCallback((next: EngineChoice) => {
    setEngineChoice(next);
    if (next !== "server_macro" && workletRef.current) {
      workletRef.current.setMode(next);
    }
  }, []);

  const concreteOutputSinks = outputSinks.filter((s) => s.concrete);
  const activeOutputSink =
    concreteOutputSinks.find((s) => s.deviceId === selectedSinkId) ?? null;

  const resolvedRouteProfile = useCallback(
    (preset: RoutePreset, sink: AudioOutputSinkInfo | null) => {
      const base = routePresetProfile(preset);
      if (preset === "wired" && sink && sink.concrete) {
        return {
          sinkId: sink.deviceId,
          sinkLabel: sink.label,
          transportKind: base.transportKind,
          outputLatencyOverrideMs: base.outputLatencyOverrideMs,
        };
      }
      return {
        sinkId: null,
        sinkLabel: base.sinkLabel,
        transportKind: base.transportKind,
        outputLatencyOverrideMs: base.outputLatencyOverrideMs,
      };
    },
    [],
  );

  const selectRoutePreset = useCallback(
    (next: RoutePreset) => {
      setRoutePreset(next);
      if (workletRef.current) {
        const updated = workletRef.current.updateRouteProfile(
          resolvedRouteProfile(next, activeOutputSink),
        );
        setRouteAssessment(updated);
      }
    },
    [activeOutputSink, resolvedRouteProfile],
  );

  const selectOutputSink = useCallback(
    (nextSinkId: string) => {
      setSelectedSinkId(nextSinkId);
      const nextSink = concreteOutputSinks.find((s) => s.deviceId === nextSinkId) ?? null;
      if (workletRef.current) {
        const updated = workletRef.current.updateRouteProfile(
          resolvedRouteProfile(routePreset, nextSink),
        );
        setRouteAssessment(updated);
      }
    },
    [concreteOutputSinks, resolvedRouteProfile, routePreset],
  );

  const start = useCallback(async () => {
    setError(null);
    setChoiceNeeded(false);
    activeGenerationRef.current = null;
    pendingCommandsRef.current = [];
    lastAppliedCommandIdRef.current = 0;
    wantRunningRef.current = true;
    sampleCursorRef.current = 0;

    if (engineChoice !== "server_macro") {
      setTrustFault(null);
      try {
        const profile = resolvedRouteProfile(routePreset, activeOutputSink);
        const session = await startClosedLoopWorkletSession({
          mode: engineChoice,
          volume: 0.45,
          sinkId: profile.sinkId,
          sinkLabel: profile.sinkLabel,
          transportKind: profile.transportKind,
          outputLatencyOverrideMs: profile.outputLatencyOverrideMs,
          loopbackCalibration,
          onTelemetry: (snap) => setWorkletTelemetry(snap),
          onTrustFault: (fault) => setTrustFault(fault),
          onRouteAssessmentChange: (updated) => setRouteAssessment(updated),
        });
        workletRef.current = session;
        setMultichannelHost(session.multichannelHost ?? null);
        setWorkletSharedSab(session.usesSharedArrayBuffer);
        setRouteAssessment(session.routeAssessment());
        workletTimerRef.current = setInterval(() => pumpWorkletSensors(session), WORKLET_PUMP_MS);
      } catch (err) {
        wantRunningRef.current = false;
        setError(
          err instanceof Error ? err.message : "Could not start WebAssembly AudioWorklet engine",
        );
        return;
      }
    } else {
      setWorkletTelemetry(null);
      setTrustFault(null);
      setRouteAssessment(null);
      const tone = createEntrainmentTone(CARRIER_HZ, targetHz);
      toneRef.current = tone;
      setMultichannelHost(tone?.multichannelHost ?? null);
      await tone?.start(0.4);
    }
    connect();
  }, [activeOutputSink, connect, engineChoice, loopbackCalibration, pumpWorkletSensors, resolvedRouteProfile, routePreset, targetHz]);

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
  const isWorkletMode = engineChoice !== "server_macro";
  const tier1Selected = engineChoice === "sws_plas" || engineChoice === "theta_gamma_pac";
  const refusalNotice =
    workletTelemetry?.refusalReason ??
    (tier1Selected ? (routeAssessment?.refusalReason ?? null) : null);
  const activePreset = routePresetProfile(routePreset);
  const configuredRouteLabel =
    activePreset.outputLatencyOverrideMs !== null
      ? `${activePreset.outputLatencyOverrideMs.toFixed(1)} ms (configured preset)`
      : "Wired default (no override)";
  const measuredLatencyLabel =
    running && isWorkletMode && workletTelemetry
      ? `${workletTelemetry.actuationLatencyMs.toFixed(2)} ms (worklet)`
      : running &&
          activePreset.outputLatencyOverrideMs === null &&
          routeAssessment?.outputLatencyMs !== undefined &&
          routeAssessment?.outputLatencyMs !== null
        ? `${routeAssessment.outputLatencyMs.toFixed(1)} ms (browser output)`
        : "Unmeasured";
  const routeEligibility = closedLoopRouteEligibilityLabel({
    running,
    engineChoice,
    error,
    workletTelemetry,
    routeAssessment,
  });
  const trustGateStatus = closedLoopTrustGateLabel({
    running,
    engineChoice,
    error,
    trustFault,
    workletTelemetry,
  });
  const closedLoopDisclosure = resolveReviewedEvidence({
    disclosures: claimDisclosures,
    claimsState,
    sourceIds: [engineChoice, `closedloop:${engineChoice}`],
  });

  return (
    <div className="flex-1">
      <AppHeader />

      <main className="mx-auto max-w-3xl px-6 py-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-semibold">Closed-loop biofeedback</h2>
            <EvidencePill disclosure={closedLoopDisclosure} />
          </div>
          <DualLensToggle />
        </div>
        {lens === "instrumentation" && (
          <dl
            data-testid="closedloop-instrumentation-panel"
            className="mt-3 grid gap-3 rounded-xl border border-border bg-surface p-3 text-xs sm:grid-cols-4"
          >
            <div>
              <dt className="uppercase tracking-wide text-muted">Carrier / Target</dt>
              <dd className="mt-0.5 font-mono text-foreground">
                {CARRIER_HZ} Hz / {targetHz.toFixed(2)} Hz
              </dd>
            </div>
            <div>
              <dt className="uppercase tracking-wide text-muted">Engine</dt>
              <dd className="mt-0.5 font-mono text-foreground">{engineChoice}</dd>
            </div>
            <div>
              <dt className="uppercase tracking-wide text-muted">Configured route</dt>
              <dd className="mt-0.5 font-mono text-foreground">{configuredRouteLabel}</dd>
            </div>
            <div>
              <dt className="uppercase tracking-wide text-muted">Measured latency</dt>
              <dd className="mt-0.5 font-mono text-foreground">{measuredLatencyLabel}</dd>
            </div>
            <div>
              <dt className="uppercase tracking-wide text-muted">Route eligibility</dt>
              <dd className="mt-0.5 font-mono text-foreground">{routeEligibility}</dd>
            </div>
            <div>
              <dt className="uppercase tracking-wide text-muted">Sensor trust gate</dt>
              <dd className="mt-0.5 font-mono text-foreground">{trustGateStatus}</dd>
            </div>
            <div>
              <dt className="uppercase tracking-wide text-muted">Coherence R</dt>
              <dd className="mt-0.5 font-mono text-foreground">
                {running && workletTelemetry
                  ? workletTelemetry.kuramotoOrderR.toFixed(2)
                  : "Unmeasured"}
              </dd>
            </div>
            <div>
              <dt className="uppercase tracking-wide text-muted">Sensor quality</dt>
              <dd className="mt-0.5 font-mono text-foreground">
                {running && workletTelemetry
                  ? `${Math.round(workletTelemetry.sensorQuality * 100)}%`
                  : "Unmeasured"}
              </dd>
            </div>
            <div>
              <dt className="uppercase tracking-wide text-muted">SNR</dt>
              <dd className="mt-0.5 font-mono text-foreground">Unmeasured</dd>
            </div>
            <div>
              <dt className="uppercase tracking-wide text-muted">Loudness (LAeq)</dt>
              <dd className="mt-0.5 font-mono text-foreground">Unmeasured</dd>
            </div>
          </dl>
        )}
        <p className="mt-1 text-sm text-muted">
          Choose server-adapted macro tone rules or the local WebAssembly AudioWorklet engine for
          sub-5 ms slow-wave up-state clicks (SWS PLAS), EEG theta-gamma coupling (PAC), and 0.1 Hz
          cardiorespiratory baroreflex pacing.
        </p>

        {error && (
          <p className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
            {error}
          </p>
        )}

        {choiceNeeded && (
          <p
            role="alert"
            className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-300"
          >
            The paired sensor&apos;s readings need the biometric choice, so the loop took none of
            them. Give it on the{" "}
            <Link href="/privacy" className="underline">
              privacy page
            </Link>
            , or unplug the sensor to go back to the demonstration, which needs none.
          </p>
        )}

        {trustFault && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-300"
          >
            Sensor ring overflow dropped {trustFault.totalDroppedSlots} packet
            {trustFault.totalDroppedSlots === 1 ? "" : "s"} ({trustFault.reason}); closed-loop
            actuation is latched off until you reset the trust gate.
          </div>
        )}

        {refusalNotice && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-300"
          >
            {refusalNotice}
          </div>
        )}

        {routeAssessment?.isMonoDestination && (
          <p className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs text-amber-300">
            Mono audio destination detected: dichotic left/right carrier separation requires stereo
            headphones with OS mono-audio disabled.
          </p>
        )}

        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-border bg-surface p-4">
            <p className="font-mono text-2xl">
              {isWorkletMode && workletTelemetry
                ? workletTelemetry.effectiveRhythmHz.toFixed(2)
                : targetHz.toFixed(2)}
            </p>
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
          <div className="mb-4">
            <p className="text-xs font-medium uppercase tracking-wide text-muted">
              Actuation engine
            </p>
            <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Actuation engine">
              {PARADIGM_OPTIONS.map((opt) => {
                const selected = engineChoice === opt.id;
                const lockedWhileMacro =
                  running &&
                  ((engineChoice === "server_macro" && opt.id !== "server_macro") ||
                    (engineChoice !== "server_macro" && opt.id === "server_macro"));
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={lockedWhileMacro}
                    aria-pressed={selected}
                    onClick={() => selectParadigm(opt.id)}
                    className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                      selected
                        ? "border-accent bg-accent/15 text-accent"
                        : "border-border text-muted hover:text-foreground disabled:opacity-40"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {isWorkletMode && (
            <label className="mb-4 flex flex-wrap items-center gap-3 text-sm text-muted">
              <span className="w-32 shrink-0">Audio route</span>
              <select
                aria-label="Audio output route"
                value={routePreset}
                onChange={(e) => selectRoutePreset(e.target.value as RoutePreset)}
                className="flex-1 rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-foreground"
              >
                <option value="wired">Wired / USB headphones (&lt; 40 ms)</option>
                <option value="bluetooth_a2dp">
                  Bluetooth A2DP wireless (&gt; 40 ms uncalibrated)
                </option>
                <option value="high_latency_wired">
                  Buffered sink (65 ms &gt; 40 ms bound)
                </option>
              </select>
            </label>
          )}

          {isWorkletMode && concreteOutputSinks.length > 0 && (
            <label className="mb-4 flex flex-wrap items-center gap-3 text-sm text-muted">
              <span className="w-32 shrink-0">Output sink</span>
              <select
                aria-label="Pinned audio output sink"
                value={selectedSinkId}
                onChange={(e) => selectOutputSink(e.target.value)}
                className="flex-1 rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-foreground"
              >
                {concreteOutputSinks.map((sink) => (
                  <option key={sink.deviceId} value={sink.deviceId}>
                    {sink.label}
                  </option>
                ))}
              </select>
            </label>
          )}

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
                onClick={() => void unplugBleSensor(bleSession)}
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
            {workletTelemetry?.trustState === "off" && (
              <button
                type="button"
                onClick={() => {
                  setTrustFault(null);
                  workletRef.current?.resetTrust();
                }}
                className="rounded-full border border-amber-500/40 px-4 py-2 text-xs font-medium text-amber-300 hover:border-amber-400"
              >
                Reset trust gate
              </button>
            )}
          </div>

          {isWorkletMode && workletTelemetry && (
            <div className="mt-4 grid gap-3 rounded-lg border border-border bg-background/60 p-3 font-mono text-xs sm:grid-cols-4">
              <div>
                <p className="text-[10px] uppercase text-muted">Trust gate</p>
                <p>{workletTelemetry.trustState}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase text-muted">
                  Worklet ({workletSharedSab ? "SAB ring" : "Port"})
                </p>
                <p>{workletTelemetry.actuationLatencyMs.toFixed(2)} ms</p>
              </div>
              <div>
                <p className="text-[10px] uppercase text-muted">Ear φ · Kuramoto R</p>
                <p>
                  {workletTelemetry.predictedEarPhaseRad.toFixed(2)} rad ·{" "}
                  {workletTelemetry.kuramotoOrderR.toFixed(2)}
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase text-muted">
                  {workletTelemetry.mode === "sws_plas" ? "PLAS bursts" : "Envelope"}
                </p>
                <p>
                  {workletTelemetry.mode === "sws_plas"
                    ? workletTelemetry.plasBurstCount
                    : `${Math.round(workletTelemetry.envelopeGain * 100)}%`}
                </p>
              </div>
            </div>
          )}

          {liveProjection && (
            <p className="mt-3 font-mono text-xs text-muted">
              Sensor bus: {liveProjection.tier} · φ {liveProjection.phase_rad.toFixed(2)} rad · q{" "}
              {Math.round(liveProjection.quality * 100)}%
            </p>
          )}
        </div>

        <TactileStemPanel
          sessionPlaying={running}
          audioGraph={multichannelHost}
          rhythm={{
            kind: "steady",
            rhythmHz:
              engineChoice === "sws_plas"
                ? 0.85
                : engineChoice === "theta_gamma_pac"
                  ? 6
                  : engineChoice === "rsa_baroreflex"
                    ? 0.1
                    : targetHz,
          }}
        />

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
