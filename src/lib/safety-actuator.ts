// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Closed-loop safety observation and haptic actuator

import { useEffect, useState } from "react";

/** One sensor tick for the physiological safety supervisor. */
export interface ClosedLoopSafetyObservation {
  /** Monotonic milliseconds. */
  readonly nowMs: number;
  /** Heart rate in bpm. `null` is missing. A non-finite number is present and invalid. */
  readonly hrBpm: number | null;
  /** RMSSD in milliseconds, with the same missingness rule. */
  readonly rmssdMs: number | null;
  /** Personal RMSSD baseline in milliseconds. Missing uses the absolute floor. */
  readonly rmssdBaselineMs: number | null;
  /** Peak EEG magnitude in microvolts, with the same missingness rule. */
  readonly eegPeakUv: number | null;
  /** Normalised signal quality, with the same missingness rule. */
  readonly signalQuality: number | null;
  /** User heart-rate floor in bpm. */
  readonly hrMinBpm: number;
  /** User heart-rate ceiling in bpm. */
  readonly hrMaxBpm: number;
}

/** Default comfort floor. It matches the Rust supervisor. */
export const DEFAULT_SAFETY_HR_MIN_BPM = 42;
/** Default comfort ceiling. It matches the Rust supervisor. */
export const DEFAULT_SAFETY_HR_MAX_BPM = 115;

/**
 * Supervisor haptic scale applied to breath cues, DualSense and Joy-Con.
 * `1` is full output. A trip lowers it. `0` is silence. It does not add a pulse.
 */
let safetyHapticScale = 1;

/**
 * Keep `null` missing. Do not turn a missing sample into NaN, and do not turn NaN into missing.
 * @param value A sample, or `null` when the sensor did not report it.
 * @returns The same present number, including NaN, or `null`.
 */
export function presentSafetySample(value: number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  return value;
}

/**
 * Peak magnitude of a sample block. The first non-finite sample is returned as itself.
 * An empty block is missing.
 * @param values Sample block from a signal frame.
 * @returns The peak, a non-finite present value, or `null`.
 */
export function safetyPeakSample(values: ArrayLike<number> | null | undefined): number | null {
  if (!values || values.length === 0) return null;
  let peak = 0;
  for (let index = 0; index < values.length; index += 1) {
    const value = values[index] ?? null;
    if (value === null) continue;
    if (!Number.isFinite(value)) return value;
    peak = Math.max(peak, Math.abs(value));
  }
  return peak;
}

/**
 * Build the observation the worklet evaluates. Heart rate comes from the live sample.
 * @param input The clock, the optional heart rate, and the person's comfort bounds.
 * @returns An observation whose missing fields are `null`.
 */
export function closedLoopSafetyObservation(input: {
  nowMs: number;
  hrBpm: number | null | undefined;
  rmssdMs?: number | null;
  rmssdBaselineMs?: number | null;
  eegPeakUv?: number | null;
  signalQuality?: number | null;
  hrMinBpm?: number;
  hrMaxBpm?: number;
}): ClosedLoopSafetyObservation {
  return {
    nowMs: input.nowMs,
    hrBpm: presentSafetySample(input.hrBpm),
    rmssdMs: presentSafetySample(input.rmssdMs),
    rmssdBaselineMs: presentSafetySample(input.rmssdBaselineMs),
    eegPeakUv: presentSafetySample(input.eegPeakUv),
    signalQuality: presentSafetySample(input.signalQuality),
    hrMinBpm: input.hrMinBpm ?? DEFAULT_SAFETY_HR_MIN_BPM,
    hrMaxBpm: input.hrMaxBpm ?? DEFAULT_SAFETY_HR_MAX_BPM,
  };
}

/**
 * RMSSD of successive R-R intervals. One interval is missing. A non-finite interval is present and invalid.
 * @param rrMs R-R intervals in milliseconds.
 * @returns RMSSD, a present non-finite value, or `null` when fewer than two intervals were supplied.
 */
export function rmssdFromRrIntervals(rrMs: ArrayLike<number> | null | undefined): number | null {
  if (!rrMs || rrMs.length < 2) return null;
  let sum = 0;
  for (let index = 1; index < rrMs.length; index += 1) {
    const previous = rrMs[index - 1] ?? null;
    const current = rrMs[index] ?? null;
    if (previous === null || current === null) return null;
    if (!Number.isFinite(previous)) return previous;
    if (!Number.isFinite(current)) return current;
    const delta = current - previous;
    sum += delta * delta;
  }
  return Math.sqrt(sum / (rrMs.length - 1));
}

/**
 * Map frame quality annotations onto the supervisor's 0..1 quality.
 * An empty list is missing. `invalid` is 0. `warning` is 0.5. Anything else is 1.
 * @param quality Annotations on the sensor frame.
 * @returns The quality sample, or `null` when the frame did not grade itself.
 */
export function signalQualityFromAnnotations(
  quality: ReadonlyArray<{ severity?: string | null }> | null | undefined,
): number | null {
  if (!quality || quality.length === 0) return null;
  if (quality.some((item) => item.severity === "invalid")) return 0;
  if (quality.some((item) => item.severity === "warning")) return 0.5;
  return 1;
}

/**
 * Clamp one governed optical sample into 0..1. A missing sample is 0.
 * This is not the session dose. {@link safetyDoseDecision} chooses inactive, pending, or decided.
 * @param scale The last optical scale, or `null` when that sample is absent.
 * @returns A finite scale in 0..1.
 */
export function closedSafetyOpticalScale(scale: number | null | undefined): number {
  if (typeof scale !== "number" || !Number.isFinite(scale)) return 0;
  return Math.min(1, Math.max(0, scale));
}

/** Visible copy while a running supervisor has not decided yet. */
export const SAFETY_PENDING_STATUS = "waiting for sensor signal";

/** The supervisor's grounding ramp, in milliseconds. The first decision rises on this same curve. */
export const SAFETY_SUPERVISOR_RAMP_MS = 3000;

/** Which supervisor state is governing the open visual dose. */
export type SafetyDoseState = "inactive" | "pending" | "decided";

/** The scale a render must use, and the status the person must be able to see. */
export interface SafetyDose {
  /** `inactive` is open-loop. `pending` is waiting. `decided` follows the supervisor. */
  readonly state: SafetyDoseState;
  /** Optical scale in 0..1. Inactive is 1. Pending is 0. Decided ramps, then tracks. */
  readonly opticalScale: number;
  /** Empty except while pending, when it is {@link SAFETY_PENDING_STATUS}. */
  readonly status: string;
}

/** Inputs for {@link safetyDoseDecision}. */
export interface SafetyDoseInput {
  /** A closed-loop worklet supervisor run is engaged. */
  readonly engaged: boolean;
  /** Last supervisor optical scale, or `null` before a decision. */
  readonly optical: number | null | undefined;
  /** `performance.now()` when the first finite decision arrived. */
  readonly firstDecisionMs?: number | null;
  /** Current `performance.now()`. Omit only in a pure call that supplies both clocks. */
  readonly nowMs?: number | null;
}

/**
 * Rise on the supervisor's 3-second half-cosine, from 0 at the decision to 1 at the end.
 * The grounding ramp falls with `0.5 * (1 + cos(...))`. This is that curve inverted.
 * @param elapsedMs Milliseconds since the first finite decision. Negative counts as 0.
 * @returns A rise in 0..1.
 */
export function safetySupervisorRise(elapsedMs: number): number {
  const elapsed = Math.min(SAFETY_SUPERVISOR_RAMP_MS, Math.max(0, elapsedMs));
  return 0.5 * (1 - Math.cos((Math.PI * elapsed) / SAFETY_SUPERVISOR_RAMP_MS));
}

/**
 * Optical dose for one render.
 *
 * Inactive: no supervisor run, including a `server_macro` run. Scale 1. Open-loop limits apply.
 * Pending: the run is engaged and no finite decision has arrived. Scale 0, with a visible status.
 * Decided: the supervisor scale. A trip (0) is 0 immediately. The first positive decision
 * ramps in and never jumps.
 * @param input Engagement, the last optical sample, and the ramp clock.
 * @returns The state, the scale, and the status string.
 */
export function safetyDoseDecision(input: SafetyDoseInput): SafetyDose {
  if (!input.engaged) {
    return { state: "inactive", opticalScale: 1, status: "" };
  }
  const sample = input.optical;
  if (typeof sample !== "number" || !Number.isFinite(sample)) {
    return { state: "pending", opticalScale: 0, status: SAFETY_PENDING_STATUS };
  }
  const target = Math.min(1, Math.max(0, sample));
  if (target === 0) {
    return { state: "decided", opticalScale: 0, status: "" };
  }
  const start = input.firstDecisionMs;
  const now = input.nowMs;
  if (
    typeof start !== "number" ||
    !Number.isFinite(start) ||
    typeof now !== "number" ||
    !Number.isFinite(now)
  ) {
    return { state: "decided", opticalScale: 0, status: "" };
  }
  const rise = safetySupervisorRise(now - start);
  return { state: "decided", opticalScale: target * rise, status: "" };
}

/** A worklet supervisor is engaged. Server-macro playback has no supervisor. */
export function safetySupervisorEngaged(input: {
  engineChoice: string;
  running: boolean;
  starting: boolean;
}): boolean {
  return input.engineChoice !== "server_macro" && (input.running || input.starting);
}

/**
 * Re-render through the first-decision ramp. Inactive and pending do not tick.
 * @param input Engagement, the supervisor sample, and the first-decision clock.
 * @returns The dose for this frame.
 */
export function useRampedSafetyDose(input: SafetyDoseInput): SafetyDose {
  const [nowMs, setNowMs] = useState(() => (typeof performance === "undefined" ? 0 : performance.now()));
  const sample = input.optical;
  const ramping =
    input.engaged &&
    typeof sample === "number" &&
    Number.isFinite(sample) &&
    sample > 0 &&
    typeof input.firstDecisionMs === "number";
  const start = input.firstDecisionMs ?? null;
  useEffect(() => {
    if (!ramping || start === null) return;
    const id = window.setInterval(() => {
      const now = performance.now();
      setNowMs(now);
      if (now - start >= SAFETY_SUPERVISOR_RAMP_MS) window.clearInterval(id);
    }, 50);
    return () => window.clearInterval(id);
  }, [ramping, start]);
  return safetyDoseDecision({ ...input, nowMs });
}

/** Remember the supervisor haptic scale. Non-finite input fails closed at 0. */
export function setSafetyHapticScale(scale: number): void {
  if (!Number.isFinite(scale)) {
    safetyHapticScale = 0;
    return;
  }
  safetyHapticScale = Math.min(1, Math.max(0, scale));
}

/** The scale breath cues, DualSense and Joy-Con are using. */
export function currentSafetyHapticScale(): number {
  return safetyHapticScale;
}

/**
 * Scale a haptic amplitude down with the supervisor. Scale 0 is silence. This does not add vibration.
 * @param amplitude Requested amplitude in 0..1.
 * @param scale Supervisor haptic scale. Defaults to the scale last published by the session.
 * @returns The amplitude the actuator may use.
 */
export function scaleHapticAmplitude(amplitude: number, scale = currentSafetyHapticScale()): number {
  if (!Number.isFinite(amplitude) || !Number.isFinite(scale) || amplitude <= 0 || scale <= 0) return 0;
  return amplitude * Math.min(1, Math.max(0, scale));
}

const SAFETY_SHA256_K_VIEW = (() => {
  const table = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  const view = new DataView(new ArrayBuffer(table.length * 4));
  table.forEach((word, index) => view.setUint32(index * 4, word, false));
  return view;
})();

/** FIPS 180-4 SHA-256. Same digest as the native flight recorder. */
export function safetySha256(message: Uint8Array): Uint8Array {
  const bitLen = BigInt(message.length) * BigInt(8);
  const paddedLen = ((message.length + 9 + 63) >> 6) << 6;
  const padded = new Uint8Array(paddedLen);
  padded.set(message);
  padded[message.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setBigUint64(paddedLen - 8, bitLen, false);
  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;
  const words = new DataView(new ArrayBuffer(256));
  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let index = 0; index < 16; index += 1) {
      words.setUint32(index * 4, view.getUint32(offset + index * 4, false), false);
    }
    for (let index = 16; index < 64; index += 1) {
      const older = words.getUint32((index - 15) * 4, false);
      const recent = words.getUint32((index - 2) * 4, false);
      const small =
        ((older >>> 7) | (older << 25)) ^ ((older >>> 18) | (older << 14)) ^ (older >>> 3);
      const large =
        ((recent >>> 17) | (recent << 15)) ^
        ((recent >>> 19) | (recent << 13)) ^
        (recent >>> 10);
      const nextWord =
        (words.getUint32((index - 16) * 4, false) +
          small +
          words.getUint32((index - 7) * 4, false) +
          large) >>>
        0;
      words.setUint32(index * 4, nextWord, false);
    }
    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;
    for (let index = 0; index < 64; index += 1) {
      const s1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const choose = (e & f) ^ (~e & g);
      const temp1 =
        (h +
          s1 +
          choose +
          SAFETY_SHA256_K_VIEW.getUint32(index * 4, false) +
          words.getUint32(index * 4, false)) >>>
        0;
      const s0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const majority = (a & b) ^ (a & c) ^ (b & c);
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + ((s0 + majority) >>> 0)) >>> 0;
    }
    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }
  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, h0, false);
  outView.setUint32(4, h1, false);
  outView.setUint32(8, h2, false);
  outView.setUint32(12, h3, false);
  outView.setUint32(16, h4, false);
  outView.setUint32(20, h5, false);
  outView.setUint32(24, h6, false);
  outView.setUint32(28, h7, false);
  return out;
}

/**
 * Canonical flight-entry hash shared with the native recorder and the worklet ring.
 * @param tsMs Monotonic milliseconds.
 * @param stateCode Supervisor state byte.
 * @param reasonCode Trigger reason byte.
 * @param optical Optical scale.
 * @param audio Audio scale.
 * @param haptic Haptic scale.
 * @param prev Previous 32-byte hash. A new ring starts from 32 zero bytes.
 * @returns The 32-byte SHA-256.
 */
export function canonicalFlightEntryHash(
  tsMs: number,
  stateCode: number,
  reasonCode: number,
  optical: number,
  audio: number,
  haptic: number,
  prev: Uint8Array,
): Uint8Array {
  const payload = new Uint8Array(66);
  const view = new DataView(payload.buffer);
  view.setFloat64(0, tsMs, true);
  payload[8] = stateCode & 255;
  payload[9] = reasonCode & 255;
  view.setFloat64(10, optical, true);
  view.setFloat64(18, audio, true);
  view.setFloat64(26, haptic, true);
  payload.set(prev, 34);
  return safetySha256(payload);
}
