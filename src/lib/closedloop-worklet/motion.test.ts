// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Movement measured by a real accelerometer frame

import { expect, it } from "vitest";
import { buildSignalFrame } from "../sensor-bus";
import { sleepMotionG } from "./motion";

/** A frame of an accelerometer worn on the chest, with its three axes in `unit`. */
function accelerometer(unit: string, x: number[], y: number[], z: number[], axes = ["x", "y", "z"]) {
  return buildSignalFrame({
    streamId: "chest.acc",
    sourceId: "strap",
    sourceKind: "motion",
    epochId: "night",
    sequence: 1,
    numeratorHz: 50,
    channels: axes.map((axis, index) => ({
      index, channel_id: `acc_${axis}`, measure_id: `motion.acc_${axis}`, unit_ucum: unit,
    })),
    channelValues: [x, y, z].slice(0, axes.length),
    quality: [],
  });
}

it("measures the largest departure from rest in g, whatever the unit and the position of the body", () => {
  const still = accelerometer("m[g_0]", [0, 600], [0, 0], [1000, 800]);
  expect(sleepMotionG(still, false)).toBeCloseTo(0, 12);
  const turning = accelerometer("m[g_0]", [0, 0, 0], [0, 0, 0], [1000, 1300, 900]);
  expect(sleepMotionG(turning, false)).toBeCloseTo(0.3, 12);
  expect(sleepMotionG(accelerometer("[g_0]", [0], [0], [0.6]), false)).toBeCloseTo(0.4, 12);
  expect(sleepMotionG(accelerometer("m/s2", [0], [0], [1.2 * 9.80665]), false)).toBeCloseTo(0.2, 12);
});

it("reports a frame it cannot trust as unknown movement", () => {
  expect(sleepMotionG(accelerometer("m[g_0]", [0], [0], [1000]), true)).toBeNaN();
});

it("measures nothing without three axes in a known unit", () => {
  expect(sleepMotionG(accelerometer("m[g_0]", [0], [0], [], ["x", "y"]), false)).toBeNull();
  expect(sleepMotionG(accelerometer("count", [0], [0], [1000]), false)).toBeNull();
});
