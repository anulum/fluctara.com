// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Calibration-first onboarding projection tests

import { beforeEach, describe, expect, it } from "vitest";
import type { SovereigntyProfileField } from "./api";
import {
  ONBOARDING_DRAFT_KEY,
  buildProfileRevision,
  clearAllOnboardingDrafts,
  clearOnboardingDraft,
  isOnboardingDraft,
  loadOnboardingDraft,
  newOnboardingDraft,
  onboardingDraftKey,
  profileDiff,
  recommendPreset,
  saveOnboardingDraft,
  toggleGoal,
} from "./onboarding";

const NOW = "2026-08-26T06:00:00.000Z";

function field(
  fieldId: string,
  state: SovereigntyProfileField["state"],
  value: unknown,
  path = "custom.path",
): SovereigntyProfileField {
  return {
    field_id: fieldId,
    path,
    state,
    value,
    provenance: "self_report",
    measurement_method: null,
    confidence: "declared",
    effective_at: NOW,
    expires_at: null,
    correction_of_revision: null,
    category: "preference",
    explanation: "test",
    minimisation: "test",
    allowed_values: [],
    max_freshness_hours: 720,
  };
}

beforeEach(() => localStorage.clear());

describe("onboarding drafts", () => {
  it("creates, saves, restores, isolates per account, and clears a valid minimised draft", () => {
    const draftA = newOnboardingDraft("draft-1");
    const draftB = { ...newOnboardingDraft("draft-b"), step: 4, consent: true };
    expect(isOnboardingDraft(draftA)).toBe(true);
    expect(draftA).toMatchObject({ step: 0, tactile: "unsupported", audioDevice: "none" });
    localStorage.setItem(ONBOARDING_DRAFT_KEY, JSON.stringify(draftB));
    expect(loadOnboardingDraft(localStorage, "u1")).toBeNull();
    expect(localStorage.getItem(ONBOARDING_DRAFT_KEY)).toBeNull();
    saveOnboardingDraft(localStorage, "u1", draftA);
    saveOnboardingDraft(localStorage, "u2", draftB);
    expect(loadOnboardingDraft(localStorage, "u1")).toEqual(draftA);
    expect(loadOnboardingDraft(localStorage, "u2")).toEqual(draftB);
    clearOnboardingDraft(localStorage, "u1");
    expect(localStorage.getItem(onboardingDraftKey("u1"))).toBeNull();
    expect(loadOnboardingDraft(localStorage, "u2")).toEqual(draftB);
    expect(clearAllOnboardingDrafts(null)).toEqual([]);
    localStorage.setItem("other-key", "keep");
    expect(clearAllOnboardingDrafts()).toEqual([onboardingDraftKey("u2")]);
    expect(localStorage.getItem(onboardingDraftKey("u2"))).toBeNull();
    expect(localStorage.getItem("other-key")).toBe("keep");
  });

  it("rejects malformed, truncated, and corrupt drafts", () => {
    expect(isOnboardingDraft(null)).toBe(false);
    expect(isOnboardingDraft("draft")).toBe(false);
    const valid = newOnboardingDraft("draft-2") as unknown as Record<string, unknown>;
    const invalid: Array<Record<string, unknown>> = [
      { ...valid, version: 2 },
      { ...valid, id: 4 },
      { ...valid, id: "" },
      { ...valid, id: "bad id" },
      { ...valid, step: "1" },
      { ...valid, step: 1.5 },
      { ...valid, step: -1 },
      { ...valid, step: 8 },
      { ...valid, goals: "focus" },
      { ...valid, goals: [4] },
      { ...valid, goals: ["bad goal"] },
      { ...valid, goals: Array.from({ length: 17 }, (_, index) => `goal-${index}`) },
      { ...valid, consent: "yes" },
      ...[
        "audioComfort",
        "visualMotion",
        "tactile",
        "audioDevice",
        "screenReader",
        "keyboard",
        "captions",
        "touchTargets",
        "alternative",
        "experience",
      ].flatMap((key) => [
        { ...valid, [key]: 1 },
        { ...valid, [key]: "not-an-allowed-choice" },
      ]),
    ];
    for (const candidate of invalid) expect(isOnboardingDraft(candidate)).toBe(false);
    localStorage.setItem(onboardingDraftKey("u1"), "{");
    expect(loadOnboardingDraft(localStorage, "u1")).toBeNull();
    localStorage.setItem(onboardingDraftKey("u1"), JSON.stringify({ version: 1 }));
    expect(loadOnboardingDraft(localStorage, "u1")).toBeNull();
  });

  it("toggles goals without mutating the input", () => {
    const goals = ["focus"];
    expect(toggleGoal(goals, "sleep")).toEqual(["focus", "sleep"]);
    expect(toggleGoal(goals, "focus")).toEqual([]);
    expect(goals).toEqual(["focus"]);
  });
});

describe("profile projection", () => {
  it("projects unknown and value states while omitting unsupported tactile output", () => {
    const request = buildProfileRevision(
      newOnboardingDraft("draft-3"),
      [],
      0,
      "notice-1",
      NOW,
    );
    expect(request).toMatchObject({
      idempotency_key: "onboarding-draft-3",
      expected_revision: 0,
      schema_version: "fluctara.body-sensory-profile.v1",
      notice_version: "notice-1",
      purpose_id: "PUR-PERSONALISE",
    });
    expect(request.fields).toHaveLength(8);
    expect(request.fields[0]).toMatchObject({
      field_id: "FLD-AUD-BINAURAL",
      state: "unknown",
      correction_of_revision: null,
    });
    expect(request.fields[0]).not.toHaveProperty("value");
    expect(request.fields.some((item) => item.field_id === "FLD-TACTILE-ENABLED")).toBe(false);
  });

  it("projects prefer-not-to-answer, tactile values, and exact correction ancestry", () => {
    const draft = {
      ...newOnboardingDraft("draft-4"),
      audioComfort: "prefer_not_to_say" as const,
      tactile: "enabled" as const,
    };
    const previous = [field("FLD-AUD-BINAURAL", "value", "low")];
    const request = buildProfileRevision(draft, previous, 3, "notice-2", NOW);
    expect(request.fields[0]).toMatchObject({
      state: "prefer_not_to_say",
      correction_of_revision: 3,
    });
    expect(request.fields[0]).not.toHaveProperty("value");
    expect(request.fields.at(-1)).toMatchObject({
      field_id: "FLD-TACTILE-ENABLED",
      state: "value",
      value: "enabled",
      correction_of_revision: null,
    });
  });

  it("renders only real profile changes with explicit state labels", () => {
    const before = [
      field("FLD-AUD-BINAURAL", "value", "low", "auditory.binaural_tolerance"),
      field("FLD-VIS-MOTION", "unknown", null, "visual.motion"),
      field("FLD-ACCESS-SCREEN", "cleared", null, "access.screen"),
    ];
    const after = [
      field("FLD-AUD-BINAURAL", "value", "high", "auditory.binaural_tolerance"),
      field("FLD-VIS-MOTION", "unknown", null, "visual.motion"),
      field("FLD-ACCESS-SCREEN", "prefer_not_to_say", null, "access.screen"),
      field("CUSTOM-FIELD", "cleared", null, "custom.path"),
    ];
    expect(profileDiff(before, after)).toEqual([
      { fieldId: "FLD-AUD-BINAURAL", label: "Audio comfort", before: "low", after: "high" },
      {
        fieldId: "FLD-ACCESS-SCREEN",
        label: "Screen reader",
        before: "Cleared",
        after: "Prefer not to answer",
      },
      {
        fieldId: "CUSTOM-FIELD",
        label: "custom.path",
        before: "Not stored",
        after: "Cleared",
      },
    ]);
  });

  it("recommends from the first known goal and otherwise stays conservative", () => {
    const catalogue = { focus: "focus_attention" };
    expect(recommendPreset(catalogue, ["focus"])).toBe("focus_attention");
    expect(recommendPreset(catalogue, ["unknown"])).toBe("deep_relaxation");
    expect(recommendPreset(catalogue, [])).toBe("deep_relaxation");
  });
});
