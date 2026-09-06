// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the session screen (protocol picker + multi-phase player)
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  CapabilityDescriptor,
  ConstraintCandidateSummary,
  DeliveryReceipt,
  PersonalConstraintResult,
  Protocol,
  ProtocolPhase,
  QualificationClaim,
  ReadinessInputs,
  SovereigntySnapshot,
} from "@/lib/api";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const apiMock = vi.hoisted(() => ({
  protocols: vi.fn(),
  getStreamToken: vi.fn(),
  constraintCandidates: vi.fn(),
  capabilities: vi.fn(),
  visualCalibrations: vi.fn(),
  privacySovereignty: vi.fn(),
  qualification: vi.fn(),
  readinessInputs: vi.fn(),
  compileRegisteredConstraints: vi.fn(),
  createDeliveryReceipt: vi.fn(),
  appendDeliveryEvent: vi.fn(),
  createSessionHistory: vi.fn(),
  evidenceGraphsForDelivery: vi.fn(),
}));
const authState = vi.hoisted(() => ({
  user: { id: "1", email: "a@b.c", display_name: "Tester" } as
    | { id: string; email: string; display_name: string }
    | null,
  hydrated: true,
}));

const playerMock = vi.hoisted(() => ({
  src: null as string | null,
  onTimeUpdate: undefined as ((t: number) => void) | undefined,
  onEnded: undefined as (() => void) | undefined,
  onPlay: undefined as (() => void) | undefined,
  onStop: undefined as (() => void) | undefined,
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: authState.user, hydrated: authState.hydrated, logout: vi.fn() }),
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/components/AudioPlayer", () => ({
  AudioPlayer: ({
    src,
    onTimeUpdate,
    onEnded,
    onPlay,
    onStop,
  }: {
    src: string | null;
    autoPlay?: boolean;
    onTimeUpdate?: (t: number) => void;
    onEnded?: () => void;
    onPlay?: () => void;
    onStop?: () => void;
  }) => {
    playerMock.src = src;
    playerMock.onTimeUpdate = onTimeUpdate;
    playerMock.onEnded = onEnded;
    playerMock.onPlay = onPlay;
    playerMock.onStop = onStop;
    return <div data-testid="player">{src}</div>;
  },
}));
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, api: apiMock };
});

import SessionPage from "./page";
import { QUALITY_PRESETS } from "@/lib/generators";

function phase(
  name: string,
  minutes: number,
  carrier: number,
  beat: number,
  description = "",
): ProtocolPhase {
  return {
    name,
    phase_type: "main",
    duration_minutes: minutes,
    description,
    frequencies: {
      carrier_hz: carrier,
      beat_hz: beat,
      modulation_depth: 0.5,
      pan_frequency: 0.1,
      volume: 0.7,
    },
    transition_time_seconds: 30,
  };
}

const FOCUS: Protocol = {
  id: "deep_focus",
  template_sha256: "b".repeat(64),
  name: "Deep Focus & Flow",
  category: "focus",
  difficulty: "intermediate",
  total_duration_minutes: 60,
  popularity_score: 92,
  phases: [
    phase("Warm-up", 10, 200, 10, "Alpha ramp"),
    phase("Flow", 40, 220, 18, "Beta focus"),
    phase("Cooldown", 10, 210, 10, "Alpha return"),
  ],
};

const NAP: Protocol = {
  id: "power_nap",
  name: "Power Nap",
  category: "sleep",
  difficulty: "beginner",
  total_duration_minutes: 20,
  popularity_score: 70,
  phases: [phase("Drop", 20, 285, 2.5, "Delta")],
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
  body_and_sensory_profile: {
    profile_id: "profile.1",
    current_revision: 1,
    revisions: [],
  },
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
  routes: [
    {
      channel_id: "audio.main",
      modality_id: "audio_air",
      site_id: "ears",
      actuator_id: "audio.out",
      physical_channel_ids: ["left", "right"],
    },
  ],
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
      ],
    },
  },
};

const RECEIPT: DeliveryReceipt = {
  receipt_id: "delivery.1",
  ir_id: "ir.audio.1",
  ir_digest: `sha256:${"e".repeat(64)}`,
  expected_channel_ids: ["audio.main"],
  event_count: 1,
  events: [],
  reconciliation: { status: "partial", channels: [] },
};

/** Drive the shared player's time callback the way real playback would. */
function seek(seconds: number) {
  if (!playerMock.onTimeUpdate) throw new Error("player not mounted");
  act(() => playerMock.onTimeUpdate?.(seconds));
}

beforeEach(() => {
  localStorage.clear();
  router.replace.mockReset();
  playerMock.src = null;
  playerMock.onTimeUpdate = undefined;
  playerMock.onEnded = undefined;
  playerMock.onPlay = undefined;
  playerMock.onStop = undefined;
  authState.user = { id: "1", email: "a@b.c", display_name: "Tester" };
  authState.hydrated = true;
  apiMock.protocols.mockReset().mockResolvedValue({ protocols: [FOCUS, NAP], total: 2 });
  apiMock.getStreamToken.mockReset().mockResolvedValue({
    token: "t",
    url: "/api/v1/stream/audio?token=t",
    expires_in: 21600,
    content_type: "audio/wav",
  });
  apiMock.constraintCandidates.mockReset().mockResolvedValue([]);
  apiMock.capabilities.mockReset().mockResolvedValue([]);
  apiMock.visualCalibrations.mockReset().mockResolvedValue([]);
  apiMock.privacySovereignty.mockReset().mockResolvedValue({
    ...SOVEREIGNTY,
    body_and_sensory_profile: null,
    context_profile: null,
  });
  apiMock.qualification.mockReset().mockResolvedValue(QUALIFICATION);
  apiMock.readinessInputs.mockReset().mockResolvedValue(READINESS);
  apiMock.compileRegisteredConstraints.mockReset().mockResolvedValue(COMPILED);
  apiMock.createDeliveryReceipt.mockReset().mockResolvedValue({
    ...RECEIPT,
    event_count: 0,
  });
  apiMock.appendDeliveryEvent.mockReset().mockResolvedValue(RECEIPT);
  apiMock.createSessionHistory.mockReset().mockResolvedValue({
    history_id: "history.1",
  });
  apiMock.evidenceGraphsForDelivery.mockReset().mockResolvedValue([]);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("SessionPage", () => {
  it("redirects to /login when there is no user", () => {
    authState.user = null;
    render(<SessionPage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("waits for hydration before redirecting an unresolved session", () => {
    authState.user = null;
    authState.hydrated = false;
    render(<SessionPage />);
    expect(router.replace).not.toHaveBeenCalled();
    expect(screen.getByText("Loading…")).toBeInTheDocument();
  });

  it("sorts protocols by popularity and shows the engine's target band", async () => {
    render(<SessionPage />);
    const high = await screen.findByText("Deep Focus & Flow");
    const low = screen.getByText("Power Nap");
    expect(
      high.compareDocumentPosition(low) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // Target (longest) phase of FOCUS is the 40-min Beta flow.
    expect(screen.getByText("18 Hz beat · 220 Hz carrier")).toBeInTheDocument();
  });

  it("renders a full multi-phase session at the default length on selection", async () => {
    const user = userEvent.setup();
    render(<SessionPage />);
    await user.click(await screen.findByRole("button", { name: /Deep Focus & Flow/ }));
    expect(apiMock.getStreamToken).toHaveBeenCalledWith(
      "deep_focus",
      300,
      { sample_rate: 44100, bit_depth: 16 },
      expect.any(AbortSignal),
    );
    // At t=0 the first phase is active; the player shows it with the clock.
    expect(await screen.findByText(/Warm-up · 0:00 \/ 5:00/)).toBeInTheDocument();
  });

  it("locks rendering to a current consumer-output adaptation profile", async () => {
    localStorage.setItem(
      "fluctara_consumer_output_profile_v1",
      JSON.stringify({
        schema_version: "fluctara.consumer-output-profile.v1",
        profile_id: "output.current",
        revision: 4,
        adaptation_state: "adapted",
        playback_allowed: true,
        render_sample_rate_hz: 48000,
        render_bit_depth: 24,
        retest_after_ms: Date.now() + 300000,
      }),
    );
    const user = userEvent.setup();
    render(<SessionPage />);
    const quality = await screen.findByLabelText("Quality");
    await waitFor(() => expect(quality).toHaveValue("High"));
    expect(quality).toBeDisabled();
    expect(screen.getByText(/Output profile adapted · revision 4/)).toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: /Deep Focus & Flow/ }));
    expect(apiMock.getStreamToken).toHaveBeenCalledWith(
      "deep_focus",
      300,
      { sample_rate: 48000, bit_depth: 24 },
      expect.any(AbortSignal),
    );
  });

  it("blocks independent playback after a disconnected output profile", async () => {
    localStorage.setItem(
      "fluctara_consumer_output_profile_v1",
      JSON.stringify({
        schema_version: "fluctara.consumer-output-profile.v1",
        profile_id: "output.disconnected",
        revision: 5,
        adaptation_state: "blocked",
        playback_allowed: false,
        render_sample_rate_hz: null,
        render_bit_depth: null,
        retest_after_ms: Date.now() + 300000,
      }),
    );
    const user = userEvent.setup();
    render(<SessionPage />);
    await screen.findByText(/Output profile blocked · revision 5/);
    await user.click(await screen.findByRole("button", { name: /Deep Focus & Flow/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "last detected audio route disconnected",
    );
    expect(apiMock.getStreamToken).not.toHaveBeenCalled();
  });

  it("parks the clock at full length when playback ends", async () => {
    const user = userEvent.setup();
    render(<SessionPage />);
    await user.click(await screen.findByRole("button", { name: /Deep Focus & Flow/ }));
    expect(await screen.findByText(/Warm-up · 0:00/)).toBeInTheDocument();
    act(() => playerMock.onEnded?.());
    // The final phase stays active with the clock parked at the full length.
    expect(await screen.findByText(/Cooldown · 5:00 \/ 5:00/)).toBeInTheDocument();
  });

  it("advances the active phase and clock as playback progresses", async () => {
    const user = userEvent.setup();
    render(<SessionPage />);
    await user.click(await screen.findByRole("button", { name: /Deep Focus & Flow/ }));
    // FOCUS at 5 min: phase boundaries 50 s / 250 s / 300 s. 100 s → "Flow".
    seek(100);
    expect(await screen.findByText(/Flow · 1:40 \/ 5:00/)).toBeInTheDocument();
    const flowRow = screen.getByText("Flow").closest("li");
    expect(flowRow).toHaveAttribute("aria-current", "step");
  });

  it("uses the chosen session length for the render duration", async () => {
    const user = userEvent.setup();
    render(<SessionPage />);
    await user.click(await screen.findByRole("button", { name: "2 min" }));
    await user.click(await screen.findByRole("button", { name: /Deep Focus & Flow/ }));
    expect(apiMock.getStreamToken).toHaveBeenCalledWith(
      "deep_focus",
      120,
      { sample_rate: 44100, bit_depth: 16 },
      expect.any(AbortSignal),
    );
  });

  it("renders the full natural length when 'Full' is chosen", async () => {
    const user = userEvent.setup();
    render(<SessionPage />);
    await user.click(await screen.findByRole("button", { name: "Full" }));
    await user.click(await screen.findByRole("button", { name: /Deep Focus & Flow/ }));
    // FOCUS natural length is 60 minutes → 3600 s.
    expect(apiMock.getStreamToken).toHaveBeenCalledWith(
      "deep_focus",
      3600,
      { sample_rate: 44100, bit_depth: 16 },
      expect.any(AbortSignal),
    );
    expect(await screen.findByText(/Warm-up · 0:00 \/ 60:00/)).toBeInTheDocument();
  });

  it("renders at the selected audio quality", async () => {
    const user = userEvent.setup();
    render(<SessionPage />);
    await user.selectOptions(await screen.findByLabelText("Quality"), "Max");
    await user.click(await screen.findByRole("button", { name: /Deep Focus & Flow/ }));
    expect(apiMock.getStreamToken).toHaveBeenCalledWith(
      "deep_focus",
      300,
      { sample_rate: 192000, bit_depth: 32 },
      expect.any(AbortSignal),
    );
  });

  it("shows the phase plan with scaled per-phase durations", async () => {
    const user = userEvent.setup();
    render(<SessionPage />);
    await user.click(await screen.findByRole("button", { name: /Deep Focus & Flow/ }));
    expect(await screen.findByText("Flow")).toBeInTheDocument();
    // 10/60 of a 5-min session → 50 s (Warm-up + Cooldown); 40/60 → 3.3 min.
    expect(screen.getAllByText("50 s")).toHaveLength(2);
    expect(screen.getByText("3.3 min")).toBeInTheDocument();
  });

  it("formats whole-minute phase durations without decimals", async () => {
    apiMock.protocols.mockResolvedValue({
      protocols: [
        {
          ...NAP,
          total_duration_minutes: 10,
          phases: [phase("A", 5, 200, 6), phase("B", 5, 200, 6)],
        },
      ],
      total: 1,
    });
    const user = userEvent.setup();
    render(<SessionPage />);
    await user.click(await screen.findByRole("button", { name: "2 min" }));
    await user.click(await screen.findByRole("button", { name: /Power Nap/ }));
    // 5/10 of a 2-min session → exactly 1 min for both phases.
    expect(await screen.findAllByText("1 min")).toHaveLength(2);
  });

  it("guards against a zero total duration", async () => {
    apiMock.protocols.mockResolvedValue({
      protocols: [{ ...NAP, total_duration_minutes: 0 }],
      total: 1,
    });
    const user = userEvent.setup();
    render(<SessionPage />);
    await user.click(await screen.findByRole("button", { name: /Power Nap/ }));
    expect(await screen.findByText("0 s")).toBeInTheDocument();
  });

  it("shows an em dash band for a protocol with no phases", async () => {
    apiMock.protocols.mockResolvedValue({
      protocols: [{ ...NAP, phases: [] }],
      total: 1,
    });
    render(<SessionPage />);
    expect(await screen.findByText("—")).toBeInTheDocument();
  });

  it("shows an error when protocols fail to load", async () => {
    apiMock.protocols.mockRejectedValue(new Error("protocols down"));
    render(<SessionPage />);
    expect(await screen.findByText("protocols down")).toBeInTheDocument();
  });

  it("recovers when a failed protocol request is retried", async () => {
    apiMock.protocols
      .mockRejectedValueOnce(new Error("protocols down"))
      .mockResolvedValueOnce({ protocols: [FOCUS], total: 1 });
    const user = userEvent.setup();
    render(<SessionPage />);
    await user.click(await screen.findByRole("button", { name: "Retry protocols" }));
    expect(await screen.findByText("Deep Focus & Flow")).toBeInTheDocument();
    expect(apiMock.protocols).toHaveBeenCalledTimes(2);
  });

  it("shows an error when audio generation fails", async () => {
    apiMock.getStreamToken.mockRejectedValue(
      new Error("Invalid or expired token"),
    );
    const user = userEvent.setup();
    render(<SessionPage />);
    await user.click(await screen.findByRole("button", { name: /Deep Focus & Flow/ }));
    expect(await screen.findByText(/Invalid or expired token/)).toBeInTheDocument();
  });

  it("cancels in-flight preparation and ignores its late response", async () => {
    let requestSignal: AbortSignal | undefined;
    let resolveStream: ((value: {
      token: string;
      url: string;
      expires_in: number;
      content_type: string;
    }) => void) | undefined;
    apiMock.getStreamToken.mockImplementationOnce(
      (
        _protocolId: string,
        _duration: number,
        _quality: unknown,
        signal: AbortSignal,
      ) => {
        requestSignal = signal;
        return new Promise((resolve) => {
          resolveStream = resolve;
        });
      },
    );
    const user = userEvent.setup();
    render(<SessionPage />);
    await user.click(await screen.findByRole("button", { name: /Deep Focus & Flow/ }));
    await user.click(screen.getByRole("button", { name: "Cancel preparation" }));
    expect(requestSignal?.aborted).toBe(true);
    expect(screen.queryByRole("button", { name: "Cancel preparation" })).not.toBeInTheDocument();

    await act(async () => {
      resolveStream?.({
        token: "late",
        url: "/api/v1/stream/audio?token=late",
        expires_in: 21600,
        content_type: "audio/wav",
      });
    });
    expect(screen.queryByTestId("player")).not.toBeInTheDocument();
  });

  it("hands the signed stream URL to the shared player", async () => {
    const user = userEvent.setup();
    render(<SessionPage />);
    await user.click(await screen.findByRole("button", { name: /Deep Focus & Flow/ }));
    const player = await screen.findByTestId("player");
    expect(player).toHaveTextContent("/api/v1/stream/audio?token=t");
  });

  it("swaps the stream when another protocol is selected", async () => {
    const user = userEvent.setup();
    render(<SessionPage />);
    await user.click(await screen.findByRole("button", { name: /Deep Focus & Flow/ }));
    expect(await screen.findByText(/Warm-up · 0:00/)).toBeInTheDocument();
    expect(apiMock.getStreamToken).toHaveBeenLastCalledWith(
      "deep_focus",
      300,
      { sample_rate: 44100, bit_depth: 16 },
      expect.any(AbortSignal),
    );
    await user.click(screen.getByRole("button", { name: /Power Nap/ }));
    expect(apiMock.getStreamToken).toHaveBeenLastCalledWith(
      "power_nap",
      300,
      { sample_rate: 44100, bit_depth: 16 },
      expect.any(AbortSignal),
    );
    expect(screen.getByTestId("player")).toBeInTheDocument();
  });

  it("compiles registered identities, reconciles delivery, and keeps stop local", async () => {
    apiMock.constraintCandidates.mockResolvedValue([CANDIDATE]);
    apiMock.capabilities.mockResolvedValue([CAPABILITY]);
    apiMock.privacySovereignty.mockResolvedValue(SOVEREIGNTY);
    apiMock.appendDeliveryEvent
      .mockResolvedValueOnce(RECEIPT)
      .mockRejectedValueOnce(new Error("network down"));
    const user = userEvent.setup();
    render(<SessionPage />);

    await user.click(await screen.findByRole("button", { name: "Compile current setup" }));
    expect(apiMock.compileRegisteredConstraints).toHaveBeenCalledWith(
      expect.objectContaining({
        candidate_ids: ["candidate.audio"],
        expected_profile_revision: 1,
        context_revision: 1,
      }),
    );
    expect(await screen.findByText("Compiled route")).toBeInTheDocument();
    expect(screen.getByText(/Receipt partial · 1 events/)).toBeInTheDocument();
    expect(await screen.findByText(/Saved as an original record/)).toBeInTheDocument();
    expect(apiMock.createSessionHistory).toHaveBeenCalledWith(
      expect.objectContaining({
        receipt_id: "delivery.1",
        expected_constraint_sha256: COMPILED.constraint_sha256,
        expected_ir_sha256: COMPILED.compilation.ir_sha256,
      }),
    );
    expect(screen.getByRole("heading", { name: "What happened" })).toBeInTheDocument();
    expect(screen.getByText(/No evidence graph currently links this receipt/)).toBeInTheDocument();
    expect(screen.getByText(/1 server-custodied checkpoint is not included/)).toBeInTheDocument();
    expect(apiMock.evidenceGraphsForDelivery).toHaveBeenCalledWith("delivery.1");

    act(() => playerMock.onStop?.());
    expect(screen.getByText("Stopped locally.")).toBeInTheDocument();
    expect(
      await screen.findByText("The session is stopped locally; the receipt update failed."),
    ).toBeInTheDocument();
  });

  it("keeps compilation truth separate when receipt custody is unavailable", async () => {
    apiMock.constraintCandidates.mockResolvedValue([CANDIDATE]);
    apiMock.capabilities.mockResolvedValue([CAPABILITY]);
    apiMock.privacySovereignty.mockResolvedValue(SOVEREIGNTY);
    apiMock.createDeliveryReceipt.mockRejectedValue(new Error("receipt offline"));
    const user = userEvent.setup();
    render(<SessionPage />);

    await user.click(await screen.findByRole("button", { name: "Compile current setup" }));
    expect(await screen.findByText("Compiled route")).toBeInTheDocument();
    expect(screen.getByText(/route compiled, but its server receipt/i)).toBeInTheDocument();
    act(() => playerMock.onPlay?.());
    expect(screen.getByText("Playing locally; no server receipt is available.")).toBeInTheDocument();
    expect(screen.getByText("Local playback is not confirmed by a server receipt.")).toBeInTheDocument();
  });

  it("keeps receipt custody separate when history retention is unavailable", async () => {
    apiMock.constraintCandidates.mockResolvedValue([CANDIDATE]);
    apiMock.capabilities.mockResolvedValue([CAPABILITY]);
    apiMock.privacySovereignty.mockResolvedValue(SOVEREIGNTY);
    apiMock.createSessionHistory.mockRejectedValue(new Error("history unavailable"));
    const user = userEvent.setup();
    render(<SessionPage />);

    await user.click(await screen.findByRole("button", { name: "Compile current setup" }));
    expect(await screen.findByText("Compiled route")).toBeInTheDocument();
    expect(screen.getByText(/Receipt partial · 1 events/)).toBeInTheDocument();
    expect(
      screen.getByText("The receipt exists, but this session could not be added to history."),
    ).toBeInTheDocument();
  });

  it("abandons the first request when the same protocol is played twice", async () => {
    const signals: AbortSignal[] = [];
    let releaseFirst:
      | ((value: {
          token: string;
          url: string;
          expires_in: number;
          content_type: string;
        }) => void)
      | undefined;
    apiMock.getStreamToken
      .mockImplementationOnce(
        (
          _protocolId: string,
          _duration: number,
          _quality: unknown,
          signal: AbortSignal,
        ) => {
          signals.push(signal);
          return new Promise((resolve) => {
            releaseFirst = resolve;
          });
        },
      )
      .mockImplementationOnce(
        (
          _protocolId: string,
          _duration: number,
          _quality: unknown,
          signal: AbortSignal,
        ) => {
          signals.push(signal);
          return Promise.resolve({
            token: "second",
            url: "/api/v1/stream/audio?token=second",
            expires_in: 21600,
            content_type: "audio/wav",
          });
        },
      );
    const user = userEvent.setup();
    render(<SessionPage />);

    const focus = await screen.findByRole("button", { name: /Deep Focus & Flow/ });
    await user.click(focus);
    await user.click(focus);

    expect(apiMock.getStreamToken).toHaveBeenCalledTimes(2);
    expect(signals[0]?.aborted).toBe(true);
    expect(signals[1]?.aborted).toBe(false);
    const player = await screen.findByTestId("player");
    expect(player).toHaveTextContent("/api/v1/stream/audio?token=second");

    await act(async () => {
      releaseFirst?.({
        token: "first",
        url: "/api/v1/stream/audio?token=first",
        expires_in: 21600,
        content_type: "audio/wav",
      });
    });
    expect(screen.getByTestId("player")).toHaveTextContent(
      "/api/v1/stream/audio?token=second",
    );
    expect(screen.queryAllByTestId("player")).toHaveLength(1);
  });

  it("rebinds playback custody to the account that is signed in", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<SessionPage />);
    await user.click(await screen.findByRole("button", { name: /Deep Focus & Flow/ }));
    expect(await screen.findByTestId("player")).toBeInTheDocument();

    authState.user = { id: "2", email: "d@e.f", display_name: "Second" };
    rerender(<SessionPage />);

    expect(router.replace).not.toHaveBeenCalled();
    expect(screen.getByTestId("player")).toHaveTextContent(
      "/api/v1/stream/audio?token=t",
    );
  });

  it("keeps the cockpit honest when compilation itself fails", async () => {
    apiMock.constraintCandidates.mockResolvedValue([CANDIDATE]);
    apiMock.capabilities.mockResolvedValue([CAPABILITY]);
    apiMock.privacySovereignty.mockResolvedValue(SOVEREIGNTY);
    apiMock.compileRegisteredConstraints.mockRejectedValue(
      new Error("compiler refused the registered identity"),
    );
    const user = userEvent.setup();
    render(<SessionPage />);

    await user.click(await screen.findByRole("button", { name: "Compile current setup" }));

    expect(
      await screen.findByText(/compiler refused the registered identity/),
    ).toBeInTheDocument();
    expect(screen.queryByText("Compiled route")).not.toBeInTheDocument();
    // The delivery status line lives inside the compiled-route panel, so a failed
    // compilation leaves "Compilation unavailable" set in state and unrendered. The
    // cockpit error above is the only thing the user is told. Characterised, not fixed:
    // ARC-01 may not change user-visible behaviour.
    expect(screen.queryByText("Compilation unavailable")).not.toBeInTheDocument();
    expect(apiMock.createDeliveryReceipt).not.toHaveBeenCalled();
    expect(apiMock.createSessionHistory).not.toHaveBeenCalled();
  });

  it("tracks a seek backwards and parks the clock when playback ends", async () => {
    const user = userEvent.setup();
    render(<SessionPage />);
    await user.click(await screen.findByRole("button", { name: /Deep Focus & Flow/ }));
    await screen.findByTestId("player");

    seek(150);
    expect(screen.getByText(/Flow · 2:30/)).toBeInTheDocument();
    seek(10);
    expect(screen.getByText(/Warm-up · 0:10/)).toBeInTheDocument();

    act(() => playerMock.onEnded?.());
    expect(screen.getByText(/Cooldown · 5:00/)).toBeInTheDocument();
  });

  it("discards the compiled route when another approved setup is chosen", async () => {
    const second: ConstraintCandidateSummary = {
      ...CANDIDATE,
      candidate_id: "candidate.second",
      display_name: "Second setup",
    };
    apiMock.constraintCandidates.mockResolvedValue([CANDIDATE, second]);
    apiMock.capabilities.mockResolvedValue([CAPABILITY]);
    apiMock.privacySovereignty.mockResolvedValue(SOVEREIGNTY);
    const user = userEvent.setup();
    render(<SessionPage />);

    await user.click(await screen.findByRole("button", { name: "Compile current setup" }));
    expect(await screen.findByText("Compiled route")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Second setup" }));
    expect(screen.queryByText("Compiled route")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Second setup" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("falls back to conservative rendering when a stored profile matches no preset", async () => {
    localStorage.setItem(
      "fluctara_consumer_output_profile_v1",
      JSON.stringify({
        schema_version: "fluctara.consumer-output-profile.v1",
        profile_id: "output.exotic",
        revision: 9,
        adaptation_state: "adapted",
        playback_allowed: true,
        render_sample_rate_hz: 96000,
        render_bit_depth: 32,
        retest_after_ms: Date.now() + 300000,
      }),
    );
    const user = userEvent.setup();
    render(<SessionPage />);
    const quality = await screen.findByLabelText("Quality");
    await waitFor(() => expect(screen.getByText(/revision 9/)).toBeInTheDocument());
    expect(quality).toHaveValue(QUALITY_PRESETS[0].label);
    await user.click(await screen.findByRole("button", { name: /Deep Focus & Flow/ }));
    expect(apiMock.getStreamToken).toHaveBeenCalledWith(
      "deep_focus",
      300,
      { sample_rate: QUALITY_PRESETS[0].sample_rate, bit_depth: QUALITY_PRESETS[0].bit_depth },
      expect.any(AbortSignal),
    );
  });

  it("presents a setup whose qualification could not be read as unqualified", async () => {
    apiMock.constraintCandidates.mockResolvedValue([CANDIDATE]);
    apiMock.capabilities.mockResolvedValue([CAPABILITY]);
    apiMock.privacySovereignty.mockResolvedValue(SOVEREIGNTY);
    apiMock.qualification.mockRejectedValue(new Error("claim unavailable"));
    render(<SessionPage />);
    expect(await screen.findByText("Setup is not qualified")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Compile current setup" })).toBeDisabled();
  });

  it("refuses local playback when the catalogue digest drifts", async () => {
    apiMock.constraintCandidates.mockResolvedValue([CANDIDATE]);
    apiMock.capabilities.mockResolvedValue([CAPABILITY]);
    apiMock.privacySovereignty.mockResolvedValue(SOVEREIGNTY);
    apiMock.protocols.mockResolvedValue({
      protocols: [{ ...FOCUS, template_sha256: "f".repeat(64) }],
      total: 1,
    });
    const user = userEvent.setup();
    render(<SessionPage />);

    await user.click(await screen.findByRole("button", { name: "Compile current setup" }));
    expect(await screen.findByText("Compiled route")).toBeInTheDocument();
    expect(
      screen.getByText(/local playback no longer matches the approved package asset/i),
    ).toBeInTheDocument();
    expect(screen.getByText("Compiled; local playback is unavailable.")).toBeInTheDocument();
    expect(apiMock.getStreamToken).not.toHaveBeenCalled();
  });
});
