// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Plan window derivation

import { describe, expect, it } from "vitest";

import {
  derivePlanWindow,
  MIN_FADE_MS,
  PLAN_CAPTURE_SCHEMA,
  PLAN_WINDOW_VERSION,
  quantiseFrames,
  type PlanWindowInput,
} from "./plan-window";
import { CHANNEL_ROUTE_RECEIPT_VERSION, CHANNEL_ROUTE_VERSION } from "../channel-route";
import type { ChannelRouteReceipt } from "../channel-route";
import { SOLFEGGIO_BEAT_HZ } from "../scene-render";
import { buildCyclePhaseMap, ZERO_PHASE_CURSOR } from "../tonal-phase";
import type { SessionPlan } from "../session-plans";

const RATE = 48_000;
const DIGEST = "a".repeat(64);

const route: ChannelRouteReceipt = {
  version: CHANNEL_ROUTE_RECEIPT_VERSION,
  route: { version: CHANNEL_ROUTE_VERSION, mode: "stereo-identity", pan: 0 },
  matrix: [
    [1, 0],
    [0, 1],
  ],
  transportEpoch: 0,
  appliedAtFrame: null,
  preservesChannelIdentity: true,
  inputChannels: 2,
  outputChannels: 2,
  waveformProbe: { input: [1, -1], output: [1, -1] },
};

function plan(overrides: Partial<SessionPlan> = {}): SessionPlan {
  return {
    id: "instant-calm",
    name: "Instant Calm",
    description: "two scenes",
    targetLayer: 1,
    loop: false,
    masterVolume: 0.7,
    scenes: [
      {
        id: "entry",
        label: "Entry",
        durationMs: 1_000,
        transitionInMs: 100,
        transitionCurve: "raised-cosine",
        body: { type: "binaural", carrierHz: 237.25, beatHz: 1.6, amplitude: 0.31 },
      },
      {
        id: "settle",
        label: "Settle",
        durationMs: 1_500,
        transitionInMs: 250,
        transitionCurve: "raised-cosine",
        body: {
          type: "isochronic",
          carrierHz: 731.5,
          pulseHz: 1.6,
          amplitude: 0.27,
          dutyCycle: 0.63,
        },
      },
    ],
    ...overrides,
  };
}

function input(overrides: Partial<PlanWindowInput> = {}): PlanWindowInput {
  return {
    plan: plan(),
    sampleRateHz: RATE,
    frameCount: quantiseFrames(2_500, RATE),
    contextStartFrame: 1_024,
    contentStartFrame: 0,
    workletIdentity: "fluctara-tonal-worklet@1",
    route,
    pcmSha256: DIGEST,
    captureMetadataSha256: DIGEST,
    ...overrides,
  };
}

describe("quantiseFrames", () => {
  it("matches the player's own conversion", () => {
    expect(quantiseFrames(1_000, RATE)).toBe(48_000);
    expect(quantiseFrames(1_000, 44_100)).toBe(44_100);
  });

  it("rounds a half away from zero, which the backend contract reimplements", () => {
    expect(quantiseFrames((2.5 * 1_000) / RATE, RATE)).toBe(3);
  });
});

describe("derivePlanWindow", () => {
  it("names the schema the backend contract reads", () => {
    const window = derivePlanWindow(input());
    expect(window.schema_version).toBe(PLAN_WINDOW_VERSION);
    expect(window.capture_schema_version).toBe(PLAN_CAPTURE_SCHEMA);
    expect(window.plan_id).toBe("instant-calm");
    expect(window.master_volume).toBe(0.7);
  });

  it("tiles the window with abutting occurrences that reach its end", () => {
    const window = derivePlanWindow(input());
    expect(window.occurrences).toHaveLength(2);
    expect(window.occurrences[0].window_start_frame).toBe(0);
    let cursor = 0;
    for (const occurrence of window.occurrences) {
      expect(occurrence.window_start_frame).toBe(cursor);
      cursor = occurrence.window_start_frame + occurrence.active_frames;
    }
    expect(cursor).toBe(window.frame_count);
  });

  it("carries the ring-out on the earlier occurrence, sized by the next entry", () => {
    const window = derivePlanWindow(input());
    // The player fades the first scene out over the SECOND scene's entry
    // transition, so 250 ms belongs to the first occurrence's tail.
    expect(window.occurrences[0].tail_frames).toBe(quantiseFrames(250, RATE));
    // A final scene of a non-looping plan is silenced at its boundary.
    expect(window.occurrences[1].tail_frames).toBe(0);
  });

  it("floors a tail at the shortest fade the player will schedule", () => {
    const abrupt = plan();
    abrupt.scenes[1] = { ...abrupt.scenes[1], transitionInMs: 0 };
    const window = derivePlanWindow(input({ plan: abrupt }));
    expect(window.occurrences[0].tail_frames).toBe(quantiseFrames(MIN_FADE_MS, RATE));
  });

  it("clamps a tail to the frames the capture actually holds", () => {
    // Window ends 100 frames after the first scene, so only 100 of the 250 ms
    // ring-out was captured and only 100 may be declared.
    const window = derivePlanWindow(input({ frameCount: quantiseFrames(1_000, RATE) + 100 }));
    expect(window.occurrences[0].tail_frames).toBe(100);
    const last = window.occurrences[window.occurrences.length - 1];
    expect(last.window_start_frame + last.active_frames).toBe(window.frame_count);
  });

  it("truncates the final occurrence rather than declaring uncaptured frames", () => {
    const window = derivePlanWindow(input({ frameCount: quantiseFrames(1_200, RATE) }));
    expect(window.occurrences[1].active_frames).toBe(quantiseFrames(200, RATE));
  });

  it("anchors each occurrence with the phase and rates in force there", () => {
    const window = derivePlanWindow(input());
    // The engine puts the carrier on the left and the carrier plus the beat on
    // the right, rather than splitting the beat around the carrier. The backend
    // contract derives its secondary carrier the same way.
    expect(window.occurrences[0].phase.left_hz).toBeCloseTo(237.25, 6);
    expect(window.occurrences[0].phase.right_hz).toBeCloseTo(237.25 + 1.6, 6);
    expect(window.occurrences[1].phase.pulse_hz).toBeCloseTo(1.6, 6);
  });

  it("gives a solfeggio scene the fixed beat the engine renders it with", () => {
    const solfeggio = plan();
    solfeggio.scenes = [
      { ...solfeggio.scenes[0], body: { type: "solfeggio", frequencyHz: 528, amplitude: 0.3 } },
      solfeggio.scenes[1],
    ];
    const window = derivePlanWindow(input({ plan: solfeggio }));
    expect(window.occurrences[0].phase.left_hz).toBeCloseTo(528, 6);
    expect(window.occurrences[0].phase.right_hz).toBeCloseTo(528 + SOLFEGGIO_BEAT_HZ, 6);
    expect(window.occurrences[0].phase.pulse_hz).toBeCloseTo(SOLFEGGIO_BEAT_HZ, 6);
  });

  it("inherits the last tonal rates through a noise scene", () => {
    const withNoise = plan();
    withNoise.scenes[1] = {
      ...withNoise.scenes[1],
      body: { type: "noise", color: "pink", amplitude: 0.2 },
    };
    const window = derivePlanWindow(input({ plan: withNoise }));
    expect(window.occurrences[1].phase.left_hz).toBeCloseTo(
      window.occurrences[0].phase.left_hz,
      6,
    );
  });

  it("re-keys every body kind into the contract's shape", () => {
    const mixed = plan();
    mixed.scenes = [
      { ...mixed.scenes[0], body: { type: "solfeggio", frequencyHz: 528, amplitude: 0.3 } },
      { ...mixed.scenes[1], body: { type: "noise", color: "brown", amplitude: 0.2 } },
    ];
    const window = derivePlanWindow(input({ plan: mixed }));
    expect(window.scenes[0]).toMatchObject({ body: { type: "solfeggio", frequency_hz: 528 } });
    expect(window.scenes[1]).toMatchObject({ body: { type: "noise", color: "brown" } });
    const iso = derivePlanWindow(input());
    expect(iso.scenes[1]).toMatchObject({ body: { type: "isochronic", duty_cycle: 0.63 } });
  });

  it("declares an ordinary start with no offset to explain", () => {
    expect(derivePlanWindow(input()).origin).toEqual({ kind: "start" });
    expect(derivePlanWindow(input()).occurrences[0].content_start_frame).toBe(0);
  });

  it("binds a seek receipt to the first occurrence it produced", () => {
    const planFrame = quantiseFrames(1_100, RATE);
    const window = derivePlanWindow(
      input({
        contentStartFrame: planFrame,
        frameCount: quantiseFrames(1_000, RATE),
        seek: {
          transportEpoch: 3,
          requestedMs: 1_100,
          resolvedPlanMs: 1_100,
          planFrame,
          absoluteFrame: planFrame,
          audioStartFrame: 96_000,
          cycle: 0,
          sceneIndex: 1,
          seekRampFrames: quantiseFrames(12, RATE),
        },
      }),
    );
    expect(window.origin).toMatchObject({ kind: "seek", plan_frame: planFrame, scene_index: 1 });
    expect(window.occurrences[0].scene_index).toBe(1);
    expect(window.occurrences[0].content_start_frame).toBe(planFrame);
  });

  it("continues phase across a loop wrap instead of restarting at zero", () => {
    const looping = plan({ loop: true });
    const window = derivePlanWindow(
      input({ plan: looping, frameCount: quantiseFrames(3_000, RATE) }),
    );
    const cycles = window.occurrences.map((occurrence) => occurrence.cycle);
    expect(cycles).toContain(1);
    const wrapped = window.occurrences.find((occurrence) => occurrence.cycle === 1);
    expect(wrapped?.content_start_frame).toBe(quantiseFrames(2_500, RATE));
    expect(wrapped?.phase.left_rad).not.toBe(window.occurrences[0].phase.left_rad);
  });

  it("gives a leading noise scene zero rates rather than borrowing later ones", () => {
    // The phase module documents this: a noise scene inherits the LAST tonal
    // rates, and in the first cycle there are none to inherit.
    const leadingNoise = plan();
    leadingNoise.scenes = [
      { ...leadingNoise.scenes[0], body: { type: "noise", color: "white", amplitude: 0.2 } },
      leadingNoise.scenes[1],
    ];
    const window = derivePlanWindow(input({ plan: leadingNoise }));
    expect(window.occurrences[0].phase).toMatchObject({
      left_hz: 0,
      right_hz: 0,
      pulse_hz: 0,
    });
    expect(window.occurrences[1].phase.left_hz).toBeCloseTo(731.5, 6);
  });

  it("advances phase through every earlier cycle when a seek lands in a later one", () => {
    // Cycle 2 of a looping plan must inherit the terminal cursor of cycles 0 and
    // 1; starting its map from zero would report a phase the player never had.
    const looping = plan({ loop: true });
    const cycleFrames = quantiseFrames(2_500, RATE);
    const window = derivePlanWindow(
      input({
        plan: looping,
        contentStartFrame: 2 * cycleFrames,
        frameCount: quantiseFrames(500, RATE),
      }),
    );
    expect(window.occurrences[0].cycle).toBe(2);
    expect(window.occurrences[0].content_start_frame).toBe(2 * cycleFrames);
    // Compared against the phase module itself rather than merely asserted to
    // differ from cycle 0: with this plan the left phase happens to coincide
    // across two cycles, so a "not equal" check would pass for the wrong reason
    // on one component and fail on another.
    let cursor = { ...ZERO_PHASE_CURSOR };
    for (let earlier = 0; earlier < 2; earlier++) {
      cursor = buildCyclePhaseMap(looping, cursor, RATE, earlier).end;
    }
    const expected = buildCyclePhaseMap(looping, cursor, RATE, 2).starts[0];
    expect(window.occurrences[0].phase).toMatchObject({
      left_rad: expected.leftRad,
      right_rad: expected.rightRad,
      pulse_rad: expected.pulseRad,
    });
  });

  it("carries the applied route exactly", () => {
    const window = derivePlanWindow(input());
    expect(window.route).toEqual({
      mode: "stereo-identity",
      pan: 0,
      matrix: [
        [1, 0],
        [0, 1],
      ],
      transport_epoch: 0,
      applied_at_frame: null,
    });
  });

  it("refuses to approximate a window it cannot derive", () => {
    expect(() => derivePlanWindow(input({ plan: plan({ scenes: [] }) }))).toThrow(
      /at least one scene/,
    );
    expect(() => derivePlanWindow(input({ frameCount: 0 }))).toThrow(/positive frame count/);
    expect(() => derivePlanWindow(input({ contentStartFrame: -1 }))).toThrow(
      /non-negative content start/,
    );
    expect(() =>
      derivePlanWindow(input({ contentStartFrame: quantiseFrames(9_000, RATE) })),
    ).toThrow(/past a non-looping plan/);
    expect(() => derivePlanWindow(input({ frameCount: quantiseFrames(9_000, RATE) }))).toThrow(
      /outlasts a non-looping plan/,
    );
    const durationless = plan();
    durationless.scenes = durationless.scenes.map((scene) => ({ ...scene, durationMs: 0 }));
    expect(() => derivePlanWindow(input({ plan: durationless }))).toThrow(/with duration/);
  });
});
