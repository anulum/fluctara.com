// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the live preflight authorities behind the cockpit
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  CapabilityDescriptor,
  ConstraintCandidateSummary,
  QualificationClaim,
  ReadinessInputs,
  SovereigntySnapshot,
} from "@/lib/api";

const apiMock = vi.hoisted(() => ({
  constraintCandidates: vi.fn(),
  capabilities: vi.fn(),
  privacySovereignty: vi.fn(),
  visualCalibrations: vi.fn(),
  qualification: vi.fn(),
  readinessInputs: vi.fn(),
}));
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, api: apiMock };
});

import { useSessionCockpit } from "@/lib/session-cockpit";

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

const OTHER: ConstraintCandidateSummary = {
  ...CANDIDATE,
  candidate_id: "candidate.visual",
  qualification_id: "qualification.visual.1",
  device_id: "device.visual.1",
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

const SOVEREIGNTY: SovereigntySnapshot = {
  schema_version: "fluctara.user-sovereignty.v1",
  body_and_sensory_profile: { profile_id: "profile.1", current_revision: 1, revisions: [] },
  context_profile: {
    context_id: "context.1",
    current_revision: 4,
    events: [],
    snapshot: {
      context_id: "context.1",
      revision: 4,
      as_of: "2026-08-11T12:00:00Z",
      fields: [],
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
  revision: 4,
  state: "available",
  reasons: [],
  fields: [],
  missing_field_ids: [],
  expired_field_ids: [],
  user_stop_active: false,
  contraindication_refs: [],
  score: null,
};

beforeEach(() => {
  apiMock.constraintCandidates.mockReset().mockResolvedValue([CANDIDATE]);
  apiMock.capabilities.mockReset().mockResolvedValue([CAPABILITY]);
  apiMock.privacySovereignty.mockReset().mockResolvedValue(SOVEREIGNTY);
  apiMock.visualCalibrations.mockReset().mockResolvedValue([]);
  apiMock.qualification.mockReset().mockResolvedValue(QUALIFICATION);
  apiMock.readinessInputs.mockReset().mockResolvedValue(READINESS);
});
afterEach(cleanup);

describe("useSessionCockpit", () => {
  it("loads nothing until an account is signed in", () => {
    const { result } = renderHook(() => useSessionCockpit(false));
    expect(apiMock.constraintCandidates).not.toHaveBeenCalled();
    expect(result.current.loading).toBe(true);
    expect(result.current.candidates).toEqual([]);
  });

  it("gathers every authority and preselects the first registered setup", async () => {
    const { result } = renderHook(() => useSessionCockpit(true));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.candidates).toEqual([CANDIDATE]);
    expect(result.current.capabilities).toEqual([CAPABILITY]);
    expect(result.current.sovereignty).toEqual(SOVEREIGNTY);
    expect(result.current.readiness).toEqual(READINESS);
    expect(result.current.qualifications).toEqual({
      "qualification.audio.1": QUALIFICATION,
    });
    expect(result.current.selectedCandidateId).toBe("candidate.audio");
    expect(result.current.error).toBeNull();
    expect(apiMock.readinessInputs).toHaveBeenCalledWith(4);
  });

  it("omits a qualification it cannot read rather than guessing one", async () => {
    apiMock.constraintCandidates.mockResolvedValue([CANDIDATE, OTHER]);
    apiMock.qualification.mockImplementation(async (id: string) => {
      if (id === "qualification.visual.1") throw new Error("claim unavailable");
      return QUALIFICATION;
    });
    const { result } = renderHook(() => useSessionCockpit(true));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(Object.keys(result.current.qualifications)).toEqual(["qualification.audio.1"]);
  });

  it("leaves readiness null when its lookup fails, so preflight refuses", async () => {
    apiMock.readinessInputs.mockRejectedValue(new Error("readiness unavailable"));
    const { result } = renderHook(() => useSessionCockpit(true));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.readiness).toBeNull();
    expect(result.current.error).toBeNull();
  });

  it("does not ask for readiness when there is no context revision", async () => {
    apiMock.privacySovereignty.mockResolvedValue({ ...SOVEREIGNTY, context_profile: null });
    const { result } = renderHook(() => useSessionCockpit(true));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(apiMock.readinessInputs).not.toHaveBeenCalled();
    expect(result.current.readiness).toBeNull();
  });

  it("treats absent visual calibrations as an empty set, not a failure", async () => {
    apiMock.visualCalibrations.mockRejectedValue(new Error("calibrations unavailable"));
    const { result } = renderHook(() => useSessionCockpit(true));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.visualCalibrations).toEqual([]);
    expect(result.current.error).toBeNull();
  });

  it("clears every authority together when the load fails", async () => {
    apiMock.constraintCandidates.mockRejectedValue(new Error("preflight down"));
    const { result } = renderHook(() => useSessionCockpit(true));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe("preflight down");
    expect(result.current.candidates).toEqual([]);
    expect(result.current.capabilities).toEqual([]);
    expect(result.current.visualCalibrations).toEqual([]);
    expect(result.current.qualifications).toEqual({});
    expect(result.current.sovereignty).toBeNull();
    expect(result.current.readiness).toBeNull();
  });

  it("names a non-Error failure without inventing a cause", async () => {
    apiMock.constraintCandidates.mockRejectedValue("boom");
    const { result } = renderHook(() => useSessionCockpit(true));
    await waitFor(() => expect(result.current.error).toBe("Preflight is unavailable"));
  });

  it("keeps a still-registered selection across a refresh", async () => {
    apiMock.constraintCandidates.mockResolvedValue([CANDIDATE, OTHER]);
    const { result } = renderHook(() => useSessionCockpit(true));
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => result.current.selectCandidate("candidate.visual"));
    expect(result.current.selectedCandidateId).toBe("candidate.visual");

    act(() => result.current.refresh());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.selectedCandidateId).toBe("candidate.visual");
  });

  it("moves a selection that is no longer registered to the first available setup", async () => {
    apiMock.constraintCandidates.mockResolvedValue([CANDIDATE, OTHER]);
    const { result } = renderHook(() => useSessionCockpit(true));
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => result.current.selectCandidate("candidate.visual"));

    apiMock.constraintCandidates.mockResolvedValue([CANDIDATE]);
    act(() => result.current.refresh());
    await waitFor(() => expect(result.current.selectedCandidateId).toBe("candidate.audio"));
  });

  it("selects nothing when no setup is registered", async () => {
    apiMock.constraintCandidates.mockResolvedValue([]);
    const { result } = renderHook(() => useSessionCockpit(true));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.selectedCandidateId).toBeNull();
  });

  it("clears the notice when a refresh starts", async () => {
    apiMock.constraintCandidates.mockRejectedValue(new Error("preflight down"));
    const { result } = renderHook(() => useSessionCockpit(true));
    await waitFor(() => expect(result.current.error).toBe("preflight down"));

    apiMock.constraintCandidates.mockResolvedValue([CANDIDATE]);
    act(() => result.current.refresh());
    expect(result.current.error).toBeNull();
    await waitFor(() => expect(result.current.loading).toBe(false));
  });

  it("lets another owner write into the one notice slot the cockpit renders", async () => {
    const { result } = renderHook(() => useSessionCockpit(true));
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => result.current.setError("Compiled, but local playback is unavailable."));
    expect(result.current.error).toBe("Compiled, but local playback is unavailable.");
    act(() => result.current.setError(null));
    expect(result.current.error).toBeNull();
  });

  it("restores a persistent compiled route's preferredCandidateId on remount when still registered", async () => {
    apiMock.constraintCandidates.mockResolvedValue([CANDIDATE, OTHER]);
    const { result } = renderHook(() => useSessionCockpit(true, "candidate.visual"));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.selectedCandidateId).toBe("candidate.visual");
  });
});
