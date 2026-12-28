// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Module-owned compiled route, server receipt, history record and local checkpoints.
"use client";

import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import type { RequestEvidence } from "./session-projection";
import { failureText } from "./failure-text";
import { onAudioSessionsEnded } from "./audio-session-bus";
import {
  api,
  streamSrc,
  type ConstraintCandidateSummary,
  type DeliveryReceipt,
  type PersonalConstraintResult,
  type Protocol,
  type RegisteredConstraintCompileInput,
  type SessionAward,
  type SovereigntySnapshot,
} from "./api";
import type { CompileRequestSnapshot } from "@/components/DeliveryExplanation";
import type { Quality } from "./generators";
import type { ListeningClient } from "./listening-client";
import {
  bindSharedAudioSlot,
  clearSharedAudioSlot,
  SESSION_PAGE_HREF,
  sessionListeningClient,
  setSharedAudioPlaybackAllowed,
} from "./shared-audio-player";
import type { VisualDoseEvidence } from "./visual-dose";
import {
  deliveryEvent,
  eventIdentity,
  visualMetadata,
  type DeliveryMetadata,
} from "./session-delivery-events";

/** Live authorities a compilation must agree with before it may run. */
export interface SessionDeliveryInputs {
  /** Signed-in account that owns the compiled route and receipt; `null` before hydration. */
  accountId: string | null;
  /** Account-scoped listening admission client; defaults to `sessionListeningClient(accountId)`. */
  listening?: ListeningClient;
  /** Registered setup selected in the cockpit, or null when none is available. */
  candidate: ConstraintCandidateSummary | null;
  /** Current profile and context authority; both revisions are compiled in. */
  sovereignty: SovereigntySnapshot | null;
  /** Preflight verdict; a compilation never runs against a refused preflight. */
  canCompile: boolean;
  /** Local preflight labels, separate from both the export and live playback checks. */
  requestEvidence?: RequestEvidence;
  /** A remounted page may still be fetching the authorities for a pending route. */
  preflightLoading?: boolean;
  /** Render quality requested for digest-bound local playback. */
  quality: Quality;
  /** Last detected audio route verdict; `false` blocks local playback. */
  playbackAllowed: boolean | undefined;
  /** Protocols already loaded, used before falling back to a catalogue fetch. */
  protocols: Protocol[];
  /**
   * Report a compile-stage notice into the single status slot the page renders.
   * Called with null to clear it when a fresh compilation starts.
   */
  onNotice: (message: string | null) => void;
}

/** Snapshot of the compiled route and every custody record derived from it in the module store. */
export interface SessionDeliveryState {
  /** Account that owns this delivery state, or `null` before adoption. */
  readonly accountId: string | null;
  /** True while registered constraint compilation and stream preparation are in flight. */
  readonly compiling: boolean;
  /** Compiled personal constraint result, or `null` when none is held. */
  readonly compiled: PersonalConstraintResult | null;
  /** Digest-bound stream URL bound to `"session-compiled"`, or `null` when unavailable. */
  readonly compiledSrc: string | null;
  /** Latest server-acknowledged delivery receipt, or `null` when unavailable. */
  readonly receipt: DeliveryReceipt | null;
  /** Immutable snapshot of the compile request inputs, or `null` before compilation. */
  readonly compileRequest: CompileRequestSnapshot | null;
  /** Request-time evidence retained with the route across page remounts. */
  readonly requestEvidence: RequestEvidence | null;
  /** Human-readable delivery status sentence rendered in the compiled-route panel. */
  readonly deliveryStatus: string;
  /** Server-receipt error sentence, kept separate from compilation and history errors. */
  readonly receiptError: string | null;
  /** Session-history record identifier linked to `receipt`, or `null` when unavailable. */
  readonly historyId: string | null;
  /** Session-history retention error sentence, kept separate from receipt custody. */
  readonly historyError: string | null;
  /** Outcome of the latest reward request for this session, or `null` before one. */
  readonly awardNotice: string | null;
  /** Latest compile/preparation notice retained if `/session` remounts after compilation. */
  readonly compileNotice: string | null;
}

/** The compiled route, its custody records and its checkpoint controls as seen by a view. */
export interface SessionDelivery {
  compiling: boolean;
  compiled: PersonalConstraintResult | null;
  compiledSrc: string | null;
  receipt: DeliveryReceipt | null;
  compileRequest: CompileRequestSnapshot | null;
  /** Sensor confidence and qualification at the time of the request, or `null` when none was given. */
  requestEvidence: RequestEvidence | null;
  deliveryStatus: string;
  receiptError: string | null;
  historyId: string | null;
  historyError: string | null;
  /** Outcome of the latest reward request for this session, or null before one. */
  awardNotice: string | null;
  /** Latest compile/preparation notice retained across route navigation. */
  compileNotice: string | null;
  compile: () => Promise<void>;
  resetCompiled: () => void;
  recordLocalPlay: () => void;
  recordLocalStop: () => void;
  recordLocalEnded: () => void;
  recordVisualDelivered: (channelId: string, evidence: VisualDoseEvidence) => Promise<void>;
  recordVisualStopped: (
    channelId: string,
    evidence: VisualDoseEvidence | null,
    reason: string,
  ) => Promise<void>;
}

type LocalAudioPhase = "idle" | "playing" | "stopped" | "ended";

function initialStateFor(accountId: string | null): SessionDeliveryState {
  return {
    accountId,
    compiling: false,
    compiled: null,
    compiledSrc: null,
    receipt: null,
    compileRequest: null,
    requestEvidence: null,
    deliveryStatus: "Not started",
    receiptError: null,
    historyId: null,
    historyError: null,
    awardNotice: null,
    compileNotice: null,
  };
}

const UNADOPTED: SessionDeliveryState = initialStateFor(null);

let state: SessionDeliveryState = UNADOPTED;
const listeners = new Set<() => void>();
let deliveryEpoch = 0;
// A stop may outlive a same-account reset, but never an account change, even A → B → A.
let ownerEpoch = 0;
let localPhase: LocalAudioPhase = "idle";
let checkpointQueue: Promise<DeliveryReceipt | null> = Promise.resolve(null);
let mountedNoticeSink: ((message: string | null) => void) | null = null;

function set(patch: Partial<SessionDeliveryState>): void {
  state = { ...state, ...patch };
  for (const listener of [...listeners]) listener();
}

function setForEpoch(epoch: number, patch: Partial<SessionDeliveryState>): boolean {
  if (epoch !== deliveryEpoch) return false;
  set(patch);
  // A subscriber may reset the route synchronously when a result or receipt arrives.
  return epoch === deliveryEpoch;
}

function emitNoticeForEpoch(
  epoch: number,
  message: string | null,
  fallbackSink?: (message: string | null) => void,
): void {
  if (!setForEpoch(epoch, { compileNotice: message })) return;
  const sink = mountedNoticeSink ?? fallbackSink;
  sink?.(message);
}

/**
 * Describe what a session award added.
 *
 * @param award The server's answer.
 * @returns One sentence naming the time, XP, coins and achievements added.
 */
export function describeAward(award: SessionAward): string {
  if (award.new_seconds === 0) {
    return "No new session time to reward.";
  }
  const minutes = Math.floor(award.new_seconds / 60);
  const time = minutes > 0 ? `${minutes} min` : `${Math.round(award.new_seconds)} s`;
  const earned = award.achievements_earned.length;
  const achievements =
    earned > 0 ? `, ${earned} achievement${earned === 1 ? "" : "s"}` : "";
  return `Session time recorded: ${time}, +${award.xp} XP, +${award.coins} coins${achievements}.`;
}

/** Channels a local audio player is entitled to report checkpoints for. */
function audioChannelIds(result: PersonalConstraintResult): ReadonlySet<string> {
  return new Set(
    result.compilation.ir.channels
      .filter((channel) => channel.modality_id.startsWith("audio_"))
      .map((channel) => channel.channel_id),
  );
}

async function requestAward(epoch: number): Promise<void> {
  const historyId = state.historyId;
  if (epoch !== deliveryEpoch || !historyId) return;
  try {
    const award = await api.awardSession(historyId);
    setForEpoch(epoch, { awardNotice: describeAward(award) });
  } catch {
    setForEpoch(epoch, { awardNotice: "Session time could not be recorded for rewards." });
  }
}

function enqueueCheckpoint(
  epoch: number,
  initialReceipt: DeliveryReceipt,
  result: PersonalConstraintResult,
  checkpoint: "delivered" | "stopped",
  channelIds: ReadonlySet<string>,
  metadata: DeliveryMetadata = {},
  reasonCode: string | null = null,
): Promise<DeliveryReceipt> {
  const owner = ownerEpoch;
  const next = checkpointQueue
    .catch(() => null)
    .then(async (queuedReceipt) => {
      let nextReceipt = queuedReceipt ?? initialReceipt;
      const channels = result.compilation.ir.channels.filter((channel) =>
        channelIds.has(channel.channel_id),
      );
      for (const channel of channels) {
        if (owner !== ownerEpoch) return nextReceipt;
        nextReceipt = await api.appendDeliveryEvent(
          nextReceipt.receipt_id,
          deliveryEvent(
            checkpoint,
            channel.channel_id,
            result.capability_id,
            eventIdentity(`${checkpoint}-${channel.channel_id}`),
            Date.now(),
            metadata,
            reasonCode,
          ),
        );
      }
      setForEpoch(epoch, { receipt: nextReceipt });
      return nextReceipt;
    });
  checkpointQueue = next;
  return next;
}

async function recordCompiledCheckpoints(
  result: PersonalConstraintResult,
  epoch: number,
  command: RegisteredConstraintCompileInput,
): Promise<void> {
  let nextReceipt = await api.createDeliveryReceipt({
    idempotency_key: `cockpit-${result.constraint_sha256}`,
    ir_id: result.compilation.ir.ir_id,
    ir_digest: `sha256:${result.compilation.ir_sha256}`,
    expected_channel_ids: result.compilation.ir.channels.map(
      (channel) => channel.channel_id,
    ),
  });
  const compiledTicks = Date.parse(result.compile_at);
  for (const [index, channel] of result.compilation.ir.channels.entries()) {
    if (epoch !== deliveryEpoch) return;
    nextReceipt = await api.appendDeliveryEvent(
      nextReceipt.receipt_id,
      deliveryEvent(
        "compiled",
        channel.channel_id,
        result.capability_id,
        `compiled-${result.constraint_sha256.slice(0, 16)}-${index}`,
        compiledTicks,
      ),
    );
  }
  if (!setForEpoch(epoch, { receipt: nextReceipt })) return;
  try {
    const history = await api.createSessionHistory({
      idempotency_key: `cockpit-history-${result.constraint_sha256}`,
      receipt_id: nextReceipt.receipt_id,
      command,
      expected_constraint_sha256: result.constraint_sha256,
      expected_ir_sha256: result.compilation.ir_sha256,
    });
    setForEpoch(epoch, { historyId: history.history_id });
  } catch {
    setForEpoch(epoch, {
      historyError: "The receipt exists, but this session could not be added to history.",
    });
  }
}

function assertPlaybackTemplate(
  playbackProtocol: Protocol | undefined,
  candidate: ConstraintCandidateSummary,
): asserts playbackProtocol is Protocol {
  if (!playbackProtocol) {
    throw new Error("Digest-bound local playback is unavailable");
  }
  if (
    !candidate.playback_template_sha256 ||
    playbackProtocol.template_sha256 !== candidate.playback_template_sha256
  ) {
    throw new Error("Local playback no longer matches the approved package asset");
  }
}

async function prepareLocalPlayback(
  result: PersonalConstraintResult,
  candidate: ConstraintCandidateSummary,
  inputs: SessionDeliveryInputs,
  ownerId: string,
  epoch: number,
): Promise<void> {
  const { playbackAllowed, protocols, quality, onNotice } = inputs;
  if (!candidate.playback_template_id) {
    setForEpoch(epoch, {
      deliveryStatus: "Compiled. This package has no approved local playback binding.",
    });
    return;
  }
  if (playbackAllowed === false) {
    setForEpoch(epoch, {
      deliveryStatus: "Compiled; local playback is blocked pending output retest.",
    });
    emitNoticeForEpoch(
      epoch,
      "Compiled, but local playback is blocked because the last detected audio route disconnected.",
      onNotice,
    );
    return;
  }
  try {
    const localProtocol = protocols.find(
      (item) => item.id === candidate.playback_template_id,
    );
    const playbackProtocol =
      localProtocol ??
      (await api.protocols()).protocols.find(
        (item) => item.id === candidate.playback_template_id,
      );
    if (epoch !== deliveryEpoch) return;
    assertPlaybackTemplate(playbackProtocol, candidate);
    const stream = await api.getStreamToken(
      playbackProtocol.id,
      Math.max(1, result.duration_ns / 1_000_000_000),
      { sample_rate: quality.sample_rate, bit_depth: quality.bit_depth },
    );
    if (epoch !== deliveryEpoch) return;
    const nextSrc = streamSrc(stream.url);
    const client = inputs.listening ?? sessionListeningClient(ownerId);
    bindSharedAudioSlot("session-compiled", {
      accountId: ownerId,
      src: nextSrc,
      mediaTitle: "Compiled session",
      href: SESSION_PAGE_HREF,
      playbackAllowed: true,
      prepareSource: (intent) => client.stream(intent, nextSrc),
      onPlay: recordSessionLocalPlay,
      onStop: recordSessionLocalStop,
      onEnded: recordSessionLocalEnded,
    });
    set({
      compiledSrc: nextSrc,
      deliveryStatus: "Compiled and ready. Playback has not started.",
    });
  } catch (cause) {
    setForEpoch(epoch, { deliveryStatus: "Compiled; local playback is unavailable." });
    emitNoticeForEpoch(
      epoch,
      cause instanceof Error
        ? `Compiled, but local playback could not be prepared: ${cause.message}`
        : "Compiled, but local playback could not be prepared.",
      onNotice,
    );
  }
}

/** Return the current module-store snapshot; the same object until state changes. */
export function sessionDeliveryState(): SessionDeliveryState {
  return state;
}

/** Subscribe to changes of the module-owned session delivery state. */
export function subscribeSessionDelivery(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function closeActiveAudioBeforeClear(): void {
  if (localPhase === "playing" && state.receipt && state.compiled) {
    void enqueueCheckpoint(
      deliveryEpoch,
      state.receipt,
      state.compiled,
      "stopped",
      audioChannelIds(state.compiled),
    ).catch(() => undefined);
  }
}

/**
 * Adopt the session-delivery store for `accountId` (or unadopt when `null`), clearing any
 * compiled route and player left behind by another account.
 *
 * @param accountId Signed-in account identifier, or `null` to unadopt.
 */
export function adoptSessionDelivery(accountId: string | null): void {
  if (state.accountId === accountId) return;
  ownerEpoch += 1;
  clearRoute(accountId, null);
}

onAudioSessionsEnded(() => {
  adoptSessionDelivery(null);
});

/**
 * Drop the compiled route, its receipt and its bound `"session-compiled"` player while
 * keeping the current account adopted.
 */
export function resetSessionDelivery(): void {
  closeActiveAudioBeforeClear();
  clearRoute(state.accountId, null);
}

/** Clear the route and its player together before publishing the replacement state. */
function clearRoute(accountId: string | null, compileNotice: string | null) {
  deliveryEpoch += 1;
  localPhase = "idle";
  checkpointQueue = Promise.resolve(null);
  clearSharedAudioSlot("session-compiled");
  set({ ...initialStateFor(accountId), compileNotice });
}

/** Copy just the two request-time labels, even if the caller has additional fields. */
function copyEvidence(labels?: RequestEvidence): RequestEvidence | null {
  if (!labels) return null;
  return { sensorConfidence: labels.sensorConfidence, qualification: labels.qualification };
}

/**
 * Compile the selected setup, create its server receipt and history record, and bind the
 * `"session-compiled"` shared player directly to this store.
 *
 * @param inputs Live authorities and notice sink.
 */
export async function compileSessionDelivery(inputs: SessionDeliveryInputs): Promise<void> {
  const { candidate, sovereignty, canCompile, onNotice } = inputs;
  if (
    !canCompile ||
    inputs.preflightLoading ||
    !candidate ||
    !sovereignty?.body_and_sensory_profile ||
    !sovereignty.context_profile
  ) {
    return;
  }
  const ownerId = inputs.accountId;
  if (ownerId === null) return;
  adoptSessionDelivery(ownerId);

  closeActiveAudioBeforeClear();
  deliveryEpoch += 1;
  const epoch = deliveryEpoch;
  localPhase = "idle";
  checkpointQueue = Promise.resolve(null);
  clearSharedAudioSlot("session-compiled");

  const compileAt = new Date().toISOString();
  emitNoticeForEpoch(epoch, null, onNotice);
  const published = setForEpoch(epoch, {
    compiling: true,
    receiptError: null,
    historyError: null,
    historyId: null,
    awardNotice: null,
    compiled: null,
    compiledSrc: null,
    receipt: null,
    deliveryStatus: "Compiling current setup…",
    requestEvidence: copyEvidence(inputs.requestEvidence),
    compileRequest: {
      requested_at: compileAt,
      candidate_id: candidate.candidate_id,
      candidate_display_name: candidate.display_name,
      programme_id: candidate.programme_id,
      programme_version: candidate.programme_version,
      profile_revision: sovereignty.body_and_sensory_profile.current_revision,
      context_revision: sovereignty.context_profile.current_revision,
      device_id: candidate.device_id,
    },
  });
  if (!published) return;

  try {
    const command: RegisteredConstraintCompileInput = {
      programme_id: candidate.programme_id,
      programme_version: candidate.programme_version,
      expected_profile_revision: sovereignty.body_and_sensory_profile.current_revision,
      context_revision: sovereignty.context_profile.current_revision,
      device_id: candidate.device_id,
      compile_at: compileAt,
      user_stop_active: false,
      contraindication_refs: [],
      candidate_ids: [candidate.candidate_id],
    };
    const result = await api.compileRegisteredConstraints(command);
    if (!setForEpoch(epoch, { compiled: result })) return;
    try {
      await recordCompiledCheckpoints(result, epoch, command);
    } catch {
      setForEpoch(epoch, {
        receiptError:
          "The route compiled, but its server receipt could not be created. Delivery will not be confirmed.",
      });
    }
    if (epoch !== deliveryEpoch) return;
    await prepareLocalPlayback(result, candidate, inputs, ownerId, epoch);
  } catch (cause) {
    setForEpoch(epoch, { deliveryStatus: "Compilation unavailable" });
    emitNoticeForEpoch(epoch, failureText(cause, "Compilation failed"), onNotice);
  } finally {
    setForEpoch(epoch, { compiling: false });
  }
}

function setWhilePlaying(epoch: number, patch: Partial<SessionDeliveryState>): void {
  if (localPhase !== "playing") return;
  setForEpoch(epoch, patch);
}

/**
 * Record local audio start directly against the compiled receipt, independent of mounted views.
 */
export function recordSessionLocalPlay(): void {
  const epoch = deliveryEpoch;
  localPhase = "playing";
  set({
    deliveryStatus: "Playing locally; synchronising delivery receipt…",
    receiptError: null,
  });
  if (!state.receipt || !state.compiled) {
    set({
      deliveryStatus: "Playing locally; no server receipt is available.",
      receiptError: "Local playback is not confirmed by a server receipt.",
    });
    return;
  }
  const compiled = state.compiled;
  void enqueueCheckpoint(
    epoch,
    state.receipt,
    compiled,
    "delivered",
    audioChannelIds(compiled),
  )
    .then((nextReceipt) => {
      setWhilePlaying(epoch, {
        deliveryStatus:
          nextReceipt.reconciliation.status === "complete"
            ? "Playing locally; delivery receipt reconciled."
            : "Playing locally; delivery receipt is partial.",
      });
    })
    .catch(() => {
      setWhilePlaying(epoch, {
        receiptError: "Playback is local, but its delivery receipt could not be updated.",
        deliveryStatus: "Playing locally; delivery is not confirmed by the server.",
      });
    });
}

/**
 * Record an explicit local audio stop directly against the compiled receipt and request rewards.
 */
export function recordSessionLocalStop(): void {
  const epoch = deliveryEpoch;
  localPhase = "stopped";
  set({ deliveryStatus: "Stopped locally.", receiptError: null });
  if (!state.receipt || !state.compiled) return;
  const compiled = state.compiled;
  void enqueueCheckpoint(epoch, state.receipt, compiled, "stopped", audioChannelIds(compiled))
    .then(() => {
      if (setForEpoch(epoch, { deliveryStatus: "Stopped locally; receipt updated." })) {
        return requestAward(epoch);
      }
      return undefined;
    })
    .catch(() => {
      setForEpoch(epoch, {
        receiptError: "The session is stopped locally; the receipt update failed.",
      });
    });
}

/**
 * Record natural audio completion directly against the compiled receipt and request rewards.
 */
export function recordSessionLocalEnded(): void {
  const epoch = deliveryEpoch;
  localPhase = "ended";
  set({ deliveryStatus: "Playback complete locally." });
  if (!state.receipt || !state.compiled) return;
  const compiled = state.compiled;
  void enqueueCheckpoint(
    epoch,
    state.receipt,
    compiled,
    "stopped",
    audioChannelIds(compiled),
    {},
    "audio.local_ended",
  )
    .then(() => {
      if (setForEpoch(epoch, { deliveryStatus: "Playback complete locally; receipt updated." })) {
        return requestAward(epoch);
      }
      return undefined;
    })
    .catch(() => {
      setForEpoch(epoch, {
        receiptError: "Playback completed locally; the receipt update failed.",
      });
    });
}

/**
 * Append visual delivery evidence for `channelId` to the compiled receipt.
 *
 * @param channelId Visual channel identifier in the compiled IR.
 * @param evidence Host-observed frame-timing evidence.
 */
export async function recordSessionVisualDelivered(
  channelId: string,
  evidence: VisualDoseEvidence,
): Promise<void> {
  const epoch = deliveryEpoch;
  if (!state.receipt || !state.compiled) return;
  try {
    await enqueueCheckpoint(
      epoch,
      state.receipt,
      state.compiled,
      "delivered",
      new Set([channelId]),
      visualMetadata(evidence),
    );
  } catch {
    setForEpoch(epoch, {
      receiptError:
        "Visual output ran locally, but its delivery receipt could not be updated.",
    });
  }
}

/**
 * Append a visual stop checkpoint for `channelId` to the compiled receipt and request rewards.
 *
 * @param channelId Visual channel identifier in the compiled IR.
 * @param evidence Host-observed frame-timing evidence, or `null` when unavailable.
 * @param reason Bounded human-readable stop reason.
 */
export async function recordSessionVisualStopped(
  channelId: string,
  evidence: VisualDoseEvidence | null,
  reason: string,
): Promise<void> {
  const epoch = deliveryEpoch;
  if (!state.receipt || !state.compiled) return;
  try {
    await enqueueCheckpoint(
      epoch,
      state.receipt,
      state.compiled,
      "stopped",
      new Set([channelId]),
      { ...visualMetadata(evidence), visual_stop_detail: reason.slice(0, 256) },
      "visual.local_stop",
    );
  } catch {
    setForEpoch(epoch, {
      receiptError:
        "Visual output stopped locally, but its stop receipt could not be updated.",
    });
    return;
  }
  await requestAward(epoch);
}

function matchesCandidate(
  candidate: ConstraintCandidateSummary | null,
  request: CompileRequestSnapshot,
) {
  return (
    candidate?.candidate_id === request.candidate_id &&
    candidate.device_id === request.device_id &&
    candidate.programme_id === request.programme_id &&
    candidate.programme_version === request.programme_version
  );
}

function matchesPendingRequest(inputs: SessionDeliveryInputs, request: CompileRequestSnapshot) {
  const { candidate, sovereignty } = inputs;
  return (
    !inputs.preflightLoading &&
    inputs.canCompile &&
    matchesCandidate(candidate, request) &&
    sovereignty?.body_and_sensory_profile?.current_revision === request.profile_revision &&
    sovereignty?.context_profile?.current_revision === request.context_revision
  );
}

const unadopted = (): SessionDeliveryState => UNADOPTED;

/**
 * View the module-owned compiled route, its delivery receipt, its history record and the
 * checkpoints a browser executor is entitled to append.
 *
 * Until the store belongs to `inputs.accountId`, defaults are returned so one account's
 * compiled route or receipt never flashes for another.
 *
 * @param inputs Live authorities and the page's status-notice sink.
 * @returns The compiled route, its custody records and the local checkpoint actions.
 */
export function useSessionDelivery(inputs: SessionDeliveryInputs): SessionDelivery {
  const ownerId = inputs.accountId;
  const liveView = useRef<SessionDeliveryInputs | null>(null);
  useLayoutEffect(() => {
    liveView.current = inputs;
    mountedNoticeSink = inputs.onNotice;
    return () => {
      liveView.current = null;
      if (mountedNoticeSink === inputs.onNotice) mountedNoticeSink = null;
    };
  });

  useLayoutEffect(() => {
    if (ownerId !== null) adoptSessionDelivery(ownerId);
  }, [ownerId]);

  useEffect(() => {
    if (ownerId !== null && state.accountId === ownerId) {
      setSharedAudioPlaybackAllowed("session-compiled", inputs.playbackAllowed !== false);
    }
  }, [ownerId, inputs.playbackAllowed]);

  const current = useSyncExternalStore(
    subscribeSessionDelivery,
    () => (ownerId !== null && state.accountId === ownerId ? state : UNADOPTED),
    unadopted,
  );

  // Retire an obsolete in-flight request before it can publish a late result.
  // A completed route retains its independent receipt and playback lifecycle.
  useLayoutEffect(() => {
    const request = current.compileRequest;
    if (!current.compiling || !request) return;
    if (state !== current || matchesPendingRequest(inputs, request)) return;
    clearRoute(ownerId, "Setup checks changed. Review the latest results before compiling again.");
  }, [current, inputs, ownerId]);

  // Retained handlers belong to the committed view and route that created them.
  // Navigating away invalidates the action, but leaves a completed record intact.
  async function compile() {
    if (liveView.current !== inputs || state !== current) return;
    await compileSessionDelivery(inputs);
  }

  return {
    compiling: current.compiling,
    compiled: current.compiled,
    compiledSrc: current.compiledSrc,
    receipt: current.receipt,
    compileRequest: current.compileRequest,
    requestEvidence: current.requestEvidence,
    deliveryStatus: current.deliveryStatus,
    receiptError: current.receiptError,
    historyId: current.historyId,
    historyError: current.historyError,
    awardNotice: current.awardNotice,
    compileNotice: current.compileNotice,
    compile,
    resetCompiled: resetSessionDelivery,
    recordLocalPlay: recordSessionLocalPlay,
    recordLocalStop: recordSessionLocalStop,
    recordLocalEnded: recordSessionLocalEnded,
    recordVisualDelivered: recordSessionVisualDelivered,
    recordVisualStopped: recordSessionVisualStopped,
  };
}
