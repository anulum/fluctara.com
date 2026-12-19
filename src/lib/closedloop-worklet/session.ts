// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Audio graph lifetime, sensor ingestion and live route changes

import { createDiscreteMultichannelHost, type ManagedDiscreteMultichannelHost } from "../audio-graph";
import {
  bindContextOutputSink,
  isConcreteAudioSinkId,
  listAudioOutputSinks,
} from "../loopback-calibration";
import type { ClosedLoopSafetyObservation } from "../safety-actuator";
import type { SignalFrameV1 } from "../sensor-bus";
import { readAudioContextClock, type AudioClockSnapshot } from "../visual-dose";
import type {
  ClosedLoopWorkletMode,
  RealtimePacketQuality,
  AudioRouteAssessment,
  WorkletAudioNodeLike,
  WorkletAudioContextLike,
  AudioWorkletNodeConstructorLike,
  ClosedLoopWorkletSessionOptions,
  SspeSlotConfig,
  ClosedLoopWorkletSession,
} from "./contracts";
import { loadClosedLoopWasmModule, ensureWorkletModuleRegistered } from "./loader";
import { qualityCode, createSensorSampleRingBuffer, inferWorkletSlotForMeasure } from "./ring";
import { isPositiveFinite, assessAudioRouteLatency, applyLatencyOverride } from "./route";
import { createClosedLoopTelemetryReader, attachTelemetry } from "./telemetry";

/** Registered AudioWorkletProcessor identifier inside public/closedloop-worklet.js. */
export const CLOSEDLOOP_WORKLET_PROCESSOR_NAME = "fluctara-closedloop-worklet-v1" as const;

const DECLICK_RAMP_SECONDS = 0.012;

function resolveDefaultContext(): WorkletAudioContextLike {
  const g = globalThis as unknown as {
    AudioContext?: new () => WorkletAudioContextLike;
    webkitAudioContext?: new () => WorkletAudioContextLike;
  };
  const Ctor = g.AudioContext ?? g.webkitAudioContext;
  if (!Ctor) {
    throw new Error("Web Audio API is not available in this browser");
  }
  return new Ctor();
}

function resolveDefaultWorkletNodeCtor(): AudioWorkletNodeConstructorLike {
  const g = globalThis as unknown as { AudioWorkletNode?: AudioWorkletNodeConstructorLike };
  if (!g.AudioWorkletNode) {
    throw new Error("AudioWorkletNode is not available in this browser");
  }
  return g.AudioWorkletNode;
}

/**
 * Start a sub-5 ms `fluctara-wasm` `AudioWorklet` closed-loop session with dichotic L/R routing.
 *
 * @param options Session configuration, initial paradigm, route metadata, and optional DI hooks.
 * @returns Active closed-loop worklet session controller.
 */
export async function startClosedLoopWorkletSession(
  options: ClosedLoopWorkletSessionOptions = {},
): Promise<ClosedLoopWorkletSession> {
  const WorkletCtor = options.WorkletNodeCtor ?? resolveDefaultWorkletNodeCtor();
  const ownsContext = !options.context;
  const context = options.context ?? resolveDefaultContext();
  const worklet = context.audioWorklet;

  if (!worklet) {
    if (ownsContext && context.state !== "closed") await context.close();
    throw new Error("AudioWorklet is not supported on this AudioContext");
  }

  let wasmModule: WebAssembly.Module;
  try {
    wasmModule = options.wasmModule ?? (await loadClosedLoopWasmModule(options.fetcher));
    await ensureWorkletModuleRegistered(context, worklet, options.fetcher);
  } catch (err) {
    if (ownsContext && context.state !== "closed") await context.close();
    throw err;
  }

  let sinkRevision = 0;
  let bindingPending = false;
  let activeSinkId: string | null = null;
  if (isConcreteAudioSinkId(options.sinkId)) {
    const binding = await bindContextOutputSink(context, options.sinkId);
    if (binding.bound && binding.sinkId) {
      activeSinkId = binding.sinkId;
    }
  } else if (isConcreteAudioSinkId(context.sinkId)) {
    activeSinkId = context.sinkId.trim();
  }

  let sinkLabel = options.sinkLabel ?? null;
  let transportKind = options.transportKind ?? null;
  let latencyOverrideMs = options.outputLatencyOverrideMs ?? null;
  const initialLoopbackMs = options.calibratedLoopbackMs ?? undefined;
  let calibratedLoopbackMs: number | null =
    (!isConcreteAudioSinkId(options.sinkId) || activeSinkId !== null) && isPositiveFinite(initialLoopbackMs)
    ? initialLoopbackMs
    : null;
  let loopbackCalibration = options.loopbackCalibration ?? null;

  const computeAssessment = (): AudioRouteAssessment => {
    const effectiveSinkId =
      typeof context.sinkId === "string"
        ? (isConcreteAudioSinkId(context.sinkId) && context.sinkId.trim() === activeSinkId
            ? activeSinkId
            : null)
        : activeSinkId;
    if (effectiveSinkId !== activeSinkId) calibratedLoopbackMs = null;
    const probed = assessAudioRouteLatency({
      baseLatencyS: context.baseLatency,
      outputLatencyS: context.outputLatency,
      sampleRateHz: context.sampleRate,
      maxChannelCount: context.destination.maxChannelCount,
      sinkId: effectiveSinkId,
      sinkLabel,
      transportKind,
      sensorLatencyMs: 4,
      calibratedLoopbackMs,
      loopbackCalibration,
    });
    return applyLatencyOverride(probed, latencyOverrideMs, calibratedLoopbackMs);
  };

  let currentAssessment = computeAssessment();
  const ring = options.disableSharedRing ? null : createSensorSampleRingBuffer();
  const telemetryReader = options.disableSharedRing ? null : createClosedLoopTelemetryReader();

  const programUtf8 =
    typeof options.compiledProgramJson === "string" && options.compiledProgramJson.length > 0
      ? new TextEncoder().encode(options.compiledProgramJson)
      : undefined;

  const node = new WorkletCtor(context, CLOSEDLOOP_WORKLET_PROCESSOR_NAME, {
    numberOfInputs: 0,
    numberOfOutputs: 1,
    outputChannelCount: [2],
    processorOptions: {
      wasmModule,
      mode: options.mode ?? "sws_plas",
      outputLatencyMs: currentAssessment.outputLatencyMs,
      isBluetoothA2dp: currentAssessment.isBluetoothA2dp,
      latencyMeasured: currentAssessment.latencyMeasured,
      sensorRingSab: ring?.buffer,
      telemetrySab: telemetryReader?.buffer,
      programUtf8,
      reportEveryQuanta: 18,
      // The audio thread posts telemetry only when no shared seqlock carries it.
      postPortTelemetry: telemetryReader === null,
    },
  });

  // Dichotic ChannelRouteV1 diagonal trim: splitter -> independent L/R GainNodes -> merger -> master
  // (never StereoPannerNode, preserving strict ear isolation for binaural 40 Hz PAC and RSA beats).
  const splitter = context.createChannelSplitter(2);
  const leftTrim = context.createGain();
  const rightTrim = context.createGain();
  const merger = context.createChannelMerger(2);
  const master = context.createGain();

  leftTrim.gain.value = Math.min(1, Math.max(0, options.leftGain ?? 1));
  rightTrim.gain.value = Math.min(1, Math.max(0, options.rightGain ?? 1));
  const targetVolume = Math.min(1, Math.max(0, options.volume ?? 0.45));
  master.gain.value = 0;

  node.connect(splitter);
  splitter.connect(leftTrim, 0, 0);
  splitter.connect(rightTrim, 1, 0);
  leftTrim.connect(merger, 0, 0);
  rightTrim.connect(merger, 0, 1);
  merger.connect(master);
  master.connect(context.destination);
  let analyser: AnalyserNode | null = null;
  if (typeof context.createAnalyser === "function") {
    analyser = context.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.6;
    master.connect(analyser as unknown as WorkletAudioNodeLike);
  }

  if (context.state === "suspended") {
    await context.resume();
  }
  const now = context.currentTime;
  if (master.gain.setValueAtTime && master.gain.linearRampToValueAtTime) {
    master.gain.setValueAtTime(0, now);
    master.gain.linearRampToValueAtTime(targetVolume, now + DECLICK_RAMP_SECONDS);
  } else {
    master.gain.value = targetVolume;
  }

  const telemetry = attachTelemetry(node, telemetryReader, options);
  let disposed = false;
  let discreteTapSplitter: ChannelSplitterNode | null = null;
  let discreteTapLeft: GainNode | null = null;
  let discreteTapRight: GainNode | null = null;

  const releaseDiscreteTaps = () => {
    if (discreteTapSplitter) {
      try {
        (master as unknown as AudioNode).disconnect(discreteTapSplitter);
      } catch {
        // Ignore already-disconnected tap.
      }
      try {
        discreteTapSplitter.disconnect();
      } catch {
        // Ignore already-disconnected splitter.
      }
    }
    try {
      discreteTapLeft?.disconnect();
    } catch {
      // Ignore already-disconnected left tap.
    }
    try {
      discreteTapRight?.disconnect();
    } catch {
      // Ignore already-disconnected right tap.
    }
    discreteTapSplitter = null;
    discreteTapLeft = null;
    discreteTapRight = null;
  };

  const nativeContext = context as unknown as Partial<AudioContext>;
  let multichannelHost: ManagedDiscreteMultichannelHost | null = null;
  if (
    typeof nativeContext.createChannelSplitter === "function" &&
    typeof nativeContext.createChannelMerger === "function" &&
    typeof nativeContext.createGain === "function" &&
    nativeContext.destination
  ) {
    const baseCtx = nativeContext as BaseAudioContext;
    const ensureTaps = (): readonly [GainNode, GainNode] => {
      if (discreteTapLeft && discreteTapRight) {
        return [discreteTapLeft, discreteTapRight];
      }
      const tapSplit = baseCtx.createChannelSplitter(2);
      tapSplit.channelCountMode = "explicit";
      tapSplit.channelInterpretation = "discrete";
      const tapL = baseCtx.createGain();
      const tapR = baseCtx.createGain();
      tapL.gain.value = 1;
      tapR.gain.value = 1;
      (master as unknown as AudioNode).connect(tapSplit);
      tapSplit.connect(tapL, 0);
      tapSplit.connect(tapR, 1);
      discreteTapSplitter = tapSplit;
      discreteTapLeft = tapL;
      discreteTapRight = tapR;
      return [tapL, tapR];
    };
    multichannelHost = createDiscreteMultichannelHost({
      context: baseCtx,
      getLeftNode: () => (disposed ? null : ensureTaps()[0]),
      getRightNode: () => (disposed ? null : ensureTaps()[1]),
      disconnectStereo: () => {
        try {
          (master as unknown as AudioNode).disconnect(baseCtx.destination);
        } catch {
          // Ignore when master was already disconnected from destination.
        }
      },
      reconnectStereo: () => {
        releaseDiscreteTaps();
        if (!disposed && context.state !== "closed") {
          master.connect(context.destination);
        }
      },
    });
  }

  const pushRouteReassessment = (): AudioRouteAssessment => {
    currentAssessment = computeAssessment();
    if (!disposed) {
      node.port.postMessage({
        type: "route",
        outputLatencyMs: currentAssessment.outputLatencyMs,
        isBluetoothA2dp: currentAssessment.isBluetoothA2dp,
        latencyMeasured: currentAssessment.latencyMeasured,
      });
      options.onRouteAssessmentChange?.(currentAssessment);
    }
    return currentAssessment;
  };

  const handleSinkChange = () => {
    if (disposed) return;
    sinkRevision++;
    bindingPending = false;
    const nextSink = isConcreteAudioSinkId(context.sinkId) ? context.sinkId.trim() : null;
    if (!nextSink || nextSink !== activeSinkId) calibratedLoopbackMs = null;
    activeSinkId = nextSink;
    pushRouteReassessment();
  };

  const handleDeviceChange = () => {
    if (disposed) return;
    const observedSink = activeSinkId;
    const revision = sinkRevision;
    const revoke = () => {
      if (disposed || revision !== sinkRevision) return;
      sinkRevision++;
      activeSinkId = null;
      calibratedLoopbackMs = null;
      pushRouteReassessment();
    };
    if (!observedSink) {
      // A default device can change without exposing a new ID.
      if (calibratedLoopbackMs !== null) revoke();
      return;
    }
    void listAudioOutputSinks()
      .then((sinks) => {
        if (!sinks.some((s) => s.concrete && s.deviceId === observedSink)) revoke();
      })
      .catch(revoke);
  };

  context.addEventListener?.("sinkchange", handleSinkChange);
  const mediaDevicesEvents =
    typeof navigator !== "undefined" ? navigator.mediaDevices : undefined;
  mediaDevicesEvents?.addEventListener?.("devicechange", handleDeviceChange);

  const pushIngestSamples = (input: {
    slotIdx: number;
    samples: readonly number[] | Float64Array;
    sampleRateHz: number;
    clockUncertaintyNs?: number;
    quality?: RealtimePacketQuality;
  }): void => {
    if (disposed || input.samples.length === 0) return;
    const enqueueMs = context.currentTime * 1000;
    if (ring) {
      ring.pushSamples({
        slotIdx: input.slotIdx,
        samples: input.samples,
        sampleRateHz: input.sampleRateHz,
        clockUncertaintyNs: input.clockUncertaintyNs,
        quality: input.quality,
        enqueueMs,
      });
    } else {
      node.port.postMessage({
        type: "ingest",
        slotIdx: input.slotIdx,
        samples: Array.from(input.samples),
        sampleRateHz: input.sampleRateHz,
        clockUncertaintyNs: input.clockUncertaintyNs ?? 0,
        qualityFlagCode: qualityCode(input.quality),
        enqueueMs,
      });
    }
  };

  return {
    usesSharedArrayBuffer: ring !== null && telemetryReader !== null,
    multichannelHost,
    analyser,
    readAudioClock(): AudioClockSnapshot | null {
      if (disposed) return null;
      return readAudioContextClock(context as unknown as BaseAudioContext, true);
    },
    routeAssessment(): AudioRouteAssessment {
      return currentAssessment;
    },
    setMode(mode: ClosedLoopWorkletMode): void {
      if (disposed) return;
      node.port.postMessage({ type: "mode", mode });
    },
    updateRouteProfile(update): AudioRouteAssessment {
      const requested = update.sinkId === undefined
        ? activeSinkId
        : isConcreteAudioSinkId(update.sinkId) ? update.sinkId.trim() : null;
      const changingSink = update.sinkId !== undefined && (requested !== activeSinkId || bindingPending);
      if (changingSink) {
        sinkRevision++;
        bindingPending = requested !== null;
        activeSinkId = null;
        calibratedLoopbackMs = null;
      }
      if (requested && changingSink) {
        const revision = sinkRevision;
        void bindContextOutputSink(context, requested).then((res) => {
          if (disposed || revision !== sinkRevision) return;
          bindingPending = false;
          if (!res.bound || res.sinkId !== requested || context.sinkId !== requested) return;
          activeSinkId = requested;
          calibratedLoopbackMs = null;
          pushRouteReassessment();
        });
      }
      if (update.sinkLabel !== undefined && update.sinkLabel !== sinkLabel) {
        sinkLabel = update.sinkLabel;
        calibratedLoopbackMs = null;
      }
      if (update.transportKind !== undefined && update.transportKind !== transportKind) {
        transportKind = update.transportKind;
        calibratedLoopbackMs = null;
      }
      if (update.outputLatencyOverrideMs !== undefined) {
        latencyOverrideMs = update.outputLatencyOverrideMs;
      }
      if (!bindingPending && !changingSink && update.calibratedLoopbackMs !== undefined) {
        const nextLoopbackMs = update.calibratedLoopbackMs ?? undefined;
        calibratedLoopbackMs = isPositiveFinite(nextLoopbackMs) ? nextLoopbackMs : null;
      }
      if (update.loopbackCalibration !== undefined) {
        loopbackCalibration = update.loopbackCalibration ?? null;
      }
      return pushRouteReassessment();
    },
    ingestSamples: pushIngestSamples,
    evaluateSafety(observation: ClosedLoopSafetyObservation): void {
      if (disposed) return;
      node.port.postMessage({ type: "evaluate_safety", ...observation });
    },
    manualSafetyStop(nowMs: number): void {
      if (disposed) return;
      node.port.postMessage({ type: "manual_safety_stop", nowMs });
    },
    confirmSafetyResume(confirmed: boolean, nowMs: number): void {
      if (disposed) return;
      node.port.postMessage({ type: "confirm_safety_resume", confirmed, nowMs });
    },
    eraseSafetyFlight(): void {
      if (disposed) return;
      node.port.postMessage({ type: "erase_safety_flight" });
    },
    ingestSignalFrame(frame: SignalFrameV1): number[] {
      if (disposed || frame.channels.length === 0 || frame.sample_count <= 0) return [];
      const occupiedSlots = new Set<number>();
      const rateHz = frame.sampling_rate.numerator_hz / Math.max(1, frame.sampling_rate.denominator);
      const hasInvalid = frame.quality.some((q) => q.severity === "invalid");
      const hasWarning = frame.quality.some((q) => q.severity === "warning");
      const quality: RealtimePacketQuality = hasInvalid
        ? "invalid"
        : hasWarning
          ? "warning"
          : "normal";

      const chCount = frame.channels.length;
      const sCount = frame.sample_count;
      for (let chPos = 0; chPos < chCount; chPos += 1) {
        const desc = frame.channels[chPos];
        const slotIdx = inferWorkletSlotForMeasure(desc.measure_id, desc.unit_ucum);
        if (slotIdx === null) continue;
        occupiedSlots.add(slotIdx);
        const chanSamples = new Float64Array(sCount);
        if (frame.layout === "channel_major") {
          const start = chPos * sCount;
          for (let s = 0; s < sCount; s += 1) {
            chanSamples[s] = frame.samples.values[start + s];
          }
        } else {
          for (let s = 0; s < sCount; s += 1) {
            chanSamples[s] = frame.samples.values[s * chCount + chPos];
          }
        }
        pushIngestSamples({
          slotIdx,
          samples: chanSamples,
          sampleRateHz: rateHz,
          clockUncertaintyNs: frame.time.uncertainty_ns,
          quality,
        });
      }
      return [...occupiedSlots].sort((a, b) => a - b);
    },
    configureSspeSlot(config: SspeSlotConfig): void {
      if (disposed) return;
      node.port.postMessage({ type: "configure_sspe_slot", ...config });
    },
    disableSspeSlot(slotIdx: number): void {
      if (disposed) return;
      node.port.postMessage({ type: "disable_sspe_slot", slotIdx });
    },
    setMaxPhaseVarianceRad2(limitRad2: number): void {
      if (disposed) return;
      node.port.postMessage({ type: "max_phase_variance", limitRad2 });
    },
    unplugSlot(slotIdx: number): void {
      if (disposed) return;
      node.port.postMessage({ type: "unplug_slot", slotIdx });
    },
    loadCompiledProgram(programJson: string): void {
      if (disposed || !programJson) return;
      const utf8Bytes = new TextEncoder().encode(programJson);
      node.port.postMessage({ type: "program", utf8Bytes });
    },
    resetTrust(): void {
      if (disposed) return;
      if (ring) {
        ring.signalTrustReset();
      } else {
        node.port.postMessage({ type: "reset_trust" });
      }
    },
    readTelemetry: telemetry.readTelemetry,
    async dispose(): Promise<void> {
      if (disposed) return;
      disposed = true;
      context.removeEventListener?.("sinkchange", handleSinkChange);
      mediaDevicesEvents?.removeEventListener?.("devicechange", handleDeviceChange);
      telemetry.stopPolling();
      const stopAt = context.currentTime;
      if (master.gain.setValueAtTime && master.gain.linearRampToValueAtTime) {
        master.gain.setValueAtTime(master.gain.value, stopAt);
        master.gain.linearRampToValueAtTime(0, stopAt + DECLICK_RAMP_SECONDS);
        await new Promise((resolve) => setTimeout(resolve, Math.ceil(DECLICK_RAMP_SECONDS * 1000)));
      } else {
        master.gain.value = 0;
      }
      node.port.postMessage({ type: "stop" });
      node.port.onmessage = null;
      multichannelHost?.dispose();
      releaseDiscreteTaps();
      node.disconnect();
      splitter.disconnect();
      leftTrim.disconnect();
      rightTrim.disconnect();
      merger.disconnect();
      master.disconnect();
      analyser?.disconnect();
      if (ownsContext && context.state !== "closed") {
        await context.close();
      }
    },
  };
}
