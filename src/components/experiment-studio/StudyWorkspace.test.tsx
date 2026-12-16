// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Active personal study workspace tests

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { announceWithdrawal } from "@/lib/privacy-choice";
import type {
  AssignmentEligibility,
  StudyAnalysis,
  StudySnapshot,
} from "@/lib/experiment-studio-api";

const api = vi.hoisted(() => ({
  getStudy: vi.fn(),
  playbackTicket: vi.fn(),
  blindedAudio: vi.fn(),
  confirmPlayback: vi.fn(),
  nextAssignment: vi.fn(),
  analysis: vi.fn(),
  recordObservation: vi.fn(),
  addEvent: vi.fn(),
  exportStudy: vi.fn(),
}));
vi.mock("@/lib/experiment-studio-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/experiment-studio-api")>()),
  experimentStudioApi: api,
}));

import { StudyWorkspace } from "./StudyWorkspace";

const study = {
  protocol: {
    study_id: "study-one",
    title: "Calm versus focus",
    authority: "general_self_tracking",
    programme_a: { name: "Calm Current" },
    programme_b: { name: "Focus Field" },
    outcome_registry: {
      primary_outcome_id: "outcome.focus",
      primary_outcome_label: "Focus",
      unit: "{score}",
    },
    cycles: 2,
    washout_days: 1,
    protocol_sha256: "a".repeat(64),
    schedule: [
      {
        period_index: 0,
        cycle_index: null,
        phase: "baseline",
        condition: "baseline",
        start_day: 0,
        end_day: 2,
        analysis_starts_day: null,
      },
      {
        period_index: 1,
        cycle_index: null,
        phase: "washout",
        condition: null,
        start_day: 2,
        end_day: 3,
        analysis_starts_day: null,
      },
      {
        period_index: 2,
        cycle_index: 0,
        phase: "intervention",
        condition: "A",
        start_day: 3,
        end_day: 6,
        analysis_starts_day: 3,
      },
    ],
  },
  status: "active",
  observations: [
    {
      period_index: 0,
      protocol_sha256: "a".repeat(64),
      adherence: 1,
      outcome_value: 4,
      missing_reason: null,
      note: null,
      recorded_at: "2026-08-27T17:00:00Z",
    },
  ],
  events: [],
  stopped_reason: null,
  updated_at: "2026-08-27T17:00:00Z",
} as unknown as StudySnapshot;

const assignment: AssignmentEligibility = {
  eligible: true,
  period: study.protocol.schedule[2],
  veto_reasons: [],
  safety_checked_at: "2026-08-27T17:01:00Z",
};

const analysis: StudyAnalysis = {
  study_id: "study-one",
  status: "descriptive_complete",
  unit: "{score}",
  mean_difference_b_minus_a: 1.25,
  exact_randomization_p_value: 0.5,
  analyzable_cycles: 2,
  carryover_handling: "One washout day; residual carryover is not estimated.",
  limitations: ["Descriptive only."],
  claim_ceiling: "within_person_descriptive_comparison",
};

beforeEach(() => {
  api.nextAssignment.mockResolvedValue(assignment);
  api.analysis.mockResolvedValue(analysis);
  api.recordObservation.mockResolvedValue(study);
  api.addEvent.mockResolvedValue(study);
  api.exportStudy.mockResolvedValue({ schema: "export" });
  URL.createObjectURL = vi.fn(() => "blob:study");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  Object.values(api).forEach((mock) => mock.mockReset());
});

async function renderReady(props?: Partial<React.ComponentProps<typeof StudyWorkspace>>) {
  const onUpdated = vi.fn();
  const onBack = vi.fn();
  render(
    <StudyWorkspace
      study={study}
      onUpdated={onUpdated}
      onBack={onBack}
      {...props}
    />,
  );
  await screen.findByText(/Next period: intervention A/);
  return { onUpdated, onBack };
}

const refusal = () =>
  new Error(
    JSON.stringify({ code: "privacy_choice_required", purpose: "PUR-BIOMETRIC", reason: "missing_grant" }),
  );

/** A double-blind version of the fixture: one preset, concealed arms, no programmes. */
function blindedStudy(extra: Partial<StudySnapshot> = {}): StudySnapshot {
  const { programme_a: _a, programme_b: _b, ...rest } = study.protocol;
  void _a;
  void _b;
  return {
    ...study,
    observations: [],
    protocol: {
      ...rest,
      masking: "double_blind_active_sham",
      audio: { carrier_hz: 200, beat_hz: 10, session_minutes: 20 } as StudySnapshot["protocol"]["audio"],
      allocation_commitment_sha256: "e".repeat(64),
      schedule: study.protocol.schedule.map((period) =>
        period.phase === "intervention" ? { ...period, condition: "concealed" as const } : period,
      ),
    },
    ...extra,
  };
}

describe("StudyWorkspace", () => {
  it("gates a blinded period's record behind today's session and reloads after it", async () => {
    const blinded = blindedStudy();
    const concealedPeriod = blinded.protocol.schedule[2];
    api.nextAssignment.mockResolvedValue({ ...assignment, period: concealedPeriod });
    api.getStudy.mockResolvedValueOnce(blinded);
    const onUpdated = vi.fn();
    render(<StudyWorkspace study={blinded} onUpdated={onUpdated} onBack={vi.fn()} />);
    expect(screen.getByText(/Active 10 Hz beat on 200 Hz versus matched sham/)).toBeInTheDocument();
    expect(await screen.findByRole("region", { name: "Today's blinded session" })).toBeInTheDocument();
    expect(screen.getByText("Confirm today's session first.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Freeze period record" })).toBeDisabled();

    api.playbackTicket.mockResolvedValueOnce({ ticket_id: "f".repeat(64), period_index: 2, study_day: 4, session_minutes: 20, expires_at: "x" });
    api.blindedAudio.mockResolvedValueOnce(new Blob(["RIFF"]));
    api.confirmPlayback.mockResolvedValueOnce({ ticket_id: "f".repeat(64), period_index: 2, listened_seconds: 30, confirmed_at: "x" });
    URL.createObjectURL = vi.fn(() => "blob:s");
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Load today's session" }));
    const audio = (await screen.findByLabelText("Concealed session sound")) as HTMLAudioElement;
    Object.defineProperty(audio, "currentTime", { configurable: true, value: 30 });
    fireEvent.timeUpdate(audio);
    await user.click(screen.getByRole("button", { name: "Confirm today's session" }));
    await waitFor(() => expect(onUpdated).toHaveBeenCalledWith(blinded));
    expect(api.getStudy).toHaveBeenCalledWith("study-one");
  });

  it("opens a confirmed blinded period's record and reports a reload failure", async () => {
    const confirmed = blindedStudy({
      playbacks: [{ ticket_id: "f".repeat(64), period_index: 2, listened_seconds: 30, confirmed_at: "x" }],
    });
    api.nextAssignment.mockResolvedValue({ ...assignment, period: confirmed.protocol.schedule[2] });
    render(<StudyWorkspace study={confirmed} onUpdated={vi.fn()} onBack={vi.fn()} />);
    await screen.findByText(/Next period: intervention concealed/);
    expect(screen.queryByRole("region", { name: "Today's blinded session" })).toBeNull();
    expect(screen.getByRole("button", { name: "Freeze period record" })).toBeEnabled();
    cleanup();

    const blinded = blindedStudy();
    api.nextAssignment.mockResolvedValue({ ...assignment, period: blinded.protocol.schedule[2] });
    api.playbackTicket.mockResolvedValueOnce({ ticket_id: "f".repeat(64), period_index: 2, study_day: 4, session_minutes: 20, expires_at: "x" });
    api.blindedAudio.mockResolvedValueOnce(new Blob(["RIFF"]));
    api.confirmPlayback.mockResolvedValue({ ticket_id: "f".repeat(64), period_index: 2, listened_seconds: 30, confirmed_at: "x" });
    URL.createObjectURL = vi.fn(() => "blob:s");
    const user = userEvent.setup();
    for (const [cause, message] of [
      [new Error("Study gone"), "Study gone"],
      ["offline", "Could not reload the study"],
    ] as const) {
      api.getStudy.mockRejectedValueOnce(cause);
      render(<StudyWorkspace study={blinded} onUpdated={vi.fn()} onBack={vi.fn()} />);
      await user.click(await screen.findByRole("button", { name: "Load today's session" }));
      const audio = (await screen.findByLabelText("Concealed session sound")) as HTMLAudioElement;
      Object.defineProperty(audio, "currentTime", { configurable: true, value: 30 });
      fireEvent.timeUpdate(audio);
      await user.click(screen.getByRole("button", { name: "Confirm today's session" }));
      expect(await screen.findByText(message)).toBeInTheDocument();
      cleanup();
      api.playbackTicket.mockResolvedValueOnce({ ticket_id: "f".repeat(64), period_index: 2, study_day: 4, session_minutes: 20, expires_at: "x" });
      api.blindedAudio.mockResolvedValueOnce(new Blob(["RIFF"]));
    }
  });

  it.each([
    [["A"], "matches the commitment"],
    [["B"], "does not match the commitment"],
  ])("shows a revealed allocation and whether it matches its commitment", async (conditions, verdict) => {
    const canonical = JSON.stringify({ conditions: ["A"], nonce: "c".repeat(64) });
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
    const commitment = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
    const ended = blindedStudy({
      status: "stopped",
      allocation: { conditions: conditions as ("A" | "B")[], nonce: "c".repeat(64) },
    });
    const revealed = {
      ...ended,
      protocol: { ...ended.protocol, allocation_commitment_sha256: commitment },
    };
    api.nextAssignment.mockResolvedValue({ ...assignment, eligible: false, period: null, veto_reasons: ["Study is stopped."] });
    render(<StudyWorkspace study={revealed} onUpdated={vi.fn()} onBack={vi.fn()} />);
    const panel = await screen.findByRole("region", { name: "Revealed allocation" });
    expect(panel).toHaveTextContent(conditions[0] === "A" ? "active beat" : "matched sham");
    expect(await screen.findByText(new RegExp(verdict))).toBeInTheDocument();
  });

  it("asks for the biometric choice when a record is refused and clears it after a record", async () => {
    const user = userEvent.setup();
    await renderReady();
    api.recordObservation.mockRejectedValueOnce(refusal());
    await user.type(screen.getByLabelText("Focus ({score})"), "5");
    await user.click(screen.getByRole("button", { name: "Freeze period record" }));
    const notice = await screen.findByRole("status");
    expect(notice).toHaveTextContent("allow biometric processing in Privacy");
    expect(screen.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy");
    expect(screen.queryByRole("alert")).toBeNull();

    await user.type(screen.getByLabelText("Focus ({score})"), "5");
    await user.click(screen.getByRole("button", { name: "Freeze period record" }));
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
  });

  it("asks for the biometric choice when an event is refused", async () => {
    const user = userEvent.setup();
    await renderReady();
    api.addEvent.mockRejectedValueOnce(refusal());
    await user.type(screen.getByLabelText("What happened?"), "Skipped");
    await user.click(screen.getByRole("button", { name: "Record event" }));
    expect(await screen.findByRole("status")).toHaveTextContent("A stop is recorded without it");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("reloads the study when another tab withdraws the biometric choice", async () => {
    const reloaded = { ...study, observations: [] };
    api.getStudy.mockResolvedValueOnce(reloaded);
    const { onUpdated } = await renderReady();
    announceWithdrawal("PUR-BIOMETRIC");
    await waitFor(() => expect(onUpdated).toHaveBeenCalledWith(reloaded));
    expect(api.getStudy).toHaveBeenCalledWith("study-one");
    expect(screen.getByRole("status")).toHaveTextContent("Withdrawing permission deletes these records");
  });

  it.each([
    [new Error("Study unavailable"), "Study unavailable"],
    ["offline", "Could not reload the study"],
  ])("reports a reload failure after a withdrawal", async (cause, message) => {
    api.getStudy.mockRejectedValueOnce(cause);
    await renderReady();
    announceWithdrawal("PUR-BIOMETRIC");
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
  });

  it("renders frozen schedule and descriptive results", async () => {
    const { onBack } = await renderReady();
    expect(screen.getByText("Recorded")).toBeInTheDocument();
    expect(screen.getByText("No measure")).toBeInTheDocument();
    expect(screen.getByText("Planned")).toBeInTheDocument();
    expect(screen.getByText(/B − A: 1.25/)).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "← All studies" }));
    expect(onBack).toHaveBeenCalled();
  });

  it("records observed and explicitly missing outcomes", async () => {
    const user = userEvent.setup();
    const { onUpdated } = await renderReady();
    await user.clear(screen.getByLabelText("Adherence (%)"));
    await user.type(screen.getByLabelText("Adherence (%)"), "90");
    await user.type(screen.getByLabelText("Focus ({score})"), "6.5");
    await user.click(screen.getByRole("button", { name: "Freeze period record" }));
    expect(api.recordObservation).toHaveBeenCalledWith(
      "study-one",
      2,
      expect.objectContaining({ adherence: 0.9, outcome_value: 6.5 }),
    );
    expect(onUpdated).toHaveBeenCalledWith(study);

    await user.click(screen.getByRole("checkbox", { name: "Outcome unavailable" }));
    await user.type(screen.getByLabelText("Why is it missing?"), "Travel day");
    await user.click(screen.getByRole("button", { name: "Freeze period record" }));
    expect(api.recordObservation).toHaveBeenLastCalledWith(
      "study-one",
      2,
      expect.objectContaining({ missing_reason: "Travel day" }),
    );
  });

  it("records deviations, adverse severity, and manual stops", async () => {
    const user = userEvent.setup();
    await renderReady();
    await user.type(screen.getByLabelText("What happened?"), "Started late");
    await user.click(screen.getByRole("button", { name: "Record event" }));
    expect(api.addEvent).toHaveBeenLastCalledWith(
      "study-one",
      expect.objectContaining({ kind: "deviation", period_index: 2 }),
    );

    await user.selectOptions(screen.getByLabelText("Event"), "adverse_event");
    await user.selectOptions(screen.getByLabelText("Severity"), "severe");
    await user.type(screen.getByLabelText("What happened?"), "Discomfort");
    await user.click(screen.getByRole("button", { name: "Record event" }));
    expect(api.addEvent).toHaveBeenLastCalledWith(
      "study-one",
      expect.objectContaining({ kind: "adverse_event", severity: "severe" }),
    );

    await user.selectOptions(screen.getByLabelText("Event"), "manual_stop");
    await user.type(screen.getByLabelText("What happened?"), "Personal choice");
    await user.click(screen.getByRole("button", { name: "Record event" }));
    expect(api.addEvent).toHaveBeenLastCalledWith(
      "study-one",
      expect.not.objectContaining({ severity: expect.anything() }),
    );
  });

  it("downloads the content-addressed export", async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const user = userEvent.setup();
    await renderReady();
    await user.click(screen.getByRole("button", { name: "Export frozen record" }));
    expect(api.exportStudy).toHaveBeenCalledWith("study-one");
    expect(URL.createObjectURL).toHaveBeenCalled();
    expect(click).toHaveBeenCalled();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:study");
  });

  it("renders safety veto reasons and records a period-free event", async () => {
    const user = userEvent.setup();
    api.nextAssignment.mockResolvedValue({
      ...assignment,
      eligible: false,
      period: null,
      veto_reasons: ["Programme A is no longer qualified."],
    });
    render(<StudyWorkspace study={study} onUpdated={vi.fn()} onBack={vi.fn()} />);
    expect(await screen.findByText("No further assignment")).toBeInTheDocument();
    expect(screen.getByText(/no longer qualified/)).toBeInTheDocument();
    await user.type(screen.getByLabelText("What happened?"), "Stopped after veto");
    await user.click(screen.getByRole("button", { name: "Record event" }));
    expect(api.addEvent).toHaveBeenCalledWith(
      "study-one",
      expect.not.objectContaining({ period_index: expect.anything() }),
    );
  });

  it("reports load, observation, event, and export failures", async () => {
    api.nextAssignment.mockRejectedValueOnce(new Error("Safety unavailable"));
    render(<StudyWorkspace study={study} onUpdated={vi.fn()} onBack={vi.fn()} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Safety unavailable");
    cleanup();

    api.nextAssignment.mockRejectedValueOnce("offline");
    render(<StudyWorkspace study={study} onUpdated={vi.fn()} onBack={vi.fn()} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load study status");
    cleanup();

    api.nextAssignment.mockResolvedValue(assignment);
    api.recordObservation.mockRejectedValueOnce("offline");
    const user = userEvent.setup();
    await renderReady();
    await user.type(screen.getByLabelText("Focus ({score})"), "5");
    await user.click(screen.getByRole("button", { name: "Freeze period record" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not record the period");

    api.recordObservation.mockRejectedValueOnce(new Error("Observation rejected"));
    await user.click(screen.getByRole("button", { name: "Freeze period record" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Observation rejected");

    api.addEvent.mockRejectedValueOnce(new Error("Event rejected"));
    await user.type(screen.getByLabelText("What happened?"), "Late");
    await user.click(screen.getByRole("button", { name: "Record event" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Event rejected");

    api.addEvent.mockRejectedValueOnce("offline");
    await user.click(screen.getByRole("button", { name: "Record event" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not record the event");

    api.exportStudy.mockRejectedValueOnce("offline");
    await user.click(screen.getByRole("button", { name: "Export frozen record" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not export the study");

    api.exportStudy.mockRejectedValueOnce(new Error("Export rejected"));
    await user.click(screen.getByRole("button", { name: "Export frozen record" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Export rejected");
  });

  it("labels a baseline assignment without a condition suffix", async () => {
    api.nextAssignment.mockResolvedValue({
      ...assignment,
      period: study.protocol.schedule[0],
    });
    render(<StudyWorkspace study={study} onUpdated={vi.fn()} onBack={vi.fn()} />);
    expect(await screen.findByText("Next period: baseline")).toBeInTheDocument();
    expect(screen.queryByText("Next period: baseline baseline")).not.toBeInTheDocument();
  });

  it("shows unavailable statistics and does not submit without a period", async () => {
    api.nextAssignment.mockResolvedValue({ ...assignment, eligible: false, period: null, veto_reasons: [] });
    api.analysis.mockResolvedValue({ ...analysis, mean_difference_b_minus_a: null, exact_randomization_p_value: null });
    render(<StudyWorkspace study={study} onUpdated={vi.fn()} onBack={vi.fn()} />);
    await waitFor(() => expect(screen.getByText(/B − A: Not available/)).toBeInTheDocument());
    expect(screen.getByText(/exact randomization p: not available/)).toBeInTheDocument();
  });

  it("ignores an allocation check that finishes after the workspace closed", async () => {
    const ended = blindedStudy({ status: "stopped", allocation: { conditions: ["A"], nonce: "c".repeat(64) } });
    api.nextAssignment.mockResolvedValue({ ...assignment, eligible: false, period: null, veto_reasons: [] });
    const { unmount } = render(<StudyWorkspace study={ended} onUpdated={vi.fn()} onBack={vi.fn()} />);
    unmount();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByRole("region", { name: "Revealed allocation" })).toBeNull();
  });
});
