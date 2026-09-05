// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Session screen: protocol picker + multi-phase session player.
// Frequencies come from the backend protocol catalogue (no per-category guess);
// audio is the engine's full multi-phase render scaled to the chosen length.
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ListeningClient } from "@/lib/listening-client";
import { ListeningAllowance } from "@/components/ListeningAllowance";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import {
  api,
  streamSrc,
  type CapabilityDescriptor,
  type ConstraintCandidateSummary,
  type ConsumerOutputProfile,
  type DeliveryEventInput,
  type DeliveryReceipt,
  type EvidenceGraphEnvelope,
  type PersonalConstraintResult,
  type Protocol,
  type ProtocolPhase,
  type QualificationClaim,
  type ReadinessInputs,
  type RegisteredConstraintCompileInput,
  type SovereigntySnapshot,
  type VisualCalibrationProfile,
} from "@/lib/api";
import { bandForBeat } from "@/lib/bands";
import { AppHeader } from "@/components/AppHeader";
import { AudioPlayer } from "@/components/AudioPlayer";
import {
  DeliveryExplanation,
  type CompileRequestSnapshot,
} from "@/components/DeliveryExplanation";
import { QUALITY_PRESETS, type Quality } from "@/lib/generators";
import { readConsumerOutputProfile } from "@/lib/outputCapability";
import { VisualDoseRuntime } from "@/components/VisualDoseRuntime";
import type { VisualDoseEvidence } from "@/lib/visual-dose";

/** Fixed (time-compressed) session lengths in minutes; "full" = natural length. */
const SESSION_LENGTHS = [2, 5, 10] as const;
const DEFAULT_LENGTH = 5;

type SessionLength = number | "full";

/** Conservative user-facing state derived from all live preflight authorities. */
export type PreflightKind =
  | "healthy"
  | "degraded"
  | "disconnected"
  | "unsafe"
  | "unqualified"
  | "unavailable"
  | "no_device";

/** Display text and compile authority for one exact preflight projection. */
export interface PreflightAssessment {
  kind: PreflightKind;
  title: string;
  detail: string;
  canCompile: boolean;
}

interface PreflightEvidence {
  candidate: ConstraintCandidateSummary | null;
  capability: CapabilityDescriptor | null;
  qualification: QualificationClaim | null;
  sovereignty: SovereigntySnapshot | null;
  readiness: ReadinessInputs | null;
  now?: number;
}

/** Collapse live authorities into one conservative, user-facing preflight state. */
export function assessPreflight({
  candidate,
  capability,
  qualification,
  sovereignty,
  readiness,
  now = Date.now(),
}: PreflightEvidence): PreflightAssessment {
  if (!candidate) {
    return {
      kind: "no_device",
      title: "No compiled setup available",
      detail: "Use no-device mode below while an approved setup is registered.",
      canCompile: false,
    };
  }
  if (!sovereignty?.body_and_sensory_profile || !sovereignty.context_profile || !readiness) {
    return {
      kind: "unavailable",
      title: "Live setup data unavailable",
      detail: "A current profile and short-lived context check are required before compiling.",
      canCompile: false,
    };
  }
  const context = sovereignty.context_profile;
  const expired = readiness.fields.some((field) => Date.parse(field.expires_at) <= now);
  if (
    readiness.revision !== context.current_revision ||
    expired ||
    readiness.state === "insufficient"
  ) {
    return {
      kind: "unavailable",
      title: "Live setup data is stale or incomplete",
      detail: "Refresh the context check. Stale readings are never shown as live.",
      canCompile: false,
    };
  }
  if (readiness.state === "blocked") {
    return {
      kind: "unsafe",
      title: "Do not start this setup",
      detail: "A stop, contraindication, or not-ready response is active.",
      canCompile: false,
    };
  }
  if (!capability) {
    return {
      kind: "no_device",
      title: "Device not found",
      detail: "The registered setup is not connected. No-device mode remains available.",
      canCompile: false,
    };
  }
  if (
    !qualification ||
    (qualification.expires_at && Date.parse(qualification.expires_at) <= now)
  ) {
    return {
      kind: "unqualified",
      title: "Setup is not qualified",
      detail: "This exact device and programme combination cannot be used.",
      canCompile: false,
    };
  }
  if (!new Set(["qualified", "limited"]).has(qualification.status)) {
    return {
      kind: "unqualified",
      title: "Setup is not qualified",
      detail: `Qualification is ${qualification.status.replaceAll("_", " ")}.`,
      canCompile: false,
    };
  }
  if (
    capability.state === "disconnected" ||
    capability.state === "permission_lost" ||
    capability.state === "firmware_drift" ||
    capability.state === "unavailable"
  ) {
    return {
      kind: "disconnected",
      title: "Device is not ready",
      detail: `Device state is ${capability.state.replaceAll("_", " ")}.`,
      canCompile: false,
    };
  }
  if (
    capability.state === "degraded" ||
    readiness.state === "caution" ||
    qualification.status === "limited"
  ) {
    return {
      kind: "degraded",
      title: "Ready with limits",
      detail: "Compilation will stay inside the available route and declared limits.",
      canCompile: true,
    };
  }
  return {
    kind: "healthy",
    title: "Ready to compile",
    detail: "Profile, live context, device capability, and qualification are current.",
    canCompile: true,
  };
}

function deliveryTime(ticks = Date.now()) {
  return {
    schema: "fluctara.scientific-time.v1" as const,
    role: "utc_wall" as const,
    origin: "wall_clock_observed" as const,
    domain_id: "browser.wall-clock.ms" as const,
    epoch_id: "unix" as const,
    ticks,
    sequence: null,
    uncertainty_ns: 1_000_000,
  };
}

function eventIdentity(prefix: string): string {
  const suffix = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
  return `${prefix.slice(0, 80)}-${suffix}`.slice(0, 128);
}

function deliveryEvent(
  checkpoint: "compiled" | "delivered" | "stopped",
  channelId: string,
  deviceId: string,
  eventId: string,
  ticks = Date.now(),
  metadata: Record<string, boolean | number | string> = {},
  reasonCode: string | null = null,
): DeliveryEventInput {
  const declared = checkpoint === "compiled";
  return {
    event_id: eventId,
    idempotency_key: eventId,
    channel_id: channelId,
    device_ref: deviceId,
    checkpoint,
    availability: declared ? "declared" : "observed",
    observation_layer: declared ? "compiler" : "executor",
    observed_at: deliveryTime(ticks),
    clock_alignment: {
      state: "unaligned",
      correction_ref: null,
      residual_uncertainty_ns: 1_000_000,
    },
    reason_code: checkpoint === "stopped" ? (reasonCode ?? "user_local_stop") : null,
    delivery_fraction: checkpoint === "delivered" ? 1 : null,
    metadata: { browser_local_executor: !declared, ...metadata },
  };
}

/** Resolve the chosen length to actual minutes for a given protocol. */
function sessionMinutes(protocol: Protocol, length: SessionLength): number {
  return length === "full" ? protocol.total_duration_minutes : length;
}

/** The phase that best represents a protocol's intent: its longest phase. */
function targetPhase(p: Protocol): ProtocolPhase | null {
  if (p.phases.length === 0) return null;
  return p.phases.reduce((a, b) =>
    b.duration_minutes > a.duration_minutes ? b : a,
  );
}

/** Per-phase length once the protocol is scaled into the chosen session length. */
function scaledPhaseMinutes(
  phase: ProtocolPhase,
  protocol: Protocol,
  sessionMinutes: number,
): number {
  if (protocol.total_duration_minutes <= 0) return 0;
  return (phase.duration_minutes / protocol.total_duration_minutes) * sessionMinutes;
}

function fmtMinutes(m: number): string {
  if (m < 1) return `${Math.round(m * 60)} s`;
  return `${m % 1 === 0 ? m : m.toFixed(1)} min`;
}

/** Format a number of seconds as m:ss for the playback clock. */
export function fmtClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * Index of the phase playing at `elapsedSeconds` for a protocol scaled into
 * `sessionMinutes`. Phases run back to back; the result is clamped to the last
 * phase once playback passes the final boundary. Returns -1 for a protocol with
 * no phases.
 */
export function activePhaseIndex(
  protocol: Protocol,
  sessionMinutes: number,
  elapsedSeconds: number,
): number {
  if (protocol.phases.length === 0) return -1;
  let boundary = 0;
  for (let i = 0; i < protocol.phases.length; i += 1) {
    boundary += scaledPhaseMinutes(protocol.phases[i], protocol, sessionMinutes) * 60;
    if (elapsedSeconds < boundary) return i;
  }
  return protocol.phases.length - 1;
}

export default function SessionPage() {
  const { user, hydrated } = useAuth();
  const listening = useMemo(() => new ListeningClient(user?.id), [user?.id]);
  const router = useRouter();
  const [protocols, setProtocols] = useState<Protocol[]>([]);
  const [loadingProtocols, setLoadingProtocols] = useState(true);
  const [selected, setSelected] = useState<Protocol | null>(null);
  const [lengthMin, setLengthMin] = useState<SessionLength>(DEFAULT_LENGTH);
  const [quality, setQuality] = useState<Quality>(QUALITY_PRESETS[0]);
  const [outputProfile, setOutputProfile] = useState<ConsumerOutputProfile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [src, setSrc] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [candidates, setCandidates] = useState<ConstraintCandidateSummary[]>([]);
  const [capabilities, setCapabilities] = useState<CapabilityDescriptor[]>([]);
  const [visualCalibrations, setVisualCalibrations] = useState<
    VisualCalibrationProfile[]
  >([]);
  const [qualifications, setQualifications] = useState<Record<string, QualificationClaim>>(
    {},
  );
  const [sovereignty, setSovereignty] = useState<SovereigntySnapshot | null>(null);
  const [readiness, setReadiness] = useState<ReadinessInputs | null>(null);
  const [selectedCandidateId, setSelectedCandidateId] = useState<string | null>(null);
  const [cockpitLoading, setCockpitLoading] = useState(true);
  const [cockpitError, setCockpitError] = useState<string | null>(null);
  const [compiling, setCompiling] = useState(false);
  const [compiled, setCompiled] = useState<PersonalConstraintResult | null>(null);
  const [compiledSrc, setCompiledSrc] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<DeliveryReceipt | null>(null);
  const [compileRequest, setCompileRequest] = useState<CompileRequestSnapshot | null>(
    null,
  );
  const [evidenceLookup, setEvidenceLookup] = useState<{
    key: string | null;
    graphs: EvidenceGraphEnvelope[];
    state: "ready" | "unavailable";
  }>({ key: null, graphs: [], state: "ready" });
  const [deliveryStatus, setDeliveryStatus] = useState("Not started");
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const [historyId, setHistoryId] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const requestIdRef = useRef(0);
  const requestAbortRef = useRef<AbortController | null>(null);
  const evidenceKey = receipt ? `${receipt.receipt_id}:${receipt.event_count}` : null;
  const evidenceGraphs =
    evidenceLookup.key === evidenceKey ? evidenceLookup.graphs : [];
  const evidenceState = !evidenceKey
    ? "ready"
    : evidenceLookup.key === evidenceKey
      ? evidenceLookup.state
      : "loading";

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const stored = readConsumerOutputProfile();
      setOutputProfile(stored);
      if (!stored?.playback_allowed || !stored.render_sample_rate_hz || !stored.render_bit_depth) {
        setQuality(QUALITY_PRESETS[0]);
        return;
      }
      const adapted = QUALITY_PRESETS.find(
        (candidate) =>
          candidate.sample_rate === stored.render_sample_rate_hz &&
          candidate.bit_depth === stored.render_bit_depth,
      );
      setQuality(adapted ?? QUALITY_PRESETS[0]);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  useEffect(() => () => requestAbortRef.current?.abort(), []);

  const loadProtocols = useCallback(() => {
    api
      .protocols()
      .then((r) =>
        setProtocols(
          [...r.protocols].sort((a, b) => b.popularity_score - a.popularity_score),
        ),
      )
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoadingProtocols(false));
  }, []);

  useEffect(() => {
    if (!user) return;
    loadProtocols();
  }, [user, loadProtocols]);

  const loadCockpit = useCallback(async () => {
    try {
      const [nextCandidates, nextCapabilities, nextSovereignty, nextVisualCalibrations] = await Promise.all([
        api.constraintCandidates(),
        api.capabilities(),
        api.privacySovereignty(),
        api.visualCalibrations().catch(() => []),
      ]);
      const claimEntries = await Promise.all(
        nextCandidates.map(async (candidate) => {
          try {
            return [
              candidate.qualification_id,
              await api.qualification(candidate.qualification_id),
            ] as const;
          } catch {
            return null;
          }
        }),
      );
      const nextQualifications = Object.fromEntries(
        claimEntries.filter((entry): entry is NonNullable<typeof entry> => entry !== null),
      );
      let nextReadiness: ReadinessInputs | null = null;
      const contextRevision = nextSovereignty.context_profile?.current_revision;
      if (contextRevision) {
        try {
          nextReadiness = await api.readinessInputs(contextRevision);
        } catch {
          nextReadiness = null;
        }
      }
      setCandidates(nextCandidates);
      setCapabilities(nextCapabilities);
      setVisualCalibrations(nextVisualCalibrations);
      setQualifications(nextQualifications);
      setSovereignty(nextSovereignty);
      setReadiness(nextReadiness);
      setSelectedCandidateId((current) =>
        current && nextCandidates.some((candidate) => candidate.candidate_id === current)
          ? current
          : (nextCandidates[0]?.candidate_id ?? null),
      );
    } catch (cause) {
      setCockpitError(cause instanceof Error ? cause.message : "Preflight is unavailable");
      setCandidates([]);
      setCapabilities([]);
      setVisualCalibrations([]);
      setQualifications({});
      setSovereignty(null);
      setReadiness(null);
    } finally {
      setCockpitLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) void Promise.resolve().then(loadCockpit);
  }, [user, loadCockpit]);

  useEffect(() => {
    const receiptId = receipt?.receipt_id;
    if (!receiptId || !evidenceKey) return;
    let current = true;
    api
      .evidenceGraphsForDelivery(receiptId)
      .then((graphs) => {
        if (!current) return;
        setEvidenceLookup({ key: evidenceKey, graphs, state: "ready" });
      })
      .catch(() => {
        if (!current) return;
        setEvidenceLookup({ key: evidenceKey, graphs: [], state: "unavailable" });
      });
    return () => {
      current = false;
    };
  }, [evidenceKey, receipt?.receipt_id]);

  const refreshCockpit = () => {
    setCockpitLoading(true);
    setCockpitError(null);
    void loadCockpit();
  };

  const retryProtocols = () => {
    setLoadingProtocols(true);
    setError(null);
    loadProtocols();
  };

  /**
   * Request a fresh signed stream for `p` at the chosen length and hand it to
   * the shared player. The previous stream stays mounted until the new URL
   * arrives, so swapping protocols never flashes an empty player.
   */
  const loadSession = async (p: Protocol, minutes: number) => {
    if (outputProfile?.playback_allowed === false) {
      setError("Playback is blocked because the last detected audio route disconnected.");
      return;
    }
    requestAbortRef.current?.abort();
    const controller = new AbortController();
    requestAbortRef.current = controller;
    const requestId = ++requestIdRef.current;
    setError(null);
    setElapsed(0);
    setGenerating(true);
    try {
      const { url } = await api.getStreamToken(p.id, minutes * 60, {
        sample_rate: quality.sample_rate,
        bit_depth: quality.bit_depth,
      }, controller.signal);
      if (requestId !== requestIdRef.current) return;
      setSrc(streamSrc(url));
    } catch (e) {
      if (requestId === requestIdRef.current) {
        setError(e instanceof Error ? e.message : "Playback failed");
      }
    } finally {
      if (requestId === requestIdRef.current) {
        requestAbortRef.current = null;
        setGenerating(false);
      }
    }
  };

  const cancelGeneration = () => {
    requestIdRef.current += 1;
    requestAbortRef.current?.abort();
    requestAbortRef.current = null;
    setGenerating(false);
    setSrc(null);
    setElapsed(0);
  };

  const selectedCandidate =
    candidates.find((candidate) => candidate.candidate_id === selectedCandidateId) ?? null;
  const selectedCapability =
    capabilities.find((item) => item.descriptor_id === selectedCandidate?.device_id) ?? null;
  const selectedQualification = selectedCandidate
    ? (qualifications[selectedCandidate.qualification_id] ?? null)
    : null;
  const preflight = assessPreflight({
    candidate: selectedCandidate,
    capability: selectedCapability,
    qualification: selectedQualification,
    sovereignty,
    readiness,
  });

  const appendCheckpoint = async (
    currentReceipt: DeliveryReceipt,
    result: PersonalConstraintResult,
    checkpoint: "delivered" | "stopped",
    channelIds?: ReadonlySet<string>,
    metadata: Record<string, boolean | number | string> = {},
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

  const compileSession = async () => {
    if (
      !preflight.canCompile ||
      !selectedCandidate ||
      !sovereignty?.body_and_sensory_profile ||
      !sovereignty.context_profile
    ) {
      return;
    }
    setCompiling(true);
    setCockpitError(null);
    setReceiptError(null);
    setHistoryError(null);
    setHistoryId(null);
    setCompiled(null);
    setCompiledSrc(null);
    setReceipt(null);
    setDeliveryStatus("Compiling current setup…");
    const compileAt = new Date().toISOString();
    setCompileRequest({
      requested_at: compileAt,
      candidate_id: selectedCandidate.candidate_id,
      candidate_display_name: selectedCandidate.display_name,
      programme_id: selectedCandidate.programme_id,
      programme_version: selectedCandidate.programme_version,
      profile_revision: sovereignty.body_and_sensory_profile.current_revision,
      context_revision: sovereignty.context_profile.current_revision,
      device_id: selectedCandidate.device_id,
    });
    try {
      const command: RegisteredConstraintCompileInput = {
        programme_id: selectedCandidate.programme_id,
        programme_version: selectedCandidate.programme_version,
        expected_profile_revision:
          sovereignty.body_and_sensory_profile.current_revision,
        context_revision: sovereignty.context_profile.current_revision,
        device_id: selectedCandidate.device_id,
        compile_at: compileAt,
        user_stop_active: false,
        contraindication_refs: [],
        candidate_ids: [selectedCandidate.candidate_id],
      };
      const result = await api.compileRegisteredConstraints(command);
      setCompiled(result);
      try {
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
          const eventId = `compiled-${result.constraint_sha256.slice(0, 16)}-${index}`;
          nextReceipt = await api.appendDeliveryEvent(
            nextReceipt.receipt_id,
            deliveryEvent(
              "compiled",
              channel.channel_id,
              result.capability_id,
              eventId,
              compiledTicks,
            ),
          );
        }
        setReceipt(nextReceipt);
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
      if (
        selectedCandidate.playback_template_id &&
        outputProfile?.playback_allowed === false
      ) {
        setCockpitError(
          "Compiled, but local playback is blocked because the last detected audio route disconnected.",
        );
        setDeliveryStatus("Compiled; local playback is blocked pending output retest.");
      } else if (selectedCandidate.playback_template_id) {
        try {
          const localProtocol = protocols.find(
            (item) => item.id === selectedCandidate.playback_template_id,
          );
          const playbackProtocol =
            localProtocol ??
            (await api.protocols()).protocols.find(
              (item) => item.id === selectedCandidate.playback_template_id,
            );
          if (!playbackProtocol) {
            throw new Error("Digest-bound local playback is unavailable");
          }
          if (
            !selectedCandidate.playback_template_sha256 ||
            playbackProtocol.template_sha256 !==
              selectedCandidate.playback_template_sha256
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
          setCockpitError(
            cause instanceof Error
              ? `Compiled, but local playback could not be prepared: ${cause.message}`
              : "Compiled, but local playback could not be prepared.",
          );
          setDeliveryStatus("Compiled; local playback is unavailable.");
        }
      } else {
        setDeliveryStatus("Compiled. This package has no approved local playback binding.");
      }
    } catch (cause) {
      setCockpitError(cause instanceof Error ? cause.message : "Compilation failed");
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
    const audioChannels = new Set(
      compiled.compilation.ir.channels
        .filter((channel) => channel.modality_id.startsWith("audio_"))
        .map((channel) => channel.channel_id),
    );
    void appendCheckpoint(receipt, compiled, "delivered", audioChannels)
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
    const audioChannels = new Set(
      compiled.compilation.ir.channels
        .filter((channel) => channel.modality_id.startsWith("audio_"))
        .map((channel) => channel.channel_id),
    );
    void appendCheckpoint(receipt, compiled, "stopped", audioChannels)
      .then(() => setDeliveryStatus("Stopped locally; receipt updated."))
      .catch(() => {
        setReceiptError("The session is stopped locally; the receipt update failed.");
      });
  };

  const visualMetadata = (
    evidence: VisualDoseEvidence | null,
  ): Record<string, boolean | number | string> =>
    evidence
      ? {
          visual_profile_sha256: evidence.profile_sha256,
          visual_calibration_id: evidence.calibration_id,
          visual_observed_refresh_hz: evidence.observed_refresh_hz,
          visual_frame_count: evidence.frame_count,
          visual_dropped_frames: evidence.dropped_frames,
          visual_vrr_observed: evidence.variable_refresh_observed,
          visual_max_frame_interval_ms: evidence.maximum_frame_interval_ms,
          visual_viewing_distance_m: evidence.viewing_distance_m,
          visual_horizontal_field_deg: evidence.horizontal_field_deg,
          visual_vertical_field_deg: evidence.vertical_field_deg,
          visual_ambient_illuminance_lx: evidence.ambient_illuminance_lx,
          visual_luminance_uncertainty_percent: evidence.luminance_uncertainty_percent,
          visual_timing_uncertainty_ms: evidence.timing_uncertainty_ms,
          visual_browser_timing_host_observed: true,
          visual_efficacy_unverified: true,
        }
      : { visual_browser_timing_unavailable: true };

  const recordVisualDelivered = async (
    channelId: string,
    evidence: VisualDoseEvidence,
  ) => {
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
      setReceiptError("Visual output ran locally, but its delivery receipt could not be updated.");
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
      setReceiptError("Visual output stopped locally, but its stop receipt could not be updated.");
    }
  };

  const selectAndPlay = (p: Protocol) => {
    setSelected(p);
    void loadSession(p, sessionMinutes(p, lengthMin));
  };

  if (!hydrated || !user) {
    return (
      <div className="flex-1 flex items-center justify-center text-muted">Loading…</div>
    );
  }

  const resolvedMinutes = selected ? sessionMinutes(selected, lengthMin) : 0;
  const totalSeconds = resolvedMinutes * 60;
  const activeIdx =
    selected && src ? activePhaseIndex(selected, resolvedMinutes, elapsed) : -1;
  const activePhase =
    selected && activeIdx >= 0 ? selected.phases[activeIdx] : null;

  return (
    <div className="flex-1">
      <AppHeader />

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <ListeningAllowance key={user.id} client={listening} />
        <section aria-labelledby="cockpit-title">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 id="cockpit-title" className="text-xl font-semibold">
                Compiled session cockpit
              </h1>
              <p className="mt-1 max-w-2xl text-sm text-muted">
                Check the live setup, compile only approved routes, and keep local stop
                available even if the network fails.
              </p>
            </div>
            <button
              type="button"
              onClick={refreshCockpit}
              disabled={cockpitLoading}
              className="min-h-11 rounded-full border border-border px-5 text-sm hover:border-accent disabled:opacity-50"
            >
              Refresh preflight
            </button>
          </div>
          <p className="mt-3 text-sm">
            <Link
              href="/history"
              className="inline-flex min-h-11 items-center text-accent hover:underline"
            >
              Review session history, comparisons, notes and recovery
            </Link>
          </p>

          <div className="mt-5 rounded-xl border border-border bg-surface p-5">
            {cockpitLoading ? (
              <p role="status" className="text-sm text-muted">
                Checking profile, live context, device, and qualification…
              </p>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <p className="text-xs uppercase tracking-wide text-muted">Preflight</p>
                    <p role="status" className="mt-1 font-medium" data-state={preflight.kind}>
                      {preflight.title}
                    </p>
                    <p className="mt-1 text-sm text-muted">{preflight.detail}</p>
                  </div>
                  <span className="rounded-full bg-accent/15 px-3 py-1 text-xs uppercase tracking-wide text-accent">
                    {preflight.kind.replaceAll("_", " ")}
                  </span>
                </div>

                {cockpitError && (
                  <p role="alert" className="mt-3 text-sm text-red-400">
                    {cockpitError}
                  </p>
                )}

                {candidates.length > 0 && (
                  <div className="mt-5">
                    <p id="compiled-setup-label" className="text-xs uppercase tracking-wide text-muted">
                      Approved setup
                    </p>
                    <div role="group" aria-labelledby="compiled-setup-label" className="mt-2 flex flex-wrap gap-2">
                      {candidates.map((candidate) => (
                        <button
                          key={candidate.candidate_id}
                          type="button"
                          aria-pressed={candidate.candidate_id === selectedCandidateId}
                          onClick={() => {
                            setSelectedCandidateId(candidate.candidate_id);
                            setCompiled(null);
                            setCompiledSrc(null);
                            setReceipt(null);
                            setCompileRequest(null);
                            setDeliveryStatus("Not started");
                          }}
                          className="min-h-11 rounded-lg border border-border px-4 text-left text-sm aria-pressed:border-accent aria-pressed:bg-surface-2"
                        >
                          {candidate.display_name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-3">
                  <div>
                    <dt className="text-xs uppercase tracking-wide text-muted">Device</dt>
                    <dd className="mt-1">
                      {selectedCapability
                        ? `${selectedCapability.identity.model_name ?? selectedCapability.descriptor_id} · ${selectedCapability.state}`
                        : "Not connected"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs uppercase tracking-wide text-muted">Qualification</dt>
                    <dd className="mt-1">
                      {selectedQualification?.status.replaceAll("_", " ") ?? "Unavailable"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs uppercase tracking-wide text-muted">Sensor quality</dt>
                    <dd className="mt-1">
                      {readiness?.fields.find((field) => field.field_id === "CTX-SENSOR-QUALITY")
                        ?.quality.replaceAll("_", " ") ?? "Unavailable"}
                    </dd>
                  </div>
                </dl>

                {selectedQualification?.limitations.length ? (
                  <p className="mt-4 text-sm text-amber-300">
                    Limits: {selectedQualification.limitations.join("; ")}
                  </p>
                ) : null}

                <button
                  type="button"
                  onClick={() => void compileSession()}
                  disabled={!preflight.canCompile || compiling}
                  className="mt-5 min-h-11 rounded-full bg-gradient-to-r from-accent to-accent-2 px-6 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {compiling ? "Compiling current setup…" : "Compile current setup"}
                </button>
              </>
            )}
          </div>

          {compiled && (
            <div className="mt-5 rounded-xl border border-accent/40 bg-surface p-5">
              <h2 className="font-medium">Compiled route</h2>
              <p className="mt-1 text-sm text-muted">
                {(compiled.duration_ns / 60_000_000_000).toFixed(1)} min · {compiled.modalities.join(", ")}
              </p>
              <ul className="mt-3 space-y-2 text-sm">
                {compiled.routes.map((route) => (
                  <li key={route.channel_id}>
                    {route.modality_id.replaceAll("_", " ")} at {route.site_id.replaceAll("_", " ")}
                    {route.physical_channel_ids.length
                      ? ` via ${route.physical_channel_ids.join(", ")}`
                      : ""}
                  </li>
                ))}
              </ul>
              {compiled.substitutions.length > 0 && (
                <p className="mt-3 text-sm">Substitutions: {compiled.substitutions.join(", ")}</p>
              )}
              {compiled.warnings.length > 0 && (
                <p role="alert" className="mt-3 text-sm text-amber-300">
                  Warnings: {compiled.warnings.join(", ")}
                </p>
              )}
              <p aria-live="polite" className="mt-4 text-sm font-medium">
                {deliveryStatus}
              </p>
              {receipt && (
                <p className="mt-1 text-xs text-muted">
                  Receipt {receipt.reconciliation.status} · {receipt.event_count} events
                </p>
              )}
              {receiptError && (
                <p role="alert" className="mt-2 text-sm text-red-400">
                  {receiptError}
                </p>
              )}
              {historyId && (
                <p className="mt-2 text-sm">
                  Saved as an original record. {" "}
                  <Link href={`/history#${historyId}`} className="text-accent hover:underline">
                    Open history
                  </Link>
                </p>
              )}
              {historyError && (
                <p role="alert" className="mt-2 text-sm text-amber-300">
                  {historyError}
                </p>
              )}
              {compiledSrc ? (
                <div className="mt-4">
                  <AudioPlayer
                    key={`${user.id}:${compiledSrc}`}
                    src={compiledSrc}
                    prepareSource={(intent) => listening.stream(intent, compiledSrc)}
                    onPlay={recordLocalPlay}
                    onStop={recordLocalStop}
                    onEnded={() => setDeliveryStatus("Playback complete locally.")}
                  />
                </div>
              ) : (
                <p className="mt-4 text-sm text-muted">
                  No digest-bound local player is available for this package. Compilation
                  does not imply delivery.
                </p>
              )}
              {compiled.modalities.some((modality) =>
                ["visual_display", "optical_emitter"].includes(modality),
              ) && (
                <VisualDoseRuntime
                  result={compiled}
                  capability={selectedCapability}
                  qualification={selectedQualification}
                  profiles={visualCalibrations}
                  onDelivered={recordVisualDelivered}
                  onStopped={recordVisualStopped}
                />
              )}
              {compileRequest && selectedCandidate && (
                <DeliveryExplanation
                  request={compileRequest}
                  qualification={selectedQualification}
                  readiness={readiness}
                  compiled={compiled}
                  receipt={receipt}
                  receiptError={receiptError}
                  evidenceGraphs={evidenceGraphs}
                  evidenceState={evidenceState}
                />
              )}
            </div>
          )}
        </section>

        <section className="mt-14 border-t border-border pt-8" aria-labelledby="fallback-title">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 id="fallback-title" className="text-xl font-semibold">No-device mode</h2>
            <p className="mt-1 text-sm text-muted">
              Independent audio remains available without a compiled device route. It is
              not labelled as compiled or confirmed delivery.
            </p>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-4">
            <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm text-muted">
              <span id="session-length-label">Session length</span>
              <span
                role="group"
                aria-labelledby="session-length-label"
                className="flex max-w-full flex-wrap overflow-hidden rounded-lg border border-border"
              >
                {SESSION_LENGTHS.map((m) => (
                  <button
                    key={m}
                    onClick={() => setLengthMin(m)}
                    aria-pressed={lengthMin === m}
                    className={`min-h-11 px-3 py-1.5 text-sm transition-colors ${
                      lengthMin === m
                        ? "bg-accent text-white"
                        : "bg-surface text-muted hover:text-foreground"
                    }`}
                  >
                    {m} min
                  </button>
                ))}
                <button
                  onClick={() => setLengthMin("full")}
                  aria-pressed={lengthMin === "full"}
                  className={`min-h-11 px-3 py-1.5 text-sm transition-colors ${
                    lengthMin === "full"
                      ? "bg-accent text-white"
                      : "bg-surface text-muted hover:text-foreground"
                  }`}
                >
                  Full
                </button>
              </span>
            </div>
            <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2 text-sm text-muted">
              <label htmlFor="quality-select">Quality</label>
              <select
                id="quality-select"
                value={quality.label}
                disabled={outputProfile !== null}
                onChange={(e) =>
                  setQuality(
                    QUALITY_PRESETS.find((q) => q.label === e.target.value) ??
                      QUALITY_PRESETS[0],
                  )
                }
                className="min-h-11 min-w-0 max-w-full rounded-lg border border-border bg-surface px-3 py-1.5 text-sm text-foreground disabled:opacity-60"
              >
                {QUALITY_PRESETS.map((q) => (
                  <option key={q.label} value={q.label}>
                    {q.label} · {(q.sample_rate / 1000).toFixed(1)} kHz /{" "}
                    {q.bit_depth}-bit
                  </option>
                ))}
              </select>
            </div>
          </div>
          <p className="mt-3 text-xs text-muted">
            {outputProfile
              ? `Output profile ${outputProfile.adaptation_state} · revision ${outputProfile.revision}. Physical output and amplifier volume remain unverified.`
              : "No current output profile. Standard 44.1 kHz / 16-bit conservative rendering is used; retest output on the Devices page."}
          </p>
        </div>

        {error && (
          <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
            <span>{error}</span>
            {!loadingProtocols && protocols.length === 0 && (
              <button
                type="button"
                onClick={retryProtocols}
                className="min-h-11 rounded-full border border-red-400/50 px-4 text-foreground hover:bg-red-500/10"
              >
                Retry protocols
              </button>
            )}
          </div>
        )}

        {loadingProtocols ? (
          <p role="status" className="mt-8 text-muted">Loading protocols…</p>
        ) : (
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {protocols.map((p) => {
              const tp = targetPhase(p);
              const band = tp ? bandForBeat(tp.frequencies.beat_hz) : "—";
              const isActive = selected?.id === p.id;
              return (
                <button
                  key={p.id}
                  onClick={() => selectAndPlay(p)}
                  aria-pressed={isActive}
                  className={`group rounded-xl border p-5 text-left transition-colors ${
                    isActive
                      ? "border-accent bg-surface-2"
                      : "border-border bg-surface hover:border-accent/60 hover:bg-surface-2"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <h3 className="font-medium">{p.name}</h3>
                    <span className="rounded-full bg-accent/15 px-2 py-0.5 text-xs text-accent">
                      {band}
                    </span>
                  </div>
                  <p className="mt-2 text-xs uppercase tracking-wide text-muted">
                    {p.category.replace(/_/g, " ")} · {p.phases.length} phases ·{" "}
                    {p.total_duration_minutes} min · {p.difficulty}
                  </p>
                  {tp && (
                    <p className="mt-3 font-mono text-xs text-muted">
                      {tp.frequencies.beat_hz} Hz beat · {tp.frequencies.carrier_hz} Hz
                      carrier
                    </p>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {selected && (
          <section className="mt-10">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
              {selected.name} · phase plan
            </h3>
            <ol className="mt-3 divide-y divide-border overflow-hidden rounded-xl border border-border">
              {selected.phases.map((phase, i) => (
                <li
                  key={`${phase.name}-${i}`}
                  aria-current={i === activeIdx ? "step" : undefined}
                  className={`flex flex-wrap items-center gap-4 px-4 py-3 transition-colors ${
                    i === activeIdx ? "bg-surface-2" : "bg-surface"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`font-mono text-xs ${
                      i === activeIdx ? "text-accent" : "text-muted"
                    }`}
                  >
                    {i === activeIdx ? "▶" : i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{phase.name}</p>
                    <p className="truncate text-xs text-muted">{phase.description}</p>
                  </div>
                  <span className="rounded-full bg-accent/15 px-2 py-0.5 text-xs text-accent">
                    {bandForBeat(phase.frequencies.beat_hz)}
                  </span>
                  <div className="w-auto text-right font-mono text-xs text-muted sm:w-28">
                    {phase.frequencies.beat_hz} / {phase.frequencies.carrier_hz} Hz
                  </div>
                  <div className="w-auto text-right text-xs text-muted sm:w-16">
                    {fmtMinutes(scaledPhaseMinutes(phase, selected, resolvedMinutes))}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        )}

        {selected && (
          <section className="mt-10">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
                  Now playing
                </h3>
                <p className="mt-1 truncate font-medium">{selected.name}</p>
                <p aria-live="polite" className="truncate text-xs text-muted">
                  {generating
                    ? "Preparing session…"
                    : activePhase
                      ? `${activePhase.name} · ${fmtClock(elapsed)} / ${fmtClock(totalSeconds)}`
                      : `${resolvedMinutes} min · ${selected.phases.length} phases`}
                </p>
              </div>
              <div className="flex flex-wrap gap-4 text-right sm:gap-8">
                {activePhase ? (
                  <>
                    <div>
                      <p className="font-mono text-lg">{activePhase.frequencies.beat_hz}</p>
                      <p className="text-[10px] uppercase tracking-wide text-muted">Beat Hz</p>
                    </div>
                    <div>
                      <p className="font-mono text-lg">{activePhase.frequencies.carrier_hz}</p>
                      <p className="text-[10px] uppercase tracking-wide text-muted">Carrier Hz</p>
                    </div>
                    <div>
                      <p className="font-mono text-lg">
                        {bandForBeat(activePhase.frequencies.beat_hz)}
                      </p>
                      <p className="text-[10px] uppercase tracking-wide text-muted">Band</p>
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <p className="font-mono text-lg">{selected.phases.length}</p>
                      <p className="text-[10px] uppercase tracking-wide text-muted">Phases</p>
                    </div>
                    <div>
                      <p className="font-mono text-lg">{resolvedMinutes}</p>
                      <p className="text-[10px] uppercase tracking-wide text-muted">Minutes</p>
                    </div>
                    <div>
                      <p className="font-mono text-lg capitalize">
                        {selected.category.replace(/_/g, " ")}
                      </p>
                      <p className="text-[10px] uppercase tracking-wide text-muted">Category</p>
                    </div>
                  </>
                )}
              </div>
            </div>

            {generating && (
              <button
                type="button"
                onClick={cancelGeneration}
                className="mt-4 min-h-11 rounded-full border border-border px-5 text-sm font-medium text-muted hover:border-accent hover:text-foreground"
              >
                Cancel preparation
              </button>
            )}

            {src && (
              <div className="mt-4">
                <AudioPlayer
                  key={`${user.id}:${src}`}
                  src={src}
                  prepareSource={(intent) => listening.stream(intent, src)}
                  autoPlay
                  onTimeUpdate={setElapsed}
                  onEnded={() => setElapsed(totalSeconds)}
                />
              </div>
            )}
          </section>
        )}
        </section>
      </main>
    </div>
  );
}
