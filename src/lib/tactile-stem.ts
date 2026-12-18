// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tactile stem public entry point
//
// The tactile stem plays a 25–80 Hz somatic stem derived from the session's own rhythm on a
// vibroacoustic transducer. One route opens a separate AudioContext bound to an output device
// the listener chose, so the headphone signal and its parity with Studio exports stay
// untouched; the other attaches to discrete tactile channels of the headphone context. The
// parts live in src/lib/tactile/: signal bounds, transducer profiles, vibration dose, output
// devices, stem specification, the running stem's controller, the shared filter chain, and
// the two route builders. This module re-exports their public names, so callers keep one
// import path.

export {
  MAX_BONE_CONDUCTION_DELAY_MS,
  MIN_BONE_CONDUCTION_TRIM_DB,
  RESONANCE_DAMPING_GAIN_DB,
  RESONANCE_DAMPING_Q,
  TACTILE_CEILING_CURVE_SAMPLES,
  TACTILE_CEILING_DBFS,
  TACTILE_CEILING_GAIN,
  TACTILE_MAX_HZ,
  TACTILE_MIN_HZ,
  TACTILE_RAMP_S,
  TACTILE_SUBBASS_CARRIER_HZ,
  buildTactileCeilingCurve,
} from "./tactile/signal-bounds";

export {
  TACTILE_TRANSDUCER_PROFILES,
  computeEffectiveTactileBand,
  getTactileTransducerProfile,
  listTactileTransducerProfiles,
} from "./tactile/transducer-profiles";
export type {
  TactileProvenanceScalar,
  TactileTransducerProfile,
  TactileTransducerProfileId,
  TactileValueProvenance,
  TactileVibrationWeighting,
} from "./tactile/transducer-profiles";

export {
  DEFAULT_UNCALIBRATED_PROXY_EAV_A8_FS,
  DEFAULT_UNCALIBRATED_PROXY_ELV_A8_FS,
  ISO_2631_CALIBRATED_AUTHORITY,
  ISO_2631_EAV_A8_M_S2,
  ISO_2631_EAV_VDV_M_S175,
  ISO_2631_ELV_A8_M_S2,
  ISO_2631_ELV_VDV_M_S175,
  ISO_2631_PROXY_AUTHORITY,
  ISO_5349_CALIBRATED_AUTHORITY,
  ISO_5349_EAV_A8_M_S2,
  ISO_5349_ELV_A8_M_S2,
  ISO_5349_PROXY_AUTHORITY,
  TACTILE_DOSE_PROCESSOR_NAME,
  TACTILE_DOSE_WASM_PATH,
  TACTILE_DOSE_WORKLET_PATH,
  VIBRATION_EIGHT_HOUR_SECONDS,
  createTactileDoseLimiter,
} from "./tactile/vibration-dose";
export type {
  TactileDoseLimiter,
  TactileDoseLimiterEnvironment,
  TactileDoseProxyLimits,
  TactileDoseReport,
  TactileVibrationDoseAuthority,
  TactileVibrationDoseStatus,
} from "./tactile/vibration-dose";

export {
  canRouteDiscreteMultichannel,
  canRouteTactileStem,
  canSelectAudioOutput,
  listTactileOutputSinks,
  probeHardwareMaxChannelCount,
  promptTactileOutputSink,
} from "./tactile/output-devices";
export type {
  SinkCapableAudioContext,
  TactileMediaDeviceEntry,
  TactileMediaDevices,
  TactileOutputSink,
  TactileStemEnvironment,
} from "./tactile/output-devices";

export {
  EMPTY_TACTILE_SCREEN,
  deriveTactileStemSpec,
  isTactileScreenComplete,
  tactileRhythmFromScene,
  tactileRhythmFromStudioRequest,
} from "./tactile/stem-spec";
export type {
  TactileRhythmInput,
  TactileScreenConfirmation,
  TactileSteadyRhythmInput,
  TactileStemSpec,
  TactileVagalRhythmInput,
} from "./tactile/stem-spec";

export type {
  TactileMuteReason,
  TactileRoutingMode,
  TactileStemController,
  TactileStemStatus,
} from "./tactile/stem-controller";

export type { BoneConductionRouteOptions } from "./tactile/filter-chain";
export { startTactileStem } from "./tactile/secondary-sink-stem";
export type { StartTactileStemOptions } from "./tactile/secondary-sink-stem";
export { attachDiscreteMultichannelTactileStem } from "./tactile/multichannel-stem";
export type { AttachDiscreteTactileOptions } from "./tactile/multichannel-stem";
