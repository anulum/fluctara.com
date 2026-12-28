// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for pure session preflight and playback projections
import { describe, expect, it } from "vitest";
import type {
  CapabilityDescriptor,
  ConstraintCandidateSummary,
  Protocol,
  ProtocolPhase,
  QualificationClaim,
  ReadinessInputs,
  SovereigntySnapshot,
} from "@/lib/api";
import {
  DEFAULT_LENGTH,
  SESSION_LENGTHS,
  activePhaseIndex,
  assessPreflight,
  compiledAuthorities,
  summariseRequestEvidence,
  fmtClock,
  fmtMinutes,
  scaledPhaseMinutes,
  sessionMinutes,
  targetPhase,
} from "@/lib/session-projection";

const NOW = Date.parse("2026-08-11T12:00:00Z");

function phase(name: string, minutes: number): ProtocolPhase {
  return {
    name,
    phase_type: "main",
    duration_minutes: minutes,
    description: "",
    frequencies: {
      carrier_hz: 200,
      beat_hz: 10,
      modulation_depth: 0.5,
      pan_frequency: 0.1,
      volume: 0.7,
    },
    transition_time_seconds: 30,
  };
}

const FOCUS: Protocol = {
  id: "deep_focus",
  name: "Deep Focus & Flow",
  category: "focus",
  difficulty: "intermediate",
  total_duration_minutes: 60,
  popularity_score: 92,
  phases: [phase("Warm-up", 10), phase("Flow", 40), phase("Cooldown", 10)],
};

const CANDIDATE: ConstraintCandidateSummary = {
  candidate_id: "candidate.audio",
  display_name: "Calibrated audio",
  programme_id: "programme.focus",
  programme_version: "1.0.0",
  qualification_id: "qualification.audio.1",
  package_id: "package.audio",
  package_version: "1.0.0",
  package_sha256: "a".repeat(64),
  device_id: "device.audio.1",
  modality_ids: ["audio_air"],
  playback_template_id: "deep_focus",
  playback_template_sha256: "b".repeat(64),
  created_at: "2026-08-11T12:00:00Z",
};

const CAPABILITY: CapabilityDescriptor = {
  descriptor_id: "device.audio.1",
  revision: 7,
  observed_at_ns: 1,
  identity: {
    runtime_device_id: "device.audio.1",
    manufacturer: "Local",
    model_name: "Audio output",
    firmware_version: "1.0.0",
    unknown_device: false,
  },
  state: "present",
  authority: "measured",
  permissions: [],
  channels: [],
  degraded_modes: [],
};

const QUALIFICATION: QualificationClaim = {
  qualification_id: "qualification.audio.1",
  version: 3,
  status: "qualified",
  limitations: [],
  expires_at: "2030-01-01T00:00:00Z",
  target: {
    device_id: "device.audio.1",
    site_ids: ["ears"],
    protocol_id: "package.audio",
    protocol_version: "1.0.0",
    measure_ids: [],
    actuator_ids: ["audio.out"],
  },
};

const LIVE_FIELD = {
  field_id: "CTX-SENSOR-QUALITY",
  path: "context.sensor_quality",
  purpose_id: "PUR-DEVICE",
  state: "value" as const,
  value: "good",
  source: "device_import",
  quality: "measured_with_quality",
  observed_at: "2026-08-11T12:00:00Z",
  expires_at: "2030-01-01T00:00:00Z",
  uncertainty: 0.1,
  method: "local",
  frame_id: "frame.1",
  explanation: "Current sensor quality",
  required_for_readiness: true,
};

const SOVEREIGNTY: SovereigntySnapshot = {
  schema_version: "fluctara.user-sovereignty.v1",
  body_and_sensory_profile: { profile_id: "profile.1", current_revision: 1, revisions: [] },
  context_profile: {
    context_id: "context.1",
    current_revision: 1,
    events: [],
    snapshot: {
      context_id: "context.1",
      revision: 1,
      as_of: "2026-08-11T12:00:00Z",
      fields: [LIVE_FIELD],
      missing_field_ids: [],
      expired_field_ids: [],
    },
  },
  field_deletion_tombstones: [],
  consent_decisions: [],
  derived_data_lineage: [],
  deletion_boundaries: [],
};

const READINESS: ReadinessInputs = {
  context_id: "context.1",
  revision: 1,
  state: "available",
  reasons: ["live_context_inputs_available"],
  fields: [LIVE_FIELD],
  missing_field_ids: [],
  expired_field_ids: [],
  user_stop_active: false,
  contraindication_refs: [],
  score: null,
};

const base = {
  candidate: CANDIDATE,
  capability: CAPABILITY,
  qualification: QUALIFICATION,
  sovereignty: SOVEREIGNTY,
  readiness: READINESS,
  now: NOW,
};

describe("recorded setup", () => {
  const compiled = { selected_candidate_id: CANDIDATE.candidate_id };

  it("keeps only two display labels and reports gaps in sensor evidence", () => {
    expect(summariseRequestEvidence(READINESS, QUALIFICATION)).toEqual({
      sensorConfidence: "measured with quality",
      qualification: "qualified",
    });
    expect(summariseRequestEvidence(null, null)).toEqual({
      sensorConfidence: "Unavailable",
      qualification: "Unavailable",
    });
    const empty = { ...READINESS, fields: [] };
    expect(summariseRequestEvidence(empty, null).sensorConfidence).toBe("Unavailable");
    const withheld = { ...LIVE_FIELD, state: "prefer_not_to_say" as const, value: null };
    const hidden = { ...READINESS, fields: [withheld] };
    expect(summariseRequestEvidence(hidden, null).sensorConfidence).toBe("Unavailable");
    const expired = { ...READINESS, expired_field_ids: [LIVE_FIELD.field_id] };
    expect(summariseRequestEvidence(expired, null).sensorConfidence).toBe("Expired");
  });

  it("never supplies another selection to an earlier visual route", () => {
    expect(compiledAuthorities(compiled, CANDIDATE, CAPABILITY, QUALIFICATION)).toEqual({
      hasCandidate: true, capability: CAPABILITY, qualification: QUALIFICATION,
    });
    for (const next of [null, { ...CANDIDATE, candidate_id: "candidate.other" }]) {
      expect(compiledAuthorities(compiled, next, CAPABILITY, QUALIFICATION)).toEqual({
        hasCandidate: false, capability: null, qualification: null,
      });
    }
  });
});

describe("assessPreflight", () => {
  it("clears a setup whose profile, context, device and qualification are all current", () => {
    expect(assessPreflight(base)).toMatchObject({ kind: "healthy", canCompile: true });
  });

  it("offers no-device mode when no candidate is registered", () => {
    expect(assessPreflight({ ...base, candidate: null })).toMatchObject({
      kind: "no_device",
      canCompile: false,
    });
  });

  it("refuses to compile without a live profile, context and readiness check", () => {
    expect(
      assessPreflight({ ...base, sovereignty: { ...SOVEREIGNTY, body_and_sensory_profile: null } })
        .kind,
    ).toBe("unavailable");
    expect(
      assessPreflight({ ...base, sovereignty: { ...SOVEREIGNTY, context_profile: null } }).kind,
    ).toBe("unavailable");
    expect(assessPreflight({ ...base, readiness: null }).kind).toBe("unavailable");
  });

  it("requires the same context even when two revisions have the same number", () => {
    const readiness = { ...READINESS, context_id: "context.2" };
    expect(assessPreflight({ ...base, readiness })).toMatchObject({
      kind: "unavailable", canCompile: false,
    });
  });

  it.each(["expired_field_ids", "missing_field_ids"] as const)(
    "rejects a live reading also listed in %s and permits absent optional readings",
    (key) => {
      const readiness = { ...READINESS, [key]: [LIVE_FIELD.field_id] };
      expect(assessPreflight({ ...base, readiness }).canCompile).toBe(false);
      const optional = { ...READINESS, [key]: ["CTX-OPTIONAL"] };
      expect(assessPreflight({ ...base, readiness: optional }).canCompile).toBe(true);
    },
  );

  it("honours an explicit stop even if the summary still says available", () => {
    const readiness = { ...READINESS, user_stop_active: true };
    expect(assessPreflight({ ...base, readiness })).toMatchObject({
      kind: "unsafe", canCompile: false,
    });
  });

  it("honours a contraindication even if the summary still says available", () => {
    const readiness = { ...READINESS, contraindication_refs: ["constraint.1"] };
    expect(assessPreflight({ ...base, readiness })).toMatchObject({
      kind: "unsafe", canCompile: false,
    });
  });

  it.each(["not_ready", "prefer_rest"])("respects the explicit self-report %s", (value) => {
    const field = { ...LIVE_FIELD, field_id: "CTX-SELF-REPORT", value };
    const readiness = { ...READINESS, fields: [field] };
    expect(assessPreflight({ ...base, readiness })).toMatchObject({
      kind: "unsafe", canCompile: false,
    });
  });

  it.each(["", "invalid", LIVE_FIELD.observed_at])(
    "requires a future observation expiry, received %j",
    (expires_at) => {
      const readiness = { ...READINESS, fields: [{ ...LIVE_FIELD, expires_at }] };
      expect(assessPreflight({ ...base, readiness })).toMatchObject({
        kind: "unavailable", canCompile: false,
      });
    },
  );

  it.each(["", "invalid", LIVE_FIELD.observed_at])(
    "requires a future qualification expiry when supplied, received %j",
    (expires_at) => {
      const qualification = { ...QUALIFICATION, expires_at };
      expect(assessPreflight({ ...base, qualification })).toMatchObject({
        kind: "unqualified", canCompile: false,
      });
    },
  );

  it("retains a qualification with an explicit null expiry", () => {
    const qualification = { ...QUALIFICATION, expires_at: null };
    expect(assessPreflight({ ...base, qualification })).toMatchObject({
      kind: "healthy", canCompile: true,
    });
  });

  it("never presents stale or incomplete context as live", () => {
    expect(assessPreflight({ ...base, readiness: { ...READINESS, revision: 2 } })).toMatchObject({
      kind: "unavailable",
      canCompile: false,
    });
    expect(
      assessPreflight({ ...base, now: Date.parse("2031-01-01T00:00:00Z") }),
    ).toMatchObject({ kind: "unavailable", canCompile: false });
    expect(
      assessPreflight({ ...base, readiness: { ...READINESS, state: "insufficient" } }).kind,
    ).toBe("unavailable");
  });

  it("reports an active stop or contraindication as unsafe", () => {
    expect(assessPreflight({ ...base, readiness: { ...READINESS, state: "blocked" } })).toMatchObject(
      { kind: "unsafe", canCompile: false },
    );
  });

  it("reports a registered but absent device as not found", () => {
    expect(assessPreflight({ ...base, capability: null })).toMatchObject({
      kind: "no_device",
      canCompile: false,
    });
  });

  it("refuses a missing, expired or withdrawn qualification", () => {
    expect(assessPreflight({ ...base, qualification: null }).kind).toBe("unqualified");
    expect(
      assessPreflight({
        ...base,
        qualification: { ...QUALIFICATION, expires_at: "2026-01-01T00:00:00Z" },
      }).kind,
    ).toBe("unqualified");
    const revoked = assessPreflight({
      ...base,
      qualification: { ...QUALIFICATION, status: "revoked" },
    });
    expect(revoked.kind).toBe("unqualified");
    expect(revoked.canCompile).toBe(false);
  });

  it("spells an underscored qualification status out in words", () => {
    expect(
      assessPreflight({
        ...base,
        qualification: { ...QUALIFICATION, status: "under_review" },
      }).detail,
    ).toBe("Qualification is under review.");
  });

  it("treats every unusable device state as disconnected and names it", () => {
    for (const state of ["disconnected", "permission_lost", "firmware_drift", "unavailable"] as const) {
      const assessment = assessPreflight({ ...base, capability: { ...CAPABILITY, state } });
      expect(assessment.kind).toBe("disconnected");
      expect(assessment.canCompile).toBe(false);
      expect(assessment.detail).toBe(`Device state is ${state.replaceAll("_", " ")}.`);
    }
  });

  it("still compiles, inside limits, when the setup is merely degraded", () => {
    expect(
      assessPreflight({ ...base, capability: { ...CAPABILITY, state: "degraded" } }),
    ).toMatchObject({ kind: "degraded", canCompile: true });
    expect(
      assessPreflight({ ...base, readiness: { ...READINESS, state: "caution" } }),
    ).toMatchObject({ kind: "degraded", canCompile: true });
    expect(
      assessPreflight({ ...base, qualification: { ...QUALIFICATION, status: "limited" } }),
    ).toMatchObject({ kind: "degraded", canCompile: true });
  });

  it("defaults its clock to now when the caller states no instant", () => {
    expect(
      assessPreflight({
        candidate: CANDIDATE,
        capability: CAPABILITY,
        qualification: QUALIFICATION,
        sovereignty: SOVEREIGNTY,
        readiness: READINESS,
      }).kind,
    ).toBe("healthy");
  });
});

describe("scaledPhaseMinutes", () => {
  it("scales each phase by its share of the protocol's natural length", () => {
    expect(scaledPhaseMinutes(FOCUS.phases[0], FOCUS, 6)).toBeCloseTo(1, 10);
    expect(scaledPhaseMinutes(FOCUS.phases[1], FOCUS, 6)).toBeCloseTo(4, 10);
  });

  it("guards against a protocol that declares no duration", () => {
    expect(scaledPhaseMinutes(FOCUS.phases[0], { ...FOCUS, total_duration_minutes: 0 }, 5)).toBe(0);
  });
});

describe("fmtClock", () => {
  it("formats seconds as m:ss and floors negatives to zero", () => {
    expect(fmtClock(0)).toBe("0:00");
    expect(fmtClock(9)).toBe("0:09");
    expect(fmtClock(100)).toBe("1:40");
    expect(fmtClock(605)).toBe("10:05");
    expect(fmtClock(-3)).toBe("0:00");
  });
});

describe("activePhaseIndex", () => {
  it("maps elapsed time to the phase playing at that moment", () => {
    // FOCUS at 5 min → boundaries 50 s / 250 s / 300 s.
    expect(activePhaseIndex(FOCUS, 5, 0)).toBe(0);
    expect(activePhaseIndex(FOCUS, 5, 49)).toBe(0);
    expect(activePhaseIndex(FOCUS, 5, 50)).toBe(1);
    expect(activePhaseIndex(FOCUS, 5, 249)).toBe(1);
    expect(activePhaseIndex(FOCUS, 5, 250)).toBe(2);
  });

  it("clamps to the final phase once playback passes the end", () => {
    expect(activePhaseIndex(FOCUS, 5, 9999)).toBe(2);
  });

  it("returns -1 for a protocol with no phases", () => {
    expect(activePhaseIndex({ ...FOCUS, phases: [] }, 5, 0)).toBe(-1);
  });
});

describe("sessionMinutes", () => {
  it("uses the chosen compressed length", () => {
    expect(sessionMinutes(FOCUS, 5)).toBe(5);
  });

  it("uses the protocol's natural length when nothing is compressed", () => {
    expect(sessionMinutes(FOCUS, "full")).toBe(60);
  });

  it("offers a default that is one of the advertised lengths", () => {
    expect(SESSION_LENGTHS).toContain(DEFAULT_LENGTH);
  });
});

describe("targetPhase", () => {
  it("picks the longest phase as the protocol's intent", () => {
    expect(targetPhase(FOCUS)?.name).toBe("Flow");
  });

  it("keeps the earlier phase when two are equally long", () => {
    const tied: Protocol = { ...FOCUS, phases: [phase("First", 10), phase("Second", 10)] };
    expect(targetPhase(tied)?.name).toBe("First");
  });

  it("returns null for a protocol with no phases", () => {
    expect(targetPhase({ ...FOCUS, phases: [] })).toBeNull();
  });
});

describe("fmtMinutes", () => {
  it("reads sub-minute durations in seconds", () => {
    expect(fmtMinutes(0.75)).toBe("45 s");
  });

  it("leaves whole minutes without a decimal", () => {
    expect(fmtMinutes(5)).toBe("5 min");
  });

  it("keeps one decimal for a fractional minute", () => {
    expect(fmtMinutes(2.5)).toBe("2.5 min");
  });
});
