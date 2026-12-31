// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Closed-loop worklet messages, graph interfaces and session contracts

import type { DiscreteMultichannelHost } from "../audio-graph";
import type { AudioLoopbackComponent } from "../calibration-passport-contracts";
import type { ClosedLoopSafetyObservation } from "../safety-actuator";
import type { SensorRoutingTier, SignalFrameV1 } from "../sensor-bus";
import type { AudioClockSnapshot } from "../visual-dose";

/** Closed-loop acoustic actuation paradigm executed inside AudioWorkletGlobalScope. */
export type ClosedLoopWorkletMode = "sws_plas" | "theta_gamma_pac" | "rsa_baroreflex";

/** Real-time ControlTrustGate admission state reported by the worklet engine. */
export type WorkletTrustState = "admit" | "hold" | "off";

/** Route, timing-uncertainty, or network-role refusal code emitted by the worklet. */
export type WorkletRouteRefusal =
  | "none"
  | "bluetooth_a2dp_refused"
  | "total_latency_exceeded_40ms"
  | "tier2_insufficient_for_sub_cycle"
  | "route_latency_unmeasured"
  | "missing_oscillator_role"
  | "sleep_gate_vetoed";

/** Caller-safe refusal notice emitted when a mode switch asks for an undeclared oscillator role. */
export interface WorkletModeRefusal {
  /** Requested closed-loop mode that was refused (or `"unknown"` if unrecognised). */
  mode: ClosedLoopWorkletMode | "unknown";
  /** Machine-readable refusal cause ("missing_oscillator_role"). */
  reason: "missing_oscillator_role";
  /** Caller-safe explanation suitable for display in the session UI. */
  message: string;
}

/** Real-time trust-gate fault notice emitted by the worklet when SPSC ring overflow occurs. */
export interface WorkletTrustFault {
  /** Machine-readable trust fault cause ("ring_overflow"). */
  reason: "ring_overflow";
  /** Number of dropped ring slots observed in this drain delta. */
  droppedSlots: number;
  /** Cumulative dropped ring slots reported in header[2]. */
  totalDroppedSlots: number;
}

/** Packet quality classification forwarded to the real-time ControlTrustGate. */
export type RealtimePacketQuality = "normal" | "warning" | "invalid";

/** Input packet pushed into the lock-free SPSC SharedArrayBuffer sensor ring. */
export interface SensorRingPacketInput {
  /** Preallocated real-time sensor slot index (0 = SWS SO, 1 = Theta, 2 = Cardiac IBI, 3 = Respiration). */
  slotIdx: number;
  /** Contiguous finite sensor sample values. */
  samples: readonly number[] | Float64Array;
  /** Rational stream sampling rate in hertz (1..4000). */
  sampleRateHz: number;
  /** One-sigma clock uncertainty in nanoseconds. */
  clockUncertaintyNs?: number;
  /** Packet quality classification (defaults to "normal"). */
  quality?: RealtimePacketQuality;
  /** Enqueue timestamp in milliseconds on the AudioContext sample clock. */
  enqueueMs: number;
}

/** Outcome of pushing a sensor sample batch into the SPSC ring buffer. */
export interface SensorRingPushResult {
  /** Number of 64-sample ring slots written. */
  writtenSlots: number;
  /** True if one or more chunks were dropped because the ring was full. */
  dropped: boolean;
}

/** Lock-free Single-Producer Single-Consumer SharedArrayBuffer ring buffer handle. */
export interface SensorSampleRingBuffer {
  /** Underlying SharedArrayBuffer passed to AudioWorkletProcessor processorOptions. */
  readonly buffer: SharedArrayBuffer;
  /** Enqueue samples into the ring without blocking the producer or audio consumer. */
  pushSamples(packet: SensorRingPacketInput): SensorRingPushResult;
  /** Signal an atomic operator trust-gate reset to unlatch an OFF state. */
  signalTrustReset(): void;
  /** Return the cumulative count of dropped ring chunks. */
  droppedCount(): number;
  /** Return the count of unread ring slots currently queued. */
  pendingSlots(): number;
}

/** Decoded 16-field telemetry snapshot from the real-time WASM closed-loop worklet. */
export interface ClosedLoopWorkletTelemetry {
  /** Active actuation paradigm. */
  mode: ClosedLoopWorkletMode;
  /** Current ControlTrustGate admission state. */
  trustState: WorkletTrustState;
  /** Current causal sensor routing tier. */
  routingTier: SensorRoutingTier;
  /** Machine-readable route/latency refusal code ("none" when admitted). */
  routeRefusal: WorkletRouteRefusal;
  /** Non-medical caller-safe explanation when routeRefusal is not "none". */
  refusalReason: string | null;
  /** Instantaneous wrapped sensor phase in [0, 2π) radians. */
  sensorPhaseRad: number;
  /** Forward-latency-compensated phase at the ear in [0, 2π) radians. */
  predictedEarPhaseRad: number;
  /** Normalised estimator quality in [0, 1]. */
  sensorQuality: number;
  /** Phase uncertainty ω·στ in radians. */
  phaseUncertaintyRad: number;
  /** Target-subnetwork order parameter R of the co-evolving CompiledKuramotoV1 twin. */
  kuramotoOrderR: number;
  /** Combined sensor + audio output latency in milliseconds. */
  totalLatencyMs: number;
  /** Measured packet-enqueue-to-worklet-quantum actuation latency in milliseconds. */
  actuationLatencyMs: number;
  /** Cumulative 50 ms pink-noise bursts emitted in SWS PLAS mode. */
  plasBurstCount: number;
  /** Instantaneous acoustic actuation envelope gain in [0, 1]. */
  envelopeGain: number;
  /** Effective tracked neural or cardiorespiratory rhythm frequency in hertz. */
  effectiveRhythmHz: number;
  /** Cumulative stereo PCM sample frames rendered by the worklet. */
  renderedFrames: number;
  /** Cumulative sensor packets ingested by the worklet. */
  ingestedPackets: number;
}

/** Seqlock reader over the SharedArrayBuffer telemetry segment written by the worklet. */
export interface ClosedLoopTelemetryReader {
  /** Underlying SharedArrayBuffer passed to AudioWorkletProcessor processorOptions. */
  readonly buffer: SharedArrayBuffer;
  /** Read a tear-free telemetry snapshot, or null if a write remained in flight across retries. */
  read(): ClosedLoopWorkletTelemetry | null;
}

/** Input parameters for evaluating audio output route latency and Bluetooth A2DP status. */
export interface AudioRouteProbeInput {
  /** AudioContext.baseLatency in seconds, if reported by the browser. */
  baseLatencyS?: number;
  /** AudioContext.outputLatency in seconds, if reported by the browser. */
  outputLatencyS?: number;
  /** AudioContext sample rate in hertz. */
  sampleRateHz: number;
  /** Destination maxChannelCount (1 indicates OS mono downmix). */
  maxChannelCount?: number;
  /** Optional concrete `audiooutput` sink ID bound to the active AudioContext. */
  sinkId?: string | null;
  /** Optional sink/device label from MediaDevices or sinkId metadata. */
  sinkLabel?: string | null;
  /** Optional explicit transport kind ("wired", "bluetooth_a2dp", "usb", "builtin"). */
  transportKind?: "wired" | "bluetooth_a2dp" | "usb" | "builtin" | null;
  /** Upstream delay in ms. Omission adds zero, but a negative or non-finite value blocks admission. */
  sensorLatencyMs?: number;
  /** Positive acoustic round-trip delay in ms for the current sink only. Recalibrate after a change. */
  calibratedLoopbackMs?: number | null;
  /**
   * @deprecated Bare boolean loopback attestation cannot quantify the prediction horizon;
   * ignored unless paired with positive numeric {@link calibratedLoopbackMs} or a qualified
   * {@link loopbackCalibration} receipt.
   */
  calibratedLoopbackUnder40Ms?: boolean;
  /** Optional user-attested acoustic loopback component from the caller's CalibrationPassport. */
  loopbackCalibration?: AudioLoopbackComponent | null;
  /** Reference epoch milliseconds for loopback report expiry checks (defaults to `Date.now()`). */
  nowMs?: number;
}

/** Result of assessing an audio output route against Tier-1 phase-locking invariants. */
export interface AudioRouteAssessment {
  /** Output delay in ms, including any larger applicable loopback or preset delay. */
  outputLatencyMs: number;
  /** Sensor and output delay in ms. Tier-1 permits a combined delay of at most 40 ms. */
  totalLatencyMs: number;
  /** Whether timing is known for this route. A measured route can still be too slow. */
  latencyMeasured: boolean;
  /** Explicit Bluetooth A2DP transport, or an inferred wireless label without calibration. */
  isBluetoothA2dp: boolean;
  /** True when the audio destination has only 1 output channel (destroying dichotic separation). */
  isMonoDestination: boolean;
  /** Whether Tier-1 cortical phase-locking (SWS PLAS, Theta-Gamma PAC) is admissible on this route. */
  tier1Admissible: boolean;
  /** Machine-readable route refusal code ("none" when admissible). */
  routeRefusal: WorkletRouteRefusal;
  /** Non-medical caller-safe refusal explanation when tier1Admissible is false. */
  refusalReason: string | null;
}

/** Minimal AudioParam surface required by the dichotic worklet output graph. */
export interface WorkletAudioParamLike {
  /** Current parameter value. */
  value: number;
  /** Pin value at a scheduled AudioContext time. */
  setValueAtTime?(value: number, startTime: number): void;
  /** Ramp linearly to value at endTime. */
  linearRampToValueAtTime?(value: number, endTime: number): void;
}

/** Minimal AudioNode surface required for graph wiring. */
export interface WorkletAudioNodeLike {
  /** Connect an output of this node to a destination node. */
  connect(destination: WorkletAudioNodeLike, output?: number, input?: number): void;
  /** Disconnect all outgoing connections. */
  disconnect(): void;
}

/** Minimal GainNode surface required for dichotic balance and de-click slewing. */
export interface WorkletGainNodeLike extends WorkletAudioNodeLike {
  /** Gain parameter. */
  gain: WorkletAudioParamLike;
}

/** Minimal MessageEvent payload received on a worklet MessagePort. */
export interface WorkletMessageEventLike {
  /** Structured-cloned message payload. */
  data: unknown;
}

/** Bidirectional MessagePort surface on an AudioWorkletNode. */
export interface WorkletMessagePortLike {
  /** Send a structured-clone message to the worklet. */
  postMessage(message: unknown): void;
  /** Receive telemetry and lifecycle events from the worklet. */
  onmessage: ((event: WorkletMessageEventLike) => void) | null;
}

/** Minimal AudioWorkletNode surface required to communicate with FluctaraClosedLoopWorklet. */
export interface WorkletNodeLike extends WorkletAudioNodeLike {
  /** Bidirectional MessagePort to the AudioWorkletProcessor instance. */
  port: WorkletMessagePortLike;
}

/** Destination AudioNode carrying hardware channel-count metadata. */
export interface WorkletDestinationNodeLike extends WorkletAudioNodeLike {
  /** Maximum hardware output channels supported by the sink. */
  maxChannelCount?: number;
}

/** Minimal AudioWorklet loader surface on an AudioContext. */
export interface AudioWorkletLoaderLike {
  /** Register a worklet script URL on this AudioContext. */
  addModule(moduleUrl: string): Promise<void>;
}

/** Minimal AudioContext surface required to host the closed-loop AudioWorklet session. */
export interface WorkletAudioContextLike {
  /** Current AudioContext state ("suspended", "running", "closed"). */
  state: string;
  /** Hardware sample rate in hertz. */
  sampleRate: number;
  /** Current monotonic AudioContext time in seconds. */
  currentTime: number;
  /** Optional processing latency in seconds. */
  baseLatency?: number;
  /** Optional hardware output latency in seconds. */
  outputLatency?: number;
  /** Currently bound sink ID when `AudioContext.sinkId` is exposed by the browser. */
  readonly sinkId?: string | {
    /** Browser sink kind when no device identifier is selected. */
    type: "none";
  };
  /** Bind this context to an explicit output sink (`AudioContext.setSinkId`). */
  setSinkId?(sinkId: string | { type: "none" }): Promise<void>;
  /** Optional sinkchange event listener registration. */
  addEventListener?(type: string, listener: () => void): void;
  /** Optional sinkchange event listener removal. */
  removeEventListener?(type: string, listener: () => void): void;
  /** Destination node carrying channel count metadata. */
  destination: WorkletDestinationNodeLike;
  /** AudioWorklet module loader. */
  audioWorklet?: AudioWorkletLoaderLike;
  /** Resume a suspended context. */
  resume(): Promise<void>;
  /** Close the context and release audio hardware. */
  close(): Promise<void>;
  /** Create a GainNode. */
  createGain(): WorkletGainNodeLike;
  /** Create a ChannelSplitterNode. */
  createChannelSplitter(numberOfOutputs?: number): WorkletAudioNodeLike;
  /** Create a ChannelMergerNode. */
  createChannelMerger(numberOfInputs?: number): WorkletAudioNodeLike;
  /** Optional read-only AnalyserNode tap for live cymatics observation. */
  createAnalyser?(): AnalyserNode;
}

/** Construction options passed to an AudioWorkletNode constructor. */
export interface AudioWorkletNodeOptionsLike {
  /** Number of audio inputs. */
  numberOfInputs?: number;
  /** Number of audio outputs. */
  numberOfOutputs?: number;
  /** Per-output channel counts. */
  outputChannelCount?: number[];
  /** Structured-cloned options passed to the processor constructor. */
  processorOptions?: Record<string, unknown>;
}

/** Constructor signature for AudioWorkletNode injection in tests and browsers. */
export type AudioWorkletNodeConstructorLike = new (
  context: WorkletAudioContextLike,
  name: string,
  options?: AudioWorkletNodeOptionsLike,
) => WorkletNodeLike;

/** Minimal HTTP response returned when fetching `/fluctara_worklet_wasm_bg.wasm`. */
export interface ClosedLoopWasmFetchResponse {
  /** True when the HTTP status indicates success. */
  ok: boolean;
  /** Numeric HTTP status code. */
  status: number;
  /** Resolve the raw WebAssembly binary bytes. */
  arrayBuffer(): Promise<ArrayBuffer>;
}

/** Options accepted by {@link startClosedLoopWorkletSession}. */
export interface ClosedLoopWorkletSessionOptions {
  /** Initial closed-loop actuation paradigm. */
  mode?: ClosedLoopWorkletMode;
  /** Master output gain in [0, 1] (defaults to 0.45). */
  volume?: number;
  /** Left ear diagonal balance trim in [0, 1] (defaults to 1). */
  leftGain?: number;
  /** Right ear diagonal balance trim in [0, 1] (defaults to 1). */
  rightGain?: number;
  /** Optional concrete `audiooutput` sink ID to bind via `setSinkId`. */
  sinkId?: string | null;
  /** Optional sink label for Bluetooth A2DP detection. */
  sinkLabel?: string | null;
  /** Optional callback invoked when route admissibility changes (e.g., sinkchange or devicechange). */
  onRouteAssessmentChange?: (assessment: AudioRouteAssessment) => void;
  /** Optional explicit transport classification. */
  transportKind?: "wired" | "bluetooth_a2dp" | "usb" | "builtin" | null;
  /** Optional output latency floor in ms. Cannot reduce measured latency or replace calibration. */
  outputLatencyOverrideMs?: number | null;
  /** Positive acoustic round-trip delay in ms for the current sink only. Recalibrate after a change. */
  calibratedLoopbackMs?: number | null;
  /**
   * @deprecated Bare boolean loopback attestation cannot quantify the prediction horizon;
   * ignored unless paired with positive numeric {@link calibratedLoopbackMs} or a qualified
   * {@link loopbackCalibration} receipt.
   */
  calibratedLoopbackUnder40Ms?: boolean;
  /** Optional user-attested acoustic loopback component from CalibrationPassport. */
  loopbackCalibration?: AudioLoopbackComponent | null;
  /** Optional initial CompiledKuramotoProgramV1 JSON string. */
  compiledProgramJson?: string | null;
  /** Callback invoked whenever fresh telemetry arrives from the worklet. */
  onTelemetry?: (telemetry: ClosedLoopWorkletTelemetry) => void;
  /** Callback invoked whenever the worklet latches the trust gate off due to SPSC ring overflow. */
  onTrustFault?: (fault: WorkletTrustFault) => void;
  /** Callback invoked whenever the worklet refuses a mode whose oscillator role is absent. */
  onModeRefused?: (refusal: WorkletModeRefusal) => void;
  /** Callback invoked when the physiological safety supervisor publishes scales. */
  onSafety?: (decision: ClosedLoopSafetyDecision) => void;
  /** Callback invoked when the worklet ends the processor, including a latched manual stop. */
  onStopped?: () => void;
  /** Optional pre-compiled WebAssembly.Module (skips network fetch when supplied). */
  wasmModule?: WebAssembly.Module;
  /** Optional custom fetch implementation for loading /fluctara_worklet_wasm_bg.wasm. */
  fetcher?: (url: string) => Promise<ClosedLoopWasmFetchResponse>;
  /** Optional injected AudioContext instance for deterministic tests. */
  context?: WorkletAudioContextLike;
  /** Optional injected AudioWorkletNode constructor for deterministic tests. */
  WorkletNodeCtor?: AudioWorkletNodeConstructorLike;
  /** Force MessagePort transport even when SharedArrayBuffer is available. */
  disableSharedRing?: boolean;
}

/** Runtime route metadata update accepted by {@link ClosedLoopWorkletSession.updateRouteProfile}. */
export interface RouteProfileUpdateInput {
  /** Optional concrete `audiooutput` sink ID bound on this route. */
  sinkId?: string | null;
  /** Sink label string. */
  sinkLabel?: string | null;
  /** Explicit transport kind. */
  transportKind?: "wired" | "bluetooth_a2dp" | "usb" | "builtin" | null;
  /** Output latency floor in ms. Set to null to resume normal route assessment. */
  outputLatencyOverrideMs?: number | null;
  /** Positive acoustic round-trip delay in ms for the current sink only. Recalibrate after a change. */
  calibratedLoopbackMs?: number | null;
  /**
   * @deprecated Bare boolean loopback attestation cannot quantify the prediction horizon;
   * ignored unless paired with positive numeric {@link calibratedLoopbackMs} or a qualified
   * {@link loopbackCalibration} receipt.
   */
  calibratedLoopbackUnder40Ms?: boolean;
  /** Optional user-attested acoustic loopback component from CalibrationPassport. */
  loopbackCalibration?: AudioLoopbackComponent | null;
}

/** Contiguous sensor sample chunk accepted by {@link ClosedLoopWorkletSession.ingestSamples}. */
export interface WorkletSampleIngestInput {
  /** Target sensor slot (0..7). */
  slotIdx: number;
  /** Finite sample values. */
  samples: readonly number[] | Float64Array;
  /** Sampling rate in hertz. */
  sampleRateHz: number;
  /** Optional clock uncertainty in nanoseconds. */
  clockUncertaintyNs?: number;
  /** Optional packet quality flag. */
  quality?: RealtimePacketQuality;
}

/** Causal State-Space Phase Estimator (SSPE) slot parameters forwarded to the worklet. */
export interface SspeSlotConfig {
  /** Target real-time sensor slot index (0..7). */
  slotIdx: number;
  /** Sensor stream sampling rate in hertz (`1..=4000`). */
  sampleRateHz: number;
  /** Narrowband centre frequency in hertz (`(0, 0.45 * sampleRateHz]`). */
  centerHz: number;
  /** Discrete-time damping factor `a` strictly inside `(0, 1)`. */
  dampingA?: number;
  /** Isotropic process-noise variance `sigma_q^2 > 0`. */
  processNoiseVar?: number;
  /** Scalar observation-noise variance `sigma_v^2 > 0`. */
  observationNoiseVar?: number;
  /** Initial isotropic state covariance diagonal `> 0`. */
  initialCov?: number;
  /**
   * When true (default), causally normalise samples by a 2 s running RMS estimate so
   * `processNoiseVar` and `observationNoiseVar` act as dimensionless variance ratios.
   */
  adaptiveRms?: boolean;
}

/** One hash-chained flight entry published with a safety decision. */
export interface ClosedLoopSafetyFlightEntry {
  /** Monotonic timestamp in milliseconds. */
  readonly tsMs: number;
  /** Supervisor state code. */
  readonly state: number;
  /** Trigger reason code. */
  readonly reason: number;
  /** Optical scale recorded with the entry. */
  readonly optical: number;
  /** Audio scale recorded with the entry. */
  readonly audio: number;
  /** Haptic scale recorded with the entry. */
  readonly haptic: number;
  /** Previous entry hash, hex. The first entry chains from 32 zero bytes. */
  readonly prevHash: string;
  /** SHA-256 of the canonical entry bytes, hex. */
  readonly entryHash: string;
}

/** Scales published by the physiological safety supervisor. */
export interface ClosedLoopSafetyDecision {
  /** Visual intensity. `0` on the trip frame. */
  readonly optical: number;
  /** Audio amplitude during the grounding ramp. */
  readonly audio: number;
  /** Haptic amplitude. It matches the audio ramp. */
  readonly haptic: number;
  /** Supervisor state. */
  readonly state: "monitoring" | "grounding_ramp" | "latched_idle";
  /** Whether this message accepted a resume after the ramp. */
  readonly resumed: boolean;
  /** The flight entry recorded on this decision, or `null` when the cadence skipped it. */
  readonly flightEntry?: ClosedLoopSafetyFlightEntry | null;
  /** Refused supervisor call. Present only on a `safety_fault` from the worklet. */
  readonly faultCall?: string;
}

/** Active sub-5 ms WebAssembly AudioWorklet closed-loop session controller. */
export interface ClosedLoopWorkletSession {
  /** Whether lock-free SharedArrayBuffer SPSC transport is active. */
  readonly usesSharedArrayBuffer: boolean;
  /** Live discrete multichannel destination host owned by this worklet context, or `null` when unavailable. */
  readonly multichannelHost?: DiscreteMultichannelHost | null;
  /** Read-only post-master Web Audio analyser tapped for live cymatics, or null if unsupported. */
  readonly analyser?: AnalyserNode | null;
  /** Read the live Web Audio output clock snapshot for audiovisual phase alignment. */
  readAudioClock?(): AudioClockSnapshot | null;
  /** Latest audio output route assessment. */
  routeAssessment(): AudioRouteAssessment;
  /**
   * Switch between SWS PLAS, Theta-Gamma PAC, and 0.1 Hz RSA modes without audio clicks.
   * SWS PLAS starts silent: its sleep gate opens after 60 s of steady N2/N3 waves.
   */
  setMode(mode: ClosedLoopWorkletMode): void;
  /** Update audio route transport / latency metadata at runtime. */
  updateRouteProfile(update: RouteProfileUpdateInput): AudioRouteAssessment;
  /** Push raw contiguous sensor samples into slotIdx via lock-free SAB or MessagePort fallback. */
  ingestSamples(input: WorkletSampleIngestInput): void;
  /**
   * Route a canonical fluctara.frame.v1 SignalFrame into real-time worklet slots and return occupied slots.
   * Accelerometer channels take no slot: their movement goes to the sleep gate.
   */
  ingestSignalFrame(frame: SignalFrameV1): number[];
  /** Evaluate one sensor tick. `null` fields are missing. NaN is present and invalid. */
  evaluateSafety(observation: ClosedLoopSafetyObservation): void;
  /** Immediate optical cutoff. Audio and haptic start the grounding ramp. */
  manualSafetyStop(nowMs: number): void;
  /** Resume only after the grounding ramp has finished. */
  confirmSafetyResume(confirmed: boolean, nowMs: number): void;
  /** Erase the flight ring this worklet recorded. */
  eraseSafetyFlight(): void;
  /** Attach a causal SSPE Kalman phase forecaster to `config.slotIdx`. */
  configureSspeSlot(config: SspeSlotConfig): void;
  /** Detach any SSPE Kalman phase forecaster attached to `slotIdx`. */
  disableSspeSlot(slotIdx: number): void;
  /** Configure the posterior circular phase-variance ceiling (`rad^2`) on the worklet trust gate. */
  setMaxPhaseVarianceRad2(limitRad2: number): void;
  /** Hot-unplug a sensor slot and detach its Kuramoto observation link cleanly. */
  unplugSlot(slotIdx: number): void;
  /** Load a validated CompiledKuramotoProgramV1 JSON payload into the worklet engine. */
  loadCompiledProgram(programJson: string): void;
  /** Explicitly clear a latched ControlTrustGate OFF state. */
  resetTrust(): void;
  /** Read a valid snapshot, or null for absent, invalid, torn or disposed telemetry. */
  readTelemetry(): ClosedLoopWorkletTelemetry | null;
  /** Smoothly ramp gain to zero over 12 ms, destroy the WASM handle, and close owned context. */
  dispose(): Promise<void>;
}
