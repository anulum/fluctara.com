// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Discrete multichannel tactile stem: tactile channels on the headphone context's merger
//
// When the output device exposes at least four discrete channels, the tactile stem is
// attached to the validated route's tactile channels of the shared channel merger. It is
// locked to the same hardware sample clock as the dichotic headphone channels, with no
// bleed between them. The same contraindication screen, tactile-output axis and
// page-visibility mute apply. Stopping removes only the tactile nodes and leaves the
// shared context running.

import type { DiscreteMultichannelHost } from "../audio-graph";
import {
  type DiscreteMultichannelRouteV1,
  validateDiscreteMultichannelRoute,
} from "../channel-route";
import { isTactileOutputAllowed } from "../sensory-axes";
import {
  type BoneConductionRouteOptions,
  buildTactileFilterChain,
  rampAudioParam,
  resolveBoneConduction,
  retuneTactileFilterChain,
} from "./filter-chain";
import type { TactileStemEnvironment } from "./output-devices";
import {
  clampUnit,
  TACTILE_CEILING_CURVE,
  TACTILE_CEILING_GAIN,
  TACTILE_RAMP_S,
} from "./signal-bounds";
import type {
  TactileMuteReason,
  TactileStemController,
  TactileStemStatus,
} from "./stem-controller";
import {
  deriveTactileStemSpec,
  isTactileScreenComplete,
  type TactileRhythmInput,
  type TactileScreenConfirmation,
  type TactileStemSpec,
} from "./stem-spec";
import {
  getTactileTransducerProfile,
  type TactileTransducerProfileId,
} from "./transducer-profiles";
import {
  assertSameDoseCounting,
  type TactileDoseLimiter,
  type TactileDoseReport,
} from "./vibration-dose";

/** Parameters required to attach a clock-locked `25–80 Hz` tactile stem to a discrete multichannel merger. */
export interface AttachDiscreteTactileOptions {
  /** Shared `BaseAudioContext` (live `AudioContext` or `OfflineAudioContext`) owning the hardware clock. */
  readonly context: BaseAudioContext;
  /** Explicit discrete `ChannelMergerNode` feeding `context.destination`. */
  readonly merger: ChannelMergerNode;
  /** Validated discrete multichannel route declaring non-overlapping headphone and tactile channels. */
  readonly route: DiscreteMultichannelRouteV1;
  /** Completed per-session four-item somatic contraindication screen. */
  readonly screen: TactileScreenConfirmation;
  /** Initial rhythm descriptor from the active session. */
  readonly rhythm: TactileRhythmInput;
  /** Initial relative level in `[0, 1]` (defaults to `0.7`, capped at `-12 dBFS`). */
  readonly level?: number;
  /** Optional calibrated transducer profile (defaults to `"generic_bounded_25_80hz"`). */
  readonly profileId?: TactileTransducerProfileId;
  /** Initial physiological-safety supervisor scale factor in `[0, 1]` (defaults to `1`). */
  readonly safetyScale?: number;
  /** Initial cap on the vibration-dose limiter's gain in `[0, 1]` (defaults to `1`). */
  readonly doseTaperGain?: number;
  /** Optional air+bone phase-alignment routing (valid only for `supportsAirBoneRouting` profiles). */
  readonly boneConduction?: BoneConductionRouteOptions;
  /** Optional status listener invoked whenever gain, mute state or rhythm changes. */
  readonly onStatus?: (status: TactileStemStatus) => void;
  /** Optional live discrete multichannel host so merger rebuilds (e.g. seek) keep tactile output wired. */
  readonly host?: DiscreteMultichannelHost;
  /** Running vibration-dose limiter on `context` (see {@link createTactileDoseLimiter}); required. */
  readonly doseLimiter: TactileDoseLimiter;
  /** Optional injectable browser environment (e.g. custom `document`). */
  readonly env?: TactileStemEnvironment;
}

/**
 * Attach the `25–80 Hz` somatic tactile stem (`25 Hz` Butterworth HPF -> cascaded LR4 `80 Hz`
 * LPF -> `12 ms` ramped gain -> hard `-12 dBFS` `WaveShaperNode` ceiling) strictly onto
 * `options.route.tactileChannels` of `options.merger`, locked to the exact same hardware sample
 * clock as the dichotic headphone channels with zero cross-channel bleed.
 *
 * Enforces the identical four-item somatic contraindication screen, independent
 * `data-tactile-output` accessibility axis, and `visibilityState` mute rule. Stopping tears down
 * only the tactile oscillator/filter nodes without closing the shared `BaseAudioContext`.
 *
 * @param options Shared context, discrete merger, validated route, screening confirmation and rhythm.
 * @returns Running {@link TactileStemController}.
 */
export function attachDiscreteMultichannelTactileStem(
  options: AttachDiscreteTactileOptions,
): TactileStemController {
  if (!isTactileScreenComplete(options.screen)) {
    throw new Error("Confirm all four somatic screening items before starting tactile output.");
  }
  const { context, merger, route, doseLimiter } = options;
  validateDiscreteMultichannelRoute(route, context.destination.maxChannelCount);
  let currentProfile = getTactileTransducerProfile(
    options.profileId ?? "generic_bounded_25_80hz",
  );
  if (!doseLimiter) {
    throw new Error("Tactile output needs its vibration-dose limiter; create it before attaching.");
  }
  assertSameDoseCounting(doseLimiter, currentProfile);
  const resolvedBone = resolveBoneConduction(currentProfile, options.boneConduction);

  const doc = options.env?.document ?? globalThis.document;
  const [tactileLeft, tactileRight] = route.tactileChannels;
  const channelLabel = `channels:${tactileLeft + 1}-${tactileRight + 1}`;

  const carrierOsc = context.createOscillator();
  carrierOsc.type = "sine";
  const glideOsc = context.createOscillator();
  glideOsc.type = "sine";
  const glideGain = context.createGain();
  glideOsc.connect(glideGain);
  glideGain.connect(carrierOsc.frequency);

  const modGain = context.createGain();
  const modOsc = context.createOscillator();
  modOsc.type = "sine";
  const modDepth = context.createGain();
  modOsc.connect(modDepth);
  modDepth.connect(modGain.gain);

  const burstGain = context.createGain();
  const burstOsc = context.createOscillator();
  burstOsc.type = "sine";
  const burstDepth = context.createGain();
  burstOsc.connect(burstDepth);
  burstDepth.connect(burstGain.gain);

  const filterChain = buildTactileFilterChain(context, currentProfile, resolvedBone);

  const outputGain = context.createGain();
  outputGain.gain.value = 0;

  const ceilingLimiter = context.createWaveShaper();
  ceilingLimiter.curve = TACTILE_CEILING_CURVE;
  ceilingLimiter.oversample = "none";

  carrierOsc.connect(modGain);
  modGain.connect(burstGain);
  burstGain.connect(filterChain.highpass);
  filterChain.tailNode.connect(outputGain);
  outputGain.connect(ceilingLimiter);
  ceilingLimiter.connect(doseLimiter.node);
  let activeMerger: ChannelMergerNode = merger;
  doseLimiter.node.connect(activeMerger, 0, tactileLeft);
  doseLimiter.node.connect(activeMerger, 0, tactileRight);

  let currentLevel = clampUnit(options.level ?? 0.7);
  let currentSafetyScale = clampUnit(options.safetyScale ?? 1);
  let currentDoseCap = clampUnit(options.doseTaperGain ?? 1);
  let currentDose: TactileDoseReport | null = null;
  doseLimiter.setCap(currentDoseCap);
  const doseGain = () => Math.min(currentDoseCap, currentDose?.taper ?? 1);
  let currentSpec = deriveTactileStemSpec(options.rhythm);
  let stopped = false;

  const applySpec = (spec: TactileStemSpec | null) => {
    if (!spec) return;
    rampAudioParam(carrierOsc.frequency, spec.carrierHz, context);
    glideOsc.frequency.value = spec.glideRateHz > 0 ? spec.glideRateHz : 0.1;
    rampAudioParam(glideGain.gain, spec.glideHz, context);
    if (spec.modulationHz > 0) {
      modOsc.frequency.value = spec.modulationHz;
      rampAudioParam(modGain.gain, 0.5, context);
      rampAudioParam(modDepth.gain, 0.5, context);
    } else {
      rampAudioParam(modGain.gain, 1, context);
      rampAudioParam(modDepth.gain, 0, context);
    }
    if (spec.burstHz > 0) {
      burstOsc.frequency.value = spec.burstHz;
      rampAudioParam(burstGain.gain, 0.5, context);
      rampAudioParam(burstDepth.gain, 0.5, context);
    } else {
      rampAudioParam(burstGain.gain, 1, context);
      rampAudioParam(burstDepth.gain, 0, context);
    }
  };

  const currentMuteReason = (): TactileMuteReason => {
    if (doc?.documentElement && !isTactileOutputAllowed(doc)) {
      return "tactile_off";
    }
    if (doc && doc.visibilityState !== "visible") return "page_hidden";
    if (!currentSpec) return "no_rhythm";
    return null;
  };

  let snapshot: TactileStemStatus = {
    active: true,
    sinkId: channelLabel,
    level: currentLevel,
    targetGainLinear: 0,
    muteReason: currentMuteReason(),
    summary: currentSpec?.summary ?? null,
    routingMode: "discrete-multichannel",
    profileId: currentProfile.profileId,
    safetyScale: currentSafetyScale,
    doseTaperGain: doseGain(),
    dose: currentDose,
    effectiveMinHz: currentProfile.effectiveMinHz,
    effectiveMaxHz: currentProfile.effectiveMaxHz,
  };

  const syncOutputGain = () => {
    if (stopped) return;
    const muteReason = currentMuteReason();
    const targetGainLinear =
      muteReason === null
        ? currentLevel * currentSafetyScale * resolvedBone.trimLinear * TACTILE_CEILING_GAIN
        : 0;
    rampAudioParam(outputGain.gain, resolvedBone.polaritySign * targetGainLinear, context);
    snapshot = {
      active: true,
      sinkId: channelLabel,
      level: currentLevel,
      targetGainLinear,
      muteReason,
      summary: currentSpec?.summary ?? null,
      routingMode: "discrete-multichannel",
      profileId: currentProfile.profileId,
      safetyScale: currentSafetyScale,
      doseTaperGain: doseGain(),
      dose: currentDose,
      effectiveMinHz: currentProfile.effectiveMinHz,
      effectiveMaxHz: currentProfile.effectiveMaxHz,
    };
    options.onStatus?.(snapshot);
  };
  // A report only updates the status: the limiter applies the taper on the audio thread, so the
  // main thread never reschedules the output gain because of it.
  doseLimiter.onReport((report) => {
    currentDose = report;
    if (stopped) return;
    snapshot = { ...snapshot, doseTaperGain: doseGain(), dose: currentDose };
    options.onStatus?.(snapshot);
  });

  applySpec(currentSpec);
  carrierOsc.start();
  glideOsc.start();
  modOsc.start();
  burstOsc.start();
  syncOutputGain();

  const onEnvironmentChange = () => syncOutputGain();
  doc?.addEventListener("visibilitychange", onEnvironmentChange);
  const observer = doc?.documentElement ? new MutationObserver(onEnvironmentChange) : null;
  observer?.observe(doc!.documentElement, {
    attributes: true,
    attributeFilter: ["data-tactile-output"],
  });
  const unsubscribeReattach = options.host?.onDiscreteOutputReattached?.((nextOutput) => {
    if (stopped || nextOutput.merger === activeMerger) return;
    try {
      doseLimiter.node.disconnect(activeMerger);
    } catch {
      // Ignore already-disconnected merger.
    }
    activeMerger = nextOutput.merger;
    doseLimiter.node.connect(activeMerger, 0, nextOutput.route.tactileChannels[0]);
    doseLimiter.node.connect(activeMerger, 0, nextOutput.route.tactileChannels[1]);
  });

  let stopPromise: Promise<void> | null = null;

  return {
    status: () => snapshot,
    setLevel: (nextLevel: number) => {
      currentLevel = clampUnit(nextLevel);
      syncOutputGain();
    },
    setSafetyScale: (nextScale: number) => {
      currentSafetyScale = clampUnit(nextScale);
      syncOutputGain();
    },
    setDoseTaperGain: (nextTaper: number) => {
      currentDoseCap = clampUnit(nextTaper);
      doseLimiter.setCap(currentDoseCap);
      syncOutputGain();
    },
    setProfile: (nextProfileId: TactileTransducerProfileId) => {
      const next = getTactileTransducerProfile(nextProfileId);
      assertSameDoseCounting(doseLimiter, next);
      currentProfile = next;
      if (stopped) return;
      retuneTactileFilterChain(filterChain, next, context);
      syncOutputGain();
    },
    setRhythm: (nextRhythm: TactileRhythmInput) => {
      currentSpec = deriveTactileStemSpec(nextRhythm);
      applySpec(currentSpec);
      syncOutputGain();
    },
    stop: () => {
      if (stopPromise) return stopPromise;
      stopped = true;
      unsubscribeReattach?.();
      doc?.removeEventListener("visibilitychange", onEnvironmentChange);
      observer?.disconnect();
      rampAudioParam(outputGain.gain, 0, context);
      snapshot = {
        active: false,
        sinkId: null,
        level: currentLevel,
        targetGainLinear: 0,
        muteReason: null,
        summary: null,
        routingMode: "discrete-multichannel",
        profileId: currentProfile.profileId,
        safetyScale: 0,
        doseTaperGain: doseGain(),
        dose: currentDose,
        effectiveMinHz: currentProfile.effectiveMinHz,
        effectiveMaxHz: currentProfile.effectiveMaxHz,
      };
      options.onStatus?.(snapshot);
      const settleMs = context.state === "running" ? Math.ceil(TACTILE_RAMP_S * 1000) : 0;
      stopPromise = new Promise<void>((resolve) => {
        setTimeout(() => {
          try {
            carrierOsc.stop();
            glideOsc.stop();
            modOsc.stop();
            burstOsc.stop();
          } catch {
            // Ignore oscillators already stopped on teardown.
          }
          try {
            ceilingLimiter.disconnect();
          } catch {
            // Ignore already-disconnected limiter.
          }
          try {
            doseLimiter.node.disconnect();
          } catch {
            // Ignore an already-disconnected dose limiter.
          }
          doseLimiter.stop();
          resolve();
        }, settleMs);
      });
      return stopPromise;
    },
  };
}
