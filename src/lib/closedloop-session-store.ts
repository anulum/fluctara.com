// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Module-owned persistent closed-loop biofeedback store surviving route navigation

import { useSyncExternalStore } from "react";
import { failureText } from "./failure-text";
import {
  claimAudioSession,
  onAudioSessionsEnded,
  type AudioSessionClaim,
} from "./audio-session-bus";
import type { AudioLoopbackComponent } from "./calibration-passport-contracts";
import { closedLoopUrl, type ClosedLoopMessage, type ErrorMessage } from "./closedloop";
import { ClosedLoopPairing } from "./closedloop-pairing";
import { ClosedLoopCommandFence } from "./closedloop-command-fence";
import { closedLoopDemoStep } from "./closedloop-demo-signals";
import {
  closedLoopSafetyObservation,
  presentSafetySample,
  rmssdFromRrIntervals,
  SAFETY_SUPERVISOR_RAMP_MS,
  safetyDoseDecision,
  setSafetyHapticScale,
  signalQualityFromAnnotations,
} from "./safety-actuator";
import {
  probeClosedLoopEnvironment,
  resolveInitialClosedLoopEngine,
  type ClosedLoopEngineChoice,
  type InitialClosedLoopResolution,
} from "./closedloop-defaults";
import {
  chooseClosedLoopOutputSink,
  resolveClosedLoopRouteProfile,
  sinkChosenOnCalibration,
  type ClosedLoopRoutePreset,
  type ClosedLoopRouteProfile,
} from "./closedloop-output-routing";
import {
  inferWorkletSlotsForFrame,
  startClosedLoopWorkletSession,
  type ClosedLoopSafetyDecision,
  type ClosedLoopWorkletSession,
} from "./closedloop-worklet-engine";
import { createEntrainmentTone, type EntrainmentTone } from "./entrainment-tone";
import type { AudioOutputSinkInfo } from "./loopback-calibration";
import { csrfToken } from "./api";
import { onWithdrawal, socketRefusedForChoice } from "./privacy-choice";
import {
  connectBleHeartRateSensor,
  connectSerialNdjsonSensor,
  type BrowserSensorSession,
  type NavigatorBluetoothLike,
  type NavigatorSerialLike,
  type ProjectedChannelSummary,
} from "./sensor-bus";
import { frameSafetyInputs } from "./signal-quantity";
import {
  closedLoopParadigmLabel,
  type ClosedLoopStoreSnapshot,
} from "./closedloop-session-types";
import {
  registerLiveSharedAudioSource,
  type LiveSharedAudioRegistration,
} from "./shared-audio-player";

/** Carrier frequency in hertz of the server-macro binaural tone. */
export const CLOSEDLOOP_CARRIER_HZ = 200;
const INITIAL_BEAT_HZ = 10;
const INGEST_INTERVAL_MS = 1000;
const WORKLET_PUMP_MS = 40;
const RECONNECT_MS = 1000;
const CLOCK_TICK_MS = 1000;
/** Readings arrive up to 25 times a second; the page redraws for them at most this often. */
const READING_REDRAW_MS = 250;
const MAX_LOG = 8;

export type { ClosedLoopRoutePreset } from "./closedloop-output-routing";

export {
  CLOSEDLOOP_PARADIGM_OPTIONS,
  type ClosedLoopAdaptation,
  type ClosedLoopStoreSnapshot,
} from "./closedloop-session-types";

function sameRouteProfile(a: ClosedLoopRouteProfile, b: ClosedLoopRouteProfile): boolean {
  return (
    a.sinkId === b.sinkId &&
    a.sinkLabel === b.sinkLabel &&
    a.transportKind === b.transportKind &&
    a.outputLatencyOverrideMs === b.outputLatencyOverrideMs
  );
}

function activeOutputSink(): AudioOutputSinkInfo | null {
  return (
    snapshot.outputSinks.find((s) => s.concrete && s.deviceId === snapshot.selectedSinkId) ?? null
  );
}

function buildInitialSnapshot(
  resolution: InitialClosedLoopResolution = resolveInitialClosedLoopEngine(
    probeClosedLoopEnvironment(),
  ),
): ClosedLoopStoreSnapshot {
  return {
    running: false,
    starting: false,
    initialResolution: resolution,
    engineChoice: resolution.engine,
    routePreset: "wired",
    coherence: 0.6,
    targetHz: INITIAL_BEAT_HZ,
    lastRr: null,
    log: [],
    error: null,
    choiceNeeded: false,
    bleSession: null,
    serialSession: null,
    liveProjection: null,
    workletTelemetry: null,
    trustFault: null,
    routeAssessment: null,
    workletSharedSab: false,
    multichannelHost: null,
    loopbackCalibration: null,
    outputSinks: [],
    selectedSinkId: "",
    safety: null,
    safetyFirstDecisionMs: null,
    safetyHrMinBpm: 42,
    safetyHrMaxBpm: 115,
  };
}

let snapshot: ClosedLoopStoreSnapshot = buildInitialSnapshot();
/** What the pages show: the snapshot of the last redraw, which lags behind it only by readings. */
let shown: ClosedLoopStoreSnapshot = snapshot;
const listeners = new Set<() => void>();

// Mutable runtime handles owned outside React so active playback survives navigation to /cymatics.
let ws: WebSocket | null = null;
let tone: EntrainmentTone | null = null;
let worklet: ClosedLoopWorkletSession | null = null;
let ingestTimer: ReturnType<typeof setInterval> | null = null;
let workletTimer: ReturnType<typeof setInterval> | null = null;
let safetyRampTimer: ReturnType<typeof setInterval> | null = null;
let clockTimer: ReturnType<typeof setInterval> | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let redrawTimer: ReturnType<typeof setTimeout> | null = null;
let audioClaim: AudioSessionClaim | null = null;
let liveSourceReg: LiveSharedAudioRegistration | null = null;
let wantRunning = false;
let runGeneration = 0;
const blePairing = new ClosedLoopPairing();
const serialPairing = new ClosedLoopPairing();
let tickCount = 0;
let sampleCursor = 0;
let elapsedSeconds = 0;

// Command-generation fence of the open `/ws/closedloop` socket; reset for every new socket.
const commandFence = new ClosedLoopCommandFence();

// Per-transport real-time worklet slot ownership (`0..3`) preventing partial clears or cross-transport clobbering.
const bleOwnedSlots = new Set<number>();
const serialOwnedSlots = new Set<number>();

// Active `/closedloop` mount tokens used to cancel late-resolving browser device choosers after route teardown.
let nextMountToken = 0;
const activeMounts = new Set<number>();

function emit(): void {
  if (redrawTimer) {
    clearTimeout(redrawTimer);
    redrawTimer = null;
  }
  shown = snapshot;
  for (const listener of [...listeners]) listener();
}

function patch(partial: Partial<ClosedLoopStoreSnapshot>): void {
  snapshot = { ...snapshot, ...partial };
  emit();
}

/**
 * Keep a reading and redraw the pages with it at the next turn.
 *
 * A redraw for every reading leaves a slow computer no time for anything else: a click on a link
 * waits behind the redraws of the page it wants to leave.
 */
function patchReading(partial: Partial<ClosedLoopStoreSnapshot>): void {
  snapshot = { ...snapshot, ...partial };
  redrawTimer ??= setTimeout(emit, READING_REDRAW_MS);
}

function clearTimers(): void {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (ingestTimer) {
    clearInterval(ingestTimer);
    ingestTimer = null;
  }
  if (workletTimer) {
    clearInterval(workletTimer);
    workletTimer = null;
  }
  if (clockTimer) {
    clearInterval(clockTimer);
    clockTimer = null;
  }
  if (safetyRampTimer) {
    clearInterval(safetyRampTimer);
    safetyRampTimer = null;
  }
}

/** The light and the state of the supervisor act at once; the other values of a decision are readings. */
function actsAtOnce(decision: ClosedLoopSafetyDecision, shown: ClosedLoopSafetyDecision | null): boolean {
  return decision.optical !== shown?.optical || decision.state !== shown?.state;
}

/** Follow the supervisor haptic scale, ramping the first positive decision instead of jumping. */
function publishSafetyActuator(decision: ClosedLoopSafetyDecision, firstMs: number): void {
  const optical = decision.optical;
  if (typeof optical === "number" && Number.isFinite(optical) && optical > 0) {
    const now = performance.now();
    const dose = safetyDoseDecision({
      engaged: true,
      optical,
      firstDecisionMs: firstMs,
      nowMs: now,
    });
    const target = Math.min(1, Math.max(0, optical));
    const rise = target === 0 ? 0 : dose.opticalScale / target;
    setSafetyHapticScale(Number.isFinite(decision.haptic) ? decision.haptic * rise : 0);
    if (now - firstMs < SAFETY_SUPERVISOR_RAMP_MS) {
      if (!safetyRampTimer) {
        safetyRampTimer = setInterval(() => {
          const current = snapshot.safety;
          const first = snapshot.safetyFirstDecisionMs;
          if (!wantRunning || !current || first === null) {
            if (safetyRampTimer) {
              clearInterval(safetyRampTimer);
              safetyRampTimer = null;
            }
            return;
          }
          publishSafetyActuator(current, first);
        }, 50);
      }
    } else if (safetyRampTimer) {
      clearInterval(safetyRampTimer);
      safetyRampTimer = null;
    }
    return;
  }
  if (safetyRampTimer) {
    clearInterval(safetyRampTimer);
    safetyRampTimer = null;
  }
  const haptic = Number.isFinite(decision.haptic) ? Math.min(1, Math.max(0, decision.haptic)) : 0;
  setSafetyHapticScale(haptic);
}

function disconnectActiveSensors(): void {
  const activeBle = snapshot.bleSession;
  const activeSerial = snapshot.serialSession;
  bleOwnedSlots.clear();
  serialOwnedSlots.clear();
  if (activeBle) {
    void activeBle.disconnect();
  }
  if (activeSerial) {
    void activeSerial.disconnect();
  }
}

function currentClaimActions(): { pause: () => void; stop: () => void } {
  return {
    pause: () => stopClosedLoopSession(),
    stop: () => stopClosedLoopSession(),
  };
}

function publishBarClaim(choice: ClosedLoopEngineChoice): void {
  const title = `Closed-loop · ${closedLoopParadigmLabel(choice)}`;
  const view = { title, playing: true, positionS: elapsedSeconds, durationS: 0 };
  if (audioClaim) {
    audioClaim.update(view, currentClaimActions());
  } else {
    audioClaim = claimAudioSession(view, currentClaimActions(), "/closedloop");
  }
  liveSourceReg?.updateTitle(title);
}

function startElapsedClock(): void {
  // Every way a run ends clears this timer (releaseAudioHandles), so a new run starts without one.
  elapsedSeconds = 0;
  clockTimer = setInterval(() => {
    elapsedSeconds += 1;
    publishBarClaim(snapshot.engineChoice);
  }, CLOCK_TICK_MS);
}

function releaseAudioHandles(sendSocketStop: boolean): void {
  clearTimers();
  if (ws) {
    if (sendSocketStop && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ action: "stop" }));
    }
    ws.onmessage = null;
    try {
      ws.close();
    } catch {
      /* already closing */
    }
    ws = null;
  }
  if (liveSourceReg) {
    liveSourceReg.unregister();
    liveSourceReg = null;
  }
  if (audioClaim) {
    audioClaim.release();
    audioClaim = null;
  }
  if (tone) {
    tone.dispose();
    tone = null;
  }
  sealFlightExport();
  rmssdBaselineMs = null;
  // The haptic scale stays on the trip until the run itself ends. This teardown
  // closes audio handles and must not restore the open-loop scale on its own.
  if (worklet) {
    const closing = worklet;
    worklet = null;
    void closing.dispose();
  }
}

function applyBeat(hz: number): void {
  tone?.setBeat(hz);
  tickCount += 1;
  patch({
    targetHz: hz,
    log: [{ targetHz: hz, at: tickCount }, ...snapshot.log].slice(0, MAX_LOG),
  });
}

/**
 * End the run the server stopped (a remote stop, or a stop that raced a dispatch).
 * Nothing is sent back. Paired sensors stay paired while a `/closedloop` page shows them, and are
 * released when no page is mounted, as an idle store always does.
 */
function endRunStoppedByServer(): void {
  wantRunning = false;
  runGeneration += 1;
  commandFence.reset();
  releaseAudioHandles(false);
  setSafetyHapticScale(1);
  const keepSensors = activeMounts.size > 0;
  if (!keepSensors) {
    blePairing.cancel();
    serialPairing.cancel();
    disconnectActiveSensors();
  }
  patch({
    starting: false,
    running: false,
    safety: null,
    safetyFirstDecisionMs: null,
    multichannelHost: null,
    ...(keepSensors
      ? {}
      : { bleSession: null, serialSession: null, choiceNeeded: false, liveProjection: null }),
  });
}

function handleFrequencyUpdate(msg: ClosedLoopMessage): void {
  const proposal = msg as { target_hz: number; command_generation?: unknown };
  const decision = commandFence.proposed(
    proposal.target_hz,
    proposal.command_generation,
    wantRunning,
  );
  if (decision.kind === "apply") {
    applyBeat(decision.targetHz);
  } else if (decision.kind === "acknowledge" && ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(decision.request));
  }
}

function handleServerMessage(msg: ClosedLoopMessage): void {
  if (msg.type === "started") {
    commandFence.started((msg as { command_generation?: unknown }).command_generation, wantRunning);
  } else if (msg.type === "stopped") {
    endRunStoppedByServer();
  } else if (msg.type === "command_ack") {
    const hz = commandFence.acknowledged(msg as Readonly<Record<string, unknown>>, wantRunning);
    if (hz !== null) applyBeat(hz);
  } else if (msg.type === "frequency_update") {
    handleFrequencyUpdate(msg);
  } else if (msg.type === "ingested" || msg.type === "adaptation") {
    const rrMs = (msg as { rr_ms?: unknown }).rr_ms;
    const proj = (msg as { projection?: { channels?: ProjectedChannelSummary[] } | null })
      .projection;
    patch({
      choiceNeeded: false,
      ...(typeof rrMs === "number" ? { lastRr: rrMs } : {}),
      ...(proj?.channels?.[0] ? { liveProjection: proj.channels[0] } : {}),
    });
  } else if (socketRefusedForChoice(msg, "PUR-BIOMETRIC")) {
    patch({ choiceNeeded: true });
  } else if (msg.type === "error") {
    showRefusal(msg as ErrorMessage);
  }
}

/** Show a refusal, and end the run when the plan lacks the loop: the server never started it. */
function showRefusal(refusal: ErrorMessage): void {
  // A refused sensor alone leaves the loop running.
  if (refusal.code === "membership_required" && refusal.feature === "tab:biofeedback") {
    stopClosedLoopSession();
  }
  patch({ error: refusal.msg });
}

function tickDemoSocket(): void {
  if (!ws || ws.readyState !== WebSocket.OPEN || snapshot.bleSession || snapshot.serialSession) {
    return;
  }
  tickCount += 1;
  ws.send(
    JSON.stringify({
      action: "demo_ingest",
      coherence: snapshot.coherence,
      step: tickCount,
    }),
  );
}

function connectMacroSocket(expectedRun: number): void {
  // Called only for the wanted run: right after its tone starts, or from its reconnect timer,
  // which releaseAudioHandles clears whenever the run ends.
  const socket = new WebSocket(closedLoopUrl());
  ws = socket;
  commandFence.reset();
  socket.onopen = () => {
    if (ws !== socket || !wantRunning || expectedRun !== runGeneration) return;
    socket.send(
      JSON.stringify(
        snapshot.bleSession || snapshot.serialSession
          ? { action: "start", command_generation: true }
          : { action: "start", demo: true, command_generation: true },
      ),
    );
    patch({ running: true, starting: false });
    if (!ingestTimer) {
      ingestTimer = setInterval(tickDemoSocket, INGEST_INTERVAL_MS);
    }
  };
  socket.onmessage = (e: MessageEvent) => {
    if (ws !== socket) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(String(e.data));
    } catch {
      return;
    }
    if (parsed && typeof parsed === "object") {
      handleServerMessage(parsed as ClosedLoopMessage);
    }
  };
  socket.onerror = () => {
    if (ws !== socket) return;
    patch({ error: "Connection error" });
  };
  socket.onclose = () => {
    if (ws !== socket) return;
    if (ingestTimer) {
      clearInterval(ingestTimer);
      ingestTimer = null;
    }
    ws = null;
    if (wantRunning && expectedRun === runGeneration) {
      patch({ running: false, starting: true });
      reconnectTimer = setTimeout(() => connectMacroSocket(expectedRun), RECONNECT_MS);
    } else {
      patch({ running: false, starting: false });
    }
  };
}

interface SealedFlightEntry {
  ts_ms: number;
  state: number;
  reason: number;
  optical_scale: number;
  audio_scale: number;
  haptic_scale: number;
  prev_hash: string;
  entry_hash: string;
}

let flightEntries: SealedFlightEntry[] = [];
let rmssdBaselineMs: number | null = null;

function noteRmssdBaseline(rmssdMs: number | null): number | null {
  if (rmssdMs === null || !Number.isFinite(rmssdMs)) return rmssdBaselineMs;
  rmssdBaselineMs = rmssdBaselineMs === null ? rmssdMs : rmssdBaselineMs * 0.9 + rmssdMs * 0.1;
  return rmssdBaselineMs;
}

function rememberFlightEntry(
  entry: {
    tsMs?: number;
    state?: number;
    reason?: number;
    optical?: number;
    audio?: number;
    haptic?: number;
    prevHash?: string;
    entryHash?: string;
  } | null | undefined,
): void {
  if (!entry || typeof entry.entryHash !== "string" || typeof entry.prevHash !== "string") return;
  const ts = Number(entry.tsMs);
  if (!Number.isFinite(ts)) return;
  const cutoff = ts - 60_000;
  flightEntries = flightEntries.filter((item) => item.ts_ms >= cutoff);
  if (flightEntries.length === 1500) flightEntries.shift();
  flightEntries.push({
    ts_ms: ts,
    state: Number(entry.state) || 0,
    reason: Number(entry.reason) || 0,
    optical_scale: Number(entry.optical),
    audio_scale: Number(entry.audio),
    haptic_scale: Number(entry.haptic),
    prev_hash: entry.prevHash,
    entry_hash: entry.entryHash,
  });
}

function sealFlightExport(): void {
  if (flightEntries.length === 0 || typeof fetch !== "function") {
    flightEntries = [];
    return;
  }
  const entries = flightEntries;
  flightEntries = [];
  const body = {
    schema: "fluctara.safety-flight-record.v1",
    entries,
    window_anchor_hash: entries[0]?.entry_hash ?? "",
    head_hash: entries[entries.length - 1]?.entry_hash ?? "",
    chain_anchor_hash: entries[0]?.prev_hash ?? "",
  };
  void fetch("/api/v1/closedloop/safety-flight", {
    method: "POST",
    credentials: "include",
    // A cookie session's mutating request must echo the CSRF cookie, or the export is refused.
    headers: { "content-type": "application/json", "X-CSRF-Token": csrfToken() ?? "" },
    body: JSON.stringify(body),
  }).catch(() => undefined);
}

function publishSafety(input: {
  hrBpm: number | null;
  eegPeakUv?: number | null;
  rmssdMs?: number | null;
  signalQuality?: number | null;
}): void {
  const session = worklet;
  if (!session) return;
  const rmssdMs = presentSafetySample(input.rmssdMs);
  session.evaluateSafety(
    closedLoopSafetyObservation({
      nowMs: 0,
      hrBpm: input.hrBpm,
      eegPeakUv: input.eegPeakUv ?? null,
      rmssdMs,
      rmssdBaselineMs: noteRmssdBaseline(rmssdMs),
      signalQuality: presentSafetySample(input.signalQuality),
      hrMinBpm: snapshot.safetyHrMinBpm,
      hrMaxBpm: snapshot.safetyHrMaxBpm,
    }),
  );
}

function pumpWorkletSensors(session: ClosedLoopWorkletSession): void {
  if (!snapshot.bleSession && !snapshot.serialSession) {
    const step = closedLoopDemoStep(snapshot.engineChoice, sampleCursor, snapshot.coherence);
    sampleCursor = step.cursor;
    if (step.rrMs !== null) patchReading({ lastRr: step.rrMs });
    if (step.ingest) session.ingestSamples(step.ingest);
    publishSafety(step.safety);
  }
  const snap = session.readTelemetry();
  if (snap !== snapshot.workletTelemetry) {
    patchReading({ workletTelemetry: snap });
  }
}

/** Register an active `/closedloop` route mount so pending hardware choosers abort on unmount. */
export function registerClosedLoopPageMount(): number {
  watchWithdrawals();
  nextMountToken += 1;
  activeMounts.add(nextMountToken);
  if (!wantRunning && !snapshot.running && !snapshot.bleSession && !snapshot.serialSession) {
    const resolved = resolveInitialClosedLoopEngine(probeClosedLoopEnvironment());
    patch({
      initialResolution: resolved,
      engineChoice: resolved.engine,
    });
  }
  return nextMountToken;
}

/**
 * Notify the store that a `/closedloop` page instance unmounted.
 * Running playback persists across navigation (for example to `/cymatics`) until explicit Stop or
 * sign-out; idle unpaired/paired sensors without an active session disconnect cleanly, and any
 * still-pending browser chooser opened from this mount disconnects immediately upon resolving.
 */
export function unregisterClosedLoopPageMount(mountToken: number): void {
  activeMounts.delete(mountToken);
  blePairing.cancel(mountToken);
  serialPairing.cancel(mountToken);
  if (!wantRunning && !snapshot.running) {
    if (snapshot.bleSession || snapshot.serialSession) {
      disconnectActiveSensors();
      patch({ bleSession: null, serialSession: null, choiceNeeded: false, liveProjection: null });
    }
  }
}

/** Update target/demo coherence setting (`0..1`). */
export function setClosedLoopCoherence(coherence: number): void {
  patch({ coherence });
}

/** Select the actuation engine; switches local worklet paradigms live without clicks when running. */
export function selectClosedLoopParadigm(nextMode: ClosedLoopEngineChoice): void {
  // A run is bound to its transport: the server macro and the local worklet cannot be swapped
  // while one is starting or running, only the worklet's own paradigms can.
  if (wantRunning && (nextMode === "server_macro") !== (snapshot.engineChoice === "server_macro")) {
    return;
  }
  patch({ engineChoice: nextMode });
  if (worklet && nextMode !== "server_macro") {
    // A worklet exists only while its run is wanted; every stop disposes it.
    worklet.setMode(nextMode);
    publishBarClaim(nextMode);
  }
}

/** Select the audio output route preset and recompute the Tier-1 route assessment if running. */
export function selectClosedLoopRoutePreset(preset: ClosedLoopRoutePreset): void {
  patch({ routePreset: preset });
  if (worklet) {
    const assessment = worklet.updateRouteProfile(resolveClosedLoopRouteProfile(preset, activeOutputSink()));
    patch({ routeAssessment: assessment });
  }
}

/** Pin a concrete output sink for the wired route and re-assess the running worklet route. */
export function selectClosedLoopOutputSink(sinkId: string): void {
  patch({ selectedSinkId: sinkId });
  if (worklet) {
    const assessment = worklet.updateRouteProfile(
      resolveClosedLoopRouteProfile(snapshot.routePreset, activeOutputSink()),
    );
    patch({ routeAssessment: assessment });
  }
}

/**
 * Record the account's saved acoustic loopback calibration (`null` when it has none).
 * A calibrated concrete sink becomes the chosen sink when none is chosen yet.
 */
export function setClosedLoopLoopbackCalibration(
  calibration: AudioLoopbackComponent | null,
): void {
  patch({
    loopbackCalibration: calibration,
    selectedSinkId: sinkChosenOnCalibration(snapshot.selectedSinkId, calibration?.output_sink_id),
  });
}

/**
 * Record the browser's current output sinks and keep the chosen sink valid.
 * The chosen sink stays while it is still listed; otherwise the calibrated sink, then the first
 * concrete sink, is chosen, or none when no concrete sink is listed.
 */
export function setClosedLoopOutputSinks(sinks: readonly AudioOutputSinkInfo[]): void {
  patch({
    outputSinks: [...sinks],
    selectedSinkId: chooseClosedLoopOutputSink(
      sinks,
      snapshot.selectedSinkId,
      snapshot.loopbackCalibration?.output_sink_id,
    ),
  });
}

/** Clear a latched worklet trust-gate fault and re-arm the real-time worklet trust gate. */
export function resetClosedLoopTrustGate(): void {
  patch({ trustFault: null });
  worklet?.resetTrust();
}

/** Replace the person's heart-rate comfort bounds used by the next safety tick. */
export function setClosedLoopSafetyHrBounds(hrMinBpm: number, hrMaxBpm: number): void {
  patch({ safetyHrMinBpm: hrMinBpm, safetyHrMaxBpm: hrMaxBpm });
}

/** Immediate optical cutoff. Audio and haptic start the grounding ramp. */
export function manualClosedLoopSafetyStop(): void {
  worklet?.manualSafetyStop(performance.now());
}

/** Resume only after the grounding ramp has finished. */
export function confirmClosedLoopSafetyResume(): void {
  worklet?.confirmSafetyResume(true, performance.now());
}

/** Erase the flight ring the running worklet recorded. */
export function eraseClosedLoopSafetyFlight(): void {
  worklet?.eraseSafetyFlight();
  flightEntries = [];
}

/**
 * The biometric choice was withdrawn: cut the light, erase the flight ring before the teardown
 * could seal it, end the run (audio ramps down, sensors are released) and drop the readings.
 */
function forgetBiometricRun(): void {
  manualClosedLoopSafetyStop();
  eraseClosedLoopSafetyFlight();
  stopClosedLoopSession();
  patch({ choiceNeeded: true, lastRr: null, workletTelemetry: null });
}

let watchingWithdrawals = false;

/** Listen, once per tab, for a withdrawal of the biometric choice made in any tab. */
function watchWithdrawals(): void {
  if (watchingWithdrawals) return;
  watchingWithdrawals = true;
  onWithdrawal("PUR-BIOMETRIC", forgetBiometricRun);
}

/**
 * Start a closed-loop session.
 * Local WebAssembly AudioWorklet modes execute entirely on-device with zero `/ws/closedloop`
 * dependency and register a persistent live `AnalyserNode` for `/cymatics`; `server_macro`
 * starts the live binaural tone and opens `/ws/closedloop`.
 */
export async function startClosedLoopSession(): Promise<void> {
  watchWithdrawals();
  if (wantRunning) {
    return;
  }
  const myRun = ++runGeneration;
  const choice = snapshot.engineChoice;
  wantRunning = true;
  tickCount = 0;
  sampleCursor = 0;
  patch({
    starting: true,
    running: false,
    error: null,
    choiceNeeded: false,
    trustFault: null,
    liveProjection: null,
    log: [],
    safety: null,
    safetyFirstDecisionMs: null,
  });
  if (choice !== "server_macro") setSafetyHapticScale(0);

  if (choice !== "server_macro") {
    const profile = resolveClosedLoopRouteProfile(snapshot.routePreset, activeOutputSink());
    try {
      const session = await startClosedLoopWorkletSession({
        mode: choice,
        volume: 0.45,
        sinkId: profile.sinkId,
        sinkLabel: profile.sinkLabel,
        transportKind: profile.transportKind,
        outputLatencyOverrideMs: profile.outputLatencyOverrideMs,
        loopbackCalibration: snapshot.loopbackCalibration,
        onTelemetry: (snap) => {
          if (worklet === session) patchReading({ workletTelemetry: snap });
        },
        onTrustFault: (fault) => {
          if (worklet === session) patch({ trustFault: fault });
        },
        onStopped: () => {
          if (worklet !== session) return;
          stopClosedLoopSession();
        },
        onSafety: (decision) => {
          if (worklet !== session) return;
          const positive =
            typeof decision.optical === "number" &&
            Number.isFinite(decision.optical) &&
            decision.optical > 0;
          // A trip is already dark. The ramp clock starts at the first positive decision
          // so a later clear reading cannot jump from 0 to the supervisor scale.
          const first = snapshot.safetyFirstDecisionMs ?? (positive ? performance.now() : null);
          const show = actsAtOnce(decision, snapshot.safety) ? patch : patchReading;
          show({ safety: decision, safetyFirstDecisionMs: first });
          publishSafetyActuator(decision, first ?? performance.now());
          rememberFlightEntry(decision.flightEntry);
        },
        onRouteAssessmentChange: (updated) => {
          // A device listing may resolve before the session promise returns.
          if (worklet && worklet === session) patch({ routeAssessment: updated });
        },
      });
      if (!wantRunning || myRun !== runGeneration) {
        void session.dispose();
        return;
      }
      worklet = session;
      // The route and paradigm may have changed while the worklet was starting; bring it level.
      const current = resolveClosedLoopRouteProfile(snapshot.routePreset, activeOutputSink());
      const assessment = sameRouteProfile(current, profile)
        ? session.routeAssessment()
        : session.updateRouteProfile(current);
      if (snapshot.engineChoice !== choice) {
        // selectClosedLoopParadigm refuses the server macro while this run is wanted, so the
        // choice made meanwhile is always one of the worklet's own paradigms.
        session.setMode(snapshot.engineChoice as Exclude<ClosedLoopEngineChoice, "server_macro">);
      }
      patch({
        starting: false,
        running: true,
        workletSharedSab: session.usesSharedArrayBuffer,
        routeAssessment: assessment,
        multichannelHost: session.multichannelHost ?? null,
      });
      const title = `Closed-loop · ${closedLoopParadigmLabel(snapshot.engineChoice)}`;
      if (session.analyser) {
        liveSourceReg = registerLiveSharedAudioSource({
          slotId: "closedloop-live",
          title,
          analyser: session.analyser,
          readClock: () => session.readAudioClock?.() ?? null,
        });
      }
      startElapsedClock();
      publishBarClaim(snapshot.engineChoice);
      workletTimer = setInterval(() => pumpWorkletSensors(session), WORKLET_PUMP_MS);
    } catch (err) {
      if (myRun !== runGeneration) return;
      wantRunning = false;
      setSafetyHapticScale(1);
      patch({
        starting: false,
        running: false,
        safety: null,
        safetyFirstDecisionMs: null,
        error: failureText(err, "Could not start WebAssembly AudioWorklet engine"),
      });
    }
    return;
  }

  // Server-macro path: start live binaural tone + open authenticated /ws/closedloop socket.
  patch({
    workletTelemetry: null,
    trustFault: null,
    routeAssessment: null,
  });
  const createdTone = createEntrainmentTone(CLOSEDLOOP_CARRIER_HZ, snapshot.targetHz);
  tone = createdTone;
  try {
    await createdTone?.start(0.4);
  } catch (err) {
    createdTone?.dispose();
    if (tone === createdTone) tone = null;
    if (myRun !== runGeneration) return;
    wantRunning = false;
    setSafetyHapticScale(1);
    patch({
      starting: false,
      running: false,
      safety: null,
      safetyFirstDecisionMs: null,
      error: failureText(err, "Could not start entrainment audio"),
    });
    return;
  }
  if (!wantRunning || myRun !== runGeneration) {
    // The stop that ended this run already released the tone; a newer run may own `tone` now.
    createdTone?.dispose();
    return;
  }
  patch({ multichannelHost: createdTone?.multichannelHost ?? null });
  const title = `Closed-loop · ${closedLoopParadigmLabel(choice)}`;
  if (createdTone?.analyser) {
    liveSourceReg = registerLiveSharedAudioSource({
      slotId: "closedloop-live",
      title,
      analyser: createdTone.analyser,
      readClock: () => createdTone.readAudioClock?.() ?? null,
    });
  }
  startElapsedClock();
  publishBarClaim(choice);
  connectMacroSocket(myRun);
}

/**
 * Stop any active closed-loop session, dispose audio and WebSocket handles, disconnect paired
 * sensors, cancel pending hardware choosers, unregister the live cymatics analyser, and release
 * the persistent audio bar claim.
 */
export function stopClosedLoopSession(): void {
  wantRunning = false;
  runGeneration += 1;
  blePairing.cancel();
  serialPairing.cancel();
  commandFence.reset();
  releaseAudioHandles(true);
  setSafetyHapticScale(1);
  disconnectActiveSensors();
  patch({
    starting: false,
    running: false,
    safety: null,
    safetyFirstDecisionMs: null,
    multichannelHost: null,
    bleSession: null,
    serialSession: null,
    choiceNeeded: false,
    liveProjection: null,
  });
}

/** Pair a Web Bluetooth heart-rate sensor with per-transport slot tracking and safe chooser guards. */
export async function pairClosedLoopBleSensor(mountToken: number): Promise<void> {
  patch({ error: null });
  if (!activeMounts.has(mountToken)) return;
  const nav = navigator as unknown as { bluetooth?: NavigatorBluetoothLike };
  if (!nav.bluetooth) {
    patch({ error: "Web Bluetooth is not available in this browser" });
    return;
  }
  const transport = nav.bluetooth;
  let attached: BrowserSensorSession | null = null;
  await blePairing.pair(
    mountToken,
    (signal) => connectBleHeartRateSensor({
      signal,
      bluetooth: transport,
      streamId: "ble.hr",
      onFrame: (frame, parsed) => {
        if (!attached || snapshot.bleSession !== attached) return;
        const latestRr =
          parsed.rrIntervalsMs.at(-1) ??
          (parsed.heartRateBpm > 0 ? 60000 / parsed.heartRateBpm : null);
        if (latestRr !== null) patch({ lastRr: latestRr });
        const heartRate = presentSafetySample(parsed.heartRateBpm);
        publishSafety({
          hrBpm: heartRate === 0 ? null : heartRate,
          rmssdMs: rmssdFromRrIntervals(parsed.rrIntervalsMs),
          signalQuality: signalQualityFromAnnotations(frame.quality),
        });
        bleOwnedSlots.add(2);
        for (const slotIdx of inferWorkletSlotsForFrame(frame)) {
          bleOwnedSlots.add(slotIdx);
        }
        worklet?.ingestSignalFrame(frame);
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ action: "ingest", frame }));
        }
      },
    }),
    () => {
      const previous = snapshot.bleSession;
      if (previous) patch({ bleSession: null });
      for (const slot of bleOwnedSlots) {
        if (!serialOwnedSlots.has(slot)) worklet?.unplugSlot(slot);
      }
      bleOwnedSlots.clear();
      return previous;
    },
    (session) => {
      attached = session;
      bleOwnedSlots.add(2);
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ action: "start", command_generation: true }));
      }
      patch({ bleSession: session });
    },
    (err) => patch({ error: failureText(err, "Could not connect BLE sensor") }),
  );
}

/** Unplug the active Web Bluetooth sensor, releasing only worklet slots not held by WebSerial. */
export async function unplugClosedLoopBleSensor(): Promise<void> {
  blePairing.cancel();
  const current = snapshot.bleSession;
  if (!current) return;
  // A paired strap always owns slot 2 (its interval), so this set is never empty here.
  const owned = new Set(bleOwnedSlots);
  bleOwnedSlots.clear();
  patch({ bleSession: null, choiceNeeded: false, liveProjection: null });
  for (const slotIdx of owned) {
    if (!serialOwnedSlots.has(slotIdx)) {
      worklet?.unplugSlot(slotIdx);
    }
  }
  try {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ action: "unplug_sensor", stream_id: current.streamId }));
      if (!snapshot.serialSession) {
        ws.send(JSON.stringify({ action: "start", demo: true, command_generation: true }));
      }
    }
  } finally {
    await current.disconnect();
  }
}

/** Pair a WebSerial NDJSON sensor with per-transport slot tracking (`0..3`) and safe chooser guards. */
export async function pairClosedLoopSerialSensor(mountToken: number): Promise<void> {
  patch({ error: null });
  if (!activeMounts.has(mountToken)) return;
  const nav = navigator as unknown as { serial?: NavigatorSerialLike };
  if (!nav.serial) {
    patch({ error: "Web Serial is not available in this browser" });
    return;
  }
  const transport = nav.serial;
  let attached: BrowserSensorSession | null = null;
  await serialPairing.pair(
    mountToken,
    (signal) => connectSerialNdjsonSensor({
      signal,
      serial: transport,
      streamId: "serial.biosignal",
      onFrame: (frame) => {
        if (!attached || snapshot.serialSession !== attached) return;
        for (const slotIdx of inferWorkletSlotsForFrame(frame)) {
          serialOwnedSlots.add(slotIdx);
        }
        worklet?.ingestSignalFrame(frame);
        publishSafety({
          ...frameSafetyInputs(frame),
          signalQuality: signalQualityFromAnnotations(frame.quality),
        });
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ action: "ingest", frame }));
        }
      },
      onError: (err) => {
        if (attached && snapshot.serialSession === attached) {
          patch({ error: err.message });
        }
      },
    }),
    () => {
      const previous = snapshot.serialSession;
      if (previous) patch({ serialSession: null });
      for (const slot of serialOwnedSlots) {
        if (!bleOwnedSlots.has(slot)) worklet?.unplugSlot(slot);
      }
      serialOwnedSlots.clear();
      return previous;
    },
    (session) => {
      attached = session;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ action: "start", command_generation: true }));
      }
      patch({ serialSession: session });
    },
    (err) => patch({ error: failureText(err, "Could not connect WebSerial sensor") }),
  );
}

/** Unplug the active WebSerial sensor, releasing every owned slot (`0..3`) not held by BLE. */
export async function unplugClosedLoopSerialSensor(): Promise<void> {
  serialPairing.cancel();
  const current = snapshot.serialSession;
  if (!current) return;
  const owned = new Set(serialOwnedSlots);
  serialOwnedSlots.clear();
  patch({ serialSession: null, choiceNeeded: false, liveProjection: null });
  for (const slotIdx of owned) {
    if (!bleOwnedSlots.has(slotIdx)) {
      worklet?.unplugSlot(slotIdx);
    }
  }
  try {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ action: "unplug_sensor", stream_id: current.streamId }));
      if (!snapshot.bleSession) {
        ws.send(JSON.stringify({ action: "start", demo: true, command_generation: true }));
      }
    }
  } finally {
    await current.disconnect();
  }
}

/** Reset the persistent closed-loop store completely (for sign-out cleanup and unit tests). */
export function resetClosedLoopStore(options?: { preserveMounts?: boolean }): void {
  stopClosedLoopSession();
  if (!options?.preserveMounts) {
    activeMounts.clear();
  }
  snapshot = buildInitialSnapshot();
  emit();
}

// Clear persistent closed-loop audio, sensors, and measured readings whenever the account logs out or switches.
onAudioSessionsEnded(() => {
  resetClosedLoopStore({ preserveMounts: true });
});

function subscribeClosedLoopStore(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getClosedLoopSnapshot(): ClosedLoopStoreSnapshot {
  return shown;
}

const SERVER_SNAPSHOT = buildInitialSnapshot({
  engine: "server_macro",
  localWasmCapable: false,
  tier1Qualified: false,
  tier1QualificationNote: null,
  fallbackReason:
    "Server macro fallback: cross-origin isolation (COOP/COEP) is not active in this browser context.",
});

/** Subscribe a React component to the persistent closed-loop session store. */
export function useClosedLoopStore(): ClosedLoopStoreSnapshot {
  return useSyncExternalStore(
    subscribeClosedLoopStore,
    getClosedLoopSnapshot,
    () => SERVER_SNAPSHOT,
  );
}
