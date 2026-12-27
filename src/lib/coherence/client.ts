// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Typed Coherence Healing (Lazarus) REST & WebSocket client
import { api, authenticatedJson } from "@/lib/api";
import { API_BASE } from "@/lib/config";
import {
  BiometricChoiceRequired,
  rethrowBiometricRefusal,
  socketRefusedForChoice,
} from "@/lib/privacy-choice";
import type { Evidence as EvidenceClass } from "@/lib/learn-api";

/** Explicit provenance distinguishing pure mathematical simulation from manual input. */
export type CoherenceProvenance = "simulated" | "manual";

/** Active or inactive Coherence Healing session snapshot. */
export interface CoherenceSessionState {
  /** Whether an owner session is currently active. */
  readonly active: boolean;
  /** Session identifier when active. */
  readonly session_id?: string;
  /** Selected contemplative target preset. */
  readonly target?: string;
  /** Sixteen-layer Kuramoto coherence order parameter Phi in `[0, 1]`. */
  readonly phi?: number;
  /** Whether Phi reached the theurgic threshold (`>= 0.95`). */
  readonly theurgic_mode?: boolean;
  /** Simulated acceleration scalar. */
  readonly alpha_heal?: number;
  /** Coupled VIBRANA field scalar. */
  readonly vibrana_strength?: number;
  /** Explicit provenance (`simulated` vs `manual`). */
  readonly provenance?: CoherenceProvenance;
  /** Epistemic classification (`esoteric_tradition`). */
  readonly evidence_class?: EvidenceClass;
  /** Fixed non-clinical boundary notice. */
  readonly non_clinical_boundary?: string;
}

/** Catalogue of contemplative targets and epistemic boundary. */
export interface CoherenceTargetsPayload {
  /** Available target identifiers. */
  readonly targets: readonly string[];
  /** Epistemic class (`esoteric_tradition`). */
  readonly evidence_class: EvidenceClass;
  /** Fixed non-clinical disclosure. */
  readonly non_clinical_boundary: string;
}

/** What the page needs to open: the targets and the caller's session. */
export interface CoherenceView {
  /** Catalogue of targets, already checked for its evidence class and notice. */
  readonly targets: CoherenceTargetsPayload;
  /** The caller's session, active or not. */
  readonly session: CoherenceSessionState;
}

/** The socket refused to use a biometric value without the person's choice. */
export interface CoherenceChoiceRequired {
  /** Marks the refusal. */
  readonly kind: "biometric_choice_required";
}

/** One result of the model. */
export interface CoherenceStep {
  /** Marks a result. */
  readonly kind: "state";
  /** Order parameter of the sixteen layers in `[0, 1]`. */
  readonly phi: number;
  /** Whether the order parameter reached the threshold of the model. */
  readonly theurgic_mode: boolean;
  /** Whether the step used a value typed by the person or only the simulation. */
  readonly provenance: CoherenceProvenance;
}

/** The session ended. */
export interface CoherenceStopped {
  /** Marks the end. */
  readonly kind: "stopped";
}

/** The server or this parser refused a step. */
export interface CoherenceError {
  /** Marks a refusal. */
  readonly kind: "error";
  /** Text to show to the person. */
  readonly message: string;
}

/** Every answer of the socket that the page understands. */
export type CoherenceSocketFrame =
  | CoherenceChoiceRequired
  | CoherenceStep
  | CoherenceStopped
  | CoherenceError;

/** Build the cookie-authenticated WebSocket URL for `/ws/lazarus/{sessionId}`. */
export function coherenceWsUrl(sessionId: string, baseOverride?: string): string {
  const base = baseOverride ?? (API_BASE || window.location.origin);
  return `${base.replace(/^http/, "ws")}/ws/lazarus/${encodeURIComponent(sessionId)}`;
}

/** Only the two inputs recognised by the server may label model output. */
function parseStep(frame: Record<string, unknown>) {
  if (frame.error) return { kind: "error" as const, message: "No active session." };
  if (
    typeof frame.phi === "number" &&
    (frame.provenance === "manual" || frame.provenance === "simulated")
  ) {
    return {
      kind: "state" as const,
      phi: frame.phi,
      theurgic_mode: Boolean(frame.theurgic_mode),
      provenance: frame.provenance as CoherenceProvenance,
    };
  }
  return null;
}
/** Parse a WebSocket frame from `/ws/lazarus/{sessionId}`, surfacing PUR-BIOMETRIC refusals cleanly. */
export function parseCoherenceSocketFrame(raw: unknown): CoherenceSocketFrame | null {
  if (typeof raw !== "object" || raw === null) return null;
  if (socketRefusedForChoice(raw, "PUR-BIOMETRIC")) return { kind: "biometric_choice_required" };
  const frame = raw as Record<string, unknown>;
  if (frame.type === "state") return parseStep(frame);
  if (frame.type === "stopped") return { kind: "stopped" };
  if (frame.type === "error" && typeof frame.msg === "string") {
    return { kind: "error", message: frame.msg };
  }
  return null;
}

/** Load available contemplative targets and the caller's active Coherence Healing session. */
export async function loadCoherence(signal?: AbortSignal): Promise<CoherenceView> {
  const [targets, session] = await Promise.all([
    authenticatedJson<CoherenceTargetsPayload>("/api/v1/lazarus/targets", { signal }),
    authenticatedJson<CoherenceSessionState>("/api/v1/lazarus/session", { signal }),
  ]);
  admitTargets(targets);
  return { targets, session };
}

/** Refuse to present symbolic presets without their classification and disclosure. */
export function admitTargets(targets: CoherenceTargetsPayload) {
  if (targets.evidence_class !== "esoteric_tradition" || !targets.non_clinical_boundary)
    throw new Error("Missing evidence");
}

/** Start a new simulated 16-layer Kuramoto Coherence Healing session for ``target``. */
export async function startCoherenceSession(
  target: string,
  signal?: AbortSignal,
): Promise<CoherenceSessionState> {
  const res = await authenticatedJson<Record<string, unknown>>("/api/v1/lazarus/sessions/start", {
    method: "POST",
    body: JSON.stringify({ target }),
    signal,
  });
  return {
    active: true,
    session_id: String(res.session_id),
    target: String(res.target),
    phi: Number(res.phi),
    theurgic_mode: false,
    provenance: "simulated",
  };
}

/** Advance the caller's simulation; omitting ``biometricCoherence`` runs purely simulated without PUR-BIOMETRIC. */
export async function stepCoherenceSession(
  dt: number,
  biometricCoherence: number | null,
  signal?: AbortSignal,
): Promise<CoherenceSessionState> {
  const payload: Record<string, number> = { dt };
  if (biometricCoherence !== null) {
    await requireBiometricChoice();
    payload.biometric_coherence = biometricCoherence;
  }
  try {
    const res = await authenticatedJson<Record<string, unknown>>(
      "/api/v1/lazarus/sessions/update",
      {
        method: "POST",
        body: JSON.stringify(payload),
        signal,
      },
    );
    return admitStep(res, biometricCoherence !== null);
  } catch (error) {
    rethrowBiometricRefusal(error);
  }
}

/** Stop the caller's active Coherence Healing session cleanly. */
export async function stopCoherenceSession(signal?: AbortSignal): Promise<Record<string, unknown>> {
  return authenticatedJson<Record<string, unknown>>("/api/v1/lazarus/sessions/stop", {
    method: "POST",
    signal,
  });
}

/** A manual step needs matching server provenance and a finite model result. */
export function admitStep(res: Record<string, unknown>, manual: boolean): CoherenceSessionState {
  const provenance = manual ? "manual" : "simulated";
  if (typeof res.phi !== "number" || !Number.isFinite(res.phi) || res.provenance !== provenance)
    throw new Error("Invalid simulation response");
  return { active: true, phi: res.phi, theurgic_mode: Boolean(res.theurgic_mode), provenance };
}

/** The socket requests a single update. Any other reply invalidates the step. */
export function decodeCoherenceUpdate(
  text: string,
): Exclude<CoherenceSocketFrame, CoherenceStopped> {
  const invalid = { kind: "error" as const, message: "Invalid simulation response." };
  try {
    const parsed = parseCoherenceSocketFrame(JSON.parse(text));
    return parsed && parsed.kind !== "stopped" ? parsed : invalid;
  } catch {
    return invalid;
  }
}

/** Ask for the stored choice, so that a typed value never leaves the page without it. */
export async function requireBiometricChoice(): Promise<void> {
  const decision = await api.checkBiometricCollection();
  if (decision.allowed !== true) throw new BiometricChoiceRequired();
}

/** Label the model threshold separately from input provenance. */
export function thresholdLabel(reached: boolean) {
  return reached ? "Reached" : "Below threshold";
}
