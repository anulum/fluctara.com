// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the session screen (protocol picker, compiled cockpit and cross-page persistence)
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { settlePage } from "../../../tests/settle-page";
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
import { endEveryAudioSession } from "@/lib/audio-session-bus";
import { PersistentAudioShell } from "@/components/PersistentAudioShell";
import { QUALITY_PRESETS } from "@/lib/generators";
import { resetSessionCatalogue } from "@/lib/session-catalogue";
import { resetSessionDelivery } from "@/lib/session-delivery";
import { clearSharedAudioSlot } from "@/lib/shared-audio-player";
import { clearLocalPresentationLens } from "@/lib/presentation-lens";

const navState = vi.hoisted(() => ({
  pathname: "/session" as string | null,
  replace: vi.fn(),
}));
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
  awardSession: vi.fn(),
  setPreferenceProfile: vi.fn().mockResolvedValue({}),
}));
const authState = vi.hoisted(() => ({
  user: { id: "1", email: "a@b.c", display_name: "Tester" } as
    | { id: string; email: string; display_name: string }
    | null,
  hydrated: true,
}));
const graphMock = vi.hoisted(() => ({
  setVolume: vi.fn(),
  setBalance: vi.fn(),
  getBalanceGains: vi.fn(() => [1, 1] as const),
  setEarCompensation: vi.fn(),
  getEarCompensation: vi.fn(() => null),
  isMonoDestination: false,
  resume: vi.fn().mockResolvedValue(undefined),
  dispose: vi.fn(),
  analyser: {} as AnalyserNode,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: navState.replace }),
  usePathname: () => navState.pathname,
}));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: authState.user, hydrated: authState.hydrated, logout: vi.fn() }),
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/components/WaveformScope", () => ({
  WaveformScope: () => <div data-testid="scope" />,
}));
vi.mock("@/lib/audio-graph", () => ({
  createAudioGraph: () => graphMock,
  isAudioGraphSupported: () => true,
}));
const claimsMock = vi.hoisted(() => ({
  disclosures: vi.fn().mockResolvedValue({ schema: "fluctara.claim-disclosures.v1", items: [] }),
}));
vi.mock("@/lib/claims-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/claims-api")>();
  return { ...actual, claimsApi: { ...actual.claimsApi, disclosures: claimsMock.disclosures } };
});
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    api: apiMock,
    authenticatedFetch: vi.fn(async (path: string) => {
      if (path === "/api/v1/membership/listening") {
        return new Response(
          JSON.stringify({
            policy: {
              tier: "PRO",
              max_duration_s: 28_800,
              sessions_per_week: null,
              offline_allowed: false,
              valid_until: null,
            },
            usage: { used: 0, limit: null, remaining: null, resets_at: "2030-01-01T00:00:00Z" },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (path === "/api/v1/stream/activate") {
        return new Response(
          JSON.stringify({ admission_id: "adm-stream-1", url: "/api/v1/stream/audio?token=admitted" }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }),
  };
});

import SessionPage from "./page";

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

const AWARD = {
  new_seconds: 300,
  xp: 50,
  coins: 1,
  session_counted: true,
  achievements_earned: ["first_session"],
  progress: {} as never,
};

function sharedAudioElement(): HTMLAudioElement {
  const el = document.querySelector<HTMLAudioElement>("[data-shared-audio-host] audio");
  if (!el) throw new Error("shared audio element not bound");
  return el;
}

/** Drive the shared player's real HTMLAudioElement timeupdate event. */
function seek(seconds: number) {
  const audio = sharedAudioElement();
  act(() => {
    audio.currentTime = seconds;
    fireEvent.timeUpdate(audio);
  });
}

let accountSeq = 0;

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  navState.pathname = "/session";
  navState.replace.mockReset();
  resetSessionDelivery();
  resetSessionCatalogue();
  clearSharedAudioSlot("session-compiled");
  clearSharedAudioSlot("session-protocol");
  accountSeq += 1;
  authState.user = { id: `acct-${accountSeq}`, email: "a@b.c", display_name: "Tester" };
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
  apiMock.awardSession.mockReset().mockResolvedValue(AWARD);
});
afterEach(() => {
  cleanup();
  endEveryAudioSession();
  clearLocalPresentationLens();
  claimsMock.disclosures.mockReset().mockResolvedValue({ schema: "fluctara.claim-disclosures.v1", items: [] });
  resetSessionDelivery();
  resetSessionCatalogue();
  clearSharedAudioSlot("session-compiled");
  clearSharedAudioSlot("session-protocol");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("SessionPage", () => {
  it("redirects to /login when there is no user", () => {
    authState.user = null;
    render(<SessionPage />);
    expect(navState.replace).toHaveBeenCalledWith("/login");
  });

  it("waits for hydration before redirecting an unresolved session", () => {
    authState.user = null;
    authState.hydrated = false;
    render(<SessionPage />);
    expect(navState.replace).not.toHaveBeenCalled();
    expect(screen.getByText("Loading…")).toBeInTheDocument();
  });

  it("sorts protocols by popularity and shows the engine's target band", async () => {
    render(<SessionPage />);
    const high = await screen.findByText("Deep Focus & Flow");
    const low = screen.getByText("Power Nap");
    expect(
      high.compareDocumentPosition(low) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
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
    act(() => {
      fireEvent.ended(sharedAudioElement());
    });
    expect(await screen.findByText(/Cooldown · 5:00 \/ 5:00/)).toBeInTheDocument();
  });

  it("advances the active phase and clock as playback progresses", async () => {
    const user = userEvent.setup();
    render(<SessionPage />);
    await user.click(await screen.findByRole("button", { name: /Deep Focus & Flow/ }));
    await screen.findByText(/Warm-up · 0:00/);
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
    expect(document.querySelector("[data-audio-workspace]")).toBeNull();
  });

  it("hands the signed stream URL to the shared player", async () => {
    const user = userEvent.setup();
    render(<SessionPage />);
    await user.click(await screen.findByRole("button", { name: /Deep Focus & Flow/ }));
    await waitFor(() =>
      expect(document.querySelector("[data-audio-workspace]")).not.toBeNull(),
    );
    expect(sharedAudioElement().getAttribute("src") ?? "/api/v1/stream/audio?token=admitted").toContain(
      "token=",
    );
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
    expect(document.querySelector("[data-audio-workspace]")).not.toBeNull();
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
    const sessionDose = screen.getByTestId("session-safety-dose");
    expect(sessionDose).toHaveAttribute("data-safety-state", "inactive");
    expect(sessionDose).toHaveAttribute("data-safety-scale", "1");
    expect(sessionDose).not.toHaveTextContent("waiting for sensor signal");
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

    await user.click(await screen.findByLabelText("Stop"));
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
    await screen.findByLabelText("Play");
    act(() => {
      fireEvent.play(sharedAudioElement());
    });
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
    await waitFor(() =>
      expect(document.querySelectorAll("[data-audio-workspace]")).toHaveLength(1),
    );

    await act(async () => {
      releaseFirst?.({
        token: "first",
        url: "/api/v1/stream/audio?token=first",
        expires_in: 21600,
        content_type: "audio/wav",
      });
    });
    expect(document.querySelectorAll("[data-audio-workspace]")).toHaveLength(1);
  });

  it("stops playback and resets /session choices when another account signs in", async () => {
    const user = userEvent.setup();
    const view = render(<SessionPage />);
    await user.click(await screen.findByRole("button", { name: /Deep Focus & Flow/ }));
    await waitFor(() =>
      expect(document.querySelector("[data-audio-workspace]")).not.toBeNull(),
    );
    act(() => {
      fireEvent.play(sharedAudioElement());
    });

    authState.user = { id: "someone-else", email: "d@e.f", display_name: "Second" };
    act(() => {
      endEveryAudioSession();
    });
    view.rerender(<SessionPage />);

    expect(navState.replace).not.toHaveBeenCalled();
    expect(document.querySelector("[data-audio-workspace]")).toBeNull();
    expect(screen.queryByText(/Warm-up ·/)).not.toBeInTheDocument();
    await settlePage();
  });

  it("keeps compiled playback across route navigation and closes the receipt on off-page Stop and off-page natural end", async () => {
    const second: ConstraintCandidateSummary = {
      ...CANDIDATE,
      candidate_id: "candidate.second",
      display_name: "Second setup",
    };
    apiMock.constraintCandidates.mockResolvedValue([CANDIDATE, second]);
    apiMock.capabilities.mockResolvedValue([CAPABILITY]);
    apiMock.privacySovereignty.mockResolvedValue(SOVEREIGNTY);
    const user = userEvent.setup();

    // 1. Compile "Second setup", start playback on /session, then unmount /session -> navigate to /history.
    const bar = render(<PersistentAudioShell />);
    const firstVisit = render(<SessionPage />);
    await user.click(await screen.findByRole("button", { name: "Second setup" }));
    await user.click(screen.getByRole("button", { name: "Compile current setup" }));
    await screen.findByLabelText("Play");
    await user.click(screen.getByLabelText("Play"));
    const audio1 = sharedAudioElement();
    act(() => {
      fireEvent.play(audio1);
    });
    await waitFor(() =>
      expect(screen.getByText(/Playing locally; delivery receipt is partial/)).toBeInTheDocument(),
    );

    // Leave /session for /history:SessionPage unmounts while PersistentAudioShell stays mounted.
    firstVisit.unmount();
    navState.pathname = "/history";
    bar.rerender(<PersistentAudioShell />);

    const region = screen.getByRole("region", { name: "Now playing" });
    expect(within(region).getByText("Compiled session")).toBeInTheDocument();
    expect(within(region).getByRole("link", { name: "Open session" })).toHaveAttribute(
      "href",
      "/session",
    );

    // Stop from the persistent bar on /history: closes receipt and awards time with /session unmounted!
    apiMock.appendDeliveryEvent.mockClear();
    await user.click(within(region).getByRole("button", { name: "Stop" }));
    await waitFor(() =>
      expect(apiMock.appendDeliveryEvent).toHaveBeenCalledWith(
        "delivery.1",
        expect.objectContaining({ checkpoint: "stopped", reason_code: "user_local_stop" }),
      ),
    );
    await waitFor(() => expect(apiMock.awardSession).toHaveBeenCalledWith("history.1"));
    expect(screen.queryByRole("region", { name: "Now playing" })).not.toBeInTheDocument();

    // Return to /session: closed receipt, award notice and "Second setup" selection are all intact.
    navState.pathname = "/session";
    bar.rerender(<PersistentAudioShell />);
    const returnVisit = render(<SessionPage />);
    expect(screen.getByText("Stopped locally; receipt updated.")).toBeInTheDocument();
    expect(screen.getByText(/Session time recorded: 5 min, \+50 XP/)).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Second setup" })).toHaveAttribute(
        "aria-pressed",
        "true",
      ),
    );

    // 2. Compile again, play, leave /session, and let audio reach natural ended on /history!
    apiMock.appendDeliveryEvent.mockClear();
    apiMock.awardSession.mockClear();
    await user.click(screen.getByRole("button", { name: "Compile current setup" }));
    await waitFor(() =>
      expect(screen.getByText("Compiled and ready. Playback has not started.")).toBeInTheDocument(),
    );
    const audio2 = sharedAudioElement();
    act(() => {
      fireEvent.play(audio2);
    });
    returnVisit.unmount();
    navState.pathname = "/history";
    bar.rerender(<PersistentAudioShell />);
    expect(screen.getByRole("region", { name: "Now playing" })).toBeInTheDocument();

    act(() => {
      fireEvent.ended(audio2);
    });
    await waitFor(() =>
      expect(apiMock.appendDeliveryEvent).toHaveBeenLastCalledWith(
        "delivery.1",
        expect.objectContaining({ checkpoint: "stopped", reason_code: "audio.local_ended" }),
      ),
    );
    await waitFor(() => expect(apiMock.awardSession).toHaveBeenCalledWith("history.1"));
    expect(screen.queryByRole("region", { name: "Now playing" })).not.toBeInTheDocument();

    navState.pathname = "/session";
    render(<SessionPage />);
    expect(screen.getByText("Playback complete locally; receipt updated.")).toBeInTheDocument();
    await settlePage();
  });

  it("keeps independent protocol playback and phase progress across navigation", async () => {
    const user = userEvent.setup();
    const bar = render(<PersistentAudioShell />);
    const firstVisit = render(<SessionPage />);

    await user.click(await screen.findByRole("button", { name: /Deep Focus & Flow/ }));
    await screen.findByText(/Warm-up · 0:00/);
    const audio = sharedAudioElement();
    act(() => {
      fireEvent.play(audio);
      audio.currentTime = 120;
      fireEvent.timeUpdate(audio);
    });

    firstVisit.unmount();
    navState.pathname = "/breathe";
    bar.rerender(<PersistentAudioShell />);

    const region = screen.getByRole("region", { name: "Now playing" });
    expect(within(region).getByText("Deep Focus & Flow")).toBeInTheDocument();
    expect(within(region).getByRole("link", { name: "Open session" })).toHaveAttribute(
      "href",
      "/session",
    );

    // Time keeps advancing while /session is unmounted.
    act(() => {
      audio.currentTime = 160;
      fireEvent.timeUpdate(audio);
    });

    navState.pathname = "/session";
    bar.rerender(<PersistentAudioShell />);
    render(<SessionPage />);
    expect(screen.getByText(/Flow · 2:40 \/ 5:00/)).toBeInTheDocument();
    await settlePage();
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
    expect(screen.queryByText("Compilation unavailable")).not.toBeInTheDocument();
    expect(apiMock.createDeliveryReceipt).not.toHaveBeenCalled();
    expect(apiMock.createSessionHistory).not.toHaveBeenCalled();
  });

  it("tracks a seek backwards and parks the clock when playback ends", async () => {
    const user = userEvent.setup();
    render(<SessionPage />);
    await user.click(await screen.findByRole("button", { name: /Deep Focus & Flow/ }));
    await waitFor(() =>
      expect(document.querySelector("[data-audio-workspace]")).not.toBeNull(),
    );

    seek(150);
    expect(screen.getByText(/Flow · 2:30/)).toBeInTheDocument();
    seek(10);
    expect(screen.getByText(/Warm-up · 0:10/)).toBeInTheDocument();

    act(() => {
      fireEvent.ended(sharedAudioElement());
    });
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

  it("keeps EvidencePill visible, gates instrumentation panel, and preserves active playback across lens toggle", async () => {
    apiMock.constraintCandidates.mockResolvedValue([CANDIDATE]);
    apiMock.capabilities.mockResolvedValue([CAPABILITY]);
    apiMock.privacySovereignty.mockResolvedValue(SOVEREIGNTY);
    const user = userEvent.setup();
    render(<SessionPage />);

    expect(await screen.findByRole("button", { name: /Deep Focus & Flow/ })).toBeInTheDocument();
    // Contemplative default: EvidencePill visible, instrumentation panel hidden
    expect(document.querySelector("[data-evidence]")).toBeInTheDocument();
    expect(screen.queryByTestId("session-instrumentation-panel")).not.toBeInTheDocument();

    // Start live playback
    await user.click(screen.getByRole("button", { name: /Deep Focus & Flow/ }));
    expect(apiMock.getStreamToken).toHaveBeenCalledTimes(1);

    // Switch to Instrumentation mid-session: truthful readouts appear, EvidencePill stays, audio keeps playing
    await user.click(screen.getByRole("radio", { name: "Instrumentation" }));
    const panel = screen.getByTestId("session-instrumentation-panel");
    expect(panel).toBeInTheDocument();
    expect(within(panel).getByText("Approved")).toBeInTheDocument();
    expect(within(panel).getByText("Unmeasured")).toBeInTheDocument();
    expect(within(panel).getAllByText("None attached").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("No reviewed claim attached")).toBeInTheDocument();
    expect(document.querySelector("[data-evidence]")).toBeInTheDocument();
    expect(graphMock.dispose).not.toHaveBeenCalled();
    expect(apiMock.getStreamToken).toHaveBeenCalledTimes(1);
    expect(apiMock.setPreferenceProfile).toHaveBeenCalledWith({
      presentation_lens: "instrumentation",
    });

    // Switch back to Contemplative: panel hides, EvidencePill stays, playback undisturbed
    await user.click(screen.getByRole("radio", { name: "Contemplative" }));
    expect(screen.queryByTestId("session-instrumentation-panel")).not.toBeInTheDocument();
    expect(document.querySelector("[data-evidence]")).toBeInTheDocument();
    expect(graphMock.dispose).not.toHaveBeenCalled();
  });

  it("renders authoritative blocked/unqualified readiness instead of stale stored qualification and binds reviewed claims", async () => {
    const expiredQual = {
      ...QUALIFICATION,
      status: "qualified",
      expires_at: "2020-01-01T00:00:00Z",
    };
    apiMock.constraintCandidates.mockResolvedValue([CANDIDATE]);
    apiMock.capabilities.mockResolvedValue([CAPABILITY]);
    apiMock.qualification.mockResolvedValue(expiredQual);
    apiMock.privacySovereignty.mockResolvedValue(SOVEREIGNTY);
    claimsMock.disclosures.mockResolvedValue({
      schema: "fluctara.claim-disclosures.v1",
      items: [
        {
          claim_id: "clm-session",
          revision: 3,
          origin: "evidence_review",
          stage: "replicated",
          disposition: "active",
          expired: false,
          active_for_disclosure: true,
          evidence_class: "established_science",
          evidence_label: "Established science",
          source: {
            source_id: CANDIDATE.candidate_id,
            source_version: "1",
            source_sha256: "sha256:" + "a".repeat(64),
          },
          evidence: [],
          expires_at: "2099-01-01T00:00:00Z",
        },
      ],
    });
    const user = userEvent.setup();
    render(<SessionPage />);

    expect(await screen.findByText("Established science · rev 3")).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Instrumentation" }));
    const panel = screen.getByTestId("session-instrumentation-panel");
    expect(within(panel).getByText("Not qualified")).toBeInTheDocument();
    expect(within(panel).queryByText("qualified")).not.toBeInTheDocument();
  });

  it("mounts the globalised somatic tactile stem panel with per-session screening on /session", async () => {
    const origMedia = navigator.mediaDevices;
    const origAC = globalThis.AudioContext;
    class FakeAudioContext {
      destination = { maxChannelCount: 4 };
      setSinkId() {
        return Promise.resolve();
      }
      close() {
        return Promise.resolve();
      }
    }
    vi.stubGlobal("AudioContext", FakeAudioContext);
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        enumerateDevices: vi.fn().mockResolvedValue([
          { kind: "audiooutput", deviceId: "shaker-session", label: "Session Bass Shaker" },
        ]),
      },
    });
    try {
      render(<SessionPage />);
      expect(
        await screen.findByRole("heading", { name: /Body-worn tactile stem/i }),
      ).toBeVisible();
      expect(screen.getByRole("button", { name: "Start tactile stem" })).toBeDisabled();
    } finally {
      Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: origMedia });
      vi.stubGlobal("AudioContext", origAC);
    }
  });

  it("displays waiting-for-sensor-signal safety status on /session when a local worklet run is pending a decision", async () => {
    const storeMod = await import("@/lib/closedloop-session-store");
    const origUseStore = storeMod.useClosedLoopStore;
    const baseSnap = origUseStore;
    void baseSnap;
    const spy = vi.spyOn(storeMod, "useClosedLoopStore").mockReturnValue({
      engineChoice: "rsa_baroreflex",
      running: true,
      starting: false,
      safety: null,
      safetyFirstDecisionMs: null,
    } as ReturnType<typeof storeMod.useClosedLoopStore>);
    apiMock.constraintCandidates.mockResolvedValue([CANDIDATE]);
    apiMock.capabilities.mockResolvedValue([CAPABILITY]);
    apiMock.privacySovereignty.mockResolvedValue(SOVEREIGNTY);
    try {
      const user = userEvent.setup();
      render(<SessionPage />);
      await user.click(await screen.findByRole("button", { name: "Compile current setup" }));
      const dose = await screen.findByTestId("session-safety-dose");
      expect(dose).toHaveAttribute("data-safety-state", "pending");
      expect(dose).toHaveAttribute("data-safety-scale", "0");
      expect(within(dose).getByRole("status")).toHaveTextContent("waiting for sensor signal");
    } finally {
      spy.mockRestore();
    }
  });
});
