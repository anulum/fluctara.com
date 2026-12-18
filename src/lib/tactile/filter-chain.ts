// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tactile stem filter chain: band-limiting filters, bone-conduction alignment and ramps
//
// The Web Audio nodes both tactile routes build the same way: a second-order Butterworth
// high-pass and a cascaded fourth-order Linkwitz-Riley low-pass at the profile's effective
// band, the profile's passive resonance notch, the caller-calibrated bone-conduction delay,
// trim and polarity for air+bone headsets, the retune applied when the listener switches
// profile, and the 12 ms click-free parameter ramp.

import {
  MAX_BONE_CONDUCTION_DELAY_MS,
  MIN_BONE_CONDUCTION_TRIM_DB,
  TACTILE_RAMP_S,
} from "./signal-bounds";
import type { TactileTransducerProfile } from "./transducer-profiles";

/** Air+bone phase-alignment options for hybrid bone-conduction headsets (e.g. Shokz OpenRun Pro 2). */
export interface BoneConductionRouteOptions {
  /** Explicit caller-calibrated bone-stem delay in `[0, 20] ms` (defaults to `0` uncalibrated). */
  readonly boneDelayMs?: number;
  /** Passive bone-stem trim in `[-24, 0] dB` (strictly attenuating, defaults to `0`). */
  readonly boneTrimDb?: number;
  /** Whether to invert polarity (`180°`) on the bone-conduction stem relative to air. */
  readonly invertBonePolarity?: boolean;
}

/** Bone-conduction routing after validation: the delay, linear trim and polarity to apply. */
export interface ResolvedBoneConduction {
  /** Bone-stem delay in milliseconds, within `[0, 20]`. */
  readonly delayMs: number;
  /** Passive linear trim gain in `(0, 1]`. */
  readonly trimLinear: number;
  /** `-1` to invert the bone stem's polarity relative to air, otherwise `1`. */
  readonly polaritySign: 1 | -1;
}

/**
 * Validate the air+bone routing options against the profile and resolve what to apply.
 *
 * Without options the stem plays unaligned at unit trim. With options the profile must support
 * air+bone routing, the delay must lie in `[0, 20] ms` and the trim in `[-24, 0] dB`.
 *
 * @param profile The transducer profile the stem plays through.
 * @param options The caller's calibration, if any.
 * @returns The resolved delay, linear trim and polarity.
 * @throws Error when the profile cannot route air+bone or a value is out of range.
 */
export function resolveBoneConduction(
  profile: TactileTransducerProfile,
  options?: BoneConductionRouteOptions,
): ResolvedBoneConduction {
  if (!options) {
    return { delayMs: 0, trimLinear: 1, polaritySign: 1 };
  }
  if (!profile.supportsAirBoneRouting) {
    throw new Error(
      `Transducer profile "${profile.profileId}" does not support air+bone phase routing.`,
    );
  }
  const delayMs = options.boneDelayMs ?? 0;
  const trimDb = options.boneTrimDb ?? 0;
  if (!Number.isFinite(delayMs) || delayMs < 0 || delayMs > MAX_BONE_CONDUCTION_DELAY_MS) {
    throw new Error(
      `Bone-conduction delay must be finite within [0, ${MAX_BONE_CONDUCTION_DELAY_MS}] ms.`,
    );
  }
  if (!Number.isFinite(trimDb) || trimDb > 0 || trimDb < MIN_BONE_CONDUCTION_TRIM_DB) {
    throw new Error(
      `Bone-conduction trim must be passive and finite within [${MIN_BONE_CONDUCTION_TRIM_DB}, 0] dB.`,
    );
  }
  return {
    delayMs,
    trimLinear: Math.pow(10, trimDb / 20),
    polaritySign: options.invertBonePolarity ? -1 : 1,
  };
}

/** Butterworth second-order quality factor (`1 / sqrt(2)`), cascaded twice for LR4. */
const BUTTERWORTH_Q = Math.SQRT1_2;

/**
 * Move `param` to `target` over the 12 ms click-free ramp while `context` runs; set it at once
 * when the context is not running or the parameter cannot schedule ramps.
 *
 * @param param The parameter to move.
 * @param target Its new value.
 * @param context The context whose clock schedules the ramp.
 */
export function rampAudioParam(param: AudioParam, target: number, context: BaseAudioContext): void {
  if (
    context.state === "running" &&
    typeof context.currentTime === "number" &&
    typeof param.setValueAtTime === "function" &&
    typeof param.linearRampToValueAtTime === "function"
  ) {
    const now = context.currentTime;
    if (typeof param.cancelAndHoldAtTime === "function") {
      param.cancelAndHoldAtTime(now);
    } else {
      param.cancelScheduledValues(now);
      param.setValueAtTime(param.value, now);
    }
    param.linearRampToValueAtTime(target, now + TACTILE_RAMP_S);
    return;
  }
  param.value = target;
}

/** The band-limiting nodes of one tactile stem and the node its signal leaves from. */
export interface TactileFilterChain {
  /** Second-order Butterworth high-pass at the profile's effective lower edge; the chain input. */
  readonly highpass: BiquadFilterNode;
  /** First Butterworth low-pass of the LR4 pair at the profile's effective upper edge. */
  readonly lowpassA: BiquadFilterNode;
  /** Second Butterworth low-pass of the LR4 pair. */
  readonly lowpassB: BiquadFilterNode;
  /** Passive resonance notch, or `null` when the profile has none. */
  readonly resonanceNotch: BiquadFilterNode | null;
  /** Last node of the chain, which the caller connects onward. */
  readonly tailNode: AudioNode;
}

/**
 * Build the stem's filter chain on `context`: Butterworth high-pass, cascaded LR4 low-pass at the
 * profile's effective band, the profile's resonance notch if it has one, and the bone-conduction
 * delay when one is set.
 *
 * @param context The context the stem renders on.
 * @param profile The transducer profile.
 * @param resolvedBone The resolved bone-conduction routing.
 * @returns The connected chain; the caller connects its input and `tailNode`.
 */
export function buildTactileFilterChain(
  context: BaseAudioContext,
  profile: TactileTransducerProfile,
  resolvedBone: ResolvedBoneConduction,
): TactileFilterChain {
  const highpass = context.createBiquadFilter();
  highpass.type = "highpass";
  highpass.frequency.value = profile.effectiveMinHz;
  highpass.Q.value = BUTTERWORTH_Q;

  const lowpassA = context.createBiquadFilter();
  lowpassA.type = "lowpass";
  lowpassA.frequency.value = profile.effectiveMaxHz;
  lowpassA.Q.value = BUTTERWORTH_Q;

  const lowpassB = context.createBiquadFilter();
  lowpassB.type = "lowpass";
  lowpassB.frequency.value = profile.effectiveMaxHz;
  lowpassB.Q.value = BUTTERWORTH_Q;

  highpass.connect(lowpassA);
  lowpassA.connect(lowpassB);
  let tailNode: AudioNode = lowpassB;

  let resonanceNotch: BiquadFilterNode | null = null;
  if (profile.resonanceNotchHz !== null) {
    resonanceNotch = context.createBiquadFilter();
    resonanceNotch.type = "peaking";
    resonanceNotch.frequency.value = profile.resonanceNotchHz;
    resonanceNotch.Q.value = profile.resonanceNotchQ;
    if (resonanceNotch.gain) {
      resonanceNotch.gain.value = profile.resonanceNotchGainDb;
    }
    tailNode.connect(resonanceNotch);
    tailNode = resonanceNotch;
  }

  if (resolvedBone.delayMs > 0 && typeof context.createDelay === "function") {
    const boneDelayNode = context.createDelay(0.025);
    boneDelayNode.delayTime.value = resolvedBone.delayMs / 1000;
    tailNode.connect(boneDelayNode);
    tailNode = boneDelayNode;
  }

  return { highpass, lowpassA, lowpassB, resonanceNotch, tailNode };
}

/**
 * Ramp a running chain to another profile's band and resonance notch; a profile without a notch
 * ramps the existing notch's gain to `0 dB`.
 *
 * @param chain The running chain.
 * @param next The profile to switch to.
 * @param context The context whose clock schedules the ramps.
 */
export function retuneTactileFilterChain(
  chain: TactileFilterChain,
  next: TactileTransducerProfile,
  context: BaseAudioContext,
): void {
  rampAudioParam(chain.highpass.frequency, next.effectiveMinHz, context);
  rampAudioParam(chain.lowpassA.frequency, next.effectiveMaxHz, context);
  rampAudioParam(chain.lowpassB.frequency, next.effectiveMaxHz, context);
  if (chain.resonanceNotch?.gain) {
    if (next.resonanceNotchHz !== null) {
      rampAudioParam(chain.resonanceNotch.frequency, next.resonanceNotchHz, context);
      rampAudioParam(chain.resonanceNotch.gain, next.resonanceNotchGainDb, context);
    } else {
      rampAudioParam(chain.resonanceNotch.gain, 0, context);
    }
  }
}
