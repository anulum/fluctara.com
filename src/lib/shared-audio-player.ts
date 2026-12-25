// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Persistent shared-player slots that keep /session audio and its leases alive across pages

import { useCallback, useSyncExternalStore } from "react";
import { createAudioGraph, type AudioGraph } from "./audio-graph";
import type { AudioObservationReader } from "./audio-observation";
import {
  claimAudioSession,
  onAudioSessionsEnded,
  type AudioSessionClaim,
} from "./audio-session-bus";
import type { EarCompensation } from "./calibration-compensation";
import { ListeningClient } from "./listening-client";
import type { MediaSessionActions } from "./media-session";
import { readAudioContextClock, type AudioClockReader } from "./visual-dose";
import {
  allocateGovernedChannelLoad,
  clearSensoryChannelDemand,
  setSensoryChannelDemand,
  subscribeLiveSensoryLoad,
} from "./sensory-load-governor";

/** Route the persistent bar links back to while a `/session` player holds the shared controls. */
export const SESSION_PAGE_HREF = "/session";

/** Named persistent player slots owned by the `/session` stores. */
export type SharedAudioSlotId = "session-compiled" | "session-protocol";

/** Activated audio stream and its account-bound start and cancellation transitions. */
export interface PreparedAudio {
  /** Playable media URL returned by stream activation. */
  src: string;
  /** Confirm that media playback actually started. */
  started: () => Promise<void>;
  /** Release an unstarted admission so it is not counted against the listener. */
  cancel: () => Promise<void>;
}

/** Polite live-region sentences announced by a shared player slot. */
export interface SharedAudioStatusLabels {
  /** Initial ready announcement before playback starts. */
  readonly ready: string;
  /** Announcement emitted when media playback starts. */
  readonly started: string;
  /** Announcement emitted when media playback pauses. */
  readonly paused: string;
  /** Announcement emitted when media reaches its natural end. */
  readonly complete: string;
  /** Announcement emitted when playback is explicitly stopped. */
  readonly transportStopped: string;
  /** Alert and status announcement emitted when media startup fails. */
  readonly playFailure: string;
}

/** Default English status announcements used by persistent `/session` slots. */
export const DEFAULT_SHARED_AUDIO_STATUS_LABELS: SharedAudioStatusLabels = {
  ready: "Playback ready",
  started: "Playback started",
  paused: "Playback paused",
  complete: "Playback complete",
  transportStopped: "Playback stopped",
  playFailure: "Playback could not start. Try Play again.",
};

/** Configuration and direct store-level callbacks bound to one persistent player slot. */
export interface SharedAudioSlotOptions {
  /** Account that owns this prepared stream and its listening lease. */
  readonly accountId: string;
  /** Prepared stream URL (or direct media URL when `prepareSource` is omitted). */
  readonly src: string;
  /** Title published to the lock screen and persistent bar from first play until stop or end. */
  readonly mediaTitle?: string;
  /** Route the persistent bar links back to off the owning page. */
  readonly href?: string | null;
  /** Start playback automatically once when this `(accountId, src)` pair is first bound. */
  readonly autoPlay?: boolean;
  /** Whether the output route currently permits local playback; defaults to `true`. */
  readonly playbackAllowed?: boolean;
  /** Optional per-ear attenuation cuts from the calibration passport. */
  readonly earCompensation?: EarCompensation | null;
  /** Polite status announcements overriding `DEFAULT_SHARED_AUDIO_STATUS_LABELS`. */
  readonly labels?: SharedAudioStatusLabels;
  /** Activate a prepared stream token immediately before `HTMLAudioElement.play()`. */
  readonly prepareSource?: (intent: string) => Promise<PreparedAudio>;
  /** Direct store callback fired when `HTMLAudioElement` emits `play`. */
  readonly onPlay?: () => void;
  /** Direct store callback fired when `HTMLAudioElement` emits `pause`. */
  readonly onPause?: () => void;
  /** Direct store callback fired when the slot's `stop` action runs. */
  readonly onStop?: () => void;
  /** Direct store callback fired when `HTMLAudioElement` emits `ended`. */
  readonly onEnded?: () => void;
  /** Direct store callback fired with `currentTime` in seconds on `timeupdate`. */
  readonly onTimeUpdate?: (seconds: number) => void;
}

/** Observable state of one persistent shared-player slot. */
export interface SharedAudioPlayerState {
  /** Account that owns the bound source, or `null` when the slot is empty. */
  readonly accountId: string | null;
  /** Bound media URL, or `null` when no source is loaded in this slot. */
  readonly src: string | null;
  /** Lock-screen and bar title, or `null` when none was given. */
  readonly mediaTitle: string | null;
  /** True while local playback is permitted on the current audio route. */
  readonly playbackAllowed: boolean;
  /** True while stream activation or `audio.play()` is in flight. */
  readonly pending: boolean;
  /** Startup error message, or `null` when none occurred. */
  readonly error: string | null;
  /** True when the Web Audio destination exposes only a single channel. */
  readonly monoDestination: boolean;
  /** Web Audio analyser node once the audio graph is built, or `null` beforehand. */
  readonly analyser: AnalyserNode | null;
  /** True while the underlying `HTMLAudioElement` is actively playing. */
  readonly playing: boolean;
  /** True from the first `play` event until explicit `stop` or natural `ended`. */
  readonly inSession: boolean;
  /** Playback position in seconds. */
  readonly currentTime: number;
  /** Media duration in seconds (`0` before metadata loads). */
  readonly duration: number;
  /** Output volume in `[0, 1]`. */
  readonly volume: number;
  /** Effective output gain ceiling in `[0, 1]`, combining level targets and sensory-load governance. */
  readonly levelCeiling: number;
  /** Stereo balance in `[-1, 1]`. */
  readonly balance: number;
  /** Latest polite status sentence for assistive technologies. */
  readonly playbackStatus: string;
}

interface SlotRecord {
  readonly id: SharedAudioSlotId;
  state: SharedAudioPlayerState;
  href: string | null;
  earCompensation: EarCompensation | null;
  levelCeiling: number;
  /** Playback started without a Web Audio graph: the element's own volume is the only gain. */
  plainPlayback: boolean;
  labels: SharedAudioStatusLabels;
  prepareSource: ((intent: string) => Promise<PreparedAudio>) | undefined;
  onPlay: (() => void) | undefined;
  onPause: (() => void) | undefined;
  onStop: (() => void) | undefined;
  onEnded: (() => void) | undefined;
  onTimeUpdate: ((seconds: number) => void) | undefined;
  audio: HTMLAudioElement | null;
  detachListeners: (() => void) | null;
  graph: AudioGraph | null;
  prepared: PreparedAudio | null;
  intent: string | null;
  confirmed: boolean;
  pendingInternal: boolean;
  generation: number;
  observationEpoch: number;
  observationActive: boolean;
  claim: AudioSessionClaim | null;
  readonly listeners: Set<() => void>;
}

const EMPTY_STATE: SharedAudioPlayerState = {
  accountId: null,
  src: null,
  mediaTitle: null,
  playbackAllowed: true,
  pending: false,
  error: null,
  monoDestination: false,
  analyser: null,
  playing: false,
  inSession: false,
  currentTime: 0,
  duration: 0,
  volume: 0.8,
  levelCeiling: 1,
  balance: 0,
  playbackStatus: DEFAULT_SHARED_AUDIO_STATUS_LABELS.ready,
};

function createSlotRecord(id: SharedAudioSlotId): SlotRecord {
  return {
    id,
    state: EMPTY_STATE,
    href: SESSION_PAGE_HREF,
    earCompensation: null,
    levelCeiling: 1,
    plainPlayback: false,
    labels: DEFAULT_SHARED_AUDIO_STATUS_LABELS,
    prepareSource: undefined,
    onPlay: undefined,
    onPause: undefined,
    onStop: undefined,
    onEnded: undefined,
    onTimeUpdate: undefined,
    audio: null,
    detachListeners: null,
    graph: null,
    prepared: null,
    intent: null,
    confirmed: false,
    pendingInternal: false,
    generation: 0,
    observationEpoch: 0,
    observationActive: false,
    claim: null,
    listeners: new Set(),
  };
}

const slots: Record<SharedAudioSlotId, SlotRecord> = {
  "session-compiled": createSlotRecord("session-compiled"),
  "session-protocol": createSlotRecord("session-protocol"),
};

let hostElement: HTMLDivElement | null = null;
let cachedListening: { accountId: string | undefined; client: ListeningClient } | null = null;

function ensureHost(): HTMLDivElement {
  if (!hostElement || !hostElement.isConnected) {
    hostElement = document.createElement("div");
    hostElement.hidden = true;
    hostElement.setAttribute("aria-hidden", "true");
    hostElement.dataset.sharedAudioHost = "true";
    document.body.appendChild(hostElement);
  }
  return hostElement;
}

function pruneHostIfEmpty(): void {
  if (hostElement && hostElement.childElementCount === 0) {
    hostElement.remove();
    hostElement = null;
  }
}

function slotActions(slot: SlotRecord): MediaSessionActions {
  return {
    play: () => {
      void playSharedAudioSlot(slot.id);
    },
    pause: () => {
      pauseSharedAudioSlot(slot.id);
    },
    stop: () => {
      stopSharedAudioSlot(slot.id);
    },
    seekTo: (seconds) => {
      seekSharedAudioSlot(slot.id, seconds);
    },
  };
}

function syncSlotClaim(slot: SlotRecord): void {
  const { mediaTitle, inSession, playing, currentTime, duration } = slot.state;
  if (!mediaTitle || !inSession) {
    slot.claim?.release();
    slot.claim = null;
    return;
  }
  const view = {
    title: mediaTitle,
    playing,
    positionS: Math.floor(currentTime),
    durationS: duration,
  };
  const actions = slotActions(slot);
  if (slot.claim) slot.claim.update(view, actions);
  else slot.claim = claimAudioSession(view, actions, slot.href);
}

function governedAudioCeiling(slot: SlotRecord): number {
  const producerId = `shared-audio:${slot.id}`;
  const requested = slot.state.playing
    ? Math.min(slot.state.volume, slot.levelCeiling)
    : slot.levelCeiling;
  const { producerLoad } = allocateGovernedChannelLoad("audio", producerId, requested);
  // Preserve explicit levelCeiling when no narrowing occurred, never exceeding producerLoad when narrowed.
  if (producerLoad >= requested - 1e-9) {
    return slot.levelCeiling;
  }
  return Math.min(slot.levelCeiling, producerLoad);
}

function applyGovernedAudioGain(slot: SlotRecord, allowPrePlayElementVolume = false): void {
  const ceiling = governedAudioCeiling(slot);
  if (slot.graph) {
    slot.graph.setVolume(slot.state.volume);
    slot.graph.setLevelCeiling(ceiling);
  } else if (slot.audio && (allowPrePlayElementVolume || slot.plainPlayback)) {
    slot.audio.volume = Math.min(slot.state.volume, ceiling);
  }
}

let sensoryUnsubscribe: (() => void) | null = null;

function ensureSensorySubscription(): void {
  if (sensoryUnsubscribe || typeof document === "undefined") return;
  sensoryUnsubscribe = subscribeLiveSensoryLoad(() => {
    for (const id of ["session-compiled", "session-protocol"] as const) {
      const s = slots[id];
      if (s.audio || s.graph) applyGovernedAudioGain(s);
      const effective = governedAudioCeiling(s);
      if (s.state.levelCeiling !== effective) {
        s.state = { ...s.state, levelCeiling: effective };
        for (const listener of [...s.listeners]) listener();
      }
    }
  });
}

function syncSlotSensoryDemand(slot: SlotRecord): void {
  const producerId = `shared-audio:${slot.id}`;
  if (slot.state.playing) {
    ensureSensorySubscription();
    setSensoryChannelDemand("audio", producerId, Math.min(slot.state.volume, slot.levelCeiling));
    applyGovernedAudioGain(slot);
  } else {
    clearSensoryChannelDemand("audio", producerId);
  }
}

function updateSlotState(slot: SlotRecord, patch: Partial<SharedAudioPlayerState>): void {
  slot.state = { ...slot.state, ...patch };
  syncSlotSensoryDemand(slot);
  const effective = governedAudioCeiling(slot);
  if (slot.state.levelCeiling !== effective) {
    slot.state = { ...slot.state, levelCeiling: effective };
  }
  syncSlotClaim(slot);
  for (const listener of [...slot.listeners]) listener();
}

function releasePreparedSource(slot: SlotRecord): void {
  slot.generation += 1;
  slot.observationEpoch += 1;
  slot.observationActive = false;
  slot.pendingInternal = false;
  const prepared = slot.prepared;
  slot.prepared = null;
  slot.intent = null;
  slot.confirmed = false;
  if (prepared) void prepared.cancel().catch(() => undefined);
  if (slot.prepareSource) slot.audio?.removeAttribute("src");
}

function teardownSlotMedia(slot: SlotRecord): void {
  slot.detachListeners?.();
  slot.detachListeners = null;
  slot.audio?.pause();
  releasePreparedSource(slot);
  slot.claim?.release();
  slot.claim = null;
  slot.graph?.dispose();
  slot.graph = null;
  slot.audio?.remove();
  slot.audio = null;
  pruneHostIfEmpty();
}

function ensureSlotGraph(slot: SlotRecord): AudioGraph | null {
  const audio = slot.audio;
  if (audio && !slot.graph) {
    const graph = createAudioGraph(audio);
    if (graph) {
      graph.setVolume(slot.state.volume);
      graph.setBalance(slot.state.balance);
      graph.setEarCompensation(slot.earCompensation);
      graph.setLevelCeiling(governedAudioCeiling(slot));
      slot.graph = graph;
      updateSlotState(slot, {
        monoDestination: Boolean(graph.isMonoDestination),
        analyser: graph.analyser,
      });
    }
  }
  return slot.graph;
}

function attachMediaListeners(slot: SlotRecord, audio: HTMLAudioElement): () => void {
  const handlePlay = () => {
    slot.observationActive = true;
    updateSlotState(slot, {
      playing: true,
      inSession: true,
      playbackStatus: slot.labels.started,
    });
    slot.onPlay?.();
  };
  const handlePause = () => {
    updateSlotState(slot, { playing: false });
    slot.onPause?.();
  };
  const handleEnded = () => {
    releasePreparedSource(slot);
    updateSlotState(slot, {
      pending: false,
      playing: false,
      inSession: false,
      playbackStatus: slot.labels.complete,
    });
    slot.onEnded?.();
  };
  const handleLoadedMetadata = () => {
    updateSlotState(slot, { duration: audio.duration || 0 });
  };
  const handleTimeUpdate = () => {
    const t = audio.currentTime;
    updateSlotState(slot, { currentTime: t });
    slot.onTimeUpdate?.(t);
  };
  audio.addEventListener("play", handlePlay);
  audio.addEventListener("pause", handlePause);
  audio.addEventListener("ended", handleEnded);
  audio.addEventListener("loadedmetadata", handleLoadedMetadata);
  audio.addEventListener("timeupdate", handleTimeUpdate);
  return () => {
    audio.removeEventListener("play", handlePlay);
    audio.removeEventListener("pause", handlePause);
    audio.removeEventListener("ended", handleEnded);
    audio.removeEventListener("loadedmetadata", handleLoadedMetadata);
    audio.removeEventListener("timeupdate", handleTimeUpdate);
  };
}

/**
 * Return the shared `ListeningClient` for `accountId` across `/session` navigations.
 *
 * Keeping one client per signed-in account ensures allowance refreshes triggered when a
 * persistent stream starts or cancels reach `ListeningAllowance` after returning to `/session`.
 *
 * @param accountId Signed-in account identifier, or `undefined` before hydration.
 * @returns The account's shared `ListeningClient`.
 */
export function sessionListeningClient(accountId: string | undefined): ListeningClient {
  if (!cachedListening || cachedListening.accountId !== accountId) {
    cachedListening = { accountId, client: new ListeningClient(accountId) };
  }
  return cachedListening.client;
}

/**
 * Bind or update a persistent shared-player slot for `options.accountId` and `options.src`.
 *
 * Re-binding the same `(accountId, src)` updates callbacks, ear compensation and route
 * permissions in place without interrupting an already-playing `HTMLAudioElement`. Binding a
 * new source or account tears down the previous media element, graph and unstarted lease first.
 *
 * @param slotId Persistent slot identifier.
 * @param options Account, stream source, lock-screen metadata and direct store callbacks.
 */
export function bindSharedAudioSlot(
  slotId: SharedAudioSlotId,
  options: SharedAudioSlotOptions,
): void {
  const slot = slots[slotId];
  const labels = options.labels ?? DEFAULT_SHARED_AUDIO_STATUS_LABELS;
  const allowed = options.playbackAllowed ?? true;
  const mediaTitle = options.mediaTitle ?? null;
  const href = options.href === undefined ? SESSION_PAGE_HREF : options.href;

  slot.href = href;
  slot.labels = labels;
  slot.prepareSource = options.prepareSource;
  slot.onPlay = options.onPlay;
  slot.onPause = options.onPause;
  slot.onStop = options.onStop;
  slot.onEnded = options.onEnded;
  slot.onTimeUpdate = options.onTimeUpdate;
  slot.earCompensation = options.earCompensation ?? null;

  if (slot.state.accountId === options.accountId && slot.state.src === options.src && slot.audio) {
    slot.graph?.setEarCompensation(slot.earCompensation);
    if (!allowed && slot.state.playbackAllowed) {
      slot.generation += 1;
      slot.pendingInternal = false;
      slot.audio.pause();
      updateSlotState(slot, { mediaTitle, playbackAllowed: false, pending: false });
      return;
    }
    if (slot.state.mediaTitle !== mediaTitle || slot.state.playbackAllowed !== allowed) {
      updateSlotState(slot, { mediaTitle, playbackAllowed: allowed });
    }
    return;
  }

  teardownSlotMedia(slot);
  const audio = document.createElement("audio");
  if (/^https?:\/\//.test(options.src)) audio.crossOrigin = "anonymous";
  if (!options.prepareSource) audio.src = options.src;
  ensureHost().appendChild(audio);
  slot.audio = audio;
  slot.detachListeners = attachMediaListeners(slot, audio);

  updateSlotState(slot, {
    ...EMPTY_STATE,
    accountId: options.accountId,
    src: options.src,
    mediaTitle,
    playbackAllowed: allowed,
    playbackStatus: labels.ready,
  });

  if (options.autoPlay) {
    const boundGeneration = slot.generation;
    queueMicrotask(() => {
      if (slot.generation === boundGeneration && slot.audio === audio) {
        void playSharedAudioSlot(slotId);
      }
    });
  }
}

/**
 * Tear down a persistent slot completely and remove its `HTMLAudioElement` from the document.
 *
 * @param slotId Persistent slot identifier.
 */
export function clearSharedAudioSlot(slotId: SharedAudioSlotId): void {
  const slot = slots[slotId];
  if (slot.state.src === null && !slot.audio) return;
  teardownSlotMedia(slot);
  slot.prepareSource = undefined;
  slot.onPlay = undefined;
  slot.onPause = undefined;
  slot.onStop = undefined;
  slot.onEnded = undefined;
  slot.onTimeUpdate = undefined;
  slot.earCompensation = null;
  slot.levelCeiling = 1;
  slot.plainPlayback = false;
  updateSlotState(slot, EMPTY_STATE);
}

/**
 * Tear down every persistent `/session` slot (bumping generations so pending activations cancel)
 * and release the cached `ListeningClient`.
 */
export function clearAllSharedAudioSlots(): void {
  clearSharedAudioSlot("session-compiled");
  clearSharedAudioSlot("session-protocol");
  cachedListening = null;
}

onAudioSessionsEnded(clearAllSharedAudioSlots);

/**
 * Ensure persistent `/session` slots belong to `accountId`, clearing any slot left by another account.
 *
 * @param accountId Signed-in account adopting `/session`.
 */
export function adoptSharedAudioAccount(accountId: string): void {
  for (const slotId of ["session-compiled", "session-protocol"] as const) {
    const owner = slots[slotId].state.accountId;
    if (owner !== null && owner !== accountId) {
      clearSharedAudioSlot(slotId);
    }
  }
}

/**
 * Update output-route playback permission on a persistent slot, pausing immediately on revocation.
 *
 * @param slotId Persistent slot identifier.
 * @param allowed Whether local playback is currently permitted.
 */
export function setSharedAudioPlaybackAllowed(slotId: SharedAudioSlotId, allowed: boolean): void {
  const slot = slots[slotId];
  if (slot.state.src === null) return;
  if (!allowed) {
    slot.generation += 1;
    slot.pendingInternal = false;
    slot.audio?.pause();
    updateSlotState(slot, { playbackAllowed: false, pending: false });
    return;
  }
  if (!slot.state.playbackAllowed) {
    updateSlotState(slot, { playbackAllowed: true });
  }
}

/**
 * Apply or clear per-ear calibration cuts on a persistent slot's Web Audio graph.
 *
 * @param slotId Persistent slot identifier.
 * @param earCompensation Per-ear cuts, or `null` when disabled.
 */
export function setSharedAudioEarCompensation(
  slotId: SharedAudioSlotId,
  earCompensation: EarCompensation | null,
): void {
  const slot = slots[slotId];
  slot.earCompensation = earCompensation;
  slot.graph?.setEarCompensation(earCompensation);
}

/**
 * Cap a persistent slot's output gain for a level target; `1` removes the cap.
 *
 * @param slotId Persistent slot identifier.
 * @param ceiling Gain ceiling in `[0, 1]`; the volume can lower the output below it, never raise it.
 */
export function setSharedAudioLevelCeiling(slotId: SharedAudioSlotId, ceiling: number): void {
  const slot = slots[slotId];
  slot.levelCeiling = ceiling;
  syncSlotSensoryDemand(slot);
  applyGovernedAudioGain(slot);
  const effective = governedAudioCeiling(slot);
  if (slot.state.levelCeiling !== effective) {
    slot.state = { ...slot.state, levelCeiling: effective };
    for (const listener of [...slot.listeners]) listener();
  }
}

/**
 * Start or resume playback on a persistent slot, activating its stream lease on first play.
 *
 * @param slotId Persistent slot identifier.
 */
export async function playSharedAudioSlot(slotId: SharedAudioSlotId): Promise<void> {
  const slot = slots[slotId];
  const audio = slot.audio;
  if (!audio || slot.pendingInternal || !slot.state.playbackAllowed) return;
  slot.pendingInternal = true;
  updateSlotState(slot, { pending: true, error: null });
  const startedGeneration = slot.generation;
  const producerId = `shared-audio:${slot.id}`;
  try {
    ensureSensorySubscription();
    setSensoryChannelDemand("audio", producerId, Math.min(slot.state.volume, slot.levelCeiling));
    const graph = ensureSlotGraph(slot);
    if (graph) {
      applyGovernedAudioGain(slot);
      await graph.resume();
    } else {
      slot.plainPlayback = true;
      applyGovernedAudioGain(slot, true);
    }
    if (startedGeneration !== slot.generation) return;
    if (slot.prepareSource && !slot.prepared) {
      slot.intent ??= crypto.randomUUID();
      const prepared = await slot.prepareSource(slot.intent);
      if (startedGeneration !== slot.generation) {
        void prepared.cancel().catch(() => undefined);
        return;
      }
      slot.prepared = prepared;
      audio.src = prepared.src;
    }
    await audio.play();
    if (startedGeneration !== slot.generation) {
      audio.pause();
      return;
    }
    if (!slot.confirmed && slot.prepared) {
      slot.confirmed = true;
      void slot.prepared.started().catch(() => undefined);
    }
  } catch {
    if (!slot.state.playing) {
      clearSensoryChannelDemand("audio", producerId);
    }
    if (startedGeneration === slot.generation) {
      if (slot.prepared && !slot.confirmed) releasePreparedSource(slot);
      updateSlotState(slot, {
        error: slot.labels.playFailure,
        playbackStatus: slot.labels.playFailure,
      });
    }
  } finally {
    if (!slot.state.playing) {
      clearSensoryChannelDemand("audio", producerId);
    }
    if (startedGeneration === slot.generation) {
      slot.pendingInternal = false;
      updateSlotState(slot, { pending: false });
    }
  }
}

/**
 * Pause a playing persistent slot without releasing its stream lease or bar claim.
 *
 * @param slotId Persistent slot identifier.
 */
export function pauseSharedAudioSlot(slotId: SharedAudioSlotId): void {
  const slot = slots[slotId];
  if (!slot.audio) return;
  slot.audio.pause();
  updateSlotState(slot, { playbackStatus: slot.labels.paused });
}

/**
 * Stop a persistent slot, rewind to zero, release its stream lease, withdraw its bar claim,
 * and notify the owning store directly.
 *
 * @param slotId Persistent slot identifier.
 */
export function stopSharedAudioSlot(slotId: SharedAudioSlotId): void {
  const slot = slots[slotId];
  const audio = slot.audio;
  if (!audio) return;
  audio.pause();
  audio.currentTime = 0;
  releasePreparedSource(slot);
  updateSlotState(slot, {
    pending: false,
    playing: false,
    inSession: false,
    currentTime: 0,
    playbackStatus: slot.labels.transportStopped,
  });
  slot.onStop?.();
}

/**
 * Seek a persistent slot to `seconds` and advance its signal-observation epoch.
 *
 * @param slotId Persistent slot identifier.
 * @param seconds Target playback offset in seconds.
 */
export function seekSharedAudioSlot(slotId: SharedAudioSlotId, seconds: number): void {
  const slot = slots[slotId];
  if (!slot.audio) return;
  slot.observationEpoch += 1;
  slot.audio.currentTime = seconds;
  updateSlotState(slot, { currentTime: seconds });
}

/**
 * Set output volume in `[0, 1]` on a persistent slot and its live graph or element.
 *
 * @param slotId Persistent slot identifier.
 * @param value Output volume in `[0, 1]`.
 */
export function setSharedAudioVolume(slotId: SharedAudioSlotId, value: number): void {
  const slot = slots[slotId];
  updateSlotState(slot, { volume: value });
  applyGovernedAudioGain(slot, true);
}

/**
 * Set identity-preserving stereo balance in `[-1, 1]` on a persistent slot.
 *
 * @param slotId Persistent slot identifier.
 * @param value Stereo balance in `[-1, 1]`.
 */
export function setSharedAudioBalance(slotId: SharedAudioSlotId, value: number): void {
  const slot = slots[slotId];
  updateSlotState(slot, { balance: value });
  slot.graph?.setBalance(value);
}

/**
 * Read the current Web Audio analyser observation snapshot for `SignalVisuals`.
 *
 * @param slotId Persistent slot identifier.
 * @returns Observation snapshot, or `null` before playback has started on a graph.
 */
export function readSharedAudioObservation(
  slotId: SharedAudioSlotId,
): ReturnType<AudioObservationReader> {
  const slot = slots[slotId];
  const { graph, audio } = slot;
  if (!graph || !audio || !slot.observationActive) return null;
  return {
    node: graph.analyser,
    epoch: slot.observationEpoch,
    frame: Math.round(audio.currentTime * graph.analyser.context.sampleRate),
    playing: !audio.paused && !audio.ended,
  };
}

/**
 * Read the Web Audio output clock snapshot for audiovisual phase locking.
 *
 * @param slotId Persistent slot identifier.
 * @returns Output-clock timing snapshot, or `null` before playback has started on a graph.
 */
/** Return the active Web Audio graph bound to a shared `/session` slot, or `null` before playback starts. */
export function readSharedAudioGraph(slotId: SharedAudioSlotId): AudioGraph | null {
  return slots[slotId].graph;
}

/** Read the active shared transport clock for the requested audio slot. */
export function readSharedAudioClock(slotId: SharedAudioSlotId): ReturnType<AudioClockReader> {
  const slot = slots[slotId];
  const { graph, audio } = slot;
  if (!graph || !audio || !slot.observationActive) return null;
  return readAudioContextClock(graph.analyser.context, !audio.paused && !audio.ended);
}

/**
 * Return the current snapshot of `slotId`; the same object reference until the slot changes.
 *
 * @param slotId Persistent slot identifier.
 * @returns Current slot state snapshot.
 */
export function sharedAudioSlotState(slotId: SharedAudioSlotId): SharedAudioPlayerState {
  return slots[slotId].state;
}

/**
 * Subscribe to changes on `slotId`; returns the unsubscribe callback.
 *
 * @param slotId Persistent slot identifier.
 * @param listener Notification callback invoked after each state change.
 * @returns Unsubscribe callback.
 */
export function subscribeSharedAudioSlot(
  slotId: SharedAudioSlotId,
  listener: () => void,
): () => void {
  const set = slots[slotId].listeners;
  set.add(listener);
  return () => {
    set.delete(listener);
  };
}

const emptyServerState = (): SharedAudioPlayerState => EMPTY_STATE;

/**
 * Subscribe a React view to one persistent shared-player slot.
 *
 * @param slotId Persistent slot identifier.
 * @returns Live `SharedAudioPlayerState` for `slotId`.
 */
export function useSharedAudioSlot(slotId: SharedAudioSlotId): SharedAudioPlayerState {
  const subscribe = useCallback(
    (listener: () => void) => subscribeSharedAudioSlot(slotId, listener),
    [slotId],
  );
  const snapshot = useCallback(() => sharedAudioSlotState(slotId), [slotId]);
  return useSyncExternalStore(subscribe, snapshot, emptyServerState);
}


/** Persistent slot identifier for shared audio sources, including live closed-loop audio. */
export type SharedAudioSourceSlotId = SharedAudioSlotId | "closedloop-live";

/** Live shared-player analyser and audio clock exposed read-only across route navigation. */
export interface ActiveSharedAudioSource {
  /** Monotonic playback identity unique to this active source lifetime. */
  readonly sourceId: string;
  /** Persistent slot holding the active audio element or live worklet graph. */
  readonly slotId: SharedAudioSourceSlotId;
  /** Session title shown on the persistent bar and AudioFollow source selector. */
  readonly title: string;
  /** Live Web Audio AnalyserNode tapped from the active persistent audio graph. */
  readonly analyser: AnalyserNode;
  /** True while the underlying persistent audio graph is actively playing. */
  readonly playing: boolean;
  /** Read the live output-clock snapshot for audiovisual phase alignment. */
  readonly readClock: AudioClockReader;
}

/** Registration input for a module-owned live audio graph outside `/session` HTMLMedia slots. */
export interface LiveSharedAudioSourceInput {
  /** Persistent live slot identifier. */
  readonly slotId: "closedloop-live";
  /** Human-readable title displayed in AudioFollow. */
  readonly title: string;
  /** Live Web Audio AnalyserNode tapped read-only from the active graph. */
  readonly analyser: AnalyserNode;
  /** Output-clock reader for audiovisual phase alignment. */
  readonly readClock: AudioClockReader;
}

/** Handle returned by `registerLiveSharedAudioSource` to update metadata or unregister on Stop. */
export interface LiveSharedAudioRegistration {
  /** Monotonic playback source identity assigned to this live registration. */
  readonly sourceId: string;
  /** Update the visible session title without changing playback identity. */
  updateTitle(title: string): void;
  /** Remove this live source immediately when playback stops. */
  unregister(): void;
}

const SLOT_IDS: readonly SharedAudioSlotId[] = ["session-compiled", "session-protocol"];
const liveSourceListeners = new Set<() => void>();
let liveSourceSeq = 0;
let activeLiveExternalSource: ActiveSharedAudioSource | null = null;
let cachedActiveSource: ActiveSharedAudioSource | null = null;

function notifyLiveSourceListeners(): void {
  for (const listener of [...liveSourceListeners]) listener();
}

/**
 * Register a module-owned live Web Audio analyser (such as persistent `/closedloop` actuation)
 * so `PersistentAudioShell` exposes the `Live cymatics` link and `AudioFollow` can opt into it
 * across route navigation without tearing down playback.
 */
export function registerLiveSharedAudioSource(
  input: LiveSharedAudioSourceInput,
): LiveSharedAudioRegistration {
  liveSourceSeq += 1;
  const sourceId = `${input.slotId}:${liveSourceSeq}`;
  activeLiveExternalSource = {
    sourceId,
    slotId: input.slotId,
    title: input.title,
    analyser: input.analyser,
    playing: true,
    readClock: input.readClock,
  };
  notifyLiveSourceListeners();
  let active = true;
  return {
    sourceId,
    updateTitle(title: string): void {
      if (!active || activeLiveExternalSource?.sourceId !== sourceId) return;
      activeLiveExternalSource = { ...activeLiveExternalSource, title };
      notifyLiveSourceListeners();
    },
    unregister(): void {
      if (!active) return;
      active = false;
      if (activeLiveExternalSource?.sourceId === sourceId) {
        activeLiveExternalSource = null;
        notifyLiveSourceListeners();
      }
    },
  };
}

function computeActiveSharedAudioSource(): ActiveSharedAudioSource | null {
  for (const slotId of SLOT_IDS) {
    const record = slots[slotId];
    const state = record.state;
    if (state.playing && state.analyser !== null) {
      const title = state.mediaTitle ?? "Active session audio";
      const sourceId = `${slotId}:${record.generation}:${record.observationEpoch}`;
      if (
        cachedActiveSource &&
        cachedActiveSource.sourceId === sourceId &&
        cachedActiveSource.slotId === slotId &&
        cachedActiveSource.analyser === state.analyser &&
        cachedActiveSource.title === title &&
        cachedActiveSource.playing === state.playing
      ) {
        return cachedActiveSource;
      }
      cachedActiveSource = {
        sourceId,
        slotId,
        title,
        analyser: state.analyser,
        playing: state.playing,
        readClock: () => readSharedAudioClock(slotId),
      };
      return cachedActiveSource;
    }
  }
  if (activeLiveExternalSource && activeLiveExternalSource.playing) {
    if (
      cachedActiveSource &&
      cachedActiveSource.sourceId === activeLiveExternalSource.sourceId &&
      cachedActiveSource.title === activeLiveExternalSource.title &&
      cachedActiveSource.analyser === activeLiveExternalSource.analyser &&
      cachedActiveSource.playing === activeLiveExternalSource.playing
    ) {
      return cachedActiveSource;
    }
    cachedActiveSource = activeLiveExternalSource;
    return cachedActiveSource;
  }
  cachedActiveSource = null;
  return null;
}

function subscribeAllSharedAudioSlots(listener: () => void): () => void {
  const unsubs = SLOT_IDS.map((id) => subscribeSharedAudioSlot(id, listener));
  liveSourceListeners.add(listener);
  return () => {
    for (const unsub of unsubs) unsub();
    liveSourceListeners.delete(listener);
  };
}

const noActiveSource = (): ActiveSharedAudioSource | null => null;

/**
 * Subscribe to whichever persistent /session audio slot is currently playing with an active
 * Web Audio AnalyserNode, without interrupting playback, leases, or delivery receipts.
 */
export function useActiveSharedAudioSource(): ActiveSharedAudioSource | null {
  return useSyncExternalStore(
    subscribeAllSharedAudioSlots,
    computeActiveSharedAudioSource,
    noActiveSource,
  );
}

/** Route MIDI to the playing slot first, then a loaded slot, retaining its level ceiling. */
export function midiAudioTarget(
  compiledAudioSlot: SharedAudioPlayerState,
  protocolAudioSlot: SharedAudioPlayerState,
) {
  const activeMidiAudioSlot: SharedAudioSlotId | null = compiledAudioSlot.playing
    ? "session-compiled"
    : protocolAudioSlot.playing
      ? "session-protocol"
      : compiledAudioSlot.src
        ? "session-compiled"
        : protocolAudioSlot.src
          ? "session-protocol"
          : null;
  const activeAudioLevelCeiling =
    activeMidiAudioSlot === "session-compiled"
      ? compiledAudioSlot.levelCeiling
      : activeMidiAudioSlot === "session-protocol"
        ? protocolAudioSlot.levelCeiling
        : null;
  return {
    /** Slot that MIDI changes reach, or `null` while neither slot holds audio. */
    activeMidiAudioSlot,
    /** Level limit of that slot, or `null` without one. */
    activeAudioLevelCeiling,
  };
}
