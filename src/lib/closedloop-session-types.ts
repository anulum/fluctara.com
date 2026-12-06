// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Public contract of the persistent closed-loop session store
import type { DiscreteMultichannelHost } from "./audio-graph";
import type { AudioLoopbackComponent } from "./calibration-passport-contracts";
import type { ClosedLoopEngineChoice, InitialClosedLoopResolution } from "./closedloop-defaults";
import type { ClosedLoopRoutePreset } from "./closedloop-output-routing";
import type {
  AudioRouteAssessment,
  ClosedLoopSafetyDecision,
  ClosedLoopWorkletTelemetry,
  WorkletTrustFault,
} from "./closedloop-worklet-engine";
import type { AudioOutputSinkInfo } from "./loopback-calibration";
import type { BrowserSensorSession, ProjectedChannelSummary } from "./sensor-bus";

/** One logged server-macro beat frequency adaptation. */
export interface ClosedLoopAdaptation {
  /** Adapted binaural beat target in hertz. */
  readonly targetHz: number;
  /** Monotonic adaptation step number. */
  readonly at: number;
}

const PARADIGM_LABELS: Readonly<Record<ClosedLoopEngineChoice, string>> = {
  server_macro: "Server macro",
  sws_plas: "SWS PLAS (0.85 Hz)",
  theta_gamma_pac: "EEG θ–γ PAC (6→40 Hz)",
  rsa_baroreflex: "0.1 Hz RSA",
};

/** Selectable paradigm descriptors shared between the store and `/closedloop` UI. */
export const CLOSEDLOOP_PARADIGM_OPTIONS: ReadonlyArray<{
  /** The actuation engine this option selects. */
  readonly id: ClosedLoopEngineChoice;
  /** The label on its paradigm button and on the audio bar. */
  readonly label: string;
}> = (Object.keys(PARADIGM_LABELS) as ClosedLoopEngineChoice[]).map((id) => ({
  id,
  label: PARADIGM_LABELS[id],
}));

/** Human-readable name of an actuation engine, as the audio bar and the paradigm buttons show it. */
export function closedLoopParadigmLabel(choice: ClosedLoopEngineChoice): string {
  return PARADIGM_LABELS[choice];
}

/** Observable snapshot of the persistent closed-loop session store. */
export interface ClosedLoopStoreSnapshot {
  /** Whether a closed-loop audio actuation session is currently active. */
  readonly running: boolean;
  /** Whether a closed-loop session start or reconnect is in progress before audio/socket settles. */
  readonly starting: boolean;
  /** Resolved initial browser capability and Tier-1 qualification state. */
  readonly initialResolution: InitialClosedLoopResolution;
  /** Selected actuation engine (`server_macro` or local WebAssembly AudioWorklet mode). */
  readonly engineChoice: ClosedLoopEngineChoice;
  /** Selected output route latency profile. */
  readonly routePreset: ClosedLoopRoutePreset;
  /** User-adjusted synthetic/target coherence in `[0, 1]`. */
  readonly coherence: number;
  /** Active server-macro binaural target beat frequency in hertz. */
  readonly targetHz: number;
  /** Most recent measured or simulated R-R interval in milliseconds. */
  readonly lastRr: number | null;
  /** Recent server-macro frequency adaptations. */
  readonly log: readonly ClosedLoopAdaptation[];
  /** Latest caller-facing error message, if any. */
  readonly error: string | null;
  /** True when the server refused live sensor ingestion because `PUR-BIOMETRIC` is absent. */
  readonly choiceNeeded: boolean;
  /** Active Web Bluetooth heart-rate sensor session, or `null`. */
  readonly bleSession: BrowserSensorSession | null;
  /** Active WebSerial biosignal sensor session, or `null`. */
  readonly serialSession: BrowserSensorSession | null;
  /** Latest server sensor-bus projection summary, or `null`. */
  readonly liveProjection: ProjectedChannelSummary | null;
  /** Latest local WebAssembly AudioWorklet telemetry snapshot, or `null`. */
  readonly workletTelemetry: ClosedLoopWorkletTelemetry | null;
  /** Latest latched worklet trust-gate fault, or `null`. */
  readonly trustFault: WorkletTrustFault | null;
  /** Latest measured output audio route assessment, or `null`. */
  readonly routeAssessment: AudioRouteAssessment | null;
  /** Whether lock-free `SharedArrayBuffer` SPSC transport is active on the worklet. */
  readonly workletSharedSab: boolean;
  /** Discrete multichannel output host of the active tone or worklet graph, or `null`. */
  readonly multichannelHost: DiscreteMultichannelHost | null;
  /** The account's saved acoustic loopback calibration, or `null` when none is known. */
  readonly loopbackCalibration: AudioLoopbackComponent | null;
  /** Audio output sinks the browser lists, concrete and default aliases alike. */
  readonly outputSinks: readonly AudioOutputSinkInfo[];
  /** Concrete output sink chosen for the wired route, or `""` when none is chosen. */
  readonly selectedSinkId: string;
  /** Latest physiological safety decision from the running worklet, or `null` before one. */
  readonly safety: ClosedLoopSafetyDecision | null;
  /** `performance.now()` of the first finite decision in this run, or `null` before it. */
  readonly safetyFirstDecisionMs: number | null;
  /** User heart-rate comfort floor in bpm. */
  readonly safetyHrMinBpm: number;
  /** User heart-rate comfort ceiling in bpm. */
  readonly safetyHrMaxBpm: number;
}
