// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Compiled route, its server receipt, history record and local checkpoints.
"use client";

import { useState } from "react";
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
import type { VisualDoseEvidence } from "./visual-dose";
import {
  deliveryEvent,
  eventIdentity,
  visualMetadata,
  type DeliveryMetadata,
} from "./session-delivery-events";

/** Live authorities a compilation must agree with before it may run. */
export interface SessionDeliveryInputs {
  /** Registered setup selected in the cockpit, or null when none is available. */
  candidate: ConstraintCandidateSummary | null;
  /** Current profile and context authority; both revisions are compiled in. */
  sovereignty: SovereigntySnapshot | null;
  /** Preflight verdict; a compilation never runs against a refused preflight. */
  canCompile: boolean;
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

/** The compiled route and every custody record derived from it. */
export interface SessionDelivery {
  compiling: boolean;
  compiled: PersonalConstraintResult | null;
  compiledSrc: string | null;
  receipt: DeliveryReceipt | null;
  compileRequest: CompileRequestSnapshot | null;
  deliveryStatus: string;
  receiptError: string | null;
  historyId: string | null;
  historyError: string | null;
  /** Outcome of the latest reward request for this session, or null before one. */
  awardNotice: string | null;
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

/**
 * Own the compiled route, its delivery receipt, its history record and the
 * checkpoints a browser executor is entitled to append.
 *
 * The three custodies stay separable on purpose: a compilation can succeed while
 * its receipt cannot be created, and a receipt can exist while history retention
 * fails. Each failure is reported in its own field so the screen never presents
 * one as evidence for another. Compilation is refused outright unless the
 * preflight allows it and both profile and context revisions are current.
 *
 * @param inputs Live authorities and the page's status-notice sink.
 * @returns The compiled route, its custody records and the local checkpoint actions.
 */
export function useSessionDelivery({
  candidate,
  sovereignty,
  canCompile,
  quality,
  playbackAllowed,
  protocols,
  onNotice,
}: SessionDeliveryInputs): SessionDelivery {
  const [compiling, setCompiling] = useState(false);
  const [compiled, setCompiled] = useState<PersonalConstraintResult | null>(null);
  const [compiledSrc, setCompiledSrc] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<DeliveryReceipt | null>(null);
  const [compileRequest, setCompileRequest] = useState<CompileRequestSnapshot | null>(null);
  const [deliveryStatus, setDeliveryStatus] = useState("Not started");
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const [historyId, setHistoryId] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [awardNotice, setAwardNotice] = useState<string | null>(null);

  /** Ask the server to award the session time its receipt now holds; nothing without history. */
  const requestAward = async () => {
    if (!historyId) return;
    try {
      setAwardNotice(describeAward(await api.awardSession(historyId)));
    } catch {
      setAwardNotice("Session time could not be recorded for rewards.");
    }
  };

  const appendCheckpoint = async (
    currentReceipt: DeliveryReceipt,
    result: PersonalConstraintResult,
    checkpoint: "delivered" | "stopped",
    channelIds?: ReadonlySet<string>,
    metadata: DeliveryMetadata = {},
    reasonCode: string | null = null,
  ) => {
    let nextReceipt = currentReceipt;
    const channels = result.compilation.ir.channels.filter(
      (channel) => !channelIds || channelIds.has(channel.channel_id),
    );
    for (const channel of channels) {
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
    setReceipt(nextReceipt);
    return nextReceipt;
  };

  const prepareLocalPlayback = async (result: PersonalConstraintResult) => {
    if (!candidate?.playback_template_id) {
      setDeliveryStatus("Compiled. This package has no approved local playback binding.");
      return;
    }
    if (playbackAllowed === false) {
      onNotice(
        "Compiled, but local playback is blocked because the last detected audio route disconnected.",
      );
      setDeliveryStatus("Compiled; local playback is blocked pending output retest.");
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
      if (!playbackProtocol) {
        throw new Error("Digest-bound local playback is unavailable");
      }
      if (
        !candidate.playback_template_sha256 ||
        playbackProtocol.template_sha256 !== candidate.playback_template_sha256
      ) {
        throw new Error("Local playback no longer matches the approved package asset");
      }
      const stream = await api.getStreamToken(
        playbackProtocol.id,
        Math.max(1, result.duration_ns / 1_000_000_000),
        { sample_rate: quality.sample_rate, bit_depth: quality.bit_depth },
      );
      setCompiledSrc(streamSrc(stream.url));
      setDeliveryStatus("Compiled and ready. Playback has not started.");
    } catch (cause) {
      onNotice(
        cause instanceof Error
          ? `Compiled, but local playback could not be prepared: ${cause.message}`
          : "Compiled, but local playback could not be prepared.",
      );
      setDeliveryStatus("Compiled; local playback is unavailable.");
    }
  };

  const recordCompiledCheckpoints = async (result: PersonalConstraintResult) => {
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
    setReceipt(nextReceipt);
    return nextReceipt;
  };

  const compile = async () => {
    if (
      !canCompile ||
      !candidate ||
      !sovereignty?.body_and_sensory_profile ||
      !sovereignty.context_profile
    ) {
      return;
    }
    setCompiling(true);
    onNotice(null);
    setReceiptError(null);
    setHistoryError(null);
    setHistoryId(null);
    setAwardNotice(null);
    setCompiled(null);
    setCompiledSrc(null);
    setReceipt(null);
    setDeliveryStatus("Compiling current setup…");
    const compileAt = new Date().toISOString();
    setCompileRequest({
      requested_at: compileAt,
      candidate_id: candidate.candidate_id,
      candidate_display_name: candidate.display_name,
      programme_id: candidate.programme_id,
      programme_version: candidate.programme_version,
      profile_revision: sovereignty.body_and_sensory_profile.current_revision,
      context_revision: sovereignty.context_profile.current_revision,
      device_id: candidate.device_id,
    });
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
      setCompiled(result);
      try {
        const nextReceipt = await recordCompiledCheckpoints(result);
        try {
          const history = await api.createSessionHistory({
            idempotency_key: `cockpit-history-${result.constraint_sha256}`,
            receipt_id: nextReceipt.receipt_id,
            command,
            expected_constraint_sha256: result.constraint_sha256,
            expected_ir_sha256: result.compilation.ir_sha256,
          });
          setHistoryId(history.history_id);
        } catch {
          setHistoryError(
            "The receipt exists, but this session could not be added to history.",
          );
        }
      } catch {
        setReceiptError(
          "The route compiled, but its server receipt could not be created. Delivery will not be confirmed.",
        );
      }
      await prepareLocalPlayback(result);
    } catch (cause) {
      onNotice(cause instanceof Error ? cause.message : "Compilation failed");
      setDeliveryStatus("Compilation unavailable");
    } finally {
      setCompiling(false);
    }
  };

  const recordLocalPlay = () => {
    setDeliveryStatus("Playing locally; synchronising delivery receipt…");
    setReceiptError(null);
    if (!receipt || !compiled) {
      setDeliveryStatus("Playing locally; no server receipt is available.");
      setReceiptError("Local playback is not confirmed by a server receipt.");
      return;
    }
    void appendCheckpoint(receipt, compiled, "delivered", audioChannelIds(compiled))
      .then((nextReceipt) =>
        setDeliveryStatus(
          nextReceipt.reconciliation.status === "complete"
            ? "Playing locally; delivery receipt reconciled."
            : "Playing locally; delivery receipt is partial.",
        ),
      )
      .catch(() => {
        setReceiptError("Playback is local, but its delivery receipt could not be updated.");
        setDeliveryStatus("Playing locally; delivery is not confirmed by the server.");
      });
  };

  const recordLocalStop = () => {
    setDeliveryStatus("Stopped locally.");
    setReceiptError(null);
    if (!receipt || !compiled) return;
    void appendCheckpoint(receipt, compiled, "stopped", audioChannelIds(compiled))
      .then(() => {
        setDeliveryStatus("Stopped locally; receipt updated.");
        return requestAward();
      })
      .catch(() => {
        setReceiptError("The session is stopped locally; the receipt update failed.");
      });
  };

  const recordLocalEnded = () => {
    setDeliveryStatus("Playback complete locally.");
    if (!receipt || !compiled) return;
    void appendCheckpoint(
      receipt,
      compiled,
      "stopped",
      audioChannelIds(compiled),
      {},
      "audio.local_ended",
    )
      .then(() => {
        setDeliveryStatus("Playback complete locally; receipt updated.");
        return requestAward();
      })
      .catch(() => {
        setReceiptError("Playback completed locally; the receipt update failed.");
      });
  };

  const resetCompiled = () => {
    setCompiled(null);
    setCompiledSrc(null);
    setReceipt(null);
    setCompileRequest(null);
    setAwardNotice(null);
    setDeliveryStatus("Not started");
  };

  const recordVisualDelivered = async (channelId: string, evidence: VisualDoseEvidence) => {
    if (!receipt || !compiled) return;
    try {
      await appendCheckpoint(
        receipt,
        compiled,
        "delivered",
        new Set([channelId]),
        visualMetadata(evidence),
      );
    } catch {
      setReceiptError(
        "Visual output ran locally, but its delivery receipt could not be updated.",
      );
    }
  };

  const recordVisualStopped = async (
    channelId: string,
    evidence: VisualDoseEvidence | null,
    reason: string,
  ) => {
    if (!receipt || !compiled) return;
    try {
      await appendCheckpoint(
        receipt,
        compiled,
        "stopped",
        new Set([channelId]),
        { ...visualMetadata(evidence), visual_stop_detail: reason.slice(0, 256) },
        "visual.local_stop",
      );
    } catch {
      setReceiptError(
        "Visual output stopped locally, but its stop receipt could not be updated.",
      );
      return;
    }
    await requestAward();
  };

  return {
    compiling,
    compiled,
    compiledSrc,
    receipt,
    compileRequest,
    deliveryStatus,
    receiptError,
    historyId,
    historyError,
    awardNotice,
    compile,
    resetCompiled,
    recordLocalPlay,
    recordLocalStop,
    recordLocalEnded,
    recordVisualDelivered,
    recordVisualStopped,
  };
}
