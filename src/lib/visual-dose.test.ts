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
  assessRefreshHarmonicity,
  assessVisualDose,
  audioClockReading,
  clampCorticalPhaseOffsetDeg,
  detectRepetitiveFlashHz,
  driveForLuminance,
  isDocumentReducedMotion,
  quantiseCorticalPhaseOffsetDeg,
  readAudioContextClock,
  resolveAudioLockedVisualTimeNs,
  safeSubharmonicHz,
  screenFlashTimeline,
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

describe("harmonic refresh anti-aliasing and reduced-motion detection", () => {
  function periodic40HzChannel(onNs: number, offNs: number, cycles = 4): Channel {
    const segments: Channel["segments"] = [];
    let offset = 0;
    for (let i = 0; i < cycles; i++) {
      segments.push({
        segment_id: `on-${i}`,
        offset_ns: offset,
        duration_ns: onNs,
        quantity_id: "luminance",
        target: { value: 45, unit_ucum: "cd/m2" },
      });
      offset += onNs;
      segments.push({
        segment_id: `off-${i}`,
        offset_ns: offset,
        duration_ns: offNs,
        quantity_id: "luminance",
        target: { value: 0.2, unit_ucum: "cd/m2" },
      });
      offset += offNs;
    }
    return withChannel({ segments });
  }

  it("admits 40 Hz GENUS on 120 Hz at 1/3 duty and on 80/160/240 Hz at 50% duty", () => {
    expect(assessRefreshHarmonicity(40, 120)).toMatchObject({
      harmonic: true,
      framesPerCycle: 3,
      onFrames: 1,
      offFrames: 2,
      dutyCycle: 1 / 3,
    });
    for (const [hz, frames] of [
      [80, 2],
      [160, 4],
      [240, 6],
    ] as const) {
      expect(assessRefreshHarmonicity(40, hz)).toMatchObject({
        harmonic: true,
        framesPerCycle: frames,
        onFrames: frames / 2,
        offFrames: frames / 2,
        dutyCycle: 0.5,
      });
    }
    expect(assessRefreshHarmonicity(2.5, 60)).toMatchObject({
      harmonic: true,
      framesPerCycle: null,
    });
    expect(assessRefreshHarmonicity(0, 120).harmonic).toBe(false);
    expect(assessRefreshHarmonicity(40, Number.NaN).harmonic).toBe(false);
    expect(assessRefreshHarmonicity(40, 120, true, 144).harmonic).toBe(false);
    expect(assessRefreshHarmonicity(40, 120, true).harmonic).toBe(false);
    expect(assessRefreshHarmonicity(40, 144).harmonic).toBe(false);
    expect(assessRefreshHarmonicity(40, 60).harmonic).toBe(false);
    expect(assessRefreshHarmonicity(20, 120)).toMatchObject({
      harmonic: false,
      framesPerCycle: null,
    });
  });

  it("enforces harmonic refresh and integer-frame duty on multi-cycle 40 Hz visual IR", () => {
    const fixed120 = withProfileInput({
      refresh: { minimum_hz: 120, maximum_hz: 120, variable_refresh: false },
    });
    const fixed144 = withProfileInput({
      refresh: { minimum_hz: 144, maximum_hz: 144, variable_refresh: false },
    });
    const fixed160 = withProfileInput({
      refresh: { minimum_hz: 160, maximum_hz: 160, variable_refresh: false },
    });

    // 120 Hz with 1/3 duty (8.333 ms ON, 16.667 ms OFF = 1 ON / 2 OFF) is ready.
    const oneThird40Hz = withChannels([periodic40HzChannel(8_333_333, 16_666_667)]);
    expect(assess({ result: oneThird40Hz, profiles: [fixed120] })).toMatchObject({
      kind: "ready",
      flashFrequencyHz: 40,
    });

    // 120 Hz with 50% duty (12.5 ms ON, 12.5 ms OFF) alternates 2 ON / 1 OFF -> 20 Hz subharmonic -> blocked.
    const halfDuty40Hz = withChannels([periodic40HzChannel(12_500_000, 12_500_000)]);
    expect(assess({ result: halfDuty40Hz, profiles: [fixed120] })).toMatchObject({
      kind: "blocked",
      title: "Compiled duty cycle aliases on this refresh rate",
    });

    // 160 Hz with 50% duty (2 ON / 2 OFF) is exact -> ready.
    expect(assess({ result: halfDuty40Hz, profiles: [fixed160] })).toMatchObject({
      kind: "ready",
      flashFrequencyHz: 40,
    });

    // 144 Hz non-harmonic display is refused for 40 Hz strobe.
    expect(assess({ result: halfDuty40Hz, profiles: [fixed144] })).toMatchObject({
      kind: "blocked",
      title: "Display refresh is not harmonic",
    });

    // VRR 120–144 Hz is refused for 40 Hz strobe.
    expect(assess({ result: oneThird40Hz, profiles: [PROFILE] })).toMatchObject({
      kind: "blocked",
      title: "Display refresh is not harmonic",
    });

    // Non-alternating or variable-period multi-segment channels do not trigger periodic strobe classification.
    const constantSegments = withChannels([
      withChannel({
        segments: [0, 1, 2, 3].map((i) => ({
          segment_id: `const-${i}`,
          offset_ns: i * 10_000_000,
          duration_ns: 10_000_000,
          quantity_id: "luminance",
          target: { value: 45, unit_ucum: "cd/m2" },
        })),
      }),
    ]);
    expect(assess({ result: constantSegments, profiles: [fixed120] }).flashFrequencyHz).toBeNull();

    const aperiodicSegments = withChannels([
      withChannel({
        segments: [
          { segment_id: "s0", offset_ns: 0, duration_ns: 10_000_000, quantity_id: "luminance", target: { value: 45, unit_ucum: "cd/m2" } },
          { segment_id: "s1", offset_ns: 10_000_000, duration_ns: 10_000_000, quantity_id: "luminance", target: { value: 0.2, unit_ucum: "cd/m2" } },
          { segment_id: "s2", offset_ns: 20_000_000, duration_ns: 30_000_000, quantity_id: "luminance", target: { value: 45, unit_ucum: "cd/m2" } },
          { segment_id: "s3", offset_ns: 50_000_000, duration_ns: 30_000_000, quantity_id: "luminance", target: { value: 0.2, unit_ucum: "cd/m2" } },
        ],
      }),
    ]);
    expect(assess({ result: aperiodicSegments, profiles: [fixed120] }).flashFrequencyHz).toBeNull();

    const middleFlatSegments = withChannels([
      withChannel({
        segments: [
          { segment_id: "m0", offset_ns: 0, duration_ns: 10_000_000, quantity_id: "luminance", target: { value: 45, unit_ucum: "cd/m2" } },
          { segment_id: "m1", offset_ns: 10_000_000, duration_ns: 10_000_000, quantity_id: "luminance", target: { value: 0.2, unit_ucum: "cd/m2" } },
          { segment_id: "m2", offset_ns: 20_000_000, duration_ns: 10_000_000, quantity_id: "luminance", target: { value: 45, unit_ucum: "cd/m2" } },
          { segment_id: "m3", offset_ns: 30_000_000, duration_ns: 10_000_000, quantity_id: "luminance", target: { value: 45, unit_ucum: "cd/m2" } },
        ],
      }),
    ]);
    expect(assess({ result: middleFlatSegments, profiles: [fixed120] }).flashFrequencyHz).toBeNull();

    // Sub-3 Hz multi-cycle breathing (2 Hz = 250 ms ON / 250 ms OFF) is below the flash boundary.
    const slowBreathing = withChannels([periodic40HzChannel(250_000_000, 250_000_000)]);
    expect(assess({ result: slowBreathing, profiles: [fixed144] })).toMatchObject({
      kind: "ready",
      flashFrequencyHz: null,
    });

    // 20 Hz multi-cycle flicker (25 ms ON / 25 ms OFF) on a harmonic 120 Hz display is blocked directly.
    const provocative20Hz = withChannels([periodic40HzChannel(25_000_000, 25_000_000, 20)]);
    expect(assess({ result: provocative20Hz, profiles: [fixed120] })).toMatchObject({
      kind: "blocked",
      title: "Flash frequency in photoparoxysmal band",
      flashFrequencyHz: 20,
    });

    // Subharmonic fallback helper matches Python safe_subharmonic_hz bit-for-bit.
    expect(safeSubharmonicHz(2.5)).toEqual({
      effectiveVisualHz: 2.5,
      harmonicDivisor: 1,
      gatedToSubharmonic: false,
    });
    expect(safeSubharmonicHz(40)).toEqual({
      effectiveVisualHz: 2.5,
      harmonicDivisor: 16,
      gatedToSubharmonic: true,
    });
    expect(safeSubharmonicHz(15)).toEqual({
      effectiveVisualHz: 1.875,
      harmonicDivisor: 8,
      gatedToSubharmonic: true,
    });
    expect(safeSubharmonicHz(0)).toEqual({
      effectiveVisualHz: 0,
      harmonicDivisor: 1,
      gatedToSubharmonic: true,
    });
    expect(() => safeSubharmonicHz(10, 0)).toThrow(RangeError);
    expect(assessRefreshHarmonicity(20, 120)).toMatchObject({
      harmonic: false,
      effectiveVisualHz: 2.5,
      harmonicDivisor: 8,
      gatedToSubharmonic: true,
    });

    // Shared cross-language adversarial & periodic fixture set:
    function buildChannelFromPairs(pairs: ReadonlyArray<[number, number]>): Channel {
      let offset = 0;
      return withChannel({
        segments: pairs.map(([duration_ns, value], idx) => {
          const seg = {
            segment_id: `seg-${idx}`,
            offset_ns: offset,
            duration_ns,
            quantity_id: "luminance",
            target: { value, unit_ucum: "cd/m2" },
          };
          offset += duration_ns;
          return seg;
        }),
      });
    }

    // 1. Alternating 45/55 ms periods (~20 Hz, non-periodic) -> blocked on delivery path.
    const bimodal20Pairs: Array<[number, number]> = [];
    for (let i = 0; i < 10; i++) {
      bimodal20Pairs.push([22_000_000, 45], [23_000_000, 0.2], [27_000_000, 45], [28_000_000, 0.2]);
    }
    const bimodal20Ch = buildChannelFromPairs(bimodal20Pairs);
    expect(detectRepetitiveFlashHz(bimodal20Ch)).toBeCloseTo(20, 6);
    expect(assess({ result: withChannels([bimodal20Ch]), profiles: [fixed120] })).toMatchObject({
      kind: "blocked",
      title: "Flash frequency in photoparoxysmal band",
    });

    // 2. One slow lead-in pair (500 ms, 10.0), (500 ms, 10.5), then 20 Hz train -> blocked.
    const slowLead20Pairs: Array<[number, number]> = [
      [500_000_000, 10],
      [500_000_000, 10.5],
    ];
    for (let i = 0; i < 20; i++) {
      slowLead20Pairs.push([25_000_000, 45], [25_000_000, 0.2]);
    }
    const slowLead20Ch = buildChannelFromPairs(slowLead20Pairs);
    expect(detectRepetitiveFlashHz(slowLead20Ch)).toBeCloseTo(20, 6);
    expect(assess({ result: withChannels([slowLead20Ch]), profiles: [fixed120] })).toMatchObject({
      kind: "blocked",
      title: "Flash frequency in photoparoxysmal band",
    });

    // 3. Three-level staircase 45.0 / 20.0 / 0.2 at 16.7 ms each (~20 Hz dark-bright cycle) -> blocked.
    const staircase20Pairs: Array<[number, number]> = [];
    for (let i = 0; i < 20; i++) {
      staircase20Pairs.push([16_700_000, 45], [16_700_000, 20], [16_700_000, 0.2]);
    }
    const staircase20Ch = buildChannelFromPairs(staircase20Pairs);
    expect(detectRepetitiveFlashHz(staircase20Ch)).toBeCloseTo(1_000_000_000 / 50_100_000, 6);
    expect(assess({ result: withChannels([staircase20Ch]), profiles: [fixed120] })).toMatchObject({
      kind: "blocked",
      title: "Flash frequency in photoparoxysmal band",
    });

    // 4. Periodic 40 Hz 1/3-duty train starting after a 2 s steady dark segment -> ready on 120 Hz.
    const steadyLead40Pairs: Array<[number, number]> = [[2_000_000_000, 0.2]];
    for (let i = 0; i < 40; i++) {
      steadyLead40Pairs.push([8_333_333, 45], [16_666_667, 0.2]);
    }
    const steadyLead40Ch = buildChannelFromPairs(steadyLead40Pairs);
    expect(detectRepetitiveFlashHz(steadyLead40Ch)).toBeCloseTo(40, 6);
    expect(assess({ result: withChannels([steadyLead40Ch]), profiles: [fixed120] })).toMatchObject({
      kind: "ready",
      flashFrequencyHz: 40,
    });

    // 5. Bimodal 22.5/27.5 ms periods averaging 40 Hz (aliases to 20 Hz subharmonic) -> blocked.
    const bimodal40Pairs: Array<[number, number]> = [];
    for (let i = 0; i < 20; i++) {
      bimodal40Pairs.push(
        [11_000_000, 45],
        [11_500_000, 0.2],
        [13_500_000, 45],
        [14_000_000, 0.2],
      );
    }
    const bimodal40Ch = buildChannelFromPairs(bimodal40Pairs);
    expect(assess({ result: withChannels([bimodal40Ch]), profiles: [fixed160] })).toMatchObject({
      kind: "blocked",
      title: "Irregular flash train above 3 Hz",
    });

    // 6. Multi-rate separated bursts (40 Hz then 2 s steady then 50 Hz) -> non-periodic -> blocked.
    const multiRatePairs: Array<[number, number]> = [];
    for (let i = 0; i < 10; i++) multiRatePairs.push([12_500_000, 45], [12_500_000, 0.2]);
    multiRatePairs.push([2_000_000_000, 0.2]);
    for (let i = 0; i < 10; i++) multiRatePairs.push([10_000_000, 45], [10_000_000, 0.2]);
    const multiRateScreen = screenFlashTimeline(buildChannelFromPairs(multiRatePairs).segments);
    expect(multiRateScreen.exceedsGeneralFlashLimit).toBe(true);
    expect(multiRateScreen.periodic).toBe(false);
    expect(multiRateScreen.flashHz).toBeCloseTo(50, 6);

    // 7. Zero-duration and non-finite direct screening edge cases.
    expect(
      screenFlashTimeline([
        { duration_ns: 0, target: { value: 45 } },
        { duration_ns: 0, target: { value: 0.2 } },
      ]).flashHz,
    ).toBeNull();
    expect(
      screenFlashTimeline([
        { duration_ns: 25_000_000, target: { value: Number.NaN } },
      ]),
    ).toMatchObject({
      exceedsGeneralFlashLimit: true,
      periodic: false,
      flashHz: null,
    });
  });

  it("detects reduced motion from either document dataset or prefers-reduced-motion", () => {
    delete document.documentElement.dataset.reduceMotion;
    expect(isDocumentReducedMotion()).toBe(false);
    document.documentElement.dataset.reduceMotion = "true";
    expect(isDocumentReducedMotion()).toBe(true);
    delete document.documentElement.dataset.reduceMotion;
  });
});

describe("audio-clock-locked photonic timing and cortical phase offset", () => {
  it("clamps and quantises cortical phase offset degrees and reads Web Audio clock timestamps", () => {
    expect(clampCorticalPhaseOffsetDeg(Number.NaN)).toBe(0);
    expect(clampCorticalPhaseOffsetDeg(-0)).toBe(0);
    expect(clampCorticalPhaseOffsetDeg(-240)).toBe(-180);
    expect(clampCorticalPhaseOffsetDeg(240)).toBe(180);
    expect(clampCorticalPhaseOffsetDeg(45)).toBe(45);

    expect(quantiseCorticalPhaseOffsetDeg(45, null)).toEqual({
      phaseOffsetDeg: 45,
      stepDeg: 5,
      maxAbsDeg: 180,
      frameSlotShift: 0,
    });
    expect(quantiseCorticalPhaseOffsetDeg(-30, 1)).toEqual({
      phaseOffsetDeg: -30,
      stepDeg: 5,
      maxAbsDeg: 180,
      frameSlotShift: 0,
    });
    // 120 Hz / 40 Hz = 3 frames/cycle -> 120° step, symmetric [-120°, +120°]:
    expect(quantiseCorticalPhaseOffsetDeg(0, 3)).toEqual({
      phaseOffsetDeg: 0,
      stepDeg: 120,
      maxAbsDeg: 120,
      frameSlotShift: 0,
    });
    expect(quantiseCorticalPhaseOffsetDeg(-20, 3).phaseOffsetDeg).toBe(0);
    expect(quantiseCorticalPhaseOffsetDeg(-180, 3)).toEqual({
      phaseOffsetDeg: -120,
      stepDeg: 120,
      maxAbsDeg: 120,
      frameSlotShift: -1,
    });
    expect(quantiseCorticalPhaseOffsetDeg(180, 3)).toEqual({
      phaseOffsetDeg: 120,
      stepDeg: 120,
      maxAbsDeg: 120,
      frameSlotShift: 1,
    });
    // 160 Hz / 40 Hz = 4 frames/cycle -> 90° step, symmetric [-180°, +180°]:
    expect(quantiseCorticalPhaseOffsetDeg(-95, 4)).toEqual({
      phaseOffsetDeg: -90,
      stepDeg: 90,
      maxAbsDeg: 180,
      frameSlotShift: -1,
    });

    const fullCtx = {
      currentTime: 2.5,
      outputLatency: 0.012,
      getOutputTimestamp: () => ({ contextTime: 2.48, performanceTime: 1000 }),
    } as unknown as BaseAudioContext;
    expect(readAudioContextClock(fullCtx, true)).toEqual({
      playing: true,
      contextTimeS: 2.5,
      outputContextTimeS: 2.48,
      outputPerformanceTimeMs: 1000,
      outputLatencyS: 0.012,
    });

    const baseLatencyCtx = {
      currentTime: 1.0,
      baseLatency: 0.008,
      getOutputTimestamp: () => ({ contextTime: 0, performanceTime: 0 }),
    } as unknown as BaseAudioContext;
    expect(readAudioContextClock(baseLatencyCtx, false)).toEqual({
      playing: false,
      contextTimeS: 1.0,
      outputContextTimeS: null,
      outputPerformanceTimeMs: null,
      outputLatencyS: 0.008,
    });

    const minimalCtx = {
      currentTime: Number.NaN,
    } as unknown as BaseAudioContext;
    expect(readAudioContextClock(minimalCtx, true)).toEqual({
      playing: true,
      contextTimeS: 0,
      outputContextTimeS: null,
      outputPerformanceTimeMs: null,
      outputLatencyS: 0,
    });
  });

  it("samples at display frame centres and handles periodic and non-periodic boundary conditions", () => {
    // Unlocked fallback without audio clock samples frame 1 at (2 + 0.5) * 8.333 ms with -120° shift:
    const unlocked = resolveAudioLockedVisualTimeNs({
      rafTimestampMs: 1008.333,
      visualStartMs: 1000,
      durationNs: 100_000_000,
      flashFrequencyHz: 40,
      refreshHz: Number.NaN,
      phaseOffsetDeg: -120,
      cycleSlip: Number.NaN,
    });
    expect(unlocked.audioLocked).toBe(false);
    expect(unlocked.acousticTimeSec).toBeNull();
    expect(unlocked.quantisedPhaseOffsetDeg).toBe(-120);
    // Frame 1 shifted by -1 slot -> slot 0 centre = 4,166,666.67 ns:
    expect(unlocked.lookupNs).toBeCloseTo(25_000_000 / 6, 0);

    // Locked to getOutputTimestamp() - outputLatency on 160 Hz (4 frames/cycle, 90° step):
    const locked = resolveAudioLockedVisualTimeNs({
      rafTimestampMs: 1018.75,
      visualStartMs: 1000,
      durationNs: 100_000_000,
      flashFrequencyHz: 40,
      refreshHz: 160,
      vsyncFrame: 3,
      phaseOffsetDeg: 90,
      audioClock: {
        playing: true,
        contextTimeS: 5.05,
        outputContextTimeS: 5.0,
        outputPerformanceTimeMs: 1000,
        outputLatencyS: 0.01,
      },
      audioAnchorSec: 4.99,
    });
    expect(locked.audioLocked).toBe(true);
    expect(locked.acousticTimeSec).toBeCloseTo(5.00875, 6);
    expect(locked.elapsedNs).toBeCloseTo(18_750_000, 0);
    // Slot 3 + 1 mod 4 = slot 0 -> centre (0 + 0.5) * 6.25 ms = 3,125,000 ns:
    expect(locked.lookupNs).toBeCloseTo(3_125_000, 0);

    // Truncated programme duration boundaries on periodic channel:
    // 1) candidateNs >= durationNs while unshiftedCentreNs < durationNs -> falls back to unshiftedCentreNs:
    const fallbackUnshifted = resolveAudioLockedVisualTimeNs({
      rafTimestampMs: 1000,
      visualStartMs: 1000,
      durationNs: 15_000_000,
      flashFrequencyHz: 40,
      refreshHz: 120,
      vsyncFrame: 0,
      phaseOffsetDeg: -120,
    });
    expect(fallbackUnshifted.lookupNs).toBeCloseTo(25_000_000 / 6, 0);

    // 2) both candidateNs and unshiftedCentreNs >= durationNs while elapsedNs < durationNs -> elapsedNs:
    const fallbackElapsed = resolveAudioLockedVisualTimeNs({
      rafTimestampMs: 1000,
      visualStartMs: 1000,
      durationNs: 2_000_000,
      flashFrequencyHz: 40,
      refreshHz: 120,
      vsyncFrame: 0,
      phaseOffsetDeg: 0,
    });
    expect(fallbackElapsed.lookupNs).toBe(0);

    // 3) Completed periodic duration returns elapsedNs directly:
    const completed = resolveAudioLockedVisualTimeNs({
      rafTimestampMs: 1200,
      visualStartMs: 1000,
      durationNs: 100_000_000,
      flashFrequencyHz: 40,
      phaseOffsetDeg: 120,
    });
    expect(completed.lookupNs).toBe(completed.elapsedNs);

    // Non-periodic channel (`flashFrequencyHz: null`) with whole-frame hysteresis, short tail, and completion:
    const nonPeriodicHysteresis = resolveAudioLockedVisualTimeNs({
      rafTimestampMs: 1030,
      visualStartMs: 1000,
      durationNs: 100_000_000,
      flashFrequencyHz: null,
      refreshHz: 100,
      vsyncFrame: 1,
      audioClock: {
        playing: true,
        contextTimeS: 1.03,
        outputContextTimeS: null,
        outputPerformanceTimeMs: null,
        outputLatencyS: 0,
      },
      audioAnchorSec: 1.0,
      cycleSlip: 0,
    });
    expect(nonPeriodicHysteresis.cycleSlip).toBe(2);
    expect(nonPeriodicHysteresis.lookupNs).toBeCloseTo(35_000_000, 0);

    const nonPeriodicTail = resolveAudioLockedVisualTimeNs({
      rafTimestampMs: 1000,
      visualStartMs: 1000,
      durationNs: 2_000_000,
      flashFrequencyHz: null,
      refreshHz: 100,
      vsyncFrame: 0,
    });
    expect(nonPeriodicTail.lookupNs).toBe(0);

    const nonPeriodicDone = resolveAudioLockedVisualTimeNs({
      rafTimestampMs: 1200,
      visualStartMs: 1000,
      durationNs: 50_000_000,
      flashFrequencyHz: null,
      refreshHz: 100,
      vsyncFrame: 6,
    });
    expect(nonPeriodicDone.lookupNs).toBe(nonPeriodicDone.elapsedNs);
  });

  it("keeps the per-cycle ON-frame count invariant across >= 1,200 cycles under +-2 ms audio jitter, 50/500 ppm drift, and 0.1 ms / 5 us / 119.98 Hz host timing", () => {
    const onNs = 8_333_333;
    const offNs = 16_666_667;
    const cycleNs = onNs + offNs;

    function runSimulation({
      cycles,
      nominalRefreshHz,
      actualDisplayHz,
      coarsenMs,
      audioMode,
      jitterMs = 0,
      driftPpm = 0,
      phaseOffsetDeg = 0,
      onDurationNs = onNs,
    }: {
      cycles: number;
      nominalRefreshHz: number;
      actualDisplayHz: number;
      coarsenMs: number;
      audioMode: boolean;
      jitterMs?: number;
      driftPpm?: number;
      phaseOffsetDeg?: number;
      onDurationNs?: number;
    }) {
      const framesPerCycle = Math.round(nominalRefreshHz / 40);
      const totalFrames = cycles * framesPerCycle;
      const durationNs = (cycles + 10) * cycleNs;
      const nominalFrameMs = 1_000 / nominalRefreshHz;
      const actualFrameMs = 1_000 / actualDisplayHz;
      const startMs = Math.floor(1_000 / coarsenMs) * coarsenMs;

      let prng = 0x9e37_79b9;
      const nextSignedUnit = () => {
        prng = (Math.imul(prng, 1_664_525) + 1_013_904_223) >>> 0;
        return (prng / 0xffff_ffff) * 2 - 1;
      };

      let vsyncFrame = 0;
      let priorRaf: number | null = null;
      let cycleSlip = 0;
      let audioAnchorSec: number | null = null;
      const cycleOnCounts: number[] = [];
      let onInCycle = 0;

      for (let k = 0; k < totalFrames; k++) {
        const rawMs = 1_000 + k * actualFrameMs;
        const rafMs = Math.floor(rawMs / coarsenMs) * coarsenMs;
        if (priorRaf !== null) {
          vsyncFrame += Math.max(1, Math.round((rafMs - priorRaf) / nominalFrameMs));
        }
        priorRaf = rafMs;

        const audioClock = audioMode
          ? {
              playing: true,
              contextTimeS:
                10 +
                ((k * actualFrameMs) / 1_000) * (1 + driftPpm * 1e-6) +
                (nextSignedUnit() * jitterMs) / 1_000,
              outputContextTimeS:
                10 +
                ((k * actualFrameMs) / 1_000) * (1 + driftPpm * 1e-6) +
                (nextSignedUnit() * jitterMs) / 1_000,
              outputPerformanceTimeMs: rafMs,
              outputLatencyS: 0.01,
            }
          : null;

        if (audioClock && audioAnchorSec === null) {
          const initial = resolveAudioLockedVisualTimeNs({
            rafTimestampMs: rafMs,
            visualStartMs: startMs,
            durationNs,
            flashFrequencyHz: 40,
            refreshHz: nominalRefreshHz,
            vsyncFrame,
            phaseOffsetDeg,
            audioClock,
            audioAnchorSec: null,
            cycleSlip: 0,
          });
          audioAnchorSec = initial.acousticTimeSec! - initial.elapsedNs / 1_000_000_000;
        }

        const timing = resolveAudioLockedVisualTimeNs({
          rafTimestampMs: rafMs,
          visualStartMs: startMs,
          durationNs,
          flashFrequencyHz: 40,
          refreshHz: nominalRefreshHz,
          vsyncFrame,
          phaseOffsetDeg,
          audioClock,
          audioAnchorSec,
          cycleSlip,
        });
        cycleSlip = timing.cycleSlip;

        const isOn = timing.lookupNs % cycleNs < onDurationNs;
        if (isOn) onInCycle += 1;
        if ((k + 1) % framesPerCycle === 0) {
          cycleOnCounts.push(onInCycle);
          onInCycle = 0;
        }
      }

      let patternChanges = 0;
      for (let i = 1; i < cycleOnCounts.length; i++) {
        if (cycleOnCounts[i] !== cycleOnCounts[i - 1]) patternChanges += 1;
      }
      return { cycleOnCounts, patternChanges, finalCycleSlip: cycleSlip };
    }

    // 1. P2 check: host-unlocked path on 120.00 Hz (0.1 ms & 5 us coarsening) and 119.98 Hz delivers 1 ON (not 2) with 0 changes:
    for (const [actualDisplayHz, coarsenMs] of [
      [120.0, 0.1],
      [120.0, 0.005],
      [119.98, 0.1],
    ] as const) {
      const res = runSimulation({
        cycles: 1_200,
        nominalRefreshHz: 120,
        actualDisplayHz,
        coarsenMs,
        audioMode: false,
      });
      expect(res.patternChanges).toBe(0);
      expect(res.cycleOnCounts.every((c) => c === 1)).toBe(true);
    }

    // 2. P1 check: audio-locked +-2 ms jitter + +-50 ppm drift at EVERY allowed offset on 120 Hz (-120, 0, +120):
    for (const deg of [-120, 0, 120] as const) {
      for (const driftPpm of [50, -50] as const) {
        const res = runSimulation({
          cycles: 1_200,
          nominalRefreshHz: 120,
          actualDisplayHz: 119.98,
          coarsenMs: 0.1,
          audioMode: true,
          jitterMs: 2.0,
          driftPpm,
          phaseOffsetDeg: deg,
        });
        expect(res.patternChanges).toBe(0);
        expect(res.cycleOnCounts.every((c) => c === 1)).toBe(true);
      }
    }

    // 3. P1 check on 160 Hz (50% duty = 2 ON / 2 OFF) across all 5 allowed offsets (-180, -90, 0, +90, +180):
    for (const deg of [-180, -90, 0, 90, 180] as const) {
      const res = runSimulation({
        cycles: 1_000,
        nominalRefreshHz: 160,
        actualDisplayHz: 160,
        coarsenMs: 0.1,
        audioMode: true,
        jitterMs: 2.0,
        driftPpm: 50,
        phaseOffsetDeg: deg,
        onDurationNs: 12_500_000,
      });
      expect(res.patternChanges).toBe(0);
      expect(res.cycleOnCounts.every((c) => c === 2)).toBe(true);
    }

    // 4. Whole-cycle Schmitt hysteresis re-alignment (+500 ppm over 2,400 cycles = +30 ms > 0.75 * 25 ms):
    const realigned = runSimulation({
      cycles: 2_400,
      nominalRefreshHz: 120,
      actualDisplayHz: 120,
      coarsenMs: 0.1,
      audioMode: true,
      jitterMs: 2.0,
      driftPpm: 500,
      phaseOffsetDeg: 0,
    });
    expect(realigned.finalCycleSlip).toBe(1);
    expect(realigned.patternChanges).toBe(0);
    expect(realigned.cycleOnCounts.every((c) => c === 1)).toBe(true);
  });
});

describe("audio clock reading", () => {
  it("reads a present clock once and answers null without a reader or a reading", () => {
    const snapshot = {
      playing: true,
      contextTimeS: 3,
      outputContextTimeS: 2.99,
      outputPerformanceTimeMs: 500,
      outputLatencyS: 0.01,
    };
    let reads = 0;
    expect(audioClockReading(() => { reads += 1; return snapshot; })).toBe(snapshot);
    expect(reads).toBe(1);
    expect(audioClockReading(() => null)).toBeNull();
    expect(audioClockReading(null)).toBeNull();
  });
});
