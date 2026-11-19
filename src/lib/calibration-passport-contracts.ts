// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Calibration passport wire contracts and runtime validation

/** Exact passport schema identifier the server returns. */
export const PASSPORT_SCHEMA = "fluctara.calibration-passport.v1";
/** Quietest probe level in dB re full scale used by the hearing staircase. */
export const MIN_LEVEL_DBFS = -120;
/** Loudest level the passport stores in dB re full scale. */
export const MAX_LEVEL_DBFS = 0;

/** How the individual alpha frequency was obtained; ``measured_eeg`` is written only by the server. */
export type IafProvenance = "measured_eeg" | "population_estimate" | "user_entered";
/** How the resonance breathing rate was obtained; ``measured_hrv_sweep`` is written only by the server. */
export type BreathProvenance = "measured_hrv_sweep" | "user_entered";
/** How a tinnitus pitch was obtained. */
export type TinnitusProvenance = "behavioral_match" | "user_entered";
/** One ear of a headphone pair. */
export type Ear = "left" | "right";

/** Fields every passport component carries. */
export interface ComponentBase {
  /** UTC measurement instant as the server wrote it (ISO 8601). */ measured_at: string;
  /** Record the value was derived from, or ``null``. */ source_record_id: string | null;
}

/** Individual alpha frequency component. */
export interface IafComponent extends ComponentBase {
  /** Alpha peak in Hz, 6–14. */ iaf_hz: number;
  /** Optional 0–1 confidence; never invented for measured values. */ confidence: number | null;
  /** How the value was obtained. */ provenance: IafProvenance;
}

/** Resonance breathing component. */
export interface BreathComponent extends ComponentBase {
  /** Breathing rate in Hz, 0.04–0.15. */ frequency_hz: number;
  /** How the value was obtained. */ provenance: BreathProvenance;
}

/** One ear's quietest audible level of one pure tone on the measured device. */
export interface HearingThreshold {
  /** Tested ear. */ ear: Ear;
  /** Pure-tone frequency in Hz, 125–16 000. */ frequency_hz: number;
  /** Quietest audible level in dB re full scale (−120–0). */ threshold_dbfs: number;
}

/** Per-ear thresholds from the in-browser staircase on one output device. */
export interface HearingComponent extends ComponentBase {
  /** Label of the output device the thresholds belong to. */ output_device_label: string;
  /** One threshold per ear and frequency. */ thresholds: HearingThreshold[];
  /** Always behavioural psychophysics. */ provenance: "behavioral_psychophysics";
}

/** Outcome of the left, right and phase listening checks. */
export interface HeadphoneComponent extends ComponentBase {
  /** The left-only tone was heard. */ left_channel_heard: boolean;
  /** The right-only tone was heard. */ right_channel_heard: boolean;
  /** The anti-phase tone was heard (true stereo path). */ phase_check_passed: boolean;
  /** The anti-phase tone vanished, so the output is mixed to mono. */ mono_downmix_detected: boolean;
  /** Always a behavioural check. */ provenance: "behavioral_check";
}

/** Matched tinnitus pitch and optional loudness. */
export interface TinnitusComponent extends ComponentBase {
  /** Matched pitch in Hz, 125–16 000. */ matched_frequency_hz: number;
  /** Matched loudness in dB re full scale, or ``null``. */ loudness_dbfs: number | null;
  /** How the match was obtained. */ provenance: TinnitusProvenance;
}

/** Link to an instrument-measured display profile of the same account. */
export interface DisplayComponent extends ComponentBase {
  /** Owned visual calibration profile identifier. */ visual_calibration_profile_id: string;
  /** Always instrument measured. */ provenance: "instrument_measured";
}

/** Every component of one passport revision; absent components are ``null``. */
export interface PassportComponents {
  /** Individual alpha frequency. */ iaf: IafComponent | null;
  /** Resonance breathing rate. */ breath_resonance: BreathComponent | null;
  /** Per-ear hearing thresholds. */ hearing: HearingComponent | null;
  /** Headphone channel check. */ headphones: HeadphoneComponent | null;
  /** Tinnitus match. */ tinnitus: TinnitusComponent | null;
  /** Display profile link. */ display: DisplayComponent | null;
}

/** One stored passport revision as returned by the server. */
export interface CalibrationPassport {
  /** Exact schema identifier. */ schema: typeof PASSPORT_SCHEMA;
  /** Revision number, from 1. */ revision: number;
  /** SHA-256 over the revision and its components. */ passport_sha256: string;
  /** UTC recording instant. */ recorded_at: string;
  /** Components of this revision. */ components: PassportComponents;
  /** True only when both server-measured anchors are present. */ calibrated_anchors: boolean;
}

/** An empty component set for a first revision. */
export function emptyComponents(): PassportComponents {
  return { iaf: null, breath_resonance: null, hearing: null, headphones: null, tinnitus: null, display: null };
}

function record(value: unknown, what: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error(`Invalid ${what}`);
  return value as Record<string, unknown>;
}

function exactKeys(row: Record<string, unknown>, keys: readonly string[], what: string): void {
  const actual = Object.keys(row).sort();
  const expected = [...keys].sort();
  if (actual.length !== expected.length || actual.some((key, index) => key !== expected[index])) {
    throw new Error(`Unexpected ${what} fields`);
  }
}

function finite(value: unknown, min: number, max: number, what: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) throw new Error(`Invalid ${what}`);
  return value;
}

function instant(value: unknown, what: string): string {
  if (typeof value !== "string" || !/(Z|[+-]\d\d:\d\d)$/.test(value) || !Number.isFinite(Date.parse(value))) {
    throw new Error(`Invalid ${what} time`);
  }
  return value;
}

function bool(value: unknown, what: string): boolean {
  if (typeof value !== "boolean") throw new Error(`Invalid ${what}`);
  return value;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], what: string): T {
  if (typeof value !== "string" || !(allowed as readonly string[]).includes(value)) throw new Error(`Invalid ${what}`);
  return value as T;
}

const BASE_KEYS = ["measured_at", "source_record_id"] as const;

function base(row: Record<string, unknown>, what: string): ComponentBase {
  const source = row.source_record_id;
  if (source !== null && (typeof source !== "string" || !/^[a-z0-9][a-z0-9._:/+-]{0,95}$/.test(source))) {
    throw new Error(`Invalid ${what} source`);
  }
  return { measured_at: instant(row.measured_at, what), source_record_id: source };
}

function iaf(value: unknown): IafComponent | null {
  if (value === null) return null;
  const row = record(value, "IAF");
  exactKeys(row, [...BASE_KEYS, "iaf_hz", "confidence", "provenance"], "IAF");
  return {
    ...base(row, "IAF"),
    iaf_hz: finite(row.iaf_hz, 6, 14, "IAF"),
    confidence: row.confidence === null ? null : finite(row.confidence, 0, 1, "IAF confidence"),
    provenance: oneOf(row.provenance, ["measured_eeg", "population_estimate", "user_entered"] as const, "IAF provenance"),
  };
}

function breath(value: unknown): BreathComponent | null {
  if (value === null) return null;
  const row = record(value, "breathing rate");
  exactKeys(row, [...BASE_KEYS, "frequency_hz", "provenance"], "breathing rate");
  return {
    ...base(row, "breathing rate"),
    frequency_hz: finite(row.frequency_hz, 0.04, 0.15, "breathing rate"),
    provenance: oneOf(row.provenance, ["measured_hrv_sweep", "user_entered"] as const, "breathing provenance"),
  };
}

function hearing(value: unknown): HearingComponent | null {
  if (value === null) return null;
  const row = record(value, "hearing");
  exactKeys(row, [...BASE_KEYS, "output_device_label", "thresholds", "provenance"], "hearing");
  const label = row.output_device_label;
  if (typeof label !== "string" || label.length < 1 || label.length > 64) throw new Error("Invalid hearing device");
  if (!Array.isArray(row.thresholds) || row.thresholds.length < 1 || row.thresholds.length > 32) throw new Error("Invalid hearing thresholds");
  const thresholds = row.thresholds.map((item): HearingThreshold => {
    const tone = record(item, "hearing threshold");
    exactKeys(tone, ["ear", "frequency_hz", "threshold_dbfs"], "hearing threshold");
    return {
      ear: oneOf(tone.ear, ["left", "right"] as const, "ear"),
      frequency_hz: finite(tone.frequency_hz, 125, 16_000, "tone frequency"),
      threshold_dbfs: finite(tone.threshold_dbfs, MIN_LEVEL_DBFS, MAX_LEVEL_DBFS, "threshold"),
    };
  });
  const keys = new Set(thresholds.map((tone) => `${tone.ear}:${tone.frequency_hz}`));
  if (keys.size !== thresholds.length) throw new Error("Repeated hearing threshold");
  return {
    ...base(row, "hearing"),
    output_device_label: label,
    thresholds,
    provenance: oneOf(row.provenance, ["behavioral_psychophysics"] as const, "hearing provenance"),
  };
}

function headphones(value: unknown): HeadphoneComponent | null {
  if (value === null) return null;
  const row = record(value, "headphone check");
  exactKeys(row, [...BASE_KEYS, "left_channel_heard", "right_channel_heard", "phase_check_passed", "mono_downmix_detected", "provenance"], "headphone check");
  return {
    ...base(row, "headphone check"),
    left_channel_heard: bool(row.left_channel_heard, "left channel"),
    right_channel_heard: bool(row.right_channel_heard, "right channel"),
    phase_check_passed: bool(row.phase_check_passed, "phase check"),
    mono_downmix_detected: bool(row.mono_downmix_detected, "mono downmix"),
    provenance: oneOf(row.provenance, ["behavioral_check"] as const, "headphone provenance"),
  };
}

function tinnitus(value: unknown): TinnitusComponent | null {
  if (value === null) return null;
  const row = record(value, "tinnitus match");
  exactKeys(row, [...BASE_KEYS, "matched_frequency_hz", "loudness_dbfs", "provenance"], "tinnitus match");
  return {
    ...base(row, "tinnitus match"),
    matched_frequency_hz: finite(row.matched_frequency_hz, 125, 16_000, "tinnitus pitch"),
    loudness_dbfs: row.loudness_dbfs === null ? null : finite(row.loudness_dbfs, MIN_LEVEL_DBFS, MAX_LEVEL_DBFS, "tinnitus loudness"),
    provenance: oneOf(row.provenance, ["behavioral_match", "user_entered"] as const, "tinnitus provenance"),
  };
}

function display(value: unknown): DisplayComponent | null {
  if (value === null) return null;
  const row = record(value, "display link");
  exactKeys(row, [...BASE_KEYS, "visual_calibration_profile_id", "provenance"], "display link");
  const id = row.visual_calibration_profile_id;
  if (typeof id !== "string" || !/^[a-z0-9][a-z0-9._:/+-]{0,95}$/.test(id)) throw new Error("Invalid display profile");
  return {
    ...base(row, "display link"),
    visual_calibration_profile_id: id,
    provenance: oneOf(row.provenance, ["instrument_measured"] as const, "display provenance"),
  };
}

/** Validate one passport revision exactly as the server's contract states it. */
export function parsePassport(value: unknown): CalibrationPassport {
  const root = record(value, "passport");
  exactKeys(root, ["schema", "revision", "passport_sha256", "recorded_at", "components", "calibrated_anchors"], "passport");
  if (root.schema !== PASSPORT_SCHEMA) throw new Error("Unsupported passport schema");
  const revision = root.revision;
  if (typeof revision !== "number" || !Number.isInteger(revision) || revision < 1) throw new Error("Invalid passport revision");
  if (typeof root.passport_sha256 !== "string" || !/^[0-9a-f]{64}$/.test(root.passport_sha256)) throw new Error("Invalid passport digest");
  const parts = record(root.components, "passport components");
  exactKeys(parts, ["iaf", "breath_resonance", "hearing", "headphones", "tinnitus", "display"], "passport components");
  const components: PassportComponents = {
    iaf: iaf(parts.iaf),
    breath_resonance: breath(parts.breath_resonance),
    hearing: hearing(parts.hearing),
    headphones: headphones(parts.headphones),
    tinnitus: tinnitus(parts.tinnitus),
    display: display(parts.display),
  };
  const anchors = bool(root.calibrated_anchors, "calibration flag");
  const measured = components.iaf?.provenance === "measured_eeg" && components.breath_resonance?.provenance === "measured_hrv_sweep";
  if (anchors !== measured) throw new Error("Calibration flag contradicts the measured anchors");
  return {
    schema: PASSPORT_SCHEMA,
    revision,
    passport_sha256: root.passport_sha256,
    recorded_at: instant(root.recorded_at, "recording"),
    components,
    calibrated_anchors: anchors,
  };
}

/** Validate the ``GET /api/v1/calibration/passport`` view (``passport`` may be ``null``). */
export function parsePassportView(value: unknown): CalibrationPassport | null {
  const root = record(value, "passport view");
  exactKeys(root, ["passport"], "passport view");
  return root.passport === null ? null : parsePassport(root.passport);
}
