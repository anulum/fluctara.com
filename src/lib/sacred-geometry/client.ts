// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Typed Sacred Geometry (VIBRANA) REST & WebSocket client
import { authenticatedJson, authenticatedFetch } from "@/lib/api";
import { API_BASE } from "@/lib/config";

/** Minimum human-audible carrier frequency (Hz) enforced across every Sacred Geometry audio preset. */
export const MIN_AUDIBLE_CARRIER_HZ = 20.0;

/** Canonical Sacred Geometry mode identifiers. */
export const SACRED_MODES = [
  "theurgic",
  "healing",
  "meditation",
  "cosmic",
  "focus",
  "creativity",
] as const;

/** Union of Sacred Geometry modes. */
export type SacredMode = (typeof SACRED_MODES)[number];

/** Canonical Sacred Geometry pattern identifiers. */
export const SACRED_PATTERNS = [
  "thirteen_fold",
  "flower_of_life",
  "metatron_cube",
  "torus",
  "merkaba",
  "sri_yantra",
] as const;

/** Union of Sacred Geometry patterns. */
export type SacredPattern = (typeof SACRED_PATTERNS)[number];

/** Account-scoped VIBRANA visualizer state returned by REST and WebSocket endpoints. */
export interface SacredGeometryState {
  /** Active symbolic mode. */
  readonly mode: SacredMode;
  /** Active geometric pattern. */
  readonly pattern: SacredPattern;
  /** Current normalised coherence scalar in `[0, 1]`. */
  readonly coherence: number;
  /** Current visual/audio field strength scalar in `[0, 1]`. */
  readonly field_strength: number;
  /** Rotation velocity factor. */
  readonly rotation_speed: number;
  /** Sub-3 Hz ITU-R BT.1702-3 visual pulse rate. */
  readonly pulse_rate: number;
  /** Particle density scalar in `[0, 1]`. */
  readonly particle_density: number;
  /** Active indices in the 13-petal polar ring (`0..12`). */
  readonly active_petals: readonly number[];
  /** Active synchronisation frequency (Hz). */
  readonly sync_frequency: number;
  /** Whether a session is active. */
  readonly is_active: boolean;
}

/** Mode colour metadata including isoluminant projection and audible-carrier verification. */
export interface SacredModeColors {
  /** Mode identifier. */
  readonly mode: SacredMode;
  /** Raw symbolic hex stops (`primary`, `secondary`, `accent`). */
  readonly colors: Record<string, string>;
  /** ITU-R BT.1702-3 projected isoluminant stops at `Y = 0.18`, `red_ratio <= 0.72`. */
  readonly isoluminant_colors: Record<string, string>;
  /** Target Rec.709 relative luminance (`0.18`). */
  readonly target_luminance_y: number;
  /** Enforced saturated-red ratio ceiling (`0.72`). */
  readonly max_safe_red_ratio: number;
  /** Declared symbolic base and harmonic frequencies. */
  readonly frequency: {
    /** Symbolic base frequency (Hz). */
    readonly base: number;
    /** Symbolic harmonic of the base (Hz). */
    readonly harmonic: number;
  };
  /** Verified audible carrier tones (`>= 20 Hz`) and optional binaural beat. */
  readonly audible_signal: {
    /** Tones that can be heard, each at least 20 Hz. */
    readonly carriers_hz: readonly number[];
    /** Difference between two tones (Hz), or null without a beat. */
    readonly beat_hz: number | null;
  };
  /** Epistemic provenance badge (`esoteric_tradition`). */
  readonly evidence_class: "esoteric_tradition";
  /** Fixed non-clinical disclosure. */
  readonly non_clinical_boundary: string;
}

/** Sub-3 Hz entrainment sync response. */
export interface SacredSyncResult {
  /** Subharmonic-clamped visual modulation rate (`<= 3.0 Hz`). */
  readonly visual_frequency: number;
  /** Whether the input rate was divided down into safe sub-3 Hz range. */
  readonly clamped: boolean;
  /** Mapped field strength. */
  readonly field_strength: number;
  /** Mapped rotation speed. */
  readonly rotation_speed: number;
  /** Mapped pulse rate (`<= 3.0 Hz`). */
  readonly pulse_rate: number;
  /** Mapped particle density. */
  readonly particle_density: number;
}

/** The chosen preset with colours that passed every check. */
export interface SacredSelection {
  /** State of the caller's visualizer. */
  readonly state: SacredGeometryState;
  /** Colours and tones of the active mode. */
  readonly modeColors: SacredModeColors;
}

/** What the page needs to open: the choice and what else can be chosen. */
export interface SacredGeometryView extends SacredSelection {
  /** Modes that the server offers. */
  readonly modes: readonly SacredMode[];
  /** Patterns that the server offers. */
  readonly patterns: readonly SacredPattern[];
}

/** Answer to a request to light petals. */
export interface SacredPetalActivation {
  /** Indices that are lit now. */
  readonly activated_petals: readonly number[];
  /** Number of lit petals. */
  readonly count: number;
  /** Strength of the light that was asked for. */
  readonly intensity: number;
}

/** Build the cookie-authenticated WebSocket URL for `/ws/vibrana`. */
export function sacredGeometryWsUrl(baseOverride?: string): string {
  const base = baseOverride ?? (API_BASE || window.location.origin);
  return `${base.replace(/^http/, "ws")}/ws/vibrana`;
}

/** Check carrier metadata separately from the optional beat. */
function checkSignal(obj: Record<string, unknown>) {
  const sig = obj.audible_signal as { carriers_hz?: unknown; beat_hz?: unknown } | undefined;
  if (!sig || !Array.isArray(sig.carriers_hz) || sig.carriers_hz.length === 0) {
    throw new Error("Sacred Geometry audible carrier list missing");
  }
  for (const c of sig.carriers_hz) {
    if (typeof c !== "number" || !Number.isFinite(c) || c < MIN_AUDIBLE_CARRIER_HZ) {
      throw new Error("Sub-20 Hz Sacred Geometry carrier refused");
    }
  }
}

/** Require all three projected roles before any colour reaches a canvas. */
function checkStops(obj: Record<string, unknown>) {
  const stops = obj.isoluminant_colors as Record<string, unknown> | undefined;
  if (
    !stops ||
    !["primary", "accent", "secondary"].every(
      (key) => typeof stops[key] === "string" && /^#[0-9a-f]{6}$/i.test(stops[key]),
    )
  )
    throw new Error("Missing colour stop");
}
/** Validate isoluminant bounds, audible carriers (>= 20 Hz), and epistemic metadata fail-closed. */
export function admitModeColors(raw: unknown): SacredModeColors {
  if (typeof raw !== "object" || raw === null)
    throw new Error("Invalid Sacred Geometry colour payload");
  const obj = raw as Record<string, unknown>;
  checkSignal(obj);
  checkStops(obj);
  if (
    obj.evidence_class !== "esoteric_tradition" ||
    typeof obj.non_clinical_boundary !== "string" ||
    !obj.non_clinical_boundary.trim()
  ) {
    throw new Error("Sacred Geometry epistemic metadata missing");
  }
  if (typeof obj.target_luminance_y !== "number" || typeof obj.max_safe_red_ratio !== "number") {
    throw new Error("Sacred Geometry isoluminant metadata missing");
  }
  if (obj.max_safe_red_ratio !== 0.72 || obj.target_luminance_y !== 0.18) {
    throw new Error("Sacred Geometry saturated-red ceiling exceeded");
  }
  return obj as unknown as SacredModeColors;
}

/** Ensure the response matches both the requested catalogue and the returned palette. */
export function admitSelection(
  state: SacredGeometryState,
  colors: SacredModeColors,
  modes: readonly SacredMode[],
  patterns: readonly SacredPattern[],
) {
  if (
    colors.mode !== state.mode ||
    !modes.includes(state.mode) ||
    !patterns.includes(state.pattern)
  )
    throw new Error("Preset mismatch");
  admitVisualRate(state.sync_frequency);
}

/** Reject out-of-range driver rates, including non-finite values, before drawing. */
export function admitVisualRate(rate: number) {
  if (!Number.isFinite(rate) || rate < 0 || rate > 3) throw new Error("Invalid visual frequency");
  return rate;
}

/** Fetch current account-scoped Sacred Geometry state, available modes/patterns, and mode colours. */
export async function loadSacredGeometry(signal?: AbortSignal): Promise<SacredGeometryView> {
  const [modesRes, patternsRes, state] = await Promise.all([
    authenticatedJson<{ modes: SacredMode[] }>("/api/v1/vibrana/modes", { signal }),
    authenticatedJson<{ patterns: SacredPattern[] }>("/api/v1/vibrana/patterns", { signal }),
    authenticatedJson<SacredGeometryState>("/api/v1/vibrana/state", { signal }),
  ]);
  const modeColors = admitModeColors(
    await authenticatedJson<unknown>(`/api/v1/vibrana/colors/${state.mode}`, { signal }),
  );
  admitSelection(state, modeColors, modesRes.modes, patternsRes.patterns);
  return { modes: modesRes.modes, patterns: patternsRes.patterns, state, modeColors };
}

/** Switch mode and/or pattern and return the updated state plus verified isoluminant/audible metadata. */
export async function configureSacredGeometry(
  mode: SacredMode,
  pattern: SacredPattern,
  signal?: AbortSignal,
): Promise<SacredSelection> {
  const state = await authenticatedJson<SacredGeometryState>("/api/v1/vibrana/configure", {
    method: "POST",
    body: JSON.stringify({ mode, pattern }),
    signal,
  });
  const modeColors = admitModeColors(
    await authenticatedJson<unknown>(`/api/v1/vibrana/colors/${mode}`, { signal }),
  );
  admitSelection(state, modeColors, [mode], [pattern]);
  return { state, modeColors };
}

/** Start or stop the caller's Sacred Geometry session. */
export async function toggleSacredSession(
  start: boolean,
  signal?: AbortSignal,
): Promise<SacredGeometryState | Record<string, unknown>> {
  return authenticatedJson<SacredGeometryState | Record<string, unknown>>(
    start ? "/api/v1/vibrana/session/start" : "/api/v1/vibrana/session/stop",
    { method: "POST", signal },
  );
}

/** Activate explicit 13-petal indices (`0..12`) on the caller's visualizer. */
export async function activateSacredPetals(
  petals: readonly number[],
  intensity = 1.0,
  signal?: AbortSignal,
): Promise<SacredPetalActivation> {
  return authenticatedJson("/api/v1/vibrana/petals/activate", {
    method: "POST",
    body: JSON.stringify({ petals, intensity }),
    signal,
  });
}

/** Map an audio frequency and coherence scalar into safe sub-3 Hz visual parameters. */
export async function syncSacredEntrainment(
  audioFreq: number,
  coherence: number,
  signal?: AbortSignal,
): Promise<SacredSyncResult> {
  const result = await authenticatedJson<SacredSyncResult>("/api/v1/vibrana/sync", {
    method: "POST",
    body: JSON.stringify({ audio_freq: audioFreq, coherence }),
    signal,
  });
  admitVisualRate(result.visual_frequency);
  return result;
}

/** Render an idempotent audible-carrier WAV clip for ``mode`` via `POST /api/v1/vibrana/audio`. */
export async function renderSacredAudio(
  mode: SacredMode,
  fieldStrength: number,
  durationSeconds = 3.0,
  signal?: AbortSignal,
): Promise<Blob> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Idempotency-Key": `vibrana-${mode}-${crypto.randomUUID()}`,
  };
  const response = await authenticatedFetch("/api/v1/vibrana/audio", {
    method: "POST",
    credentials: "include",
    headers,
    body: JSON.stringify({
      mode,
      field_strength: fieldStrength,
      duration_s: durationSeconds,
      sample_rate: 44100,
      bit_depth: 16,
    }),
    signal,
  });
  if (!response.ok) throw new Error("Sacred Geometry audio render failed");
  return response.blob();
}

/** Keep the previous rate if a socket delivers a malformed or unrelated frame. */
export function readGeometryRate(text: string, previous: number) {
  try {
    const frame = JSON.parse(text) as { type: string; sync_frequency: number };
    return frame.type === "state" ? admitVisualRate(frame.sync_frequency) : previous;
  } catch {
    return previous;
  }
}
