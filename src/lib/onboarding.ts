// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Calibration-first onboarding draft and profile projection

import type {
  PersonalValueState,
  ProfileRevisionInput,
  SovereigntyProfileField,
} from "./api";

/** Legacy unscoped browser-storage key removed on first load for account isolation. */
export const ONBOARDING_DRAFT_KEY = "fluctara_onboarding_draft_v1";
/** Browser-storage key prefix binding an unsubmitted calibration draft to one account. */
export const ONBOARDING_DRAFT_KEY_PREFIX = `${ONBOARDING_DRAFT_KEY}:` as const;
/** Sovereignty-profile contract emitted by calibration onboarding. */
export const PROFILE_SCHEMA_VERSION = "fluctara.body-sensory-profile.v1";

/** Ordered accessible steps in the calibration-first journey. */
export const ONBOARDING_STEPS = [
  "welcome",
  "audio",
  "visual",
  "tactile",
  "devices",
  "accessibility",
  "goals",
  "review",
] as const;

/** Stable identifier for one onboarding step. */
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];
/** A declared answer or the explicit decision not to disclose it. */
export type AnswerState<T extends string> = T | "prefer_not_to_say";

/** Versioned local calibration state before owner submission. */
export interface OnboardingDraft {
  /** Draft format version; a stored draft in any other version is ignored, not migrated. */
  version: 1;
  /** Draft identifier, reused as the idempotency key of the profile submission. */
  id: string;
  /** Index into {@link ONBOARDING_STEPS} of the step the owner is on. */
  step: number;
  /** Comfort with binaural and other audio stimulation; becomes profile field FLD-AUD-BINAURAL. */
  audioComfort: AnswerState<"unknown" | "avoid" | "low" | "medium" | "high">;
  /** Motion preference for visuals; becomes profile field FLD-VIS-MOTION. */
  visualMotion: AnswerState<"system" | "reduce" | "standard">;
  /** Tactile output choice; becomes FLD-TACTILE-ENABLED unless this device has no tactile output. */
  tactile: AnswerState<"unsupported" | "enabled" | "disabled">;
  /** Audio output the owner listens through; kept in the draft only and never submitted to the profile. */
  audioDevice: AnswerState<"none" | "headphones" | "speakers">;
  /** Screen-reader use; becomes profile field FLD-ACCESS-SCREEN. */
  screenReader: AnswerState<"system" | "enabled" | "disabled">;
  /** Keyboard-only operation; becomes profile field FLD-ACCESS-KEYBOARD. */
  keyboard: AnswerState<"enabled" | "disabled">;
  /** Caption preference; becomes profile field FLD-ACCESS-CAPTIONS. */
  captions: AnswerState<"always" | "when_available" | "off">;
  /** Touch-target size preference; becomes profile field FLD-ACCESS-TOUCH. */
  touchTargets: AnswerState<"standard" | "enlarged">;
  /** Preferred alternative presentation; becomes profile field FLD-ACCESS-ALTERNATIVE. */
  alternative: AnswerState<"none" | "audio" | "bone_conduction" | "monaural" | "visual" | "tactile" | "text" | "gentle">;
  /** Prior experience with entrainment sessions; becomes profile field FLD-PREF-EXPERIENCE. */
  experience: AnswerState<"new" | "familiar" | "experienced">;
  /** Selected goal identifiers, at most 16; the first picks the recommended preset. */
  goals: string[];
  /** Whether the owner chose to save these personalisation choices; submission waits for it. */
  consent: boolean;
}

/** Human-readable change between stored and proposed profile fields. */
export interface ProfileDiffEntry {
  /** Profile field identifier, for example FLD-VIS-MOTION. */
  fieldId: string;
  /** Owner-facing name of the field, or its path when no label is defined. */
  label: string;
  /** Displayed value before the change, or "Not stored" for a new field. */
  before: string;
  /** Displayed value the submission would store. */
  after: string;
}

interface FieldProjection {
  fieldId: string;
  answer: string;
}

const LABELS: Readonly<Record<string, string>> = {
  "FLD-AUD-BINAURAL": "Audio comfort",
  "FLD-VIS-MOTION": "Motion preference",
  "FLD-TACTILE-ENABLED": "Tactile output",
  "FLD-ACCESS-SCREEN": "Screen reader",
  "FLD-ACCESS-KEYBOARD": "Keyboard navigation",
  "FLD-ACCESS-CAPTIONS": "Captions",
  "FLD-ACCESS-TOUCH": "Touch targets",
  "FLD-ACCESS-ALTERNATIVE": "Sensory alternative",
  "FLD-PREF-EXPERIENCE": "Experience",
};

const IDENTIFIER = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const CHOICES = {
  audioComfort: ["unknown", "avoid", "low", "medium", "high", "prefer_not_to_say"],
  visualMotion: ["system", "reduce", "standard", "prefer_not_to_say"],
  tactile: ["unsupported", "enabled", "disabled", "prefer_not_to_say"],
  audioDevice: ["none", "headphones", "speakers", "prefer_not_to_say"],
  screenReader: ["system", "enabled", "disabled", "prefer_not_to_say"],
  keyboard: ["enabled", "disabled", "prefer_not_to_say"],
  captions: ["always", "when_available", "off", "prefer_not_to_say"],
  touchTargets: ["standard", "enlarged", "prefer_not_to_say"],
  alternative: ["none", "audio", "bone_conduction", "monaural", "visual", "tactile", "text", "gentle", "prefer_not_to_say"],
  experience: ["new", "familiar", "experienced", "prefer_not_to_say"],
} as const;

function isChoice(value: unknown, choices: readonly string[]): value is string {
  return typeof value === "string" && choices.includes(value);
}

/** Create a conservative calibration draft with no inferred preferences. */
export function newOnboardingDraft(id: string): OnboardingDraft {
  return {
    version: 1,
    id,
    step: 0,
    audioComfort: "unknown",
    visualMotion: "system",
    tactile: "unsupported",
    audioDevice: "none",
    screenReader: "system",
    keyboard: "enabled",
    captions: "when_available",
    touchTargets: "standard",
    alternative: "none",
    experience: "new",
    goals: [],
    consent: false,
  };
}

/** Validate unknown browser data against the complete draft contract. */
export function isOnboardingDraft(value: unknown): value is OnboardingDraft {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Partial<OnboardingDraft>;
  return (
    candidate.version === 1 &&
    typeof candidate.id === "string" &&
    IDENTIFIER.test(candidate.id) &&
    typeof candidate.step === "number" &&
    Number.isInteger(candidate.step) &&
    candidate.step >= 0 &&
    candidate.step < ONBOARDING_STEPS.length &&
    Array.isArray(candidate.goals) &&
    candidate.goals.length <= 16 &&
    candidate.goals.every((goal) => typeof goal === "string" && IDENTIFIER.test(goal)) &&
    typeof candidate.consent === "boolean" &&
    isChoice(candidate.audioComfort, CHOICES.audioComfort) &&
    isChoice(candidate.visualMotion, CHOICES.visualMotion) &&
    isChoice(candidate.tactile, CHOICES.tactile) &&
    isChoice(candidate.audioDevice, CHOICES.audioDevice) &&
    isChoice(candidate.screenReader, CHOICES.screenReader) &&
    isChoice(candidate.keyboard, CHOICES.keyboard) &&
    isChoice(candidate.captions, CHOICES.captions) &&
    isChoice(candidate.touchTargets, CHOICES.touchTargets) &&
    isChoice(candidate.alternative, CHOICES.alternative) &&
    isChoice(candidate.experience, CHOICES.experience)
  );
}

/** Return the account-scoped browser-storage key for an unsubmitted calibration draft. */
export function onboardingDraftKey(userId: string): string {
  return `${ONBOARDING_DRAFT_KEY_PREFIX}${userId}`;
}

/**
 * Load a valid account-scoped local draft, returning null for absence or malformed data.
 *
 * Also clears the legacy device-wide draft key on load because its owner cannot be verified.
 */
export function loadOnboardingDraft(storage: Storage, userId: string): OnboardingDraft | null {
  storage.removeItem(ONBOARDING_DRAFT_KEY);
  const raw = storage.getItem(onboardingDraftKey(userId));
  if (raw === null) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isOnboardingDraft(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** Persist a validated caller-owned calibration draft scoped to one account. */
export function saveOnboardingDraft(
  storage: Storage,
  userId: string,
  draft: OnboardingDraft,
): void {
  storage.setItem(onboardingDraftKey(userId), JSON.stringify(draft));
}

/** Remove one account's local calibration draft after submission or owner cancellation. */
export function clearOnboardingDraft(storage: Storage, userId: string): void {
  storage.removeItem(onboardingDraftKey(userId));
}

/** Remove all account-scoped calibration drafts during sign-out or privacy clearing. */
export function clearAllOnboardingDrafts(
  storage: Storage | null = typeof window === "undefined" ? null : window.localStorage,
): string[] {
  if (!storage) return [];
  const removed: string[] = [];
  for (let index = storage.length - 1; index >= 0; index -= 1) {
    const key = storage.key(index);
    if (key && key.startsWith(ONBOARDING_DRAFT_KEY_PREFIX)) {
      removed.push(key);
      storage.removeItem(key);
    }
  }
  return removed;
}

/** Return a new goal selection with the requested goal toggled. */
export function toggleGoal(goals: string[], goal: string): string[] {
  return goals.includes(goal) ? goals.filter((item) => item !== goal) : [...goals, goal];
}

function fieldState(answer: string): PersonalValueState {
  if (answer === "prefer_not_to_say") return "prefer_not_to_say";
  if (answer === "unknown") return "unknown";
  return "value";
}

function projections(draft: OnboardingDraft): FieldProjection[] {
  const values: FieldProjection[] = [
    { fieldId: "FLD-AUD-BINAURAL", answer: draft.audioComfort },
    { fieldId: "FLD-VIS-MOTION", answer: draft.visualMotion },
    { fieldId: "FLD-ACCESS-SCREEN", answer: draft.screenReader },
    { fieldId: "FLD-ACCESS-KEYBOARD", answer: draft.keyboard },
    { fieldId: "FLD-ACCESS-CAPTIONS", answer: draft.captions },
    { fieldId: "FLD-ACCESS-TOUCH", answer: draft.touchTargets },
    { fieldId: "FLD-ACCESS-ALTERNATIVE", answer: draft.alternative },
    { fieldId: "FLD-PREF-EXPERIENCE", answer: draft.experience },
  ];
  if (draft.tactile !== "unsupported") {
    values.push({ fieldId: "FLD-TACTILE-ENABLED", answer: draft.tactile });
  }
  return values;
}

/** Project a reviewed calibration draft into a versioned profile revision. */
export function buildProfileRevision(
  draft: OnboardingDraft,
  previous: readonly SovereigntyProfileField[],
  expectedRevision: number,
  noticeVersion: string,
  effectiveAt: string,
): ProfileRevisionInput {
  const previousIds = new Set(previous.map((field) => field.field_id));
  return {
    idempotency_key: `onboarding-${draft.id}`,
    expected_revision: expectedRevision,
    schema_version: PROFILE_SCHEMA_VERSION,
    notice_version: noticeVersion,
    purpose_id: "PUR-PERSONALISE",
    fields: projections(draft).map(({ fieldId, answer }) => {
      const state = fieldState(answer);
      return {
        field_id: fieldId,
        state,
        ...(state === "value" ? { value: answer } : {}),
        provenance: "self_report",
        measurement_method: null,
        confidence: "declared",
        effective_at: effectiveAt,
        expires_at: null,
        correction_of_revision: previousIds.has(fieldId) ? expectedRevision : null,
      };
    }),
  };
}

function displayField(field: Pick<SovereigntyProfileField, "state" | "value"> | undefined): string {
  if (field === undefined) return "Not stored";
  if (field.state === "prefer_not_to_say") return "Prefer not to answer";
  if (field.state === "unknown") return "Unknown";
  if (field.state === "cleared") return "Cleared";
  return String(field.value);
}

/** Describe only profile fields whose displayed owner-visible value changed. */
export function profileDiff(
  before: readonly SovereigntyProfileField[],
  after: readonly SovereigntyProfileField[],
): ProfileDiffEntry[] {
  const prior = new Map(before.map((field) => [field.field_id, field]));
  return after
    .filter((field) => displayField(prior.get(field.field_id)) !== displayField(field))
    .map((field) => ({
      fieldId: field.field_id,
      label: LABELS[field.field_id] ?? field.path,
      before: displayField(prior.get(field.field_id)),
      after: displayField(field),
    }));
}

/** Select the primary-goal preset or the conservative relaxation fallback. */
export function recommendPreset(catalogue: Record<string, string>, goals: string[]): string {
  const primary = goals[0];
  return primary === undefined ? "deep_relaxation" : (catalogue[primary] ?? "deep_relaxation");
}
