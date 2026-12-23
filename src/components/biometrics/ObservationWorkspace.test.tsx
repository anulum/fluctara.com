// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Private observation workspace UI regressions

import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ObservationWorkspace } from "./ObservationWorkspace";

const apiMock = vi.hoisted(() => ({
  healthObservations: vi.fn(), healthConsents: vi.fn(), bioObservationReplay: vi.fn(),
  withdrawHealthConsent: vi.fn(), deleteObservation: vi.fn(), downloadPrivacyExport: vi.fn(),
}));
vi.mock("@/lib/api", () => ({ api: apiMock }));

const digest = `sha256:${"a".repeat(64)}`;
const replay = {
  schema: "fluctara.observation-replay.v1" as const, source_kind: "synthetic_edf" as const,
  source_digest: digest, source_licence: "AGPL-3.0-or-later", sample_rate_hz: 8 as const,
  acquisition_time_status: "unavailable" as const, retention: "none" as const,
  freshness: "replayed_on_request" as const, source_uncertainty_ns: 0,
  arrival_uncertainty: "unmeasured" as const,
  channels: [{ channel_id: "SIM-F3", unit_ucum: "uV" }],
  frames: [
    { sequence: 1, source_ticks_ns: 0, source_epoch_id: "sim", arrival_ticks_ns: 1, arrival_epoch_id: "host",
      state: "contiguous", quality_codes: [], missing_spans: [], values: [[-1, 0, 1, 2]] },
    { sequence: 2, source_ticks_ns: 500_000_000, source_epoch_id: "sim", arrival_ticks_ns: 2, arrival_epoch_id: "host",
      state: "contiguous", quality_codes: [], missing_spans: [], values: [[3, 4, 5, 6]] },
  ],
};
const stored = {
  id: "own-1", type: "heart_rate", kind: "measure", unit: "bpm", value: 62,
  started_at: "2026-09-19T12:00:00Z", ended_at: null, recorded_at: "2026-09-19T12:00:00Z",
  provenance: "device", source: "owned-device", consent_id: "con-1", consent_basis: "consent con-1", note: "",
};
const consent = { id: "con-1", source: "owned-device", scope: ["heart_rate"],
  granted_at: "2026-09-19T11:00:00Z", revoked_at: null, note: "" };

beforeEach(() => {
  Object.values(apiMock).forEach((method) => method.mockReset());
  apiMock.healthObservations.mockResolvedValue({ observations: [stored], count: 1 });
  apiMock.healthConsents.mockResolvedValue({ consents: [consent], count: 1 });
  apiMock.bioObservationReplay.mockResolvedValue(replay);
  apiMock.withdrawHealthConsent.mockResolvedValue({ consent: { ...consent, revoked_at: "2026-09-19T13:00:00Z" },
    imports_stopped: true, existing_observations_kept: 1, erasure_route: "/api/v1/privacy/data" });
  apiMock.deleteObservation.mockResolvedValue({ deleted: true, observation_id: "own-1" });
  apiMock.downloadPrivacyExport.mockResolvedValue(new Blob(["{}"], { type: "application/json" }));
});
afterEach(() => vi.restoreAllMocks());

describe("ObservationWorkspace", () => {
  it("starts disconnected and shows only the signed-in account's stored record", async () => {
    render(<ObservationWorkspace />);
    expect(screen.getByText(/Disconnected: no signal trace/)).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /Exact raw samples/ })).not.toBeInTheDocument();
    expect(await screen.findByText("62 bpm")).toBeInTheDocument();
    expect(screen.getByText(/device; owned-device/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Full privacy/ })).toHaveAttribute("href", "/privacy");
  });

  it("loads exact synthetic samples and clears the trace on disconnect", async () => {
    const user = userEvent.setup();
    render(<ObservationWorkspace />);
    await user.click(screen.getByRole("button", { name: "Load synthetic replay" }));
    expect(await screen.findByRole("img", { name: /Exact raw samples/ })).toBeInTheDocument();
    expect(screen.getByText("875")).toBeInTheDocument();
    expect(screen.getByText("-1.0000")).toBeInTheDocument();
    expect(screen.getByText(/acquisition time unavailable/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Disconnect replay" }));
    expect(screen.queryByRole("img", { name: /Exact raw samples/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Disconnected: no signal trace/)).toBeInTheDocument();
  });

  it("restarts only the fixed replay and exposes per-frame timing and quality", async () => {
    const user = userEvent.setup();
    render(<ObservationWorkspace />);
    await user.click(screen.getByRole("button", { name: "Load synthetic replay" }));
    await screen.findByRole("img", { name: /Exact raw samples/ });
    await user.click(screen.getByText("Frame timing and quality flags"));
    expect(screen.getAllByText("contiguous")).toHaveLength(2);
    expect(screen.getByText(/different clock domains/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Restart synthetic replay" }));
    await waitFor(() => expect(apiMock.bioObservationReplay).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole("img", { name: /Exact raw samples/ })).toBeInTheDocument();
  });

  it("withdraws consent without erasing old rows, then deletes only the selected row", async () => {
    const user = userEvent.setup();
    apiMock.healthConsents.mockResolvedValueOnce({ consents: [consent], count: 1 })
      .mockResolvedValue({ consents: [{ ...consent, revoked_at: "2026-09-19T13:00:00Z" }], count: 1 });
    apiMock.healthObservations.mockResolvedValueOnce({ observations: [stored], count: 1 })
      .mockResolvedValueOnce({ observations: [stored], count: 1 })
      .mockResolvedValue({ observations: [], count: 0 });
    render(<ObservationWorkspace />);
    await screen.findByText("62 bpm");
    await user.click(screen.getByRole("button", { name: "Withdraw future imports" }));
    expect(apiMock.withdrawHealthConsent).toHaveBeenCalledWith("con-1");
    expect(await screen.findByText(/1 existing observations remain/)).toBeInTheDocument();
    const remove = screen.getByRole("button", { name: "Delete selected observation" });
    const record = screen.getByLabelText("Delete one retained observation");
    const confirm = screen.getByLabelText(/I understand this deletes/);
    expect(remove).toBeDisabled();
    await user.click(confirm);
    expect(remove).toBeDisabled();
    await user.selectOptions(record, "own-1");
    expect(confirm).not.toBeChecked();
    expect(remove).toBeDisabled();
    await user.click(remove);
    expect(apiMock.deleteObservation).not.toHaveBeenCalled();
    await user.click(confirm);
    expect(remove).toBeEnabled();
    await user.click(remove);
    expect(apiMock.deleteObservation).toHaveBeenCalledWith("own-1");
    expect(await screen.findByText("No retained observations found.")).toBeInTheDocument();
  });

  it("keeps foreign-account denial and account-switch state out of the view", async () => {
    apiMock.healthObservations.mockRejectedValueOnce(new Error("Not authorised"));
    const first = render(<ObservationWorkspace key="foreign" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Not authorised");
    expect(screen.queryByText("62 bpm")).not.toBeInTheDocument();
    expect(screen.queryByText("No retained observations found.")).not.toBeInTheDocument();
    expect(screen.queryByText("No import consent recorded.")).not.toBeInTheDocument();
    apiMock.healthObservations.mockResolvedValue({ observations: [], count: 0 });
    first.rerender(<ObservationWorkspace key="new-account" />);
    await waitFor(() => expect(screen.getByText("No retained observations found.")).toBeInTheDocument());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("does not render a replay that resolves after disconnect", async () => {
    let complete: ((value: typeof replay) => void) | undefined;
    apiMock.bioObservationReplay.mockImplementationOnce(() => new Promise<typeof replay>((resolve) => { complete = resolve; }));
    const user = userEvent.setup();
    render(<ObservationWorkspace />);
    await user.click(screen.getByRole("button", { name: "Load synthetic replay" }));
    await user.click(screen.getByRole("button", { name: "Disconnect replay" }));
    await act(async () => { complete?.(replay); });
    expect(screen.queryByRole("img", { name: /Exact raw samples/ })).not.toBeInTheDocument();
  });

  it("reports replay, consent and deletion failures without claiming success", async () => {
    const user = userEvent.setup();
    apiMock.bioObservationReplay.mockRejectedValueOnce(new Error("Replay offline"));
    apiMock.withdrawHealthConsent.mockRejectedValueOnce(new Error("Consent unavailable"));
    apiMock.deleteObservation.mockRejectedValueOnce(new Error("Deletion unavailable"));
    render(<ObservationWorkspace />);
    await screen.findByText("62 bpm");
    await user.click(screen.getByRole("button", { name: "Load synthetic replay" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Replay offline");
    await user.click(screen.getByRole("button", { name: "Withdraw future imports" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Consent unavailable");
    await user.selectOptions(screen.getByLabelText("Delete one retained observation"), "own-1");
    await user.click(screen.getByLabelText(/I understand this deletes/));
    await user.click(screen.getByRole("button", { name: "Delete selected observation" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Deletion unavailable");
    expect(screen.getByText("62 bpm")).toBeInTheDocument();
  });

  it("downloads only through the existing account portability authority", async () => {
    const create = vi.fn(() => "blob:bio02-test");
    const revoke = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: create });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revoke });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const user = userEvent.setup();
    render(<ObservationWorkspace />);
    await user.click(screen.getByRole("button", { name: "Download my account data" }));
    await waitFor(() => expect(apiMock.downloadPrivacyExport).toHaveBeenCalledWith("machine"));
    expect(create).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
    expect(revoke).toHaveBeenCalledWith("blob:bio02-test");
    expect(screen.getByText(/may include more than observations/)).toBeInTheDocument();
  });

  it("shows unavailable values without manufacturing a measurement", async () => {
    apiMock.healthObservations.mockResolvedValueOnce({ observations: [{ ...stored, value: null }], count: 1 });
    render(<ObservationWorkspace />);
    expect(await screen.findByText("unavailable")).toBeInTheDocument();
    expect(screen.queryByText("0 bpm")).not.toBeInTheDocument();
  });

  it("does not call a bounded page the full observation history", async () => {
    apiMock.healthObservations.mockResolvedValueOnce({
      observations: Array.from({ length: 100 }, (_, index) => ({ ...stored, id: `own-${index}` })),
      count: 100,
    });
    render(<ObservationWorkspace />);
    expect(await screen.findByText(/Showing the latest 100 records/)).toBeInTheDocument();
  });
});
