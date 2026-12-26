// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Public-surface tests for session history and recovery
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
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

import { clearHistoryQueues } from "@/lib/history-offline-queue";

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

const DISCARDED =
  "An observation you were writing was not kept in this browser because local notes were cleared or the account changed. Check the record and add it again if it is missing.";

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
  Object.defineProperty(navigator, "locks", { configurable: true, value: { request: async (_name: string, action: () => unknown) => action() } });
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
  Reflect.deleteProperty(navigator, "locks");
});

describe("SessionHistoryPanel", () => {
  it("labels retained originals and separates comparison from safe reconstruction", async () => {
    const user = userEvent.setup();
    render(<SessionHistoryPanel ownerId="history-owner" />);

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

  it.each([null, "existing-owner-device"])("queues a failed observation and applies its acknowledgement with device %s", async (device) => {
    if (device) localStorage.setItem("fluctara.session-history.device.v2:history-owner", device);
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
    render(<SessionHistoryPanel ownerId="history-owner" />);

    await screen.findAllByText("Original record");
    await user.click(screen.getAllByRole("button", { name: "Add observation" })[0]);
    await user.type(screen.getByLabelText("Observation"), "Headache after the session");
    await user.click(screen.getByRole("button", { name: "Save observation" }));

    const sync = await screen.findByRole("button", { name: "Sync 1 offline change" });
    await user.click(sync);
    await waitFor(() => expect(apiMock.syncSessionHistory).toHaveBeenCalledOnce());
    expect(screen.queryByRole("button", { name: "Sync 1 offline change" })).not.toBeInTheDocument();
  });

  it.each(["{", "{}"])("keeps history usable when retained queue is invalid: %s", async (value) => {
    localStorage.setItem("fluctara.session-history.offline.v2:history-owner", value);
    render(<SessionHistoryPanel ownerId="history-owner" />);
    await screen.findAllByText("Original record");
    expect(screen.queryByRole("button", { name: "Sync 1 offline change" })).not.toBeInTheDocument();
    expect(apiMock.syncSessionHistory).not.toHaveBeenCalled();
  });

  it.each([
    [1, "1 older record is kept beyond the history your plan shows. The export includes it."],
    [3, "3 older records are kept beyond the history your plan shows. The export includes them."],
  ])("says that %i older records are kept, not lost", async (older_entries, sentence) => {
    apiMock.sessionHistory.mockResolvedValue({
      items: [FIRST], next_cursor: null, shown_since: "2026-12-19T00:00:00Z", older_entries,
    });
    render(<SessionHistoryPanel ownerId="history-owner" />);
    const link = await screen.findByRole("link", { name: "Compare the plans" });
    expect(link).toHaveAttribute("href", "/membership");
    expect(link.parentElement).toHaveTextContent(sentence);
  });

  it("retains an offline edit for its original owner without offering it after an account switch", async () => {
    apiMock.annotateSessionHistory.mockRejectedValue(new TypeError("Failed to fetch"));
    const user = userEvent.setup();
    const view = render(<SessionHistoryPanel ownerId="owner-a" />);
    await screen.findAllByText("Original record");
    await user.click(screen.getAllByRole("button", { name: "Add observation" })[0]);
    await user.type(screen.getByLabelText("Observation"), "Owner A private note");
    await user.click(screen.getByRole("button", { name: "Save observation" }));
    await screen.findByRole("button", { name: "Sync 1 offline change" });

    view.rerender(<SessionHistoryPanel ownerId="owner-b" />);
    await screen.findAllByText("Original record");
    expect(screen.queryByRole("button", { name: "Sync 1 offline change" })).not.toBeInTheDocument();
    expect(apiMock.syncSessionHistory).not.toHaveBeenCalled();

    view.rerender(<SessionHistoryPanel ownerId="owner-a" />);
    expect(await screen.findByRole("button", { name: "Sync 1 offline change" })).toBeVisible();
  });

  it("discards a delayed pre-clear failure and permits a new post-clear observation", async () => {
    let fail!: (error: Error) => void;
    apiMock.annotateSessionHistory.mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject; }));
    const user = userEvent.setup();
    render(<SessionHistoryPanel ownerId="history-owner" />);
    await screen.findAllByText("Original record");
    await user.click(screen.getAllByRole("button", { name: "Add observation" })[0]);
    await user.type(screen.getByLabelText("Observation"), "Before clear");
    await user.click(screen.getByRole("button", { name: "Save observation" }));
    await act(async () => { await clearHistoryQueues(); });
    await act(async () => { fail(new TypeError("Failed to fetch")); });
    expect(localStorage.getItem("fluctara.session-history.offline.v2:history-owner")).toBeNull();
    expect(screen.queryByRole("button", { name: "Sync 1 offline change" })).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(DISCARDED);
    apiMock.annotateSessionHistory.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await screen.findAllByText("Original record");
    await user.click(screen.getAllByRole("button", { name: "Add observation" })[0]);
    await user.type(screen.getByLabelText("Observation"), "After clear");
    await user.click(screen.getByRole("button", { name: "Save observation" }));
    expect(await screen.findByRole("button", { name: "Sync 1 offline change" })).toBeVisible();
    expect(localStorage.getItem("fluctara.session-history.offline.v2:history-owner")).toContain("After clear");
    expect(localStorage.getItem("fluctara.session-history.offline.v2:history-owner")).not.toContain("Before clear");
  });

  it("tells the person when clearing notes in another tab discards an observation being written", async () => {
    const user = userEvent.setup();
    render(<SessionHistoryPanel ownerId="history-owner" />);
    await screen.findAllByText("Original record");
    await user.click(screen.getAllByRole("button", { name: "Add observation" })[0]);
    await user.selectOptions(screen.getByLabelText("Type"), "adverse");
    await user.type(screen.getByLabelText("Observation"), "Dizzy for an hour");
    await act(async () => { await clearHistoryQueues(); });
    await screen.findAllByText("Original record");
    expect(screen.getByRole("status")).toHaveTextContent(DISCARDED);
    expect(screen.queryByLabelText("Observation")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("reports a discarded observation when the account changes", async () => {
    const user = userEvent.setup();
    const view = render(<SessionHistoryPanel ownerId="owner-a" />);
    await screen.findAllByText("Original record");
    await user.click(screen.getAllByRole("button", { name: "Add observation" })[0]);
    await user.type(screen.getByLabelText("Observation"), "Owner A draft");
    view.rerender(<SessionHistoryPanel ownerId="owner-b" />);
    await screen.findAllByText("Original record");
    expect(screen.getByRole("status")).toHaveTextContent(DISCARDED);
    expect(screen.queryByText("Owner A draft")).not.toBeInTheDocument();
  });

  it.each(["nothing open", "a blank draft", "a cancelled draft", "a saved observation"] as const)(
    "reports nothing when a clear finds %s",
    async (state) => {
      apiMock.annotateSessionHistory.mockResolvedValue(entry(FIRST.history_id, "1.0.0", 2));
      const user = userEvent.setup();
      render(<SessionHistoryPanel ownerId="history-owner" />);
      await screen.findAllByText("Original record");
      if (state !== "nothing open") {
        await user.click(screen.getAllByRole("button", { name: "Add observation" })[0]);
        if (state === "a blank draft") await user.type(screen.getByLabelText("Observation"), "   ");
        if (state === "a cancelled draft") {
          await user.type(screen.getByLabelText("Observation"), "Never mind");
          await user.click(screen.getByRole("button", { name: "Cancel" }));
        }
        if (state === "a saved observation") {
          await user.type(screen.getByLabelText("Observation"), "Calm afterwards");
          await user.click(screen.getByRole("button", { name: "Save observation" }));
          await waitFor(() => expect(screen.queryByLabelText("Observation")).not.toBeInTheDocument());
        }
      }
      await act(async () => { await clearHistoryQueues(); });
      await screen.findAllByText("Original record");
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
    },
  );

  it("keeps a failed observation editable when safe offline storage is unavailable", async () => {
    Reflect.deleteProperty(navigator, "locks");
    apiMock.annotateSessionHistory.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const user = userEvent.setup();
    render(<SessionHistoryPanel ownerId="history-owner" />);
    await screen.findAllByText("Original record");
    await user.click(screen.getAllByRole("button", { name: "Add observation" })[0]);
    await user.type(screen.getByLabelText("Observation"), "Retry me");
    await user.click(screen.getByRole("button", { name: "Save observation" }));
    expect(await screen.findByText(/Offline notes are unavailable/)).toBeVisible();
    expect(screen.getByLabelText("Observation")).toHaveValue("Retry me");
    expect(localStorage.getItem("fluctara.session-history.offline.v2:history-owner")).toBeNull();
  });

  it("ignores a blank observation and reports a refusal that cannot be queued", async () => {
    apiMock.annotateSessionHistory.mockRejectedValueOnce(new Error("Revision changed on the server"));
    const user = userEvent.setup();
    render(<SessionHistoryPanel ownerId="history-owner" />);
    await screen.findAllByText("Original record");
    await user.click(screen.getAllByRole("button", { name: "Add observation" })[0]);
    await user.type(screen.getByLabelText("Observation"), "   ");
    await user.click(screen.getByRole("button", { name: "Save observation" }));
    expect(apiMock.annotateSessionHistory).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText("Observation"), "Checked again");
    await user.click(screen.getByRole("button", { name: "Save observation" }));
    expect(await screen.findByText("Revision changed on the server")).toBeVisible();
    expect(localStorage.getItem("fluctara.session-history.offline.v2:history-owner")).toBeNull();
  });

  it("names the storage refusal even when the browser rejects without an error object", async () => {
    Object.defineProperty(navigator, "locks", { configurable: true, value: { request: () => Promise.reject("denied") } });
    apiMock.annotateSessionHistory.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const user = userEvent.setup();
    render(<SessionHistoryPanel ownerId="history-owner" />);
    await screen.findAllByText("Original record");
    await user.click(screen.getAllByRole("button", { name: "Add observation" })[0]);
    await user.type(screen.getByLabelText("Observation"), "Keep me");
    await user.click(screen.getByRole("button", { name: "Save observation" }));
    expect(await screen.findByText("The note could not be retained. Retry online.")).toBeVisible();
  });

  it("does not sync a queue another tab already emptied", async () => {
    localStorage.setItem("fluctara.session-history.offline.v2:history-owner", JSON.stringify([
      { operation_id: "op-1", history_id: FIRST.history_id, action: "add_annotation", expected_revision: 1,
        annotation: { idempotency_key: "k-1", kind: "note", summary: "queued", observed_at: "2026-08-12T12:00:02Z" } },
    ]));
    const user = userEvent.setup();
    render(<SessionHistoryPanel ownerId="history-owner" />);
    const sync = await screen.findByRole("button", { name: "Sync 1 offline change" });
    localStorage.removeItem("fluctara.session-history.offline.v2:history-owner");
    await user.click(sync);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Sync 1 offline change" })).not.toBeInTheDocument());
    expect(apiMock.syncSessionHistory).not.toHaveBeenCalled();
  });

  it("does not restore acknowledgements into a queue cleared while sync was in flight", async () => {
    localStorage.setItem("fluctara.session-history.offline.v2:history-owner", JSON.stringify([
      { operation_id: "op-1", history_id: FIRST.history_id, action: "add_annotation", expected_revision: 1,
        annotation: { idempotency_key: "k-1", kind: "note", summary: "queued", observed_at: "2026-08-12T12:00:02Z" } },
      { operation_id: "op-2", history_id: SECOND.history_id, action: "add_annotation", expected_revision: 1,
        annotation: { idempotency_key: "k-2", kind: "note", summary: "second", observed_at: "2026-08-12T12:00:03Z" } },
    ]));
    let respond!: (value: unknown) => void;
    apiMock.syncSessionHistory.mockImplementationOnce(() => new Promise((resolve) => { respond = resolve; }));
    const user = userEvent.setup();
    render(<SessionHistoryPanel ownerId="history-owner" />);
    await user.click(await screen.findByRole("button", { name: "Sync 2 offline changes" }));
    await waitFor(() => expect(apiMock.syncSessionHistory).toHaveBeenCalledOnce());
    await act(async () => { await clearHistoryQueues(); });
    await act(async () => {
      respond({
        acknowledgements: [{ operation_id: "op-1", status: "applied", history_id: FIRST.history_id, revision: 2, detail: "applied" }],
        page: { items: [entry(FIRST.history_id, "1.0.0", 2), SECOND], next_cursor: null },
      });
    });
    expect(localStorage.getItem("fluctara.session-history.offline.v2:history-owner")).toBeNull();
    expect(screen.queryByText(/Offline change needs review/)).not.toBeInTheDocument();
  });

  it("requires explicit confirmation before redacting a retained record", async () => {
    const user = userEvent.setup();
    render(<SessionHistoryPanel ownerId="history-owner" />);

    await screen.findAllByText("Original record");
    await user.click(screen.getAllByRole("button", { name: "Delete history" })[0]);
    expect(screen.getByRole("alertdialog")).toHaveTextContent("separate retention controls");
    await user.click(screen.getByRole("button", { name: "Confirm deletion" }));

    await waitFor(() => expect(apiMock.deleteSessionHistory).toHaveBeenCalledOnce());
    expect(screen.getAllByText("Original record")).toHaveLength(1);
  });
});
