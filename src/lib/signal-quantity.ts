// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — What a sensor channel measures, and the scale from its declared unit
import { rmssdFromRrIntervals, safetyPeakSample } from "./safety-actuator";
import type { SignalFrameV1 } from "./sensor-frame";

/** A quantity the closed loop or its safety supervisor can use. */
export type SignalQuantity = "eeg" | "heart_rate" | "beat_interval" | "respiration";

/** A channel's quantity and the factor from its declared unit to the unit used here. */
export interface ChannelQuantity {
  /** What the channel measures. */
  readonly quantity: SignalQuantity;
  /** Multiply a sample by this to get microvolts, beats per minute, milliseconds, or a raw breath signal. */
  readonly scale: number;
}

/** Safety inputs one frame carries. `null` means the frame does not measure that quantity. */
export interface FrameSafetyInputs {
  /** Heart rate in beats per minute. */
  readonly hrBpm: number | null;
  /** RMSSD in milliseconds over the intervals of this frame. */
  readonly rmssdMs: number | null;
  /** Peak EEG magnitude in microvolts. */
  readonly eegPeakUv: number | null;
}

const MICROVOLTS: Readonly<Record<string, number>> = { V: 1e6, mV: 1e3, uV: 1, nV: 1e-3 };
const MILLISECONDS: Readonly<Record<string, number>> = { s: 1e3, ms: 1 };
const BEATS_PER_MINUTE: Readonly<Record<string, number>> = { "{beats}/min": 1, "/min": 1 };
const NO_LOOP_QUANTITY = /^motion\.|acc|gyro|ecg|ppg/;

interface UnitRule {
  readonly quantity: SignalQuantity;
  readonly scales: Readonly<Record<string, number>>;
  /** Unit a serial line means when it names none. */
  readonly implied?: string;
}

/** The units a measure may declare, or `null` for a measure with no rule here. */
function unitRule(measure: string): UnitRule | null {
  if (measure === "eeg" || measure.startsWith("eeg.")) {
    return { quantity: "eeg", scales: MICROVOLTS, implied: "uV" };
  }
  if (measure === "cardiac.hr") {
    return { quantity: "heart_rate", scales: BEATS_PER_MINUTE, implied: "{beats}/min" };
  }
  if (/^cardiac\..*(rr|ibi|interbeat)/.test(measure)) {
    return { quantity: "beat_interval", scales: MILLISECONDS };
  }
  return null;
}

/**
 * Say what a channel measures and how to scale it.
 * @param measureId The channel's measure, for example `eeg.theta`.
 * @param unitUcum The channel's declared UCUM unit.
 * @returns The quantity and its scale, or `null` when the loop cannot use the channel.
 */
export function channelQuantity(measureId: string, unitUcum: string): ChannelQuantity | null {
  const measure = measureId.toLowerCase();
  if (NO_LOOP_QUANTITY.test(measure)) return null;
  const rule = unitRule(measure);
  if (rule) {
    return Object.hasOwn(rule.scales, unitUcum)
      ? { quantity: rule.quantity, scale: rule.scales[unitUcum] }
      : null;
  }
  // A breathing rate is a count per minute, not the breath signal whose phase the loop follows.
  const breath = /resp|breath/.test(measure) && !unitUcum.endsWith("/min");
  return breath ? { quantity: "respiration", scale: 1 } : null;
}

/**
 * Settle the unit of a serial channel.
 * @param measureId The channel's measure.
 * @param unit The declared unit, or `undefined` when the line names none.
 * @returns The declared unit, or the implied one for EEG and heart rate.
 */
export function serialUnit(measureId: string, unit: unknown): string {
  const rule = unitRule(measureId.toLowerCase());
  const declared = unit === undefined ? rule?.implied : unit;
  if (typeof declared !== "string" || declared === "") {
    throw new Error(`Serial ${measureId} requires unit_ucum`);
  }
  if (rule && !Object.hasOwn(rule.scales, declared)) {
    throw new Error(`Serial ${measureId} requires ${Object.keys(rule.scales).join(" or ")}`);
  }
  return declared;
}

/**
 * Copy one channel out of a frame.
 * @param frame The frame, in either layout.
 * @param position The channel's position in `frame.channels`.
 * @param scale A factor applied to every sample.
 * @returns The scaled samples in time order.
 */
export function channelSamples(frame: SignalFrameV1, position: number, scale: number): Float64Array {
  const [start, stride] =
    frame.layout === "channel_major" ? [position * frame.sample_count, 1] : [position, frame.channels.length];
  return Float64Array.from(
    { length: frame.sample_count },
    (_, index) => frame.samples.values[start + index * stride] * scale,
  );
}

function rateFromIntervals(intervalsMs: readonly number[]): number | null {
  const latest = intervalsMs.at(-1);
  return latest !== undefined && latest > 0 ? 60_000 / latest : null;
}

/**
 * Read the safety inputs a frame measures. Other quantities never stand in for a missing one.
 * @param frame A signal frame from any transport.
 * @returns Heart rate, RMSSD and the EEG peak, each `null` when the frame does not carry it.
 */
export function frameSafetyInputs(frame: SignalFrameV1): FrameSafetyInputs {
  const found: Record<SignalQuantity, number[]> = {
    eeg: [],
    heart_rate: [],
    beat_interval: [],
    respiration: [],
  };
  frame.channels.forEach((channel, position) => {
    const match = channelQuantity(channel.measure_id, channel.unit_ucum);
    if (match) found[match.quantity].push(...channelSamples(frame, position, match.scale));
  });
  const reported = found.heart_rate.at(-1);
  return {
    // A strap reports 0 while it has no beat. That is missing, and a non-finite rate stays invalid.
    hrBpm: reported === undefined || reported === 0 ? rateFromIntervals(found.beat_interval) : reported,
    rmssdMs: rmssdFromRrIntervals(found.beat_interval),
    eegPeakUv: safetyPeakSample(found.eeg),
  };
}
