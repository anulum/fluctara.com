// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Delivery explanation comprehension and privacy tests.
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type {
  DeliveryReceipt,
  EvidenceGraphEnvelope,
  PersonalConstraintResult,
  QualificationClaim,
  ReadinessInputs,
} from "@/lib/api";
import {
  buildDeliveryExplanationExport,
  DeliveryExplanation,
  type DeliveryExplanationProps,
} from "./DeliveryExplanation";

const qualification: QualificationClaim = {
  qualification_id: "qualification.audio",
  version: 3,
  status: "limited",
  limitations: ["headphones only"],
  expires_at: "2030-01-01T00:00:00Z",
  target: {
    device_id: "device.audio",
    site_ids: ["ears"],
    protocol_id: "package.audio",
    protocol_version: "1.0.0",
    measure_ids: [],
    actuator_ids: ["audio.out"],
  },
};

const readiness: ReadinessInputs = {
  context_id: "context.private",
  revision: 4,
  state: "caution",
  reasons: ["current_inputs_available"],
  fields: [
    {
      field_id: "CTX-SENSOR-QUALITY",
      path: "context.sensor_quality",
      purpose_id: "PUR-DEVICE",
      state: "value",
      value: "raw-private-sensor-value",
      source: "device_import",
      quality: "measured_with_quality",
      observed_at: "2026-08-13T07:00:00Z",
      expires_at: "2030-01-01T00:00:00Z",
      uncertainty: 0.1,
      method: "local",
      frame_id: "frame.1",
    },
  ],
  missing_field_ids: [],
  expired_field_ids: [],
  user_stop_active: false,
  contraindication_refs: [],
  score: null,
};

const compiled: PersonalConstraintResult = {
  schema: "fluctara.personal-constraint-result.v1",
  selected_candidate_id: "candidate.audio",
  programme_id: "programme.focus",
  programme_version: "1.0.0",
  profile_revision: 2,
  context_revision: 4,
  capability_id: "device.audio",
  capability_revision: 7,
  qualification_id: "qualification.audio",
  qualification_version: 3,
  compile_at: "2026-08-13T07:01:01Z",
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
  substitutions: ["reduced output ceiling"],
  calibration_requirements: [],
  warnings: ["limited qualification"],
  explanation: [
    {
      code: "qualification_limit",
      source: "setup_qualification",
      detail: "The qualified ceiling was applied.",
    },
  ],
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

const receipt: DeliveryReceipt = {
  receipt_id: "delivery.1",
  ir_id: "ir.audio.1",
  ir_digest: `sha256:${"e".repeat(64)}`,
  expected_channel_ids: ["audio.main"],
  event_count: 2,
  events: [
    {
      sequence: 1,
      received_at: "2026-08-13T07:01:01.200000+00:00",
      event_id: "compiled.1",
      idempotency_key: "compiled.1",
      channel_id: "audio.main",
      device_ref: "device.audio",
      checkpoint: "compiled",
      availability: "declared",
      observation_layer: "compiler",
      observed_at: {
        schema: "fluctara.scientific-time.v1",
        role: "utc_wall",
        origin: "wall_clock_observed",
        domain_id: "browser.wall-clock.ms",
        epoch_id: "unix",
        ticks: Date.parse("2026-08-13T07:01:01Z"),
        sequence: null,
        uncertainty_ns: 1_000_000,
      },
      clock_alignment: {
        state: "unaligned",
        correction_ref: null,
        residual_uncertainty_ns: 1_000_000,
      },
      reason_code: null,
      delivery_fraction: null,
      metadata: {},
    },
    {
      sequence: 2,
      received_at: "2026-08-13T07:06:01.300000+00:00",
      event_id: "stopped.1",
      idempotency_key: "stopped.1",
      channel_id: "audio.main",
      device_ref: "device.audio",
      checkpoint: "stopped",
      availability: "observed",
      observation_layer: "executor",
      observed_at: {
        schema: "fluctara.scientific-time.v1",
        role: "utc_wall",
        origin: "wall_clock_observed",
        domain_id: "browser.wall-clock.ms",
        epoch_id: "unix",
        ticks: Date.parse("2026-08-13T07:03:00Z"),
        sequence: null,
        uncertainty_ns: 1_000_000,
      },
      clock_alignment: {
        state: "unaligned",
        correction_ref: null,
        residual_uncertainty_ns: 1_000_000,
      },
      reason_code: "user_local_stop",
      delivery_fraction: null,
      metadata: {},
    },
  ],
  reconciliation: {
    status: "partial",
    channels: [
      {
        channel_id: "audio.main",
        latest_observed_checkpoint: "stopped",
        latest_declared_checkpoint: "compiled",
        delivered_observed: false,
        stopped_observed: true,
        unavailable_checkpoints: ["delivered"],
        complete: false,
      },
    ],
  },
};

const evidence: EvidenceGraphEnvelope = {
  graph: {
    schema: "fluctara.evidence-graph.v1",
    graph_id: "graph.1",
    revision: 2,
    subject_ref: "subject:0123456789abcdef0123456789abcdef",
    purpose_id: "self-regulation-session",
    recorded_at: "2026-08-13T07:04:00Z",
    previous_revision_digest: `sha256:${"1".repeat(64)}`,
    correction_reason: "outcome_withdrawn",
    causal_conclusion: "not_inferred",
    objects: [
      {
        object_id: "outcome.1",
        kind: "outcome",
        version: "v1",
        state: "withdrawn",
        digest: `sha256:${"2".repeat(64)}`,
        recorded_at: "2026-08-13T07:04:00Z",
        metadata: { private_marker: "must-not-export" },
      },
    ],
    relations: [],
  },
  revision_digest: `sha256:${"3".repeat(64)}`,
  summary: {
    graph_id: "graph.1",
    revision: 2,
    causal_conclusion: "not_inferred",
    missing_object_ids: ["measure.1"],
    withdrawn_object_ids: ["outcome.1"],
    contradictory_claim_ids: ["claim.1"],
  },
};

const props: DeliveryExplanationProps = {
  request: {
    requested_at: "2026-08-13T07:01:00Z",
    candidate_id: "candidate.audio",
    candidate_display_name: "Calibrated audio",
    programme_id: "programme.focus",
    programme_version: "1.0.0",
    profile_revision: 2,
    context_revision: 4,
    device_id: "device.audio",
  },
  qualification,
  readiness,
  compiled,
  receipt,
  receiptError: null,
  evidenceGraphs: [evidence],
  evidenceState: "ready",
};

describe("DeliveryExplanation", () => {
  it("separates request, compile, and observed delivery in plain language", () => {
    render(<DeliveryExplanation {...props} />);
    expect(screen.getByText("Requested")).toBeInTheDocument();
    expect(screen.getByText("Compiled")).toBeInTheDocument();
    expect(screen.getByText("Observed delivery")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Session evidence timeline" })).toBeInTheDocument();
    expect(screen.getByText(/does not infer what you experienced/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Export this record" })).toBeInTheDocument();
  });

  it("shows correction, withdrawal, contradiction, safety, and confidence states", () => {
    render(<DeliveryExplanation {...props} />);
    expect(screen.getByText(/corrected: outcome withdrawn/i)).toBeInTheDocument();
    expect(screen.getByText(/Missing 1 · withdrawn 1 · contradictory claims 1/)).toBeInTheDocument();
    expect(screen.getByText("measured with quality")).toBeInTheDocument();
    expect(screen.getByText(/user local stop/)).toBeInTheDocument();
  });

  it("exports bounded lineage without raw context values or graph metadata", () => {
    const exported = buildDeliveryExplanationExport(props, "2026-08-13T08:00:00Z");
    const encoded = JSON.stringify(exported);
    expect(encoded).toContain("fluctara.delivery-explanation-export.v1");
    expect(encoded).toContain("outcome_withdrawn");
    expect(encoded).not.toContain("raw-private-sensor-value");
    expect(encoded).not.toContain("must-not-export");
    expect(encoded).not.toContain(evidence.graph.subject_ref);
  });

  it("writes the approved file", async () => {
    const exported = buildDeliveryExplanationExport(props, "2026-08-13T08:00:00Z");
    await expect(`${JSON.stringify(exported, null, 2)}\n`).toMatchFileSnapshot(
      "../../tests/fixtures/approved/delivery-explanation.json",
    );
  });

  it("states when no evidence graph or delivery receipt exists", () => {
    render(
      <DeliveryExplanation
        {...props}
        receipt={null}
        evidenceGraphs={[]}
        evidenceState="ready"
      />,
    );
    expect(screen.getByText("Not confirmed")).toBeInTheDocument();
    expect(screen.getByText(/No evidence graph currently links this receipt/)).toBeInTheDocument();
    expect(screen.getByText(/No observed checkpoint is claimed/)).toBeInTheDocument();
  });
});
