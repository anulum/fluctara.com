// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Sub-5 ms WebAssembly AudioWorklet closed-loop controller and lock-free SPSC ring buffer

import {
  createDiscreteMultichannelHost,
  type DiscreteMultichannelHost,
  type ManagedDiscreteMultichannelHost,
} from "./audio-graph";
import type { AudioLoopbackComponent } from "./calibration-passport-contracts";
import {
  bindContextOutputSink,
  isConcreteAudioSinkId,
  isLoopbackSlowRefusalApplicable,
  isLoopbackUpperBoundQualified,
  listAudioOutputSinks,
} from "./loopback-calibration";
import type { ClosedLoopSafetyObservation } from "./safety-actuator";
import type { SensorRoutingTier, SignalFrameV1 } from "./sensor-bus";
import { verifiedModuleBytes, verifyRuntimeModule } from "./module-integrity";
import { readAudioContextClock, type AudioClockSnapshot } from "./visual-dose";

/** Registered AudioWorkletProcessor identifier inside public/closedloop-worklet.js. */
export const CLOSEDLOOP_WORKLET_PROCESSOR_NAME = "fluctara-closedloop-worklet-v1" as const;

/** Public URL path of the shipped AudioWorklet script. */
export const CLOSEDLOOP_WORKLET_MODULE_PATH = "/closedloop-worklet.js" as const;

/** Public URL path of the compiled slim AudioWorklet WebAssembly DSP binary. */
export const CLOSEDLOOP_WASM_ASSET_PATH = "/fluctara_worklet_wasm_bg.wasm" as const;

/** Maximum combined sensor-to-ear latency (ms) admitted for Tier-1 sub-cycle cortical modes. */
export const TIER1_MAX_ROUTE_LATENCY_MS = 40;

/** Number of packet slots in the SharedArrayBuffer SPSC sensor ring. */
export const SENSOR_RING_CAPACITY = 64;

/** Maximum f64 samples packed into one SPSC ring slot. */
export const SENSOR_RING_MAX_SLOT_SAMPLES = 64;

/** Stride in f64 elements of each SPSC ring slot (8 header fields + 64 samples). */
export const SENSOR_RING_SLOT_STRIDE = 72;

/** Byte size of the SharedArrayBuffer SPSC sensor ring (32-byte Int32 header + 64 slots). */
export const SENSOR_RING_SAB_BYTES = 32 + SENSOR_RING_CAPACITY * SENSOR_RING_SLOT_STRIDE * 8;

/** Number of f64 fields in the exported WASM worklet telemetry vector. */
export const CLOSEDLOOP_TELEMETRY_F64_LEN = 16;

/** Byte size of the SharedArrayBuffer seqlock telemetry segment (8-byte Int32 header + 16 f64s). */
export const CLOSEDLOOP_TELEMETRY_SAB_BYTES = 8 + CLOSEDLOOP_TELEMETRY_F64_LEN * 8;

/**
 * Main-thread interval, in milliseconds, at which `onTelemetry` reads the shared seqlock.
 *
 * With a `SharedArrayBuffer` the worklet posts no telemetry messages (no allocation or
 * structured clone on the audio thread), so a callback is fed from this poll instead; it
 * matches the port cadence of 18 quanta of 128 frames at 48 kHz.
 */
export const CLOSEDLOOP_TELEMETRY_POLL_MS = 48;

const DECLICK_RAMP_SECONDS = 0.012;
const BLUETOOTH_A2DP_LABEL_PATTERN =
  /\b(a2dp|bluetooth|airpods|wireless|wh-1000|wf-1000|buds|hands-free|hfp)\b/i;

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
  | "missing_oscillator_role";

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
  /** Estimated upstream sensor transport latency in milliseconds. */
  sensorLatencyMs?: number;
  /** Explicit positive measured acoustic loopback round-trip latency in milliseconds (`> 0`). */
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
  /** Estimated output path latency (baseLatency + outputLatency + 128-frame quantum) in ms. */
  outputLatencyMs: number;
  /** Combined sensor + audio output latency in ms. */
  totalLatencyMs: number;
  /** True when positive browser output latency was measured or a calibrated < 40 ms loopback receipt was provided. */
  latencyMeasured: boolean;
  /** True when Bluetooth A2DP wireless codec buffering is active without calibrated < 40 ms proof. */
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
  /** Optional override for output latency in milliseconds (used when simulating routes or calibrated). */
  outputLatencyOverrideMs?: number | null;
  /** Explicit positive measured acoustic loopback round-trip latency in milliseconds (`> 0`). */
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
  /** Explicit output latency override in ms. */
  outputLatencyOverrideMs?: number | null;
  /** Explicit positive measured acoustic loopback round-trip latency in milliseconds (`> 0`). */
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
  /** Switch between SWS PLAS, Theta-Gamma PAC, and 0.1 Hz RSA modes without audio clicks. */
  setMode(mode: ClosedLoopWorkletMode): void;
  /** Update audio route transport / latency metadata at runtime. */
  updateRouteProfile(update: RouteProfileUpdateInput): AudioRouteAssessment;
  /** Push raw contiguous sensor samples into slotIdx via lock-free SAB or MessagePort fallback. */
  ingestSamples(input: WorkletSampleIngestInput): void;
  /** Route a canonical fluctara.frame.v1 SignalFrame into real-time worklet slots and return occupied slots. */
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
  /** Read the latest telemetry snapshot synchronously from the seqlock or last port report. */
  readTelemetry(): ClosedLoopWorkletTelemetry | null;
  /** Smoothly ramp gain to zero over 12 ms, destroy the WASM handle, and close owned context. */
  dispose(): Promise<void>;
}

const registeredContexts = new WeakSet<object>();
let cachedWasmModulePromise: Promise<WebAssembly.Module> | null = null;

function qualityCode(quality: RealtimePacketQuality | undefined): number {
  if (quality === "warning") return 1;
  if (quality === "invalid") return 2;
  return 0;
}

function refusalMessageFor(code: WorkletRouteRefusal): string | null {
  switch (code) {
    case "bluetooth_a2dp_refused":
      return "Bluetooth A2DP wireless output introduces variable codec buffering above 40 ms; connect wired headphones for millisecond phase-locked stimulation, or switch to 0.1 Hz RSA baroreflex pacing.";
    case "total_latency_exceeded_40ms":
      return "Combined sensor and audio output latency exceeds the 40 ms Tier-1 phase-locking bound; sub-cycle cortical stimulation is held until a lower-latency route is active.";
    case "tier2_insufficient_for_sub_cycle":
      return "Sensor timing jitter exceeds 30 degrees of phase uncertainty (Tier 2); sub-cycle cortical stimulation is held until phase lock improves.";
    case "route_latency_unmeasured":
      return "Audio output latency could not be measured on this browser or route (route_latency_unmeasured); verify a wired route under 40 ms via calibrated acoustic loopback before enabling Tier-1 cortical stimulation, or switch to 0.1 Hz RSA baroreflex pacing.";
    case "missing_oscillator_role":
      return "Loaded oscillator network does not declare the rhythm node role required for the selected closed-loop mode; stimulation is held until a compatible network or mode is selected.";
    default:
      return null;
  }
}

/**
 * Reset the module-level compiled WebAssembly cache (used by deterministic test suites).
 */
export function clearCachedClosedLoopWasmModule(): void {
  cachedWasmModulePromise = null;
}

/**
 * Compile `/fluctara_worklet_wasm_bg.wasm` once and cache the structured-cloneable `WebAssembly.Module`.
 *
 * The bytes are compiled only after their SHA-256 matches the build's runtime module manifest
 * (see `module-integrity.ts`); a missing, stale or altered module is refused before compilation.
 *
 * @param fetcher Optional fetch override returning an ArrayBuffer response (manifest and module).
 * @returns Compiled `WebAssembly.Module` ready for `AudioWorkletNode` transfer.
 */
export async function loadClosedLoopWasmModule(
  fetcher?: ClosedLoopWorkletSessionOptions["fetcher"],
): Promise<WebAssembly.Module> {
  if (!fetcher && cachedWasmModulePromise) {
    return cachedWasmModulePromise;
  }
  const run = async (): Promise<WebAssembly.Module> => {
    const bytes = await verifiedModuleBytes(CLOSEDLOOP_WASM_ASSET_PATH, fetcher);
    return WebAssembly.compile(bytes);
  };
  if (fetcher) {
    return run();
  }
  cachedWasmModulePromise = run().catch((err) => {
    cachedWasmModulePromise = null;
    throw err;
  });
  return cachedWasmModulePromise;
}

/**
 * Create a lock-free SPSC `SharedArrayBuffer` sensor sample ring buffer when supported.
 *
 * @param existingBuffer Optional pre-allocated `SharedArrayBuffer` of at least `SENSOR_RING_SAB_BYTES`.
 * @returns Ring buffer handle, or `null` when `SharedArrayBuffer` is unavailable in this browsing context.
 */
export function createSensorSampleRingBuffer(
  existingBuffer?: SharedArrayBuffer,
): SensorSampleRingBuffer | null {
  if (typeof SharedArrayBuffer === "undefined") {
    return null;
  }
  let sab: SharedArrayBuffer;
  try {
    sab = existingBuffer ?? new SharedArrayBuffer(SENSOR_RING_SAB_BYTES);
  } catch {
    return null;
  }
  if (sab.byteLength < SENSOR_RING_SAB_BYTES) {
    throw new RangeError(`SharedArrayBuffer must be at least ${SENSOR_RING_SAB_BYTES} bytes`);
  }
  const header = new Int32Array(sab, 0, 8);
  const slots = new Float64Array(sab, 32, SENSOR_RING_CAPACITY * SENSOR_RING_SLOT_STRIDE);

  return {
    buffer: sab,
    pushSamples(packet: SensorRingPacketInput): SensorRingPushResult {
      const total = packet.samples.length;
      if (total === 0) {
        return { writtenSlots: 0, dropped: false };
      }
      const qCode = qualityCode(packet.quality);
      const uncNs = Math.max(0, packet.clockUncertaintyNs ?? 0);
      const neededSlots = Math.ceil(total / SENSOR_RING_MAX_SLOT_SAMPLES);
      const writeSeq = Atomics.load(header, 0);
      const readSeq = Atomics.load(header, 1);
      const used = (writeSeq - readSeq) | 0;
      if (used + neededSlots > SENSOR_RING_CAPACITY) {
        Atomics.add(header, 2, 1);
        return { writtenSlots: 0, dropped: true };
      }

      let writtenSlots = 0;
      for (let offset = 0; offset < total; offset += SENSOR_RING_MAX_SLOT_SAMPLES) {
        const chunkLen = Math.min(SENSOR_RING_MAX_SLOT_SAMPLES, total - offset);
        const slotIndex = (writeSeq + writtenSlots) & (SENSOR_RING_CAPACITY - 1);
        const base = slotIndex * SENSOR_RING_SLOT_STRIDE;
        slots[base] = packet.slotIdx;
        slots[base + 1] = packet.sampleRateHz;
        slots[base + 2] = chunkLen;
        slots[base + 3] = uncNs;
        slots[base + 4] = qCode;
        slots[base + 5] = packet.enqueueMs;
        slots[base + 6] = 0;
        slots[base + 7] = 0;
        for (let i = 0; i < chunkLen; i += 1) {
          slots[base + 8 + i] = packet.samples[offset + i];
        }
        writtenSlots += 1;
      }
      Atomics.store(header, 0, (writeSeq + writtenSlots) | 0);
      return { writtenSlots, dropped: false };
    },
    signalTrustReset(): void {
      Atomics.add(header, 3, 1);
    },
    droppedCount(): number {
      return Atomics.load(header, 2);
    },
    pendingSlots(): number {
      return (Atomics.load(header, 0) - Atomics.load(header, 1)) | 0;
    },
  };
}

/**
 * Decode a 16-element raw `f64` worklet telemetry array into a structured object.
 *
 * @param values 16-element numeric telemetry slice emitted by `ClosedLoopAudioEngine`.
 * @returns Strongly typed telemetry snapshot with caller-safe refusal messaging.
 */
export function decodeClosedLoopTelemetry(
  values: Float64Array | readonly number[],
): ClosedLoopWorkletTelemetry {
  const modeNum = Math.trunc(values[0] ?? 0);
  const mode: ClosedLoopWorkletMode =
    modeNum === 1 ? "theta_gamma_pac" : modeNum === 2 ? "rsa_baroreflex" : "sws_plas";

  const trustNum = Math.trunc(values[1] ?? 1);
  const trustState: WorkletTrustState =
    trustNum === 0 ? "admit" : trustNum === 2 ? "off" : "hold";

  const tierNum = Math.trunc(values[2] ?? 0);
  const routingTier: SensorRoutingTier =
    tierNum === 1
      ? "tier1_sub_cycle_phase_lock"
      : tierNum === 2
        ? "tier2_macro_control"
        : "inactive";

  const refNum = Math.trunc(values[3] ?? 0);
  const routeRefusal: WorkletRouteRefusal =
    refNum === 1
      ? "bluetooth_a2dp_refused"
      : refNum === 2
        ? "total_latency_exceeded_40ms"
        : refNum === 3
          ? "tier2_insufficient_for_sub_cycle"
          : refNum === 4
            ? "route_latency_unmeasured"
            : refNum === 5
              ? "missing_oscillator_role"
              : "none";

  return {
    mode,
    trustState,
    routingTier,
    routeRefusal,
    refusalReason: refusalMessageFor(routeRefusal),
    sensorPhaseRad: Number(values[4] ?? 0),
    predictedEarPhaseRad: Number(values[5] ?? 0),
    sensorQuality: Number(values[6] ?? 0),
    phaseUncertaintyRad: Number(values[7] ?? 0),
    kuramotoOrderR: Number(values[8] ?? 0),
    totalLatencyMs: Number(values[9] ?? 0),
    actuationLatencyMs: Number(values[10] ?? 0),
    plasBurstCount: Math.trunc(Number(values[11] ?? 0)),
    envelopeGain: Number(values[12] ?? 0),
    effectiveRhythmHz: Number(values[13] ?? 0),
    renderedFrames: Math.trunc(Number(values[14] ?? 0)),
    ingestedPackets: Math.trunc(Number(values[15] ?? 0)),
  };
}

/**
 * Create a seqlock telemetry reader over a `SharedArrayBuffer` shared with the worklet.
 *
 * @param existingBuffer Optional pre-allocated `SharedArrayBuffer` of at least `CLOSEDLOOP_TELEMETRY_SAB_BYTES`.
 * @returns Seqlock telemetry reader, or `null` when `SharedArrayBuffer` is unavailable.
 */
export function createClosedLoopTelemetryReader(
  existingBuffer?: SharedArrayBuffer,
): ClosedLoopTelemetryReader | null {
  if (typeof SharedArrayBuffer === "undefined") {
    return null;
  }
  let sab: SharedArrayBuffer;
  try {
    sab = existingBuffer ?? new SharedArrayBuffer(CLOSEDLOOP_TELEMETRY_SAB_BYTES);
  } catch {
    return null;
  }
  if (sab.byteLength < CLOSEDLOOP_TELEMETRY_SAB_BYTES) {
    throw new RangeError(
      `Telemetry SharedArrayBuffer must be at least ${CLOSEDLOOP_TELEMETRY_SAB_BYTES} bytes`,
    );
  }
  const seqView = new Int32Array(sab, 0, 2);
  const dataView = new Float64Array(sab, 8, CLOSEDLOOP_TELEMETRY_F64_LEN);
  const scratch = new Float64Array(CLOSEDLOOP_TELEMETRY_F64_LEN);

  return {
    buffer: sab,
    read(): ClosedLoopWorkletTelemetry | null {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const seq1 = Atomics.load(seqView, 0);
        if (seq1 === 0 || (seq1 & 1) !== 0) {
          return null;
        }
        for (let i = 0; i < CLOSEDLOOP_TELEMETRY_F64_LEN; i += 1) {
          scratch[i] = dataView[i];
        }
        const seq2 = Atomics.load(seqView, 0);
        if (seq1 === seq2) {
          return decodeClosedLoopTelemetry(scratch);
        }
      }
      return null;
    },
  };
}

function nonNegativeFinite(value: number | undefined): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0;
}

function isNonNegativeFinite(value: number | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isPositiveFinite(value: number | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/**
 * Assess audio output latency and Bluetooth A2DP wireless buffering against the 40 ms Tier-1 limit.
 *
 * Unmeasured routes (missing, non-finite, or zero `outputLatencyS`, or missing/non-finite/negative
 * `baseLatencyS`) are refused with `route_latency_unmeasured` unless an explicit positive numeric
 * `calibratedLoopbackMs` (`< 40 ms`) or a qualified `loopbackCalibration` receipt is supplied.
 * Bare boolean `calibratedLoopbackUnder40Ms` without a numeric latency value is refused fail-closed
 * so Safari/Firefox routes never collapse their phase-prediction horizon to one 2.67 ms quantum.
 *
 * @param input Observed `AudioContext` latencies, channel count, and route metadata.
 * @returns Route latency assessment with caller-safe refusal messaging.
 */
export function assessAudioRouteLatency(input: AudioRouteProbeInput): AudioRouteAssessment {
  const safeRate =
    Number.isFinite(input.sampleRateHz) && input.sampleRateHz > 0 ? input.sampleRateHz : 48_000;
  const baseMeasured = isNonNegativeFinite(input.baseLatencyS);
  const outputMeasured = isPositiveFinite(input.outputLatencyS);
  const loopback = input.loopbackCalibration ?? null;
  const loopbackCheckOpts = {
    sampleRateHz: safeRate,
    sinkId: input.sinkId ?? null,
    sinkLabel: input.sinkLabel,
    nowMs: input.nowMs,
  };
  const loopbackQualified = isLoopbackUpperBoundQualified(loopback, loopbackCheckOpts);
  const loopbackOver40Ms = isLoopbackSlowRefusalApplicable(loopback, loopbackCheckOpts);
  const rawLoopbackMs = input.calibratedLoopbackMs ?? undefined;
  const explicitLoopbackMs = isPositiveFinite(rawLoopbackMs) ? rawLoopbackMs : null;
  const explicitLoopbackQualified =
    explicitLoopbackMs !== null && explicitLoopbackMs < TIER1_MAX_ROUTE_LATENCY_MS;
  const explicitLoopbackOver40Ms =
    explicitLoopbackMs !== null && explicitLoopbackMs >= TIER1_MAX_ROUTE_LATENCY_MS;
  const calibratedLoopback = loopbackQualified || explicitLoopbackQualified;
  const latencyMeasured =
    (baseMeasured && outputMeasured) ||
    calibratedLoopback ||
    loopbackOver40Ms ||
    explicitLoopbackOver40Ms;

  const baseS = isNonNegativeFinite(input.baseLatencyS) ? input.baseLatencyS : 0;
  const outS = isPositiveFinite(input.outputLatencyS) ? input.outputLatencyS : 0;
  const quantumMs = (128 / safeRate) * 1000;
  const browserOutputLatencyMs = (baseS + outS) * 1000 + quantumMs;
  const passportLoopbackMs =
    loopbackQualified && loopback !== null
      ? loopback.max_round_trip_latency_ms
      : loopbackOver40Ms && loopback !== null
        ? loopback.round_trip_latency_ms
        : null;
  let measuredOutputMs: number | null =
    baseMeasured && outputMeasured ? browserOutputLatencyMs : null;
  if (passportLoopbackMs !== null) {
    measuredOutputMs =
      measuredOutputMs !== null
        ? Math.max(measuredOutputMs, passportLoopbackMs)
        : passportLoopbackMs;
  }
  if (explicitLoopbackMs !== null) {
    measuredOutputMs =
      measuredOutputMs !== null
        ? Math.max(measuredOutputMs, explicitLoopbackMs)
        : explicitLoopbackMs;
  }
  const outputLatencyMs = measuredOutputMs ?? browserOutputLatencyMs;
  const sensorMs = nonNegativeFinite(input.sensorLatencyMs);
  const totalLatencyMs = outputLatencyMs + sensorMs;

  const labelMatchesA2dp =
    typeof input.sinkLabel === "string" && BLUETOOTH_A2DP_LABEL_PATTERN.test(input.sinkLabel);
  const isBluetoothA2dp =
    input.transportKind === "bluetooth_a2dp" ||
    (input.transportKind == null && labelMatchesA2dp && !calibratedLoopback);
  const isMonoDestination = input.maxChannelCount === 1;

  if (isBluetoothA2dp) {
    return {
      outputLatencyMs,
      totalLatencyMs,
      latencyMeasured,
      isBluetoothA2dp: true,
      isMonoDestination,
      tier1Admissible: false,
      routeRefusal: "bluetooth_a2dp_refused",
      refusalReason: refusalMessageFor("bluetooth_a2dp_refused"),
    };
  }
  if (!latencyMeasured) {
    return {
      outputLatencyMs,
      totalLatencyMs,
      latencyMeasured: false,
      isBluetoothA2dp: false,
      isMonoDestination,
      tier1Admissible: false,
      routeRefusal: "route_latency_unmeasured",
      refusalReason: refusalMessageFor("route_latency_unmeasured"),
    };
  }
  if (totalLatencyMs > TIER1_MAX_ROUTE_LATENCY_MS || explicitLoopbackOver40Ms || loopbackOver40Ms) {
    return {
      outputLatencyMs,
      totalLatencyMs,
      latencyMeasured: true,
      isBluetoothA2dp: false,
      isMonoDestination,
      tier1Admissible: false,
      routeRefusal: "total_latency_exceeded_40ms",
      refusalReason: refusalMessageFor("total_latency_exceeded_40ms"),
    };
  }
  return {
    outputLatencyMs,
    totalLatencyMs,
    latencyMeasured: true,
    isBluetoothA2dp: false,
    isMonoDestination,
    tier1Admissible: true,
    routeRefusal: "none",
    refusalReason: null,
  };
}

/** Map one canonical SignalFrame channel descriptor onto its real-time worklet slot index (`0..3`), or `null` for a measure no slot carries. */
export function inferWorkletSlotForMeasure(measureId: string, unitUcum: string): number | null {
  const lower = measureId.toLowerCase();
  const unit = unitUcum.toLowerCase();
  if (
    lower.startsWith("motion.") ||
    lower.includes("acc") ||
    lower.includes("gyro") ||
    lower.includes("ecg") ||
    lower.includes("ppg")
  ) {
    return null;
  }
  if ((lower.includes("rr") || lower.includes("ibi") || lower.includes("interbeat")) && (unit === "ms" || unit === "s")) {
    return 2;
  }
  if (lower.includes("resp") || lower.includes("breath")) {
    return 3;
  }
  if (lower.includes("delta") || lower.includes("sws") || lower.includes("slow_wave")) {
    return 0;
  }
  return 1;
}

/**
 * Return the unique real-time worklet slot indices (`0..3`) occupied by `frame`.
 * Motion, ECG and PPG channels feed no slot, so a frame of only those occupies none.
 */
export function inferWorkletSlotsForFrame(frame: SignalFrameV1): number[] {
  if (frame.channels.length === 0 || frame.sample_count <= 0) return [];
  const seen = new Set<number>();
  for (const desc of frame.channels) {
    const slotIdx = inferWorkletSlotForMeasure(desc.measure_id, desc.unit_ucum);
    if (slotIdx !== null) seen.add(slotIdx);
  }
  return [...seen].sort((a, b) => a - b);
}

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

async function ensureWorkletModuleRegistered(
  context: WorkletAudioContextLike,
  worklet: AudioWorkletLoaderLike,
  fetcher?: ClosedLoopWorkletSessionOptions["fetcher"],
): Promise<void> {
  if (registeredContexts.has(context)) {
    return;
  }
  const verifiedWorkletUrl = await verifyRuntimeModule(CLOSEDLOOP_WORKLET_MODULE_PATH, fetcher);
  await worklet.addModule(verifiedWorkletUrl);
  registeredContexts.add(context);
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
  let calibratedLoopbackMs: number | null = isPositiveFinite(initialLoopbackMs)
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
    if (latencyOverrideMs !== null && Number.isFinite(latencyOverrideMs) && latencyOverrideMs >= 0) {
      const effectiveOutputMs =
        calibratedLoopbackMs !== null
          ? Math.max(latencyOverrideMs, calibratedLoopbackMs)
          : latencyOverrideMs;
      const total = effectiveOutputMs + 4;
      const overrideMeasured = calibratedLoopbackMs !== null;
      const routeRefusal: WorkletRouteRefusal = probed.isBluetoothA2dp
        ? "bluetooth_a2dp_refused"
        : total > TIER1_MAX_ROUTE_LATENCY_MS ||
            (calibratedLoopbackMs !== null && calibratedLoopbackMs >= TIER1_MAX_ROUTE_LATENCY_MS)
          ? "total_latency_exceeded_40ms"
          : !overrideMeasured
            ? "route_latency_unmeasured"
            : "none";
      return {
        outputLatencyMs: effectiveOutputMs,
        totalLatencyMs: total,
        latencyMeasured: overrideMeasured,
        isBluetoothA2dp: probed.isBluetoothA2dp,
        isMonoDestination: probed.isMonoDestination,
        tier1Admissible: routeRefusal === "none",
        routeRefusal,
        refusalReason: refusalMessageFor(routeRefusal),
      };
    }
    return probed;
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

  let latestTelemetry: ClosedLoopWorkletTelemetry | null = null;
  // With the shared seqlock, `onTelemetry` is fed by a main-thread poll; a snapshot whose
  // rendered-frame count has not moved is not delivered twice.
  let lastPolledFrames = -1;
  const telemetryPoll =
    telemetryReader && options.onTelemetry
      ? setInterval(() => {
          const snapshot = telemetryReader.read();
          if (!snapshot || snapshot.renderedFrames === lastPolledFrames) return;
          lastPolledFrames = snapshot.renderedFrames;
          latestTelemetry = snapshot;
          options.onTelemetry?.(snapshot);
        }, CLOSEDLOOP_TELEMETRY_POLL_MS)
      : null;
  node.port.onmessage = (event) => {
    const payload = event.data as {
      type?: string;
      values?: number[];
      mode?: unknown;
      reason?: string;
      droppedSlots?: number;
      totalDroppedSlots?: number;
    } | null;
    if (payload?.type === "telemetry" && Array.isArray(payload.values)) {
      latestTelemetry = decodeClosedLoopTelemetry(payload.values);
      options.onTelemetry?.(latestTelemetry);
    } else if (payload?.type === "trust_fault" && payload.reason === "ring_overflow") {
      options.onTrustFault?.({
        reason: "ring_overflow",
        droppedSlots: Math.max(1, Math.trunc(Number(payload.droppedSlots) || 1)),
        totalDroppedSlots: Math.max(1, Math.trunc(Number(payload.totalDroppedSlots) || 1)),
      });
    } else if (payload?.type === "stopped") {
      options.onStopped?.();
    } else if (payload?.type === "safety_decision" || payload?.type === "safety_fault") {
      const decision = payload as {
        optical?: unknown;
        audio?: unknown;
        haptic?: unknown;
        state?: unknown;
        resumed?: unknown;
        call?: unknown;
      };
      const state =
        decision.state === "grounding_ramp" || decision.state === "latched_idle"
          ? decision.state
          : "monitoring";
      const entry = (decision as { flightEntry?: ClosedLoopSafetyDecision["flightEntry"] }).flightEntry;
      const faultCall =
        payload.type === "safety_fault" && typeof decision.call === "string" && decision.call.length > 0
          ? decision.call
          : undefined;
      options.onSafety?.({
        optical: Number(decision.optical),
        audio: Number(decision.audio),
        haptic: Number(decision.haptic),
        state,
        resumed: decision.resumed === true,
        flightEntry: entry && typeof entry === "object" ? entry : null,
        ...(faultCall ? { faultCall } : {}),
      });
    } else if (payload?.type === "mode_refused" && payload.reason === "missing_oscillator_role") {
      const refusedMode: ClosedLoopWorkletMode | "unknown" =
        payload.mode === "theta_gamma_pac" || payload.mode === 1
          ? "theta_gamma_pac"
          : payload.mode === "rsa_baroreflex" || payload.mode === 2
            ? "rsa_baroreflex"
            : payload.mode === "sws_plas" || payload.mode === 0
              ? "sws_plas"
              : "unknown";
      options.onModeRefused?.({
        mode: refusedMode,
        reason: "missing_oscillator_role",
        message: refusalMessageFor("missing_oscillator_role") as string,
      });
    }
  };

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
    if (typeof context.sinkId === "string" && context.sinkId !== activeSinkId) {
      activeSinkId = isConcreteAudioSinkId(context.sinkId) ? context.sinkId.trim() : null;
    }
    pushRouteReassessment();
  };

  const handleDeviceChange = () => {
    if (disposed || !activeSinkId) return;
    void listAudioOutputSinks()
      .then((sinks) => {
        if (disposed || !activeSinkId) return;
        const stillPresent = sinks.some((s) => s.concrete && s.deviceId === activeSinkId);
        if (!stillPresent) {
          activeSinkId = null;
          pushRouteReassessment();
        }
      })
      .catch(() => {
        if (disposed) return;
        activeSinkId = null;
        pushRouteReassessment();
      });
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
      if (update.sinkId !== undefined) {
        activeSinkId = isConcreteAudioSinkId(update.sinkId) ? update.sinkId.trim() : null;
        if (activeSinkId && typeof context.setSinkId === "function") {
          const requested = activeSinkId;
          void bindContextOutputSink(context, requested).then((res) => {
            if (disposed) return;
            if (!res.bound || res.sinkId !== requested) {
              activeSinkId = null;
              pushRouteReassessment();
            }
          });
        }
      }
      if (update.sinkLabel !== undefined) sinkLabel = update.sinkLabel;
      if (update.transportKind !== undefined) transportKind = update.transportKind;
      if (update.outputLatencyOverrideMs !== undefined) {
        latencyOverrideMs = update.outputLatencyOverrideMs;
      }
      if (update.calibratedLoopbackMs !== undefined) {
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
    readTelemetry(): ClosedLoopWorkletTelemetry | null {
      const fromSab = telemetryReader?.read() ?? null;
      if (fromSab) {
        latestTelemetry = fromSab;
      }
      return latestTelemetry;
    },
    async dispose(): Promise<void> {
      if (disposed) return;
      disposed = true;
      context.removeEventListener?.("sinkchange", handleSinkChange);
      mediaDevicesEvents?.removeEventListener?.("devicechange", handleDeviceChange);
      if (telemetryPoll !== null) clearInterval(telemetryPoll);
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
