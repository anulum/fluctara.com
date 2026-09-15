// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the compiled route and its delivery/history custody
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ConstraintCandidateSummary,
  DeliveryReceipt,
  PersonalConstraintResult,
  Protocol,
  SovereigntySnapshot,
} from "@/lib/api";
import type { VisualDoseEvidence } from "@/lib/visual-dose";
import { QUALITY_PRESETS } from "@/lib/generators";

const apiMock = vi.hoisted(() => ({
  protocols: vi.fn(),
  getStreamToken: vi.fn(),
  compileRegisteredConstraints: vi.fn(),
  createDeliveryReceipt: vi.fn(),
  appendDeliveryEvent: vi.fn(),
  createSessionHistory: vi.fn(),
  awardSession: vi.fn(),
}));
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, api: apiMock };
});

import {
  describeAward,
  useSessionDelivery,
  type SessionDeliveryInputs,
} from "@/lib/session-delivery";

const PLAYBACK: Protocol = {
  id: "deep_focus",
  template_sha256: "b".repeat(64),
  name: "Deep Focus & Flow",
  category: "focus",
  difficulty: "intermediate",
  total_duration_minutes: 60,
  popularity_score: 92,
  phases: [],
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

const COMPILED: PersonalConstraintResult = {
  schema: "fluctara.personal-constraint-result.v1",
  selected_candidate_id: "candidate.audio",
  programme_id: "programme.focus",
  programme_version: "1.0.0",
  profile_revision: 1,
  context_revision: 1,
  capability_id: "device.audio.1",
  capability_revision: 7,
  qualification_id: "qualification.audio.1",
  qualification_version: 3,
  compile_at: "2026-08-11T12:01:00Z",
  constraint_sha256: "c".repeat(64),
  modalities: ["audio_air"],
  routes: [],
  duration_ns: 300_000_000_000,
  substitutions: [],
  calibration_requirements: [],
  warnings: [],
  explanation: [],
  compilation: {
    package_sha256: "a".repeat(64),
    inputs_sha256: "d".repeat(64),
    ir_sha256: "e".repeat(64),
    ir: {
      ir_id: "ir.audio.1",
      timing: { duration_ns: 300_000_000_000 },
      channels: [
        {
          channel_id: "audio.main",
          modality_id: "audio_air",
          emitted_energy_modality_id: null,
          site: { site_id: "ears" },
          delivery_mode: "live_output",
          qualification_state: "qualified_output",
          route: {
            device_profile_id: "device.audio.1",
            setup_profile_id: "setup.audio.1",
            actuator_id: "audio.out",
            physical_channel_ids: ["left", "right"],
            calibration_ref: "cal.audio.1",
          },
          command_ttl_ns: null,
          stop_group_id: "audio",
          safety_policy_ref_ids: [],
          limits: [],
          segments: [],
        },
        {
          channel_id: "visual.main",
          modality_id: "visual_light",
          emitted_energy_modality_id: null,
          site: { site_id: "eyes" },
          delivery_mode: "live_output",
          qualification_state: "qualified_output",
          route: {
            device_profile_id: "device.audio.1",
            setup_profile_id: "setup.visual.1",
            actuator_id: "screen.out",
            physical_channel_ids: ["screen"],
            calibration_ref: "cal.visual.1",
          },
          command_ttl_ns: null,
          stop_group_id: "visual",
          safety_policy_ref_ids: [],
          limits: [],
          segments: [],
        },
      ],
    },
  },
};

const RECEIPT: DeliveryReceipt = {
  receipt_id: "delivery.1",
  ir_id: "ir.audio.1",
  ir_digest: `sha256:${"e".repeat(64)}`,
  expected_channel_ids: ["audio.main", "visual.main"],
  event_count: 2,
  events: [],
  reconciliation: { status: "partial", channels: [] },
};

const EVIDENCE: VisualDoseEvidence = {
  profile_sha256: "a".repeat(64),
  calibration_id: "calibration.1",
  observed_refresh_hz: 59.94,
  frame_count: 3600,
  dropped_frames: 0,
  variable_refresh_observed: false,
  maximum_frame_interval_ms: 20,
  viewing_distance_m: 0.6,
  horizontal_field_deg: 42.5,
  vertical_field_deg: 24.1,
  ambient_illuminance_lx: 180,
  luminance_uncertainty_percent: 12.5,
  timing_uncertainty_ms: 1.5,
  physical_output_instrument_measured: true,
  browser_timing_host_observed: true,
  efficacy_unverified: true,
};

const AWARD = {
  new_seconds: 300,
  xp: 50,
  coins: 1,
  session_counted: true,
  achievements_earned: ["first_session"],
  progress: {} as never,
};

let notices: (string | null)[] = [];

function inputs(overrides: Partial<SessionDeliveryInputs> = {}): SessionDeliveryInputs {
  return {
    candidate: CANDIDATE,
    sovereignty: SOVEREIGNTY,
    canCompile: true,
    quality: QUALITY_PRESETS[0],
    playbackAllowed: true,
    protocols: [PLAYBACK],
    onNotice: (message) => notices.push(message),
    ...overrides,
  };
}

/** Render the hook and run one compilation to completion. */
async function compiled(overrides: Partial<SessionDeliveryInputs> = {}) {
  const view = renderHook((props: SessionDeliveryInputs) => useSessionDelivery(props), {
    initialProps: inputs(overrides),
  });
  await act(async () => {
    await view.result.current.compile();
  });
  return view;
}

beforeEach(() => {
  notices = [];
  apiMock.protocols.mockReset().mockResolvedValue({ protocols: [PLAYBACK], total: 1 });
  apiMock.getStreamToken.mockReset().mockResolvedValue({
    token: "t",
    url: "/api/v1/stream/audio?token=t",
    expires_in: 21600,
    content_type: "audio/wav",
  });
  apiMock.compileRegisteredConstraints.mockReset().mockResolvedValue(COMPILED);
  apiMock.createDeliveryReceipt
    .mockReset()
    .mockResolvedValue({ ...RECEIPT, event_count: 0 });
  apiMock.appendDeliveryEvent.mockReset().mockResolvedValue(RECEIPT);
  apiMock.createSessionHistory.mockReset().mockResolvedValue({ history_id: "history.1" });
  apiMock.awardSession.mockReset().mockResolvedValue(AWARD);
});
afterEach(cleanup);

describe("useSessionDelivery — refusal to compile", () => {
  it("starts with nothing compiled and no delivery claimed", () => {
    const { result } = renderHook(() => useSessionDelivery(inputs()));
    expect(result.current.compiled).toBeNull();
    expect(result.current.receipt).toBeNull();
    expect(result.current.deliveryStatus).toBe("Not started");
  });

  it("refuses when the preflight, candidate, profile or context is missing", async () => {
    for (const override of [
      { canCompile: false },
      { candidate: null },
      { sovereignty: null },
      { sovereignty: { ...SOVEREIGNTY, body_and_sensory_profile: null } },
      { sovereignty: { ...SOVEREIGNTY, context_profile: null } },
    ] as Partial<SessionDeliveryInputs>[]) {
      const { result } = renderHook(() => useSessionDelivery(inputs(override)));
      await act(async () => {
        await result.current.compile();
      });
      expect(apiMock.compileRegisteredConstraints).not.toHaveBeenCalled();
      expect(result.current.deliveryStatus).toBe("Not started");
      cleanup();
    }
  });
});

describe("useSessionDelivery — a compilation that succeeds", () => {
  it("compiles both revisions in and records a checkpoint per channel", async () => {
    const { result } = await compiled();
    expect(apiMock.compileRegisteredConstraints).toHaveBeenCalledWith(
      expect.objectContaining({
        candidate_ids: ["candidate.audio"],
        expected_profile_revision: 1,
        context_revision: 1,
        user_stop_active: false,
      }),
    );
    expect(apiMock.createDeliveryReceipt).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotency_key: `cockpit-${COMPILED.constraint_sha256}`,
        expected_channel_ids: ["audio.main", "visual.main"],
      }),
    );
    expect(apiMock.appendDeliveryEvent).toHaveBeenCalledTimes(2);
    expect(result.current.compiled).toEqual(COMPILED);
    expect(result.current.receipt).toEqual(RECEIPT);
    expect(result.current.historyId).toBe("history.1");
    expect(result.current.compileRequest).toMatchObject({
      candidate_id: "candidate.audio",
      profile_revision: 1,
      context_revision: 1,
    });
    expect(result.current.compiling).toBe(false);
  });

  it("prepares digest-bound playback from the catalogue already in hand", async () => {
    const { result } = await compiled();
    expect(apiMock.protocols).not.toHaveBeenCalled();
    expect(apiMock.getStreamToken).toHaveBeenCalledWith("deep_focus", 300, {
      sample_rate: QUALITY_PRESETS[0].sample_rate,
      bit_depth: QUALITY_PRESETS[0].bit_depth,
    });
    expect(result.current.compiledSrc).toContain("/api/v1/stream/audio?token=t");
    expect(result.current.deliveryStatus).toBe("Compiled and ready. Playback has not started.");
  });

  it("falls back to the catalogue when the protocol is not already loaded", async () => {
    await compiled({ protocols: [] });
    expect(apiMock.protocols).toHaveBeenCalledTimes(1);
  });

  it("clears an earlier notice when a fresh compilation starts", async () => {
    await compiled();
    expect(notices[0]).toBeNull();
  });
});

describe("useSessionDelivery — custody failures stay separable", () => {
  it("keeps a compiled route when its receipt cannot be created", async () => {
    apiMock.createDeliveryReceipt.mockRejectedValue(new Error("receipt offline"));
    const { result } = await compiled();
    expect(result.current.compiled).toEqual(COMPILED);
    expect(result.current.receipt).toBeNull();
    expect(result.current.receiptError).toMatch(/server receipt could not be created/);
    expect(apiMock.createSessionHistory).not.toHaveBeenCalled();
  });

  it("keeps a receipt when history retention fails", async () => {
    apiMock.createSessionHistory.mockRejectedValue(new Error("history unavailable"));
    const { result } = await compiled();
    expect(result.current.receipt).toEqual(RECEIPT);
    expect(result.current.historyId).toBeNull();
    expect(result.current.historyError).toBe(
      "The receipt exists, but this session could not be added to history.",
    );
    expect(result.current.receiptError).toBeNull();
  });

  it("reports a failed compilation and claims no route", async () => {
    apiMock.compileRegisteredConstraints.mockRejectedValue(new Error("compiler refused"));
    const { result } = await compiled();
    expect(result.current.compiled).toBeNull();
    expect(result.current.deliveryStatus).toBe("Compilation unavailable");
    expect(notices).toContain("compiler refused");
    expect(apiMock.createDeliveryReceipt).not.toHaveBeenCalled();
  });

  it("names a non-Error compilation rejection without inventing a cause", async () => {
    apiMock.compileRegisteredConstraints.mockRejectedValue("boom");
    await compiled();
    expect(notices).toContain("Compilation failed");
  });
});

describe("useSessionDelivery — local playback preparation", () => {
  it("blocks playback when the last detected audio route disconnected", async () => {
    const { result } = await compiled({ playbackAllowed: false });
    expect(apiMock.getStreamToken).not.toHaveBeenCalled();
    expect(result.current.compiledSrc).toBeNull();
    expect(result.current.deliveryStatus).toBe(
      "Compiled; local playback is blocked pending output retest.",
    );
    expect(notices).toContain(
      "Compiled, but local playback is blocked because the last detected audio route disconnected.",
    );
  });

  it("says plainly when a package has no approved playback binding", async () => {
    const { result } = await compiled({
      candidate: { ...CANDIDATE, playback_template_id: null },
    });
    expect(result.current.deliveryStatus).toBe(
      "Compiled. This package has no approved local playback binding.",
    );
    expect(apiMock.getStreamToken).not.toHaveBeenCalled();
  });

  it("refuses playback when the catalogue digest drifts from the approved asset", async () => {
    const { result } = await compiled({
      protocols: [{ ...PLAYBACK, template_sha256: "f".repeat(64) }],
    });
    expect(apiMock.getStreamToken).not.toHaveBeenCalled();
    expect(result.current.deliveryStatus).toBe("Compiled; local playback is unavailable.");
    expect(notices.at(-1)).toMatch(/no longer matches the approved package asset/);
  });

  it("refuses playback when the candidate carries no approved digest", async () => {
    await compiled({
      candidate: { ...CANDIDATE, playback_template_sha256: null },
    });
    expect(notices.at(-1)).toMatch(/no longer matches the approved package asset/);
  });

  it("refuses playback when the bound protocol is absent from the catalogue", async () => {
    apiMock.protocols.mockResolvedValue({ protocols: [], total: 0 });
    await compiled({ protocols: [] });
    expect(notices.at(-1)).toMatch(/Digest-bound local playback is unavailable/);
  });

  it("names a non-Error playback rejection without inventing a cause", async () => {
    apiMock.getStreamToken.mockRejectedValue("boom");
    await compiled();
    expect(notices.at(-1)).toBe("Compiled, but local playback could not be prepared.");
  });
});

describe("useSessionDelivery — local checkpoints", () => {
  it("reports a partial receipt as partial when playback starts", async () => {
    const { result } = await compiled();
    apiMock.appendDeliveryEvent.mockClear();
    await act(async () => {
      result.current.recordLocalPlay();
    });
    await waitFor(() =>
      expect(result.current.deliveryStatus).toBe(
        "Playing locally; delivery receipt is partial.",
      ),
    );
    expect(apiMock.appendDeliveryEvent).toHaveBeenCalledTimes(1);
  });

  it("reports a reconciled receipt once every expected channel is accounted for", async () => {
    const { result } = await compiled();
    apiMock.appendDeliveryEvent.mockResolvedValue({
      ...RECEIPT,
      reconciliation: { status: "complete", channels: [] },
    });
    await act(async () => {
      result.current.recordLocalPlay();
    });
    await waitFor(() =>
      expect(result.current.deliveryStatus).toBe(
        "Playing locally; delivery receipt reconciled.",
      ),
    );
  });

  it("admits when local playback has no server receipt behind it", async () => {
    apiMock.createDeliveryReceipt.mockRejectedValue(new Error("receipt offline"));
    const { result } = await compiled();
    act(() => result.current.recordLocalPlay());
    expect(result.current.deliveryStatus).toBe(
      "Playing locally; no server receipt is available.",
    );
    expect(result.current.receiptError).toBe(
      "Local playback is not confirmed by a server receipt.",
    );
  });

  it("does not present a failed delivery append as confirmed", async () => {
    const { result } = await compiled();
    apiMock.appendDeliveryEvent.mockRejectedValue(new Error("network down"));
    await act(async () => {
      result.current.recordLocalPlay();
    });
    await waitFor(() =>
      expect(result.current.receiptError).toBe(
        "Playback is local, but its delivery receipt could not be updated.",
      ),
    );
    expect(result.current.deliveryStatus).toBe(
      "Playing locally; delivery is not confirmed by the server.",
    );
  });

  it("records a local stop, its receipt update and the session award", async () => {
    const { result } = await compiled();
    await act(async () => {
      result.current.recordLocalStop();
    });
    await waitFor(() =>
      expect(result.current.awardNotice).toBe(
        "Session time recorded: 5 min, +50 XP, +1 coins, 1 achievement.",
      ),
    );
    expect(result.current.deliveryStatus).toBe("Stopped locally; receipt updated.");
    expect(apiMock.awardSession).toHaveBeenCalledWith("history.1");
  });

  it("says when the award cannot be recorded, without touching the receipt state", async () => {
    const { result } = await compiled();
    apiMock.awardSession.mockRejectedValue(new Error("offline"));
    await act(async () => {
      result.current.recordLocalStop();
    });
    await waitFor(() =>
      expect(result.current.awardNotice).toBe("Session time could not be recorded for rewards."),
    );
    expect(result.current.receiptError).toBeNull();
  });

  it("requests no award for a session that has no history record", async () => {
    apiMock.createSessionHistory.mockRejectedValue(new Error("history offline"));
    const { result } = await compiled();
    await act(async () => {
      result.current.recordLocalStop();
    });
    await waitFor(() =>
      expect(result.current.deliveryStatus).toBe("Stopped locally; receipt updated."),
    );
    expect(apiMock.awardSession).not.toHaveBeenCalled();
    expect(result.current.awardNotice).toBeNull();
  });

  it("keeps the stop local when its receipt update fails", async () => {
    const { result } = await compiled();
    apiMock.appendDeliveryEvent.mockRejectedValue(new Error("network down"));
    await act(async () => {
      result.current.recordLocalStop();
    });
    await waitFor(() =>
      expect(result.current.receiptError).toBe(
        "The session is stopped locally; the receipt update failed.",
      ),
    );
    expect(result.current.deliveryStatus).toBe("Stopped locally.");
  });

  it("stops locally without a receipt and claims nothing further", () => {
    const { result } = renderHook(() => useSessionDelivery(inputs()));
    act(() => result.current.recordLocalStop());
    expect(result.current.deliveryStatus).toBe("Stopped locally.");
    expect(apiMock.appendDeliveryEvent).not.toHaveBeenCalled();
  });

  it("records the natural end as a stop and requests the award", async () => {
    const { result } = await compiled();
    apiMock.appendDeliveryEvent.mockClear();
    act(() => result.current.recordLocalEnded());
    expect(result.current.deliveryStatus).toBe("Playback complete locally.");
    await waitFor(() =>
      expect(result.current.deliveryStatus).toBe("Playback complete locally; receipt updated."),
    );
    const [, event] = apiMock.appendDeliveryEvent.mock.calls[0];
    expect(event.checkpoint).toBe("stopped");
    expect(event.reason_code).toBe("audio.local_ended");
    await waitFor(() => expect(apiMock.awardSession).toHaveBeenCalledWith("history.1"));
  });

  it("keeps the completion local when its stop cannot be recorded", async () => {
    const { result } = await compiled();
    apiMock.appendDeliveryEvent.mockRejectedValue(new Error("network down"));
    await act(async () => {
      result.current.recordLocalEnded();
    });
    await waitFor(() =>
      expect(result.current.receiptError).toBe(
        "Playback completed locally; the receipt update failed.",
      ),
    );
    expect(apiMock.awardSession).not.toHaveBeenCalled();
  });

  it("completes locally without a receipt and records nothing", () => {
    const { result } = renderHook(() => useSessionDelivery(inputs()));
    act(() => result.current.recordLocalEnded());
    expect(result.current.deliveryStatus).toBe("Playback complete locally.");
    expect(apiMock.appendDeliveryEvent).not.toHaveBeenCalled();
  });
});

describe("useSessionDelivery — visual checkpoints", () => {
  it("appends visual evidence only for the channel that produced it", async () => {
    const { result } = await compiled();
    apiMock.appendDeliveryEvent.mockClear();
    await act(async () => {
      await result.current.recordVisualDelivered("visual.main", EVIDENCE);
    });
    expect(apiMock.appendDeliveryEvent).toHaveBeenCalledTimes(1);
    expect(apiMock.appendDeliveryEvent).toHaveBeenCalledWith(
      "delivery.1",
      expect.objectContaining({
        channel_id: "visual.main",
        metadata: expect.objectContaining({ visual_frame_count: 3600 }),
      }),
    );
  });

  it("carries a bounded stop reason and the visual stop code", async () => {
    const { result } = await compiled();
    apiMock.appendDeliveryEvent.mockClear();
    await act(async () => {
      await result.current.recordVisualStopped("visual.main", null, "x".repeat(400));
    });
    const [, event] = apiMock.appendDeliveryEvent.mock.calls[0];
    expect(event.reason_code).toBe("visual.local_stop");
    expect(event.metadata.visual_stop_detail).toHaveLength(256);
    expect(event.metadata.visual_browser_timing_unavailable).toBe(true);
    expect(apiMock.awardSession).toHaveBeenCalledWith("history.1");
  });

  it("reports a failed visual delivery append without claiming delivery", async () => {
    const { result } = await compiled();
    apiMock.appendDeliveryEvent.mockRejectedValue(new Error("network down"));
    await act(async () => {
      await result.current.recordVisualDelivered("visual.main", EVIDENCE);
    });
    expect(result.current.receiptError).toBe(
      "Visual output ran locally, but its delivery receipt could not be updated.",
    );
  });

  it("reports a failed visual stop append without claiming the stop was recorded", async () => {
    const { result } = await compiled();
    apiMock.appendDeliveryEvent.mockRejectedValue(new Error("network down"));
    await act(async () => {
      await result.current.recordVisualStopped("visual.main", EVIDENCE, "user left");
    });
    expect(result.current.receiptError).toBe(
      "Visual output stopped locally, but its stop receipt could not be updated.",
    );
    expect(apiMock.awardSession).not.toHaveBeenCalled();
  });

  it("appends nothing for a visual channel before a receipt exists", async () => {
    const { result } = renderHook(() => useSessionDelivery(inputs()));
    await act(async () => {
      await result.current.recordVisualDelivered("visual.main", EVIDENCE);
      await result.current.recordVisualStopped("visual.main", EVIDENCE, "none");
    });
    expect(apiMock.appendDeliveryEvent).not.toHaveBeenCalled();
    expect(result.current.receiptError).toBeNull();
  });
});

describe("useSessionDelivery — resetting the compiled route", () => {
  it("drops the compiled route and every record derived from it", async () => {
    const { result } = await compiled();
    expect(result.current.compiled).not.toBeNull();
    act(() => result.current.resetCompiled());
    expect(result.current.compiled).toBeNull();
    expect(result.current.compiledSrc).toBeNull();
    expect(result.current.receipt).toBeNull();
    expect(result.current.compileRequest).toBeNull();
    expect(result.current.deliveryStatus).toBe("Not started");
  });

  it("drops an earlier award notice with the route", async () => {
    const { result } = await compiled();
    await act(async () => {
      await result.current.recordVisualStopped("visual.main", null, "done");
    });
    expect(result.current.awardNotice).not.toBeNull();
    act(() => result.current.resetCompiled());
    expect(result.current.awardNotice).toBeNull();
  });
});

describe("describeAward", () => {
  it("names nothing new when the time was already rewarded", () => {
    expect(describeAward({ ...AWARD, new_seconds: 0 })).toBe("No new session time to reward.");
  });

  it("names seconds under a minute and several achievements", () => {
    expect(
      describeAward({
        ...AWARD,
        new_seconds: 42.4,
        xp: 0,
        coins: 0,
        achievements_earned: ["first_session", "streak_3"],
      }),
    ).toBe("Session time recorded: 42 s, +0 XP, +0 coins, 2 achievements.");
  });

  it("omits achievements when none were earned", () => {
    expect(describeAward({ ...AWARD, new_seconds: 125, achievements_earned: [] })).toBe(
      "Session time recorded: 2 min, +50 XP, +1 coins.",
    );
  });
});
