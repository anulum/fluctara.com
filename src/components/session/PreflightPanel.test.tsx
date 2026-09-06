// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the preflight verdict panel and compile control
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  CapabilityDescriptor,
  ConstraintCandidateSummary,
  QualificationClaim,
  ReadinessInputs,
} from "@/lib/api";
import type { PreflightAssessment } from "@/lib/session-projection";
import { PreflightPanel } from "@/components/session/PreflightPanel";

const HEALTHY: PreflightAssessment = {
  kind: "healthy",
  title: "Ready to compile",
  detail: "Profile, live context, device capability, and qualification are current.",
  canCompile: true,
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

const READINESS = {
  context_id: "context.1",
  revision: 1,
  state: "available",
  reasons: [],
  fields: [
    {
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
    },
  ],
  missing_field_ids: [],
  expired_field_ids: [],
  user_stop_active: false,
  contraindication_refs: [],
  score: null,
} as unknown as ReadinessInputs;

function panel(overrides: Partial<Parameters<typeof PreflightPanel>[0]> = {}) {
  return (
    <PreflightPanel
      loading={false}
      preflight={HEALTHY}
      error={null}
      candidates={[CANDIDATE]}
      selectedCandidateId="candidate.audio"
      capability={CAPABILITY}
      qualification={QUALIFICATION}
      readiness={READINESS}
      compiling={false}
      onSelectCandidate={vi.fn()}
      onCompile={vi.fn()}
      {...overrides}
    />
  );
}

afterEach(cleanup);

describe("PreflightPanel", () => {
  it("says what it is checking rather than showing a blank verdict", () => {
    render(panel({ loading: true }));
    expect(screen.getByRole("status")).toHaveTextContent(
      "Checking profile, live context, device, and qualification…",
    );
    expect(screen.queryByRole("button", { name: /Compile/ })).not.toBeInTheDocument();
  });

  it("shows the verdict, its detail and its kind", () => {
    render(panel());
    expect(screen.getByRole("status")).toHaveTextContent("Ready to compile");
    expect(screen.getByRole("status")).toHaveAttribute("data-state", "healthy");
    expect(screen.getByText("healthy")).toBeInTheDocument();
  });

  it("spells an underscored verdict kind out in words", () => {
    render(panel({ preflight: { ...HEALTHY, kind: "no_device", canCompile: false } }));
    expect(screen.getByText("no device")).toBeInTheDocument();
  });

  it("names every unavailable authority as unavailable, never as passing", () => {
    render(panel({ capability: null, qualification: null, readiness: null }));
    expect(screen.getByText("Not connected")).toBeInTheDocument();
    expect(screen.getAllByText("Unavailable")).toHaveLength(2);
  });

  it("summarises the connected device and its qualification", () => {
    render(panel());
    expect(screen.getByText("Audio output · present")).toBeInTheDocument();
    expect(screen.getByText("qualified")).toBeInTheDocument();
    expect(screen.getByText("measured with quality")).toBeInTheDocument();
  });

  it("falls back to the descriptor id when a device reports no model name", () => {
    render(
      panel({
        capability: {
          ...CAPABILITY,
          identity: { ...CAPABILITY.identity, model_name: null },
        } as unknown as CapabilityDescriptor,
      }),
    );
    expect(screen.getByText("device.audio.1 · present")).toBeInTheDocument();
  });

  it("surfaces declared qualification limits", () => {
    render(
      panel({
        qualification: { ...QUALIFICATION, limitations: ["≤ 30 min", "seated only"] },
      }),
    );
    expect(screen.getByText("Limits: ≤ 30 min; seated only")).toBeInTheDocument();
  });

  it("reports the current notice as an alert", () => {
    render(panel({ error: "Preflight is unavailable" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Preflight is unavailable");
  });

  it("reports a chosen setup", async () => {
    const onSelectCandidate = vi.fn();
    const user = userEvent.setup();
    render(panel({ onSelectCandidate, selectedCandidateId: null }));
    const button = screen.getByRole("button", { name: "Calibrated audio" });
    expect(button).toHaveAttribute("aria-pressed", "false");
    await user.click(button);
    expect(onSelectCandidate).toHaveBeenCalledWith("candidate.audio");
  });

  it("hides the setup picker when nothing is registered", () => {
    render(panel({ candidates: [] }));
    expect(screen.queryByText("Approved setup")).not.toBeInTheDocument();
  });

  it("follows the preflight verdict for the compile control", async () => {
    const onCompile = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(panel({ onCompile }));
    await user.click(screen.getByRole("button", { name: "Compile current setup" }));
    expect(onCompile).toHaveBeenCalledTimes(1);

    rerender(panel({ onCompile, preflight: { ...HEALTHY, canCompile: false } }));
    expect(screen.getByRole("button", { name: "Compile current setup" })).toBeDisabled();
  });

  it("shows a compilation in progress and refuses a second start", () => {
    render(panel({ compiling: true }));
    const button = screen.getByRole("button", { name: "Compiling current setup…" });
    expect(button).toBeDisabled();
  });
});
