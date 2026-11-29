// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Neurodivergent sensory-load governor and Calm Chrome policy.

/** Supported sensory-load governance profiles. */
export type SensoryLoadMode = "standard" | "gentle";

/** Reason codes disclosing every narrowing action applied by the governor. */
export type SensoryLoadAdjustment =
  | "visual_pulse_disabled"
  | "tactile_axis_disabled"
  | "audio_ceiling"
  | "haptic_ceiling"
  | "combined_ceiling"
  | "harmonic_brightness_reduced"
  | "ramp_slowed";

/** Immutable sensory ceilings and UI predictability contract for one mode. */
export interface SensoryLoadPolicy {
  /** Active governance profile identifier. */
  readonly mode: SensoryLoadMode;
  /** Maximum simultaneous sum of normalised audio + visual + haptic intensities. */
  readonly maxCombinedLoad: number;
  /** Maximum normalised audio intensity (`[0, 1]`). */
  readonly maxAudioLoad: number;
  /** Maximum normalised visual pulse intensity (`[0, 1]`). */
  readonly maxVisualLoad: number;
  /** Maximum normalised haptic/tactile intensity (`[0, 1]`). */
  readonly maxHapticLoad: number;
  /** Maximum normalised harmonic brightness (`[0, 1]`). */
  readonly maxHarmonicBrightness: number;
  /** Minimum transition ramp duration in seconds. */
  readonly minRampSeconds: number;
  /** Whether visual luminance/flicker pulses may run. */
  readonly allowVisualPulse: boolean;
  /** Whether unrequested transient toast popups may appear. */
  readonly allowSurpriseToasts: boolean;
  /** Predictable fixed UI transition duration in milliseconds (`0` for instant). */
  readonly fixedTransitionMs: number;
}

/** Requested multimodal intensity levels before sensory-load governance. */
export interface SensoryLoadRequest {
  /** Requested normalised audio intensity (`[0, 1]`). */
  audioLoad: number;
  /** Requested normalised visual pulse intensity (`[0, 1]`). */
  visualLoad: number;
  /** Requested normalised tactile/haptic intensity (`[0, 1]`). */
  hapticLoad: number;
  /** Optional normalised harmonic brightness (`[0, 1]`, defaults to `1`). */
  harmonicBrightness?: number;
  /** Optional requested fade/transition ramp in seconds (defaults to `0.5`). */
  rampSeconds?: number;
}

/** Caller-supplied accessibility and narrowing controls for the governor. */
export interface SensoryLoadGovernorOptions {
  /** Requested governance profile (`standard` or `gentle`). */
  mode?: SensoryLoadMode;
  /** Whether Calm Chrome is active (suppresses surprise toasts and visual pulse). */
  calmChrome?: boolean;
  /** Whether reduced visual motion is active. */
  reducedMotion?: boolean;
  /** Whether the tactile output axis is allowed on this device. */
  tactileOutput?: boolean;
  /** Whether the haptic cues axis is allowed on this device. */
  hapticCues?: boolean;
  /** Optional stricter combined ceiling; can only narrow, never expand the policy ceiling. */
  maxCombinedLoadOverride?: number;
}

/** Deterministic governed multimodal intensities with full narrowing provenance. */
export interface GovernedSensoryOutput {
  /** Effective governance profile. */
  readonly mode: SensoryLoadMode;
  /** Governed normalised audio intensity (`[0, 1]`). */
  readonly audioLoad: number;
  /** Governed normalised visual pulse intensity (`[0, 1]`). */
  readonly visualLoad: number;
  /** Governed normalised haptic/tactile intensity (`[0, 1]`). */
  readonly hapticLoad: number;
  /** Combined simultaneous sensory sum (`audioLoad + visualLoad + hapticLoad`). */
  readonly totalLoad: number;
  /** Active combined ceiling enforced on this evaluation. */
  readonly effectiveCombinedCeiling: number;
  /** Governed harmonic brightness (`[0, 1]`). */
  readonly harmonicBrightness: number;
  /** Governed transition ramp duration in seconds. */
  readonly rampSeconds: number;
  /** Whether visual pulses are permitted under these settings. */
  readonly allowVisualPulse: boolean;
  /** Whether unrequested surprise toast popups are permitted. */
  readonly allowSurpriseToasts: boolean;
  /** Fixed UI transition duration in milliseconds. */
  readonly fixedTransitionMs: number;
  /** True whenever at least one requested value was narrowed or blocked. */
  readonly wasCapped: boolean;
  /** Ordered deterministic list of narrowing reason codes applied. */
  readonly adjustments: readonly SensoryLoadAdjustment[];
}

/** Immutable policy definitions for standard and neurodivergent gentle modes. */
export const SENSORY_LOAD_POLICIES: Readonly<Record<SensoryLoadMode, SensoryLoadPolicy>> = {
  standard: {
    mode: "standard",
    maxCombinedLoad: 2.2,
    maxAudioLoad: 1.0,
    maxVisualLoad: 1.0,
    maxHapticLoad: 1.0,
    maxHarmonicBrightness: 1.0,
    minRampSeconds: 0.05,
    allowVisualPulse: true,
    allowSurpriseToasts: true,
    fixedTransitionMs: 180,
  },
  gentle: {
    mode: "gentle",
    maxCombinedLoad: 0.9,
    maxAudioLoad: 0.65,
    maxVisualLoad: 0.0,
    maxHapticLoad: 0.45,
    maxHarmonicBrightness: 0.4,
    minRampSeconds: 2.5,
    allowVisualPulse: false,
    allowSurpriseToasts: false,
    fixedTransitionMs: 0,
  },
};

function clampUnit(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.min(1, value);
}

function clampNonNegative(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return value;
}

/** Normalise a persisted or user-supplied sensory-load profile identifier. */
export function normaliseSensoryLoadMode(value: unknown): SensoryLoadMode {
  return value === "gentle" ? "gentle" : "standard";
}

/** Return the immutable sensory-load policy for `mode`. */
export function policyForSensoryLoadMode(mode: SensoryLoadMode): SensoryLoadPolicy {
  return SENSORY_LOAD_POLICIES[mode];
}

/** True when Calm Chrome or gentle sensory governance requires zero surprise toast popups. */
export function shouldSuppressSurpriseToast(preferences: {
  calmChrome?: boolean;
  sensoryLoadMode?: SensoryLoadMode;
}): boolean {
  return preferences.calmChrome === true || preferences.sensoryLoadMode === "gentle";
}

/** True when Calm Chrome is currently active on the document root. */
export function isCalmChromeActive(doc: Document | undefined = typeof document === "undefined" ? undefined : document): boolean {
  return doc?.documentElement.dataset.calmChrome === "true";
}

/** Read the active sensory-load policy reflected on the document root. */
export function readDocumentSensoryPolicy(
  doc: Document | undefined = typeof document === "undefined" ? undefined : document,
): SensoryLoadPolicy {
  const mode = normaliseSensoryLoadMode(doc?.documentElement.dataset.sensoryLoad);
  return policyForSensoryLoadMode(mode);
}

/**
 * Enforce per-channel ceilings, harmonic brightness limits, slower ramps,
 * zero-visual-pulse rules, and the unified simultaneous audio+visual+haptic ceiling.
 *
 * The governor is strictly narrowing: it never amplifies any channel above the
 * requested value and fails closed (`0`) on non-finite or negative inputs.
 */
export function governSensoryLoad(
  request: SensoryLoadRequest,
  options: SensoryLoadGovernorOptions = {},
): GovernedSensoryOutput {
  const mode = normaliseSensoryLoadMode(options.mode);
  const policy = policyForSensoryLoadMode(mode);
  const calmChrome = options.calmChrome === true;
  const reducedMotion = options.reducedMotion === true;
  const tactileDisabled = options.tactileOutput === false && options.hapticCues === false;
  const allowVisualPulse = policy.allowVisualPulse && !calmChrome && !reducedMotion;
  const allowSurpriseToasts = policy.allowSurpriseToasts && !calmChrome;
  const fixedTransitionMs = calmChrome ? 0 : policy.fixedTransitionMs;

  const adjustments: SensoryLoadAdjustment[] = [];

  let audioLoad = clampUnit(request.audioLoad);
  let visualLoad = clampUnit(request.visualLoad);
  let hapticLoad = clampUnit(request.hapticLoad);

  if (!allowVisualPulse && visualLoad > 0) {
    visualLoad = 0;
    adjustments.push("visual_pulse_disabled");
  }
  if (tactileDisabled && hapticLoad > 0) {
    hapticLoad = 0;
    adjustments.push("tactile_axis_disabled");
  }
  if (audioLoad > policy.maxAudioLoad) {
    audioLoad = policy.maxAudioLoad;
    adjustments.push("audio_ceiling");
  }
  if (hapticLoad > policy.maxHapticLoad) {
    hapticLoad = policy.maxHapticLoad;
    adjustments.push("haptic_ceiling");
  }

  let effectiveCombinedCeiling = policy.maxCombinedLoad;
  if (
    typeof options.maxCombinedLoadOverride === "number" &&
    Number.isFinite(options.maxCombinedLoadOverride) &&
    options.maxCombinedLoadOverride >= 0
  ) {
    effectiveCombinedCeiling = Math.min(effectiveCombinedCeiling, options.maxCombinedLoadOverride);
  }

  const rawSum = audioLoad + visualLoad + hapticLoad;
  if (rawSum > effectiveCombinedCeiling) {
    const scale = effectiveCombinedCeiling / rawSum;
    audioLoad *= scale;
    visualLoad *= scale;
    hapticLoad *= scale;
    adjustments.push("combined_ceiling");
  }

  const requestedBrightness = clampUnit(request.harmonicBrightness ?? 1);
  let harmonicBrightness = requestedBrightness;
  if (harmonicBrightness > policy.maxHarmonicBrightness) {
    harmonicBrightness = policy.maxHarmonicBrightness;
    adjustments.push("harmonic_brightness_reduced");
  }

  const requestedRamp = clampNonNegative(request.rampSeconds ?? 0.5);
  let rampSeconds = requestedRamp;
  if (rampSeconds < policy.minRampSeconds) {
    rampSeconds = policy.minRampSeconds;
    adjustments.push("ramp_slowed");
  }

  return {
    mode,
    audioLoad,
    visualLoad,
    hapticLoad,
    totalLoad: audioLoad + visualLoad + hapticLoad,
    effectiveCombinedCeiling,
    harmonicBrightness,
    rampSeconds,
    allowVisualPulse,
    allowSurpriseToasts,
    fixedTransitionMs,
    wasCapped: adjustments.length > 0,
    adjustments,
  };
}

/** Govern a multimodal request using the live accessibility attributes on `document`. */
export function governForDocument(
  request: SensoryLoadRequest,
  doc: Document | undefined = typeof document === "undefined" ? undefined : document,
): GovernedSensoryOutput {
  const dataset = doc?.documentElement.dataset;
  return governSensoryLoad(request, {
    mode: normaliseSensoryLoadMode(dataset?.sensoryLoad),
    calmChrome: dataset?.calmChrome === "true",
    reducedMotion: dataset?.reduceMotion === "true",
    tactileOutput: dataset?.tactileOutput !== "off",
    hapticCues: dataset?.hapticCues !== "off",
  });
}


/** Live sensory output channels coordinated under one shared combined-load ceiling. */
export type SensoryChannel = "audio" | "visual" | "haptic";

/** Custom DOM event fired on `document` whenever accessibility sensory attributes change. */
export const SENSORY_LOAD_CHANGE_EVENT = "fluctara:sensory-load-change";

const channelDemands: Record<SensoryChannel, Map<string, number>> = {
  audio: new Map(),
  visual: new Map(),
  haptic: new Map(),
};

const liveListeners = new Set<() => void>();
let cachedSnapshotKey = "";
let cachedSnapshot: GovernedSensoryOutput = governSensoryLoad(
  { audioLoad: 0, visualLoad: 0, hapticLoad: 0 },
  { mode: "standard" },
);
const SERVER_FALLBACK_SNAPSHOT: GovernedSensoryOutput = Object.freeze(
  governSensoryLoad({ audioLoad: 0, visualLoad: 0, hapticLoad: 0 }, { mode: "standard" }),
);

let mutationObserver: MutationObserver | null = null;
let observedRoot: HTMLElement | null = null;

function rawSumChannelDemand(channel: SensoryChannel, excludeProducerId?: string): number {
  let total = 0;
  for (const [id, demand] of channelDemands[channel].entries()) {
    if (excludeProducerId !== undefined && id === excludeProducerId) continue;
    total += demand;
  }
  return clampNonNegative(total);
}

function sumChannelDemand(channel: SensoryChannel): number {
  return clampUnit(rawSumChannelDemand(channel));
}

/** Read current summed requested demand across active live audio, visual, and haptic sources. */
export function readActiveSensoryDemands(): Readonly<{
  /** Requested audio load from active producers. */
  audioLoad: number;
  /** Requested visual load from active producers. */
  visualLoad: number;
  /** Requested haptic load from active producers. */
  hapticLoad: number;
}> {
  return {
    audioLoad: sumChannelDemand("audio"),
    visualLoad: sumChannelDemand("visual"),
    hapticLoad: sumChannelDemand("haptic"),
  };
}

function emitLiveSensoryLoadChange(): void {
  for (const listener of [...liveListeners]) listener();
}

/** Notify all live audio, visual, and haptic consumers that document sensory attributes changed. */
export function notifySensoryLoadPolicyChanged(
  doc: Document | undefined = typeof document === "undefined" ? undefined : document,
): void {
  if (doc && typeof CustomEvent === "function") {
    doc.dispatchEvent(new CustomEvent(SENSORY_LOAD_CHANGE_EVENT));
  }
  emitLiveSensoryLoadChange();
}

/** Update the requested load in `[0, 1]` for one active output producer on `channel`. */
export function setSensoryChannelDemand(
  channel: SensoryChannel,
  producerId: string,
  requestedLoad: number,
): void {
  const next = clampUnit(requestedLoad);
  const current = channelDemands[channel].get(producerId);
  if (next === 0) {
    if (current === undefined) return;
    channelDemands[channel].delete(producerId);
  } else {
    if (current === next) return;
    channelDemands[channel].set(producerId, next);
  }
  emitLiveSensoryLoadChange();
}

/** Clear one output producer's demand from `channel`. */
export function clearSensoryChannelDemand(channel: SensoryChannel, producerId: string): void {
  if (channelDemands[channel].delete(producerId)) {
    emitLiveSensoryLoadChange();
  }
}

/** Reset all live sensory channel demands (primarily for isolated test teardown). */
export function resetSensoryChannelDemands(): void {
  const hadAny =
    channelDemands.audio.size > 0 ||
    channelDemands.visual.size > 0 ||
    channelDemands.haptic.size > 0;
  channelDemands.audio.clear();
  channelDemands.visual.clear();
  channelDemands.haptic.clear();
  if (hadAny) emitLiveSensoryLoadChange();
}

/**
 * Compute one cached governed sensory snapshot across all active concurrent channels and
 * live document accessibility attributes, preserving referential identity for React hooks.
 */
export function readLiveGovernedSensoryLoad(
  doc: Document | undefined = typeof document === "undefined" ? undefined : document,
): GovernedSensoryOutput {
  if (!doc) return SERVER_FALLBACK_SNAPSHOT;
  const ds = doc.documentElement.dataset;
  const demands = {
    audioLoad: rawSumChannelDemand("audio"),
    visualLoad: rawSumChannelDemand("visual"),
    hapticLoad: rawSumChannelDemand("haptic"),
  };
  const key = [
    ds.sensoryLoad ?? "standard",
    ds.calmChrome ?? "false",
    ds.reduceMotion ?? "false",
    ds.tactileOutput ?? "on",
    ds.hapticCues ?? "on",
    demands.audioLoad.toFixed(4),
    demands.visualLoad.toFixed(4),
    demands.hapticLoad.toFixed(4),
  ].join("|");
  if (key === cachedSnapshotKey) return cachedSnapshot;
  cachedSnapshotKey = key;
  cachedSnapshot = governForDocument(demands, doc);
  return cachedSnapshot;
}

/** Return the immutable SSR fallback snapshot for `useSyncExternalStore`. */
export function serverSensoryLoadSnapshot(): GovernedSensoryOutput {
  return SERVER_FALLBACK_SNAPSHOT;
}

/**
 * Compute the governed output for a channel request taking all OTHER currently active
 * concurrent channels into account under the document's shared combined-load ceiling.
 */
export function governChannelWithConcurrentLoad(
  channel: SensoryChannel,
  requestedLoad: number,
  doc: Document | undefined = typeof document === "undefined" ? undefined : document,
  producerId?: string,
): GovernedSensoryOutput {
  const own = clampUnit(requestedLoad);
  const otherSame = producerId !== undefined ? rawSumChannelDemand(channel, producerId) : 0;
  const combinedChannel = otherSame + own;
  const next: SensoryLoadRequest = {
    audioLoad: channel === "audio" ? combinedChannel : rawSumChannelDemand("audio"),
    visualLoad: channel === "visual" ? combinedChannel : rawSumChannelDemand("visual"),
    hapticLoad: channel === "haptic" ? combinedChannel : rawSumChannelDemand("haptic"),
  };
  return governForDocument(next, doc);
}

/**
 * Allocate one producer's governed share on `channel` so the sum of every active same-channel
 * producer plus concurrent cross-channel outputs stays within the document's sensory ceiling.
 */
export function allocateGovernedChannelLoad(
  channel: SensoryChannel,
  producerId: string,
  requestedLoad: number,
  doc: Document | undefined = typeof document === "undefined" ? undefined : document,
): {
  /** Governed allowance for each sensory channel. */
  readonly governed: GovernedSensoryOutput;
  /** Portion of the channel allowance assigned to this producer. */
  readonly producerLoad: number;
} {
  const own = clampUnit(requestedLoad);
  const otherSame = rawSumChannelDemand(channel, producerId);
  const totalSameRequested = otherSame + own;
  const governed = governChannelWithConcurrentLoad(channel, own, doc, producerId);
  const channelAllowance =
    channel === "audio"
      ? governed.audioLoad
      : channel === "visual"
        ? governed.visualLoad
        : governed.hapticLoad;
  const producerLoad =
    own > 0 && totalSameRequested > 0
      ? Math.min(own, channelAllowance * (own / totalSameRequested))
      : 0;
  return { governed, producerLoad };
}

/**
 * Subscribe to live changes in document sensory attributes or concurrent channel demands.
 *
 * Watches both explicit preference notifications and direct `documentElement` dataset
 * mutations so live audio, visual, and haptic producers narrow immediately.
 */
export function subscribeLiveSensoryLoad(
  listener: () => void,
  doc: Document | undefined = typeof document === "undefined" ? undefined : document,
): () => void {
  liveListeners.add(listener);
  const root = doc?.documentElement ?? null;
  if (root && typeof MutationObserver !== "undefined" && observedRoot !== root) {
    mutationObserver?.disconnect();
    mutationObserver = new MutationObserver(() => {
      emitLiveSensoryLoadChange();
    });
    mutationObserver.observe(root, {
      attributes: true,
      attributeFilter: [
        "data-sensory-load",
        "data-calm-chrome",
        "data-reduce-motion",
        "data-tactile-output",
        "data-haptic-cues",
      ],
    });
    observedRoot = root;
  }
  return () => {
    liveListeners.delete(listener);
    if (liveListeners.size === 0 && mutationObserver) {
      mutationObserver.disconnect();
      mutationObserver = null;
      observedRoot = null;
    }
  };
}
