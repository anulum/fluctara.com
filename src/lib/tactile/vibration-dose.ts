// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tactile vibration dose: ISO 2631 and ISO 5349 limits and the limiter that enforces them
//
// The daily exposure action and limit values of ISO 2631-1 (whole body) and ISO 5349-1
// (hand-arm), the conservative digital proxy thresholds used when a transducer is not
// calibrated, the authority label that says which of the two a reading is, and the
// verified AudioWorklet limiter that counts the dose while the stem plays and tapers or
// stops it at the limits.

import {
  type IntegrityFetcher,
  verifiedModuleBytes,
  verifyRuntimeModule,
} from "../module-integrity";
import { clampUnit } from "./signal-bounds";
import type { TactileTransducerProfile, TactileVibrationWeighting } from "./transducer-profiles";

/** Eight-hour daily reference duration in seconds (`28,800 s`) for `A(8)` exposure calculations. */
export const VIBRATION_EIGHT_HOUR_SECONDS = 28_800;

/** ISO 2631-1:1997 / EU Directive 2002/44/EC whole-body daily exposure action value `A(8)` (`m/s²`). */
export const ISO_2631_EAV_A8_M_S2 = 0.5;

/** ISO 2631-1:1997 / EU Directive 2002/44/EC whole-body daily exposure limit value `A(8)` (`m/s²`). */
export const ISO_2631_ELV_A8_M_S2 = 1.15;

/** ISO 2631-1:1997 / EU Directive 2002/44/EC whole-body daily VDV action threshold (`m/s^1.75`). */
export const ISO_2631_EAV_VDV_M_S175 = 9.1;

/** ISO 2631-1:1997 / EU Directive 2002/44/EC whole-body daily VDV limit threshold (`m/s^1.75`). */
export const ISO_2631_ELV_VDV_M_S175 = 21.0;

/** ISO 5349-1:2001 / EU Directive 2002/44/EC hand-arm daily exposure action value `A(8)` (`m/s²`). */
export const ISO_5349_EAV_A8_M_S2 = 2.5;

/** ISO 5349-1:2001 / EU Directive 2002/44/EC hand-arm daily exposure limit value `A(8)` (`m/s²`). */
export const ISO_5349_ELV_A8_M_S2 = 5.0;

/** Conservative uncalibrated digital-domain `A(8)` proxy action threshold in full-scale RMS units. */
export const DEFAULT_UNCALIBRATED_PROXY_EAV_A8_FS = 0.05;

/** Conservative uncalibrated digital-domain `A(8)` proxy limit threshold in full-scale RMS units. */
export const DEFAULT_UNCALIBRATED_PROXY_ELV_A8_FS = 0.115;

/** Explicit authority label for uncalibrated ISO 2631-1 digital vibration-dose proxies. */
export const ISO_2631_PROXY_AUTHORITY =
  "digital_iso2631_weighted_proxy_not_calibrated_vibrometer" as const;

/** Explicit authority label for uncalibrated ISO 5349-1 digital vibration-dose proxies. */
export const ISO_5349_PROXY_AUTHORITY =
  "digital_iso5349_weighted_proxy_not_calibrated_vibrometer" as const;

/** Explicit authority label for accelerometer-calibrated ISO 2631-1 vibration-dose readouts. */
export const ISO_2631_CALIBRATED_AUTHORITY = "calibrated_transducer_iso2631_dose" as const;

/** Explicit authority label for accelerometer-calibrated ISO 5349-1 vibration-dose readouts. */
export const ISO_5349_CALIBRATED_AUTHORITY = "calibrated_transducer_iso5349_dose" as const;

/** Advisory exposure tier for cumulative ISO vibration-dose tracking. */
export type TactileVibrationDoseStatus = "nominal" | "tapering" | "limit_reached";

/** Authority boundary attached to every ISO vibration-dose snapshot. */
export type TactileVibrationDoseAuthority =
  | typeof ISO_2631_PROXY_AUTHORITY
  | typeof ISO_5349_PROXY_AUTHORITY
  | typeof ISO_2631_CALIBRATED_AUTHORITY
  | typeof ISO_5349_CALIBRATED_AUTHORITY;

/** Path of the tactile vibration-dose `AudioWorklet` module. */
export const TACTILE_DOSE_WORKLET_PATH = "/tactile-dose-worklet.js" as const;

/** Path of the worklet engine whose Rust limiter the dose worklet runs. */
export const TACTILE_DOSE_WASM_PATH = "/fluctara_worklet_wasm_bg.wasm" as const;

/** Name the tactile vibration-dose processor registers under. */
export const TACTILE_DOSE_PROCESSOR_NAME = "fluctara-tactile-dose-v1" as const;

const DOSE_WEIGHTING_CODES: Readonly<Record<TactileVibrationWeighting, number>> = {
  iso_2631_wk: 0,
  iso_2631_wd: 1,
  iso_5349_wh: 2,
};

/** The tactile stem's live vibration dose, as its limiter last reported it. */
export interface TactileDoseReport {
  /** Exposure tier. */
  readonly status: TactileVibrationDoseStatus;
  /** Dose taper in `[0, 1]`: it never rises and is `0` at the daily exposure limit value. */
  readonly taper: number;
  /** Frames counted until the stem fell silent. */
  readonly framesCounted: number;
  /** Frequency-weighted 8-hour equivalent digital RMS counted so far, an upper bound on delivery. */
  readonly weightedA8Fs: number;
  /** Calibrated `A(8)` in `m/s²`, or `null` for an uncalibrated transducer. */
  readonly estimatedA8MS2: number | null;
  /** Authority boundary: a digital proxy unless the transducer is calibrated. */
  readonly authority: TactileVibrationDoseAuthority;
}

/**
 * The sample-accurate vibration-dose limiter between the tactile ceiling and the transducer.
 *
 * It runs the Rust ISO 2631-1 / ISO 5349-1 limiter on the `AudioWorklet` thread: every sample,
 * with the level, the safety scale and the ceiling applied, is counted and then scaled by a dose
 * taper that never rises and reaches silence at the daily exposure limit value.
 */
export interface TactileDoseLimiter {
  /** Node to connect after the ceiling and before the output. */
  readonly node: AudioNode;
  /** Weighting the limiter counts with. */
  readonly weighting: TactileVibrationWeighting;
  /** Measured sensitivity in `m/s²` per full scale, or `null` when uncalibrated. */
  readonly calibrationMS2PerFs: number | null;
  /** Cap the limiter's gain in `[0, 1]`; the dose taper still applies. */
  setCap(cap: number): void;
  /** Receive each dose report; a later listener replaces an earlier one. */
  onReport(listener: (report: TactileDoseReport) => void): void;
  /** Stop counting; the limiter renders silence from then on. */
  stop(): void;
}

/** Digital proxy `A(8)` thresholds for an uncalibrated transducer, in full-scale RMS units. */
export interface TactileDoseProxyLimits {
  /** Exposure action value, where the taper begins. */
  readonly proxyEavA8Fs: number;
  /** Exposure limit value, where the stem falls silent. */
  readonly proxyElvA8Fs: number;
}

/** Message the dose worklet posts. */
interface TactileDoseWorkletMessage {
  readonly type?: string;
  readonly status?: TactileVibrationDoseStatus;
  readonly taper?: number;
  readonly framesCounted?: number;
  readonly weightedA8Fs?: number;
  readonly estimatedA8MS2?: number | null;
}

function doseAuthority(
  weighting: TactileVibrationWeighting,
  calibrated: boolean,
): TactileVibrationDoseAuthority {
  const handArm = weighting === "iso_5349_wh";
  if (calibrated) return handArm ? ISO_5349_CALIBRATED_AUTHORITY : ISO_2631_CALIBRATED_AUTHORITY;
  return handArm ? ISO_5349_PROXY_AUTHORITY : ISO_2631_PROXY_AUTHORITY;
}

function doseCalibration(profile: TactileTransducerProfile): number | null {
  return profile.sensitivityMS2PerFs.value;
}

/** Refuse a profile switch that would change how the running limiter counts the dose. */
export function assertSameDoseCounting(limiter: TactileDoseLimiter, next: TactileTransducerProfile): void {
  if (
    next.defaultWeighting !== limiter.weighting ||
    doseCalibration(next) !== limiter.calibrationMS2PerFs
  ) {
    throw new Error(
      "This transducer counts vibration dose differently. Stop tactile output and start it again to switch.",
    );
  }
}

/** Browser seams the vibration-dose limiter uses: module verification fetch and worklet node. */
export interface TactileDoseLimiterEnvironment {
  /** Fetch used to verify the dose worklet and its engine against the runtime module manifest. */
  fetcher?: IntegrityFetcher;
  /** `AudioWorkletNode` constructor (defaults to the global one). */
  audioWorkletNode?: typeof AudioWorkletNode;
}

/**
 * Start the vibration-dose limiter for `profile` on `context`.
 *
 * The dose worklet and the worklet engine are verified against the build's runtime module
 * manifest before the worklet registers and the engine compiles. A browser without
 * `AudioWorklet`, or a module that fails its check, is refused, and tactile output must not start.
 *
 * An uncalibrated transducer is judged against the digital proxy thresholds; `stricterLimits` may
 * lower them (a personal limit, for example) but never raise them past the defaults.
 *
 * @param context Context the tactile stem renders on (live or offline).
 * @param profile Transducer profile whose weighting and calibration the limiter counts with.
 * @param env Optional fetch and `AudioWorkletNode` overrides.
 * @param stricterLimits Optional proxy thresholds at or below the defaults.
 * @returns The running limiter.
 */
export async function createTactileDoseLimiter(
  context: BaseAudioContext,
  profile: TactileTransducerProfile,
  env: TactileDoseLimiterEnvironment = {},
  stricterLimits?: TactileDoseProxyLimits,
): Promise<TactileDoseLimiter> {
  const limits = stricterLimits ?? {
    proxyEavA8Fs: DEFAULT_UNCALIBRATED_PROXY_EAV_A8_FS,
    proxyElvA8Fs: DEFAULT_UNCALIBRATED_PROXY_ELV_A8_FS,
  };
  if (
    !(limits.proxyEavA8Fs > 0) ||
    !(limits.proxyElvA8Fs > limits.proxyEavA8Fs) ||
    !(limits.proxyEavA8Fs <= DEFAULT_UNCALIBRATED_PROXY_EAV_A8_FS) ||
    !(limits.proxyElvA8Fs <= DEFAULT_UNCALIBRATED_PROXY_ELV_A8_FS)
  ) {
    throw new RangeError(
      "Vibration-dose limits must satisfy 0 < action value < limit value, at or below the defaults.",
    );
  }
  const NodeCtor = env.audioWorkletNode ?? globalThis.AudioWorkletNode;
  if (!context.audioWorklet || typeof NodeCtor !== "function") {
    throw new Error("This browser cannot run the tactile vibration-dose limiter.");
  }
  const moduleUrl = await verifyRuntimeModule(TACTILE_DOSE_WORKLET_PATH, env.fetcher);
  await context.audioWorklet.addModule(moduleUrl);
  const wasmModule = await WebAssembly.compile(
    await verifiedModuleBytes(TACTILE_DOSE_WASM_PATH, env.fetcher),
  );
  const calibration = doseCalibration(profile);
  const node = new NodeCtor(context, TACTILE_DOSE_PROCESSOR_NAME, {
    numberOfInputs: 1,
    numberOfOutputs: 1,
    outputChannelCount: [1],
    channelCount: 1,
    channelCountMode: "explicit",
    processorOptions: {
      wasmModule,
      weightingCode: DOSE_WEIGHTING_CODES[profile.defaultWeighting],
      calibrationMS2PerFs: calibration ?? 0,
      proxyEavA8Fs: limits.proxyEavA8Fs,
      proxyElvA8Fs: limits.proxyElvA8Fs,
    },
  });
  const authority = doseAuthority(profile.defaultWeighting, calibration !== null);
  let listener: ((report: TactileDoseReport) => void) | null = null;
  node.port.onmessage = (event: MessageEvent<TactileDoseWorkletMessage>) => {
    const message = event.data;
    const report: TactileDoseReport =
      message.type === "dose"
        ? {
            status: message.status ?? "limit_reached",
            taper: message.taper ?? 0,
            framesCounted: message.framesCounted ?? 0,
            weightedA8Fs: message.weightedA8Fs ?? 0,
            estimatedA8MS2: message.estimatedA8MS2 ?? null,
            authority,
          }
        : // A refused limiter renders silence; report it as the limit.
          {
            status: "limit_reached",
            taper: 0,
            framesCounted: 0,
            weightedA8Fs: 0,
            estimatedA8MS2: null,
            authority,
          };
    listener?.(report);
  };
  return {
    node,
    weighting: profile.defaultWeighting,
    calibrationMS2PerFs: calibration,
    setCap: (cap: number) => node.port.postMessage({ type: "cap", value: clampUnit(cap) }),
    onReport: (next) => {
      listener = next;
    },
    stop: () => node.port.postMessage({ type: "stop" }),
  };
}
