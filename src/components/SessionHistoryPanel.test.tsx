// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Public-surface tests for session history and recovery
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  SessionHistoryComparison,
  SessionHistoryEntry,
  SessionHistoryReplay,
} from "@/lib/api";

const apiMock = vi.hoisted(() => ({
  sessionHistory: vi.fn(),
  compareSessionHistory: vi.fn(),
  replaySessionHistory: vi.fn(),
  annotateSessionHistory: vi.fn(),
  deleteSessionHistory: vi.fn(),
  syncSessionHistory: vi.fn(),
  exportSessionHistory: vi.fn(),
}));

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, api: apiMock };
});

import { SessionHistoryPanel } from "./SessionHistoryPanel";

function entry(id: string, version: string, revision = 1): SessionHistoryEntry {
  return {
    history_id: id,
    revision,
    data_label: "original",
    programme_id: "programme.focus",
    programme_version: version,
    profile_revision: 3,
    context_revision: 5,
    candidate_id: "candidate.audio",
    device_id: "device.audio",
    capability_revision: 7,
    qualification_id: "qualification.audio",
    qualification_version: 2,
    receipt_id: `receipt.${id}`,
    receipt_status: "complete",
    constraint_sha256: "c".repeat(64),
    ir_sha256: "e".repeat(64),
    compile_at: "2026-08-12T12:00:00Z",
    created_at: "2026-08-12T12:00:01Z",
    updated_at: "2026-08-12T12:00:01Z",
    annotations: [],
    annotation_history: [],
    replay: { eligible: true, reasons: [] },
    association_boundary: "retrospective_association_not_efficacy_proof",
  };
}

const FIRST = entry("history.1", "1.0.0");
const SECOND = entry("history.2", "1.1.0");

const COMPARISON: SessionHistoryComparison = {
  left_history_id: FIRST.history_id,
  right_history_id: SECOND.history_id,
  differences: [{ field: "programme_version", left: "1.0.0", right: "1.1.0" }],
  shared_annotations: 0,
  conclusion: "comparison_only_no_causal_inference",
};

const REPLAY: SessionHistoryReplay = {
  source_history_id: FIRST.history_id,
  data_label: "reconstructed",
  exact_match: true,
  execution_started: false,
  result: {
    schema: "fluctara.personal-constraint-result.v1",
    selected_candidate_id: "candidate.audio",
    programme_id: "programme.focus",
    programme_version: "1.0.0",
    profile_revision: 3,
    context_revision: 5,
    capability_id: "device.audio",
    capability_revision: 7,
    qualification_id: "qualification.audio",
    qualification_version: 2,
    compile_at: "2026-08-12T12:00:00Z",
    constraint_sha256: "c".repeat(64),
    modalities: ["audio_air"],
    routes: [],
    duration_ns: 1,
    substitutions: [],
    calibration_requirements: [],
    warnings: [],
    explanation: [],
    compilation: {
      package_sha256: "a".repeat(64),
      inputs_sha256: "d".repeat(64),
      ir_sha256: "e".repeat(64),
      ir: { ir_id: "ir.1", timing: { duration_ns: 1 }, channels: [] },
    },
  },
};

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(globalThis.crypto, "randomUUID").mockReturnValue(
    "00000000-0000-4000-8000-000000000001",
  );
  apiMock.sessionHistory.mockReset().mockResolvedValue({
    items: [FIRST, SECOND],
    next_cursor: null,
  });
  apiMock.compareSessionHistory.mockReset().mockResolvedValue(COMPARISON);
  apiMock.replaySessionHistory.mockReset().mockResolvedValue(REPLAY);
  apiMock.annotateSessionHistory.mockReset();
  apiMock.deleteSessionHistory.mockReset().mockResolvedValue({ deleted: true });
  apiMock.syncSessionHistory.mockReset();
  apiMock.exportSessionHistory.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("SessionHistoryPanel", () => {
  it("labels retained originals and separates comparison from safe reconstruction", async () => {
    const user = userEvent.setup();
    render(<SessionHistoryPanel />);

    expect(await screen.findAllByText("Original record")).toHaveLength(2);
    const selectors = screen.getAllByRole("checkbox", { name: "Select for comparison" });
    await user.click(selectors[0]);
    await user.click(selectors[1]);
    await user.click(screen.getByRole("button", { name: "Compare two selected records" }));

    expect(await screen.findByText(/programme version: 1.0.0/)).toBeInTheDocument();
    expect(screen.getByText(/does not show which setting caused an outcome/)).toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: "Reconstruct safely" })[0]);
    expect(await screen.findByText(/Reconstructed — not replayed through a device/)).toBeInTheDocument();
    expect(screen.getByText(/No playback or physical output started/)).toBeInTheDocument();
  });

  it("queues a network-failed observation and applies its durable sync acknowledgement", async () => {
    apiMock.annotateSessionHistory.mockRejectedValue(new TypeError("Failed to fetch"));
    apiMock.syncSessionHistory.mockResolvedValue({
      acknowledgements: [
        {
          operation_id: "history-operation-1-00000000-0000-4000-8000-000000000001",
          status: "applied",
          history_id: FIRST.history_id,
          revision: 2,
          detail: "applied",
        },
      ],
      page: { items: [entry(FIRST.history_id, "1.0.0", 2), SECOND], next_cursor: null },
    });
    vi.spyOn(Date, "now").mockReturnValue(1);
    const user = userEvent.setup();
    render(<SessionHistoryPanel />);

    await screen.findAllByText("Original record");
    await user.click(screen.getAllByRole("button", { name: "Add observation" })[0]);
    await user.type(screen.getByLabelText("Observation"), "Headache after the session");
    await user.click(screen.getByRole("button", { name: "Save observation" }));

    const sync = await screen.findByRole("button", { name: "Sync 1 offline change" });
    await user.click(sync);
    await waitFor(() => expect(apiMock.syncSessionHistory).toHaveBeenCalledOnce());
    expect(screen.queryByRole("button", { name: "Sync 1 offline change" })).not.toBeInTheDocument();
  });

  it("requires explicit confirmation before redacting a retained record", async () => {
    const user = userEvent.setup();
    render(<SessionHistoryPanel />);

    await screen.findAllByText("Original record");
    await user.click(screen.getAllByRole("button", { name: "Delete history" })[0]);
    expect(screen.getByRole("alertdialog")).toHaveTextContent(/separate retention controls/);
    await user.click(screen.getByRole("button", { name: "Confirm deletion" }));

    await waitFor(() => expect(apiMock.deleteSessionHistory).toHaveBeenCalledOnce());
    expect(screen.getAllByText("Original record")).toHaveLength(1);
  });
});
