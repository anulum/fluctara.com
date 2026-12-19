// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Public closed-loop AudioWorklet API

export type {
  ClosedLoopWorkletMode,
  WorkletTrustState,
  WorkletRouteRefusal,
  WorkletModeRefusal,
  WorkletTrustFault,
  RealtimePacketQuality,
  SensorRingPacketInput,
  SensorRingPushResult,
  SensorSampleRingBuffer,
  ClosedLoopWorkletTelemetry,
  ClosedLoopTelemetryReader,
  AudioRouteProbeInput,
  AudioRouteAssessment,
  WorkletAudioParamLike,
  WorkletAudioNodeLike,
  WorkletGainNodeLike,
  WorkletMessageEventLike,
  WorkletMessagePortLike,
  WorkletNodeLike,
  WorkletDestinationNodeLike,
  AudioWorkletLoaderLike,
  WorkletAudioContextLike,
  AudioWorkletNodeOptionsLike,
  AudioWorkletNodeConstructorLike,
  ClosedLoopWasmFetchResponse,
  ClosedLoopWorkletSessionOptions,
  RouteProfileUpdateInput,
  WorkletSampleIngestInput,
  SspeSlotConfig,
  ClosedLoopSafetyFlightEntry,
  ClosedLoopSafetyDecision,
  ClosedLoopWorkletSession,
} from "./closedloop-worklet/contracts";
export {
  CLOSEDLOOP_WORKLET_MODULE_PATH,
  CLOSEDLOOP_WASM_ASSET_PATH,
  clearCachedClosedLoopWasmModule,
  loadClosedLoopWasmModule,
} from "./closedloop-worklet/loader";
export {
  SENSOR_RING_CAPACITY,
  SENSOR_RING_MAX_SLOT_SAMPLES,
  SENSOR_RING_SLOT_STRIDE,
  SENSOR_RING_SAB_BYTES,
  createSensorSampleRingBuffer,
  inferWorkletSlotForMeasure,
  inferWorkletSlotsForFrame,
} from "./closedloop-worklet/ring";
export { TIER1_MAX_ROUTE_LATENCY_MS, assessAudioRouteLatency } from "./closedloop-worklet/route";
export {
  CLOSEDLOOP_TELEMETRY_F64_LEN,
  CLOSEDLOOP_TELEMETRY_SAB_BYTES,
  CLOSEDLOOP_TELEMETRY_POLL_MS,
  decodeClosedLoopTelemetry,
  createClosedLoopTelemetryReader,
} from "./closedloop-worklet/telemetry";
export {
  CLOSEDLOOP_WORKLET_PROCESSOR_NAME,
  startClosedLoopWorkletSession,
} from "./closedloop-worklet/session";
