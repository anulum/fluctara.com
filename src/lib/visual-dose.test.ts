// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Visual-dose decision and timing tests
import { describe, expect, it } from "vitest";
import type {
  CapabilityDescriptor,
  PersonalConstraintResult,
  QualificationClaim,
  VisualCalibrationProfile,
} from "./api";
import {
  assessVisualDose,
  driveForLuminance,
  visualCommandAt,
  visualTimingEvidence,
} from "./visual-dose";

const CHANNEL: PersonalConstraintResult["compilation"]["ir"]["channels"][number] = {
  channel_id: "visual-main",
  modality_id: "visual_display",
  emitted_energy_modality_id: null,
  site: { site_id: "visual_field" },
  delivery_mode: "live_output",
  qualification_state: "qualified_output",
  route: {
    device_profile_id: "display-1",
    setup_profile_id: "setup-1",
    actuator_id: "display.pixels",
    physical_channel_ids: ["display.pixels"],
    calibration_ref: "calibration.visual-1",
  },
  command_ttl_ns: 20_000_000,
  stop_group_id: "visual",
  safety_policy_ref_ids: ["safety-v1"],
  limits: [
    {
      limit_id: "visual-luminance",
      quantity_id: "luminance",
      unit_ucum: "cd/m2",
      minimum: 0.2,
      maximum: 120,
      certainty: "qualified_device_profile",
      policy_ref_id: "safety-v1",
      source_refs: ["profile"],
    },
  ],
  segments: [
    {
      segment_id: "dark",
      offset_ns: 0,
      duration_ns: 12_500_000,
      quantity_id: "luminance",
      target: { value: 0.2, unit_ucum: "cd/m2" },
    },
    {
      segment_id: "light",
      offset_ns: 12_500_000,
      duration_ns: 12_500_000,
      quantity_id: "luminance",
      target: { value: 45, unit_ucum: "cd/m2" },
    },
  ],
};

const RESULT = {
  schema: "fluctara.personal-constraint-result.v1",
  capability_id: "display-1",
  capability_revision: 4,
  qualification_id: "qualification.visual-1",
  qualification_version: 3,
  compilation: { ir: { channels: [CHANNEL], timing: { duration_ns: 25_000_000 }, ir_id: "ir-1" } },
} as PersonalConstraintResult;

const CAPABILITY = {
  descriptor_id: "display-1",
  revision: 4,
  state: "present",
} as CapabilityDescriptor;

const QUALIFICATION = {
  qualification_id: "qualification.visual-1",
  version: 3,
  status: "qualified",
  target: { device_id: "display-1" },
} as QualificationClaim;

const PROFILE: VisualCalibrationProfile = {
  schema: "fluctara.visual-calibration-profile.v1",
  revision: 1,
  profile_sha256: "1".repeat(64),
  input: {
    idempotency_key: "measurement-1",
    profile_id: "profile-1",
    expected_revision: 0,
    display_id: "display-1",
    display_fingerprint: "2".repeat(64),
    capability_revision: 4,
    qualification_id: "qualification.visual-1",
    qualification_version: 3,
    calibration_id: "calibration.visual-1",
    instrument_id: "meter-1",
    instrument_calibration_ref: "lab-record-1",
    measured_at: "2026-08-13T08:00:00Z",
    expires_at: "2030-08-13T08:00:00Z",
    transfer: [
      { drive: 0, luminance_cd_m2: 0.2, cie_x: 0.31, cie_y: 0.33 },
      { drive: 0.5, luminance_cd_m2: 45, cie_x: 0.31, cie_y: 0.33 },
      { drive: 1, luminance_cd_m2: 120, cie_x: 0.31, cie_y: 0.33 },
    ],
    geometry: {
      viewing_distance_m: 0.7,
      horizontal_field_deg: 35,
      vertical_field_deg: 22,
      ambient_illuminance_lx: 80,
    },
    refresh: { minimum_hz: 120, maximum_hz: 144, variable_refresh: true },
    uncertainty: {
      luminance_percent: 2,
      chromaticity_xy: 0.002,
      timing_ms: 0.1,
      coverage_factor: 2,
    },
  },
};

function assess(overrides: Partial<Parameters<typeof assessVisualDose>[0]> = {}) {
  return assessVisualDose({
    result: RESULT,
    capability: CAPABILITY,
    qualification: QUALIFICATION,
    profiles: [PROFILE],
    reducedMotion: false,
    screeningConfirmed: true,
    now: Date.parse("2026-08-13T09:00:00Z"),
    ...overrides,
  });
}

type Channel = typeof CHANNEL;

function withChannels(channels: Channel[]): PersonalConstraintResult {
  return {
    ...RESULT,
    compilation: {
      ...RESULT.compilation,
      ir: { ...RESULT.compilation.ir, channels },
    },
  };
}

function withChannel(overrides: Partial<Channel>): Channel {
  return { ...CHANNEL, ...overrides };
}

function withProfileInput(
  overrides: Partial<VisualCalibrationProfile["input"]>,
): VisualCalibrationProfile {
  return { ...PROFILE, input: { ...PROFILE.input, ...overrides } };
}

describe("visual dose gate", () => {
  it("reports inactive when the compiler emits no visual channel", () => {
    expect(assess({ result: withChannels([]) }).kind).toBe("inactive");
  });

  it("blocks multiple visual channels that lack independent display calibration", () => {
    expect(assess({ result: withChannels([CHANNEL, CHANNEL]) }).title).toBe(
      "Visual layout unsupported",
    );
  });

  it("substitutes static output for reduced-motion users", () => {
    expect(assess({ reducedMotion: true }).kind).toBe("substitution");
  });

  it("requires explicit flashing-light screening", () => {
    expect(assess({ screeningConfirmed: false }).kind).toBe("screening_required");
  });

  it("blocks an absent capability", () => {
    expect(assess({ capability: null }).title).toBe("Display unavailable");
  });

  it("blocks a capability for another display", () => {
    expect(assess({ capability: { ...CAPABILITY, descriptor_id: "display-2" } }).kind).toBe(
      "blocked",
    );
  });

  it("blocks a stale capability revision", () => {
    expect(assess({ capability: { ...CAPABILITY, revision: 5 } }).kind).toBe("blocked");
  });

  it("blocks a non-present capability state", () => {
    expect(assess({ capability: { ...CAPABILITY, state: "degraded" } }).kind).toBe("blocked");
  });

  it("blocks an absent qualification", () => {
    expect(assess({ qualification: null }).title).toBe("Display is not qualified");
  });

  it("blocks another qualification identity", () => {
    expect(
      assess({ qualification: { ...QUALIFICATION, qualification_id: "qualification.other" } })
        .kind,
    ).toBe("blocked");
  });

  it("blocks a stale qualification version", () => {
    expect(assess({ qualification: { ...QUALIFICATION, version: 4 } }).kind).toBe("blocked");
  });

  it("blocks a qualification targeting another display", () => {
    const qualification = {
      ...QUALIFICATION,
      target: { ...QUALIFICATION.target, device_id: "display-2" },
    };
    expect(assess({ qualification }).kind).toBe("blocked");
  });

  it("blocks a non-qualified claim state", () => {
    expect(assess({ qualification: { ...QUALIFICATION, status: "limited" } }).kind).toBe(
      "blocked",
    );
  });

  it("blocks when no instrument profile exists", () => {
    expect(assess({ profiles: [] }).title).toBe("Instrument calibration unavailable");
  });

  it("ignores a profile for another display", () => {
    expect(assess({ profiles: [withProfileInput({ display_id: "display-2" })] }).kind).toBe(
      "blocked",
    );
  });

  it("ignores a profile for another capability revision", () => {
    expect(assess({ profiles: [withProfileInput({ capability_revision: 5 })] }).kind).toBe(
      "blocked",
    );
  });

  it("ignores a profile for another qualification identity", () => {
    expect(
      assess({ profiles: [withProfileInput({ qualification_id: "qualification.other" })] }).kind,
    ).toBe("blocked");
  });

  it("ignores a profile for another qualification version", () => {
    expect(assess({ profiles: [withProfileInput({ qualification_version: 4 })] }).kind).toBe(
      "blocked",
    );
  });

  it("blocks an expired instrument profile", () => {
    expect(
      assess({ profiles: [withProfileInput({ expires_at: "2026-08-13T08:30:00Z" })] }).kind,
    ).toBe("blocked");
  });

  it("blocks a transfer curve with fewer than three measurements", () => {
    expect(
      assess({ profiles: [withProfileInput({ transfer: PROFILE.input.transfer.slice(0, 2) })] })
        .title,
    ).toBe("Instrument calibration invalid");
  });

  it("blocks a transfer curve without the zero-drive endpoint", () => {
    const transfer = [{ ...PROFILE.input.transfer[0], drive: 0.1 }, ...PROFILE.input.transfer.slice(1)];
    expect(assess({ profiles: [withProfileInput({ transfer })] }).kind).toBe("blocked");
  });

  it("blocks a transfer curve without the full-drive endpoint", () => {
    const transfer = PROFILE.input.transfer.map((point, index) =>
      index === 2 ? { ...point, drive: 0.9 } : point,
    );
    expect(assess({ profiles: [withProfileInput({ transfer })] }).kind).toBe("blocked");
  });

  it("blocks a non-finite drive measurement", () => {
    const transfer = PROFILE.input.transfer.map((point, index) =>
      index === 1 ? { ...point, drive: Number.NaN } : point,
    );
    expect(assess({ profiles: [withProfileInput({ transfer })] }).kind).toBe("blocked");
  });

  it("blocks a non-finite luminance measurement", () => {
    const transfer = PROFILE.input.transfer.map((point, index) =>
      index === 1 ? { ...point, luminance_cd_m2: Number.NaN } : point,
    );
    expect(assess({ profiles: [withProfileInput({ transfer })] }).kind).toBe("blocked");
  });

  it("blocks a non-positive luminance measurement", () => {
    const transfer = PROFILE.input.transfer.map((point, index) =>
      index === 1 ? { ...point, luminance_cd_m2: 0 } : point,
    );
    expect(assess({ profiles: [withProfileInput({ transfer })] }).kind).toBe("blocked");
  });

  it("blocks a non-increasing drive measurement", () => {
    const transfer = PROFILE.input.transfer.map((point, index) =>
      index === 1 ? { ...point, drive: 0 } : point,
    );
    expect(assess({ profiles: [withProfileInput({ transfer })] }).kind).toBe("blocked");
  });

  it("blocks a non-increasing luminance measurement", () => {
    const transfer = PROFILE.input.transfer.map((point, index) =>
      index === 1 ? { ...point, luminance_cd_m2: 0.1 } : point,
    );
    expect(assess({ profiles: [withProfileInput({ transfer })] }).kind).toBe("blocked");
  });

  it("blocks non-live delivery", () => {
    const result = withChannels([withChannel({ delivery_mode: "non_actuating_artifact" })]);
    expect(assess({ result }).title).toBe("Compiled route does not match calibration");
  });

  it("blocks a non-qualified output route", () => {
    const result = withChannels([withChannel({ qualification_state: "unqualified_output" })]);
    expect(assess({ result }).kind).toBe("blocked");
  });

  it("accepts a compiler-constrained qualified output route", () => {
    const result = withChannels([withChannel({ qualification_state: "constrained_output" })]);
    expect(assess({ result }).kind).toBe("ready");
  });

  it("blocks a route without a bound display", () => {
    expect(assess({ result: withChannels([withChannel({ route: null })]) }).kind).toBe("blocked");
  });

  it("blocks a route bound to another display", () => {
    const route = { ...CHANNEL.route!, device_profile_id: "display-2" };
    expect(assess({ result: withChannels([withChannel({ route })]) }).kind).toBe("blocked");
  });

  it("blocks a route bound to another calibration", () => {
    const route = { ...CHANNEL.route!, calibration_ref: "calibration.other" };
    expect(assess({ result: withChannels([withChannel({ route })]) }).kind).toBe("blocked");
  });

  it("blocks a non-luminance command", () => {
    const segments = [{ ...CHANNEL.segments[0], quantity_id: "illuminance" }];
    expect(assess({ result: withChannels([withChannel({ segments })]) }).kind).toBe("blocked");
  });

  it("blocks a luminance command in another unit", () => {
    const segments = [
      { ...CHANNEL.segments[0], target: { ...CHANNEL.segments[0].target, unit_ucum: "lm" } },
    ];
    expect(assess({ result: withChannels([withChannel({ segments })]) }).kind).toBe("blocked");
  });

  it("blocks a luminance command without a compiled limit", () => {
    expect(assess({ result: withChannels([withChannel({ limits: [] })]) }).kind).toBe("blocked");
  });

  it("ignores a compiled limit for another quantity", () => {
    const limits = [{ ...CHANNEL.limits[0], quantity_id: "illuminance" }];
    expect(assess({ result: withChannels([withChannel({ limits })]) }).kind).toBe("blocked");
  });

  it("ignores a compiled luminance limit in another unit", () => {
    const limits = [{ ...CHANNEL.limits[0], unit_ucum: "lm" }];
    expect(assess({ result: withChannels([withChannel({ limits })]) }).kind).toBe("blocked");
  });

  it("blocks luminance below the measured transfer", () => {
    const segments = [
      { ...CHANNEL.segments[0], target: { value: 0.1, unit_ucum: "cd/m2" } },
    ];
    expect(assess({ result: withChannels([withChannel({ segments })]) }).kind).toBe("blocked");
  });

  it("blocks luminance above the measured transfer", () => {
    const segments = [
      { ...CHANNEL.segments[0], target: { value: 121, unit_ucum: "cd/m2" } },
    ];
    expect(assess({ result: withChannels([withChannel({ segments })]) }).kind).toBe("blocked");
  });

  it("blocks luminance below the compiled minimum", () => {
    const limits = [{ ...CHANNEL.limits[0], minimum: 1 }];
    expect(assess({ result: withChannels([withChannel({ limits })]) }).kind).toBe("blocked");
  });

  it("blocks luminance above the compiled maximum", () => {
    const limits = [{ ...CHANNEL.limits[0], maximum: 40 }];
    expect(assess({ result: withChannels([withChannel({ limits })]) }).kind).toBe("blocked");
  });

  it("accepts explicitly unbounded compiled luminance limits", () => {
    const limits = [{ ...CHANNEL.limits[0], minimum: null, maximum: null }];
    expect(assess({ result: withChannels([withChannel({ limits })]) }).kind).toBe("ready");
  });

  it("blocks a visual channel without commands", () => {
    expect(assess({ result: withChannels([withChannel({ segments: [] })]) }).kind).toBe("blocked");
  });

  it("blocks a command with zero duration", () => {
    const segments = [{ ...CHANNEL.segments[0], duration_ns: 0 }];
    expect(assess({ result: withChannels([withChannel({ segments })]) }).requiredRefreshHz).toBeNull();
  });

  it("blocks a refresh envelope below the compiled requirement", () => {
    const refresh = { minimum_hz: 60, maximum_hz: 60, variable_refresh: false };
    expect(assess({ profiles: [withProfileInput({ refresh })] }).requiredRefreshHz).toBe(96);
  });

  it("accepts the exact current measured display tuple", () => {
    expect(assess()).toMatchObject({ kind: "ready", requiredRefreshHz: 96 });
  });
});

describe("visual transfer inversion", () => {
  it("rejects a malformed transfer curve", () => {
    expect(() => driveForLuminance(PROFILE.input.transfer.slice(0, 2), 45)).toThrow(TypeError);
  });

  it("rejects luminance below the measured range", () => {
    expect(() => driveForLuminance(PROFILE.input.transfer, 0.1)).toThrow(RangeError);
  });

  it("rejects luminance above the measured range", () => {
    expect(() => driveForLuminance(PROFILE.input.transfer, 121)).toThrow(RangeError);
  });

  it("returns the measured drive at the lower endpoint", () => {
    expect(driveForLuminance(PROFILE.input.transfer, 0.2)).toBe(0);
  });

  it("interpolates between instrument measurements", () => {
    expect(driveForLuminance(PROFILE.input.transfer, 22.6)).toBeCloseTo(0.25);
  });
});

describe("visual command timing", () => {
  it("selects the first command at programme start", () => {
    expect(visualCommandAt(CHANNEL, 0)?.segment_id).toBe("dark");
  });

  it("selects the next command at its exact offset", () => {
    expect(visualCommandAt(CHANNEL, 12_500_000)?.segment_id).toBe("light");
  });

  it("returns no command after the programme", () => {
    expect(visualCommandAt(CHANNEL, 25_000_000)).toBeNull();
  });
});

describe("visual host timing evidence", () => {
  it("rejects an empty interval sequence", () => {
    expect(() => visualTimingEvidence([], PROFILE)).toThrow(TypeError);
  });

  it("rejects a non-finite interval", () => {
    expect(() => visualTimingEvidence([Number.NaN], PROFILE)).toThrow(TypeError);
  });

  it("rejects a non-positive interval", () => {
    expect(() => visualTimingEvidence([0], PROFILE)).toThrow(TypeError);
  });

  it("reports stable host animation timing", () => {
    expect(visualTimingEvidence([8.33, 8.34, 8.33], PROFILE).variable_refresh_observed).toBe(
      false,
    );
  });

  it("counts host-observed dropped frames", () => {
    expect(visualTimingEvidence([8.33, 8.34, 16.67, 8.33], PROFILE).dropped_frames).toBe(1);
  });
});
