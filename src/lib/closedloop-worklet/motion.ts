// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Body movement that closes the sleep gate

import type { SignalFrameV1 } from "../sensor-bus";
import { channelSamples } from "../signal-quantity";

const AXES = ["motion.acc_x", "motion.acc_y", "motion.acc_z"] as const;

/** Factor from an accelerometer unit to standard gravity. */
const TO_G: Readonly<Record<string, number>> = { "m[g_0]": 0.001, "[g_0]": 1, "m/s2": 1 / 9.80665 };

/**
 * Largest difference between the measured acceleration and rest (1 g) in one frame.
 *
 * @param frame Canonical sensor frame.
 * @param invalid Whether the sensor marked the frame as invalid.
 * @returns Movement in g, `NaN` when the frame cannot be trusted, which closes the gate, or
 *   `null` when the frame carries no complete accelerometer.
 */
export function sleepMotionG(frame: SignalFrameV1, invalid: boolean): number | null {
  const axes: number[][] = [];
  for (const measure of AXES) {
    const position = frame.channels.findIndex((channel) => channel.measure_id === measure);
    const factor = position < 0 ? undefined : TO_G[frame.channels[position].unit_ucum];
    if (factor === undefined) return null;
    axes.push(Array.from(channelSamples(frame, position, factor)));
  }
  if (invalid) return Number.NaN;
  return axes[0].reduce(
    (largest, x, i) => Math.max(largest, Math.abs(Math.hypot(x, axes[1][i], axes[2][i]) - 1)),
    0,
  );
}
