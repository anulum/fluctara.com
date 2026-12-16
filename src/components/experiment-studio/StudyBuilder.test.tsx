// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Frozen study builder tests

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ExperimentPrerequisites,
  StudySnapshot,
} from "@/lib/experiment-studio-api";

const api = vi.hoisted(() => ({ createStudy: vi.fn() }));
vi.mock("@/lib/experiment-studio-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/experiment-studio-api")>()),
  experimentStudioApi: api,
}));

import { StudyBuilder } from "./StudyBuilder";

const prerequisites: ExperimentPrerequisites = {
  programmes: [
    {
      programme_id: "programme.a",
      version: "1",
      name: "Calm Current",
      content_sha256: "a".repeat(64),
      lifecycle: "active",
      qualification_id: "qualification.a",
    },
    {
      programme_id: "programme.b",
      version: "2",
      name: "Focus Field",
      content_sha256: "b".repeat(64),
      lifecycle: "active",
      qualification_id: "qualification.b",
    },
  ],
  registries: [
    {
      registry_id: "registry.personal",
      revision: 1,
      outcomes: [
        { outcome_id: "outcome.focus", label: "Focus", unit: "{score}" },
        { outcome_id: "outcome.calm", label: "Calm", unit: "{score}" },
        { outcome_id: "adherence", label: "Adherence", unit: "1" },
      ],
      analyses: [
        {
          endpoints: [
            { outcome_id: "outcome.focus", purpose: "primary" },
            { outcome_id: "outcome.calm", purpose: "primary" },
            { outcome_id: "adherence", purpose: "adherence" },
          ],
        },
      ],
    },
  ],
};

const created = { protocol: { study_id: "study-one" } } as StudySnapshot;

beforeEach(() => {
  api.createStudy.mockReset();
  api.createStudy.mockResolvedValue(created);
});
afterEach(() => {
  cleanup();
  api.createStudy.mockReset();
});

describe("StudyBuilder", () => {
  it("freezes a complete human-readable design", async () => {
    const onCreated = vi.fn();
    const user = userEvent.setup();
    render(<StudyBuilder prerequisites={prerequisites} onCreated={onCreated} />);
    await user.type(screen.getByLabelText("Study name"), "My focus comparison");
    await user.selectOptions(screen.getByLabelText("Programme A"), "programme.b\u00002\u0000qualification.b");
    await user.selectOptions(screen.getByLabelText("Programme B"), "programme.a\u00001\u0000qualification.a");
    await user.selectOptions(screen.getByLabelText("Prespecified primary outcome"), "registry.personal\u0000outcome.calm");
    fireEvent.change(screen.getByLabelText("Baseline days"), { target: { value: "4" } });
    fireEvent.change(screen.getByLabelText("Days per programme period"), { target: { value: "5" } });
    fireEvent.change(screen.getByLabelText("Washout days"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Early days excluded"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("A/B cycles"), { target: { value: "3" } });
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Freeze and create study" }));

    expect(api.createStudy).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "My focus comparison",
        programme_a: expect.objectContaining({ programme_id: "programme.b" }),
        programme_b: expect.objectContaining({ programme_id: "programme.a" }),
        primary_outcome_id: "outcome.calm",
        baseline_days: 4,
        period_days: 5,
        washout_days: 2,
        early_measurement_exclusion_days: 1,
        cycles: 3,
        limitations_acknowledged: true,
      }),
    );
    expect(onCreated).toHaveBeenCalledWith(created);
  });

  it("freezes a double-blind beat versus sham design without programmes", async () => {
    const user = userEvent.setup();
    render(<StudyBuilder prerequisites={prerequisites} onCreated={vi.fn()} />);
    await user.type(screen.getByLabelText("Study name"), "Beat versus sham");
    await user.selectOptions(screen.getByLabelText("Comparison"), "blinded");
    expect(screen.queryByLabelText("Programme A")).toBeNull();
    fireEvent.change(screen.getByLabelText("Carrier (Hz)"), { target: { value: "250.5" } });
    fireEvent.change(screen.getByLabelText("Binaural beat (Hz)"), { target: { value: "6.5" } });
    fireEvent.change(screen.getByLabelText("Session minutes"), { target: { value: "15" } });
    expect(screen.getByText(/double-blind, within-person descriptive comparison/)).toBeInTheDocument();
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Freeze and create study" }));
    const body = api.createStudy.mock.calls[0][0];
    expect(body).toEqual(
      expect.objectContaining({
        masking: "double_blind_active_sham",
        audio: { carrier_hz: 250.5, beat_hz: 6.5, session_minutes: 15 },
      }),
    );
    expect(body).not.toHaveProperty("programme_a");
  });

  it("offers only the double-blind design without two qualified programmes", () => {
    render(<StudyBuilder prerequisites={{ ...prerequisites, programmes: [] }} onCreated={vi.fn()} />);
    const comparison = screen.getByLabelText("Comparison") as HTMLSelectElement;
    expect(comparison.value).toBe("blinded");
    expect(screen.getByRole("option", { name: "Two programmes, open label" })).toBeDisabled();
  });

  it("rejects selecting the same programme twice before an API call", async () => {
    const user = userEvent.setup();
    render(<StudyBuilder prerequisites={prerequisites} onCreated={vi.fn()} />);
    await user.type(screen.getByLabelText("Study name"), "Same");
    await user.selectOptions(screen.getByLabelText("Programme B"), "programme.a\u00001\u0000qualification.a");
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Freeze and create study" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Choose two different");
    expect(api.createStudy).not.toHaveBeenCalled();
  });

  it("reports API and non-Error failures", async () => {
    const user = userEvent.setup();
    api.createStudy.mockRejectedValueOnce(new Error("Registry unavailable"));
    const { unmount } = render(<StudyBuilder prerequisites={prerequisites} onCreated={vi.fn()} />);
    await user.type(screen.getByLabelText("Study name"), "Failure");
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Freeze and create study" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Registry unavailable");
    unmount();

    api.createStudy.mockRejectedValueOnce("offline");
    render(<StudyBuilder prerequisites={prerequisites} onCreated={vi.fn()} />);
    await user.type(screen.getByLabelText("Study name"), "Failure two");
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Freeze and create study" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not create the study");
  });

  it("rejects a browser-tampered programme value", async () => {
    const user = userEvent.setup();
    render(<StudyBuilder prerequisites={prerequisites} onCreated={vi.fn()} />);
    await user.type(screen.getByLabelText("Study name"), "Tampered");
    fireEvent.change(screen.getByLabelText("Programme A"), {
      target: { value: "programme.unknown\u00009\u0000qualification.unknown" },
    });
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Freeze and create study" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Select an eligible programme version",
    );
    expect(api.createStudy).not.toHaveBeenCalled();
  });

  it("explains missing prerequisites instead of rendering an invalid form", () => {
    render(
      <StudyBuilder
        prerequisites={{ programmes: [], registries: [] }}
        onCreated={vi.fn()}
      />,
    );
    expect(screen.getByText("Study prerequisites are incomplete")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Freeze/ })).not.toBeInTheDocument();
  });
});
