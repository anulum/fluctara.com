// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tactile transducer profile catalogue with primary-source provenance
//
// The vibroacoustic transducers a listener can choose for the tactile stem. Every profile
// carries its passband, resonance and vibration weighting, each value labelled as published
// by the manufacturer, a Fluctara safety envelope or unknown, with its source. The effective
// band of a profile is the manufacturer's band clipped to the stem's 25-80 Hz passband.

import {
  RESONANCE_DAMPING_GAIN_DB,
  RESONANCE_DAMPING_Q,
  TACTILE_CEILING_DBFS,
  TACTILE_CEILING_GAIN,
  TACTILE_MAX_HZ,
  TACTILE_MIN_HZ,
} from "./signal-bounds";

/** Provenance classification for a transducer hardware specification scalar. */
export type TactileValueProvenance =
  | "manufacturer_published"
  | "normative_standard"
  | "fluctara_safety_envelope"
  | "unknown";

/** Physical specification scalar paired with explicit provenance and primary-source citation. */
export interface TactileProvenanceScalar {
  /** Numeric value when published, or `null` when unpublished by the manufacturer. */
  readonly value: number | null;
  /** Canonical physical unit string (`Hz`, `ohm`, `W`, `dB`, `mm`, `m/s2/FS`, `ms`, `count`, `ratio`). */
  readonly unit: string;
  /** Provenance class (`"unknown"` whenever `value` is `null`). */
  readonly provenance: TactileValueProvenance;
  /** Primary-source citation string, or `"unpublished_by_manufacturer"` when unknown. */
  readonly source: string;
}

/** Normative human-vibration frequency-weighting curve identifier. */
export type TactileVibrationWeighting = "iso_2631_wk" | "iso_2631_wd" | "iso_5349_wh";

/** Canonical identifier for each zero-SDK vibroacoustic transducer calibration profile. */
export type TactileTransducerProfileId =
  | "generic_bounded_25_80hz"
  | "woojer_strap_4"
  | "woojer_vest_4"
  | "woojer_mat"
  | "subpac_x1"
  | "dayton_bst_1"
  | "dayton_tt25_8"
  | "dayton_tt25_16"
  | "clark_tst209"
  | "clark_tst239"
  | "clark_tst429"
  | "buttkicker_lfe"
  | "buttkicker_mini_lfe"
  | "buttkicker_gamer_plus"
  | "sensiks_pod"
  | "razer_freyja"
  | "shokz_openrun_pro_2";

/** Complete primary-source calibration specification for one vibroacoustic transducer. */
export interface TactileTransducerProfile {
  /** Stable canonical profile identifier matching Rust and Python registries. */
  readonly profileId: TactileTransducerProfileId;
  /** Manufacturer name. */
  readonly manufacturer: string;
  /** Commercial transducer model name. */
  readonly model: string;
  /** Actuation modality identifier from Fluctara's v1 actuation contract vocabulary. */
  readonly modalityId:
    | "tactile_local"
    | "vibration_whole_body"
    | "vibration_hand_arm"
    | "audio_bone";
  /** Default normative vibration frequency-weighting curve. */
  readonly defaultWeighting: TactileVibrationWeighting;
  /** Whether this profile supports air+bone phase-alignment routing. */
  readonly supportsAirBoneRouting: boolean;
  /** Manufacturer-published lower frequency bound in hertz (or unknown). */
  readonly publishedMinHz: TactileProvenanceScalar;
  /** Manufacturer-published upper frequency bound in hertz (or unknown). */
  readonly publishedMaxHz: TactileProvenanceScalar;
  /** Manufacturer-published transducer resonance frequency `Fs` in hertz (or unknown). */
  readonly resonanceHz: TactileProvenanceScalar;
  /** Manufacturer-published resonance quality factor `Q` (or unknown). */
  readonly resonanceQ: TactileProvenanceScalar;
  /** Manufacturer-published nominal electrical impedance in ohms (or unknown). */
  readonly impedanceOhm: TactileProvenanceScalar;
  /** Manufacturer-published continuous/RMS power rating in watts (or unknown). */
  readonly continuousPowerW: TactileProvenanceScalar;
  /** Manufacturer-published actuator/transducer element count (or unknown). */
  readonly transducerCount: TactileProvenanceScalar;
  /** Manufacturer-published mechanical excursion limit in millimetres (or unknown). */
  readonly excursionLimitMm: TactileProvenanceScalar;
  /** Calibrated acceleration sensitivity in `m/s²/FS` (`unknown` until externally measured). */
  readonly sensitivityMS2PerFs: TactileProvenanceScalar;
  /** Published air-conduction acoustic sensitivity in dB (Shokz DualPitch only). */
  readonly airSensitivityDb: TactileProvenanceScalar;
  /** Published bone-conduction sensitivity in dB (Shokz DualPitch only). */
  readonly boneSensitivityDb: TactileProvenanceScalar;
  /** Published air-versus-bone group delay delta in milliseconds (`unknown` when unpublished). */
  readonly airBoneDelayDeltaMs: TactileProvenanceScalar;
  /** Effective lower crossover cutoff in hertz (`>= 25 Hz`, clamped strictly to `[25, 80] Hz`). */
  readonly effectiveMinHz: number;
  /** Effective upper LR4 crossover cutoff in hertz (`<= 80 Hz`, clamped strictly to `[25, 80] Hz`). */
  readonly effectiveMaxHz: number;
  /** Passive resonance-damping notch centre in hertz when `Fs` is published in-band, else `null`. */
  readonly resonanceNotchHz: number | null;
  /** Passive resonance-damping notch gain in decibels (`<= 0 dB`, never boosting). */
  readonly resonanceNotchGainDb: number;
  /** Passive resonance-damping notch quality factor (`2.0`). */
  readonly resonanceNotchQ: number;
  /** Hard output amplitude ceiling in dBFS (`<= -12 dBFS`). */
  readonly ceilingDbfs: number;
  /** Hard linear amplitude ceiling (`10^(ceilingDbfs / 20)`). */
  readonly ceilingGain: number;
  /** Primary-source datasheet or standard citation for this hardware profile. */
  readonly primarySource: string;
}

const SOURCE_UNPUBLISHED = "unpublished_by_manufacturer";

const SOURCE_FLUCTARA_SAFETY =
  "Fluctara published safety envelope (25–80 Hz passband, -12 dBFS hard ceiling)";

const SOURCE_WOOJER_STRAP_4 = "Woojer official technical specifications (woojer.com, Strap 4)";

const SOURCE_WOOJER_VEST_4 = "Woojer official technical specifications (woojer.com, Vest 4)";

const SOURCE_WOOJER_MAT = "Woojer official technical specifications (woojer.com, Woojer Mat)";

const SOURCE_SUBPAC_X1 = "SUBPAC official technical specifications (subpac.com, X1)";

const SOURCE_DAYTON_BST1 =
  "Dayton Audio BST-1 official datasheet (daytonaudio.com, High Power Pro Tactile Bass Shaker)";

const SOURCE_DAYTON_TT25_8 =
  "Dayton Audio TT25-8 official datasheet (daytonaudio.com, Puck Tactile Transducer Mini Bass Shaker 8 Ohm)";

const SOURCE_DAYTON_TT25_16 =
  "Dayton Audio TT25-16 official datasheet (daytonaudio.com, Puck Tactile Transducer Mini Bass Shaker 16 Ohm)";

const SOURCE_CLARK_TST209 =
  "Clark Synthesis TST209 official specification sheet (clarksynthesis.com)";

const SOURCE_CLARK_TST239 =
  "Clark Synthesis TST239 Silver official specification sheet (clarksynthesis.com)";

const SOURCE_CLARK_TST429 =
  "Clark Synthesis TST429 Platinum official specification sheet (clarksynthesis.com)";

const SOURCE_BUTTKICKER_LFE =
  "ButtKicker LFE official product manual and specifications (thebuttkicker.com)";

const SOURCE_BUTTKICKER_MINI_LFE =
  "ButtKicker Mini LFE official technical specifications (thebuttkicker.com)";

const SOURCE_BUTTKICKER_GAMER_PLUS =
  "ButtKicker Gamer PLUS official technical specifications (thebuttkicker.com)";

const SOURCE_SENSIKS_POD =
  "Sensiks Sensory Reality Pod official documentation (sensiks.com; electroacoustic parameters unpublished)";

const SOURCE_RAZER_FREYJA =
  "Razer Freyja HD Haptic Gaming Cushion official technical specifications (razer.com)";

const SOURCE_SHOKZ_OPENRUN_PRO_2 =
  "Shokz OpenRun Pro 2 official technical specifications (shokz.com, DualPitch bone + air conduction)";

function publishedScalar(value: number, unit: string, source: string): TactileProvenanceScalar {
  return Object.freeze({ value, unit, provenance: "manufacturer_published", source });
}

function safetyEnvelopeScalar(value: number, unit: string): TactileProvenanceScalar {
  return Object.freeze({
    value,
    unit,
    provenance: "fluctara_safety_envelope",
    source: SOURCE_FLUCTARA_SAFETY,
  });
}

function unknownScalar(unit: string): TactileProvenanceScalar {
  return Object.freeze({ value: null, unit, provenance: "unknown", source: SOURCE_UNPUBLISHED });
}

/**
 * Intersect a transducer's published usable band with Fluctara's hard `[25, 80] Hz` safety band.
 *
 * @param publishedMinHz Manufacturer-published lower cutoff in hertz, or `null` when unpublished.
 * @param publishedMaxHz Manufacturer-published upper cutoff in hertz, or `null` when unpublished.
 * @returns Effective `[minHz, maxHz]` tuple strictly contained in `[25, 80] Hz`.
 */
export function computeEffectiveTactileBand(
  publishedMinHz: number | null,
  publishedMaxHz: number | null,
): readonly [number, number] {
  const effectiveMinHz =
    publishedMinHz !== null && publishedMinHz > TACTILE_MIN_HZ && publishedMinHz < TACTILE_MAX_HZ
      ? publishedMinHz
      : TACTILE_MIN_HZ;
  const effectiveMaxHz =
    publishedMaxHz !== null && publishedMaxHz < TACTILE_MAX_HZ && publishedMaxHz > effectiveMinHz
      ? publishedMaxHz
      : TACTILE_MAX_HZ;
  return [effectiveMinHz, effectiveMaxHz] as const;
}

function makeProfile(init: {
  readonly profileId: TactileTransducerProfileId;
  readonly manufacturer: string;
  readonly model: string;
  readonly modalityId: TactileTransducerProfile["modalityId"];
  readonly defaultWeighting: TactileVibrationWeighting;
  readonly primarySource: string;
  readonly publishedMinHz: TactileProvenanceScalar;
  readonly publishedMaxHz: TactileProvenanceScalar;
  readonly resonanceHz?: TactileProvenanceScalar;
  readonly impedanceOhm?: TactileProvenanceScalar;
  readonly continuousPowerW?: TactileProvenanceScalar;
  readonly transducerCount?: TactileProvenanceScalar;
  readonly supportsAirBoneRouting?: boolean;
  readonly airSensitivityDb?: TactileProvenanceScalar;
  readonly boneSensitivityDb?: TactileProvenanceScalar;
}): TactileTransducerProfile {
  const resonanceHz = init.resonanceHz ?? unknownScalar("Hz");
  const [effectiveMinHz, effectiveMaxHz] = computeEffectiveTactileBand(
    init.publishedMinHz.value,
    init.publishedMaxHz.value,
  );
  const resonanceNotchHz =
    resonanceHz.provenance === "manufacturer_published" &&
    resonanceHz.value !== null &&
    resonanceHz.value >= effectiveMinHz &&
    resonanceHz.value <= effectiveMaxHz
      ? resonanceHz.value
      : null;

  return Object.freeze({
    profileId: init.profileId,
    manufacturer: init.manufacturer,
    model: init.model,
    modalityId: init.modalityId,
    defaultWeighting: init.defaultWeighting,
    supportsAirBoneRouting: init.supportsAirBoneRouting ?? false,
    publishedMinHz: init.publishedMinHz,
    publishedMaxHz: init.publishedMaxHz,
    resonanceHz,
    resonanceQ: unknownScalar("ratio"),
    impedanceOhm: init.impedanceOhm ?? unknownScalar("ohm"),
    continuousPowerW: init.continuousPowerW ?? unknownScalar("W"),
    transducerCount: init.transducerCount ?? unknownScalar("count"),
    excursionLimitMm: unknownScalar("mm"),
    sensitivityMS2PerFs: unknownScalar("m/s2/FS"),
    airSensitivityDb: init.airSensitivityDb ?? unknownScalar("dB"),
    boneSensitivityDb: init.boneSensitivityDb ?? unknownScalar("dB"),
    airBoneDelayDeltaMs: unknownScalar("ms"),
    effectiveMinHz,
    effectiveMaxHz,
    resonanceNotchHz,
    resonanceNotchGainDb: resonanceNotchHz !== null ? RESONANCE_DAMPING_GAIN_DB : 0,
    resonanceNotchQ: RESONANCE_DAMPING_Q,
    ceilingDbfs: TACTILE_CEILING_DBFS,
    ceilingGain: TACTILE_CEILING_GAIN,
    primarySource: init.primarySource,
  });
}

const PROFILE_LIST: readonly TactileTransducerProfile[] = Object.freeze([
  makeProfile({
    profileId: "generic_bounded_25_80hz",
    manufacturer: "Generic",
    model: "Bounded 25–80 Hz Tactile Transducer",
    modalityId: "tactile_local",
    defaultWeighting: "iso_2631_wk",
    primarySource: SOURCE_FLUCTARA_SAFETY,
    publishedMinHz: safetyEnvelopeScalar(TACTILE_MIN_HZ, "Hz"),
    publishedMaxHz: safetyEnvelopeScalar(TACTILE_MAX_HZ, "Hz"),
  }),
  makeProfile({
    profileId: "woojer_strap_4",
    manufacturer: "Woojer",
    model: "Strap 4",
    modalityId: "tactile_local",
    defaultWeighting: "iso_2631_wk",
    primarySource: SOURCE_WOOJER_STRAP_4,
    publishedMinHz: publishedScalar(1, "Hz", SOURCE_WOOJER_STRAP_4),
    publishedMaxHz: publishedScalar(250, "Hz", SOURCE_WOOJER_STRAP_4),
    transducerCount: publishedScalar(1, "count", SOURCE_WOOJER_STRAP_4),
  }),
  makeProfile({
    profileId: "woojer_vest_4",
    manufacturer: "Woojer",
    model: "Vest 4",
    modalityId: "vibration_whole_body",
    defaultWeighting: "iso_2631_wk",
    primarySource: SOURCE_WOOJER_VEST_4,
    publishedMinHz: publishedScalar(1, "Hz", SOURCE_WOOJER_VEST_4),
    publishedMaxHz: publishedScalar(250, "Hz", SOURCE_WOOJER_VEST_4),
    transducerCount: publishedScalar(6, "count", SOURCE_WOOJER_VEST_4),
  }),
  makeProfile({
    profileId: "woojer_mat",
    manufacturer: "Woojer",
    model: "Mat",
    modalityId: "vibration_whole_body",
    defaultWeighting: "iso_2631_wk",
    primarySource: SOURCE_WOOJER_MAT,
    publishedMinHz: publishedScalar(1, "Hz", SOURCE_WOOJER_MAT),
    publishedMaxHz: publishedScalar(250, "Hz", SOURCE_WOOJER_MAT),
    impedanceOhm: publishedScalar(11, "ohm", SOURCE_WOOJER_MAT),
    transducerCount: publishedScalar(6, "count", SOURCE_WOOJER_MAT),
  }),
  makeProfile({
    profileId: "subpac_x1",
    manufacturer: "SUBPAC",
    model: "X1",
    modalityId: "vibration_whole_body",
    defaultWeighting: "iso_2631_wk",
    primarySource: SOURCE_SUBPAC_X1,
    publishedMinHz: publishedScalar(1, "Hz", SOURCE_SUBPAC_X1),
    publishedMaxHz: publishedScalar(250, "Hz", SOURCE_SUBPAC_X1),
  }),
  makeProfile({
    profileId: "dayton_bst_1",
    manufacturer: "Dayton Audio",
    model: "BST-1",
    modalityId: "vibration_whole_body",
    defaultWeighting: "iso_2631_wk",
    primarySource: SOURCE_DAYTON_BST1,
    publishedMinHz: publishedScalar(10, "Hz", SOURCE_DAYTON_BST1),
    publishedMaxHz: publishedScalar(80, "Hz", SOURCE_DAYTON_BST1),
    resonanceHz: publishedScalar(30, "Hz", SOURCE_DAYTON_BST1),
    impedanceOhm: publishedScalar(4, "ohm", SOURCE_DAYTON_BST1),
    continuousPowerW: publishedScalar(50, "W", SOURCE_DAYTON_BST1),
    transducerCount: publishedScalar(1, "count", SOURCE_DAYTON_BST1),
  }),
  makeProfile({
    profileId: "dayton_tt25_8",
    manufacturer: "Dayton Audio",
    model: "TT25-8 Puck",
    modalityId: "vibration_whole_body",
    defaultWeighting: "iso_2631_wk",
    primarySource: SOURCE_DAYTON_TT25_8,
    publishedMinHz: publishedScalar(20, "Hz", SOURCE_DAYTON_TT25_8),
    publishedMaxHz: publishedScalar(80, "Hz", SOURCE_DAYTON_TT25_8),
    resonanceHz: publishedScalar(40, "Hz", SOURCE_DAYTON_TT25_8),
    impedanceOhm: publishedScalar(8, "ohm", SOURCE_DAYTON_TT25_8),
    continuousPowerW: publishedScalar(15, "W", SOURCE_DAYTON_TT25_8),
    transducerCount: publishedScalar(1, "count", SOURCE_DAYTON_TT25_8),
  }),
  makeProfile({
    profileId: "dayton_tt25_16",
    manufacturer: "Dayton Audio",
    model: "TT25-16 Puck",
    modalityId: "vibration_whole_body",
    defaultWeighting: "iso_2631_wk",
    primarySource: SOURCE_DAYTON_TT25_16,
    publishedMinHz: publishedScalar(20, "Hz", SOURCE_DAYTON_TT25_16),
    publishedMaxHz: publishedScalar(80, "Hz", SOURCE_DAYTON_TT25_16),
    resonanceHz: publishedScalar(40, "Hz", SOURCE_DAYTON_TT25_16),
    impedanceOhm: publishedScalar(16, "ohm", SOURCE_DAYTON_TT25_16),
    continuousPowerW: publishedScalar(15, "W", SOURCE_DAYTON_TT25_16),
    transducerCount: publishedScalar(1, "count", SOURCE_DAYTON_TT25_16),
  }),
  makeProfile({
    profileId: "clark_tst209",
    manufacturer: "Clark Synthesis",
    model: "TST209",
    modalityId: "vibration_whole_body",
    defaultWeighting: "iso_2631_wk",
    primarySource: SOURCE_CLARK_TST209,
    publishedMinHz: publishedScalar(15, "Hz", SOURCE_CLARK_TST209),
    publishedMaxHz: publishedScalar(800, "Hz", SOURCE_CLARK_TST209),
    impedanceOhm: publishedScalar(4, "ohm", SOURCE_CLARK_TST209),
    continuousPowerW: publishedScalar(100, "W", SOURCE_CLARK_TST209),
    transducerCount: publishedScalar(1, "count", SOURCE_CLARK_TST209),
  }),
  makeProfile({
    profileId: "clark_tst239",
    manufacturer: "Clark Synthesis",
    model: "TST239 Silver",
    modalityId: "vibration_whole_body",
    defaultWeighting: "iso_2631_wk",
    primarySource: SOURCE_CLARK_TST239,
    publishedMinHz: publishedScalar(15, "Hz", SOURCE_CLARK_TST239),
    publishedMaxHz: publishedScalar(17_000, "Hz", SOURCE_CLARK_TST239),
    impedanceOhm: publishedScalar(4, "ohm", SOURCE_CLARK_TST239),
    continuousPowerW: publishedScalar(100, "W", SOURCE_CLARK_TST239),
    transducerCount: publishedScalar(1, "count", SOURCE_CLARK_TST239),
  }),
  makeProfile({
    profileId: "clark_tst429",
    manufacturer: "Clark Synthesis",
    model: "TST429 Platinum",
    modalityId: "vibration_whole_body",
    defaultWeighting: "iso_2631_wk",
    primarySource: SOURCE_CLARK_TST429,
    publishedMinHz: publishedScalar(5, "Hz", SOURCE_CLARK_TST429),
    publishedMaxHz: publishedScalar(17_000, "Hz", SOURCE_CLARK_TST429),
    impedanceOhm: publishedScalar(4, "ohm", SOURCE_CLARK_TST429),
    continuousPowerW: publishedScalar(135, "W", SOURCE_CLARK_TST429),
    transducerCount: publishedScalar(1, "count", SOURCE_CLARK_TST429),
  }),
  makeProfile({
    profileId: "buttkicker_lfe",
    manufacturer: "ButtKicker",
    model: "LFE",
    modalityId: "vibration_whole_body",
    defaultWeighting: "iso_2631_wk",
    primarySource: SOURCE_BUTTKICKER_LFE,
    publishedMinHz: publishedScalar(5, "Hz", SOURCE_BUTTKICKER_LFE),
    publishedMaxHz: publishedScalar(200, "Hz", SOURCE_BUTTKICKER_LFE),
    resonanceHz: publishedScalar(9, "Hz", SOURCE_BUTTKICKER_LFE),
    impedanceOhm: publishedScalar(4, "ohm", SOURCE_BUTTKICKER_LFE),
    continuousPowerW: publishedScalar(400, "W", SOURCE_BUTTKICKER_LFE),
    transducerCount: publishedScalar(1, "count", SOURCE_BUTTKICKER_LFE),
  }),
  makeProfile({
    profileId: "buttkicker_mini_lfe",
    manufacturer: "ButtKicker",
    model: "Mini LFE",
    modalityId: "vibration_whole_body",
    defaultWeighting: "iso_2631_wk",
    primarySource: SOURCE_BUTTKICKER_MINI_LFE,
    publishedMinHz: publishedScalar(10, "Hz", SOURCE_BUTTKICKER_MINI_LFE),
    publishedMaxHz: publishedScalar(200, "Hz", SOURCE_BUTTKICKER_MINI_LFE),
    impedanceOhm: publishedScalar(4, "ohm", SOURCE_BUTTKICKER_MINI_LFE),
    transducerCount: publishedScalar(1, "count", SOURCE_BUTTKICKER_MINI_LFE),
  }),
  makeProfile({
    profileId: "buttkicker_gamer_plus",
    manufacturer: "ButtKicker",
    model: "Gamer PLUS",
    modalityId: "vibration_whole_body",
    defaultWeighting: "iso_2631_wk",
    primarySource: SOURCE_BUTTKICKER_GAMER_PLUS,
    publishedMinHz: publishedScalar(5, "Hz", SOURCE_BUTTKICKER_GAMER_PLUS),
    publishedMaxHz: publishedScalar(200, "Hz", SOURCE_BUTTKICKER_GAMER_PLUS),
    impedanceOhm: publishedScalar(2, "ohm", SOURCE_BUTTKICKER_GAMER_PLUS),
    transducerCount: publishedScalar(1, "count", SOURCE_BUTTKICKER_GAMER_PLUS),
  }),
  makeProfile({
    profileId: "sensiks_pod",
    manufacturer: "Sensiks",
    model: "Sensory Reality Pod",
    modalityId: "vibration_whole_body",
    defaultWeighting: "iso_2631_wk",
    primarySource: SOURCE_SENSIKS_POD,
    publishedMinHz: unknownScalar("Hz"),
    publishedMaxHz: unknownScalar("Hz"),
  }),
  makeProfile({
    profileId: "razer_freyja",
    manufacturer: "Razer",
    model: "Freyja HD Haptic Gaming Cushion",
    modalityId: "vibration_whole_body",
    defaultWeighting: "iso_2631_wk",
    primarySource: SOURCE_RAZER_FREYJA,
    publishedMinHz: unknownScalar("Hz"),
    publishedMaxHz: unknownScalar("Hz"),
    transducerCount: publishedScalar(6, "count", SOURCE_RAZER_FREYJA),
  }),
  makeProfile({
    profileId: "shokz_openrun_pro_2",
    manufacturer: "Shokz",
    model: "OpenRun Pro 2",
    modalityId: "audio_bone",
    defaultWeighting: "iso_5349_wh",
    primarySource: SOURCE_SHOKZ_OPENRUN_PRO_2,
    publishedMinHz: publishedScalar(20, "Hz", SOURCE_SHOKZ_OPENRUN_PRO_2),
    publishedMaxHz: publishedScalar(20_000, "Hz", SOURCE_SHOKZ_OPENRUN_PRO_2),
    supportsAirBoneRouting: true,
    airSensitivityDb: publishedScalar(96.0, "dB", SOURCE_SHOKZ_OPENRUN_PRO_2),
    boneSensitivityDb: publishedScalar(101.3, "dB", SOURCE_SHOKZ_OPENRUN_PRO_2),
  }),
]);

/** Immutable lookup map of all 17 primary-source vibroacoustic transducer calibration profiles. */
export const TACTILE_TRANSDUCER_PROFILES: Readonly<
  Record<TactileTransducerProfileId, TactileTransducerProfile>
> = Object.freeze(
  Object.fromEntries(PROFILE_LIST.map((profile) => [profile.profileId, profile])) as Record<
    TactileTransducerProfileId,
    TactileTransducerProfile
  >,
);

/** Return all primary-source tactile transducer calibration profiles in canonical order. */
export function listTactileTransducerProfiles(): readonly TactileTransducerProfile[] {
  return PROFILE_LIST;
}

/**
 * Look up one validated transducer calibration profile; unknown identifiers fail closed.
 *
 * @param profileId Canonical transducer profile identifier.
 * @returns Immutable {@link TactileTransducerProfile}.
 */
export function getTactileTransducerProfile(profileId: string): TactileTransducerProfile {
  const key = profileId.trim().toLowerCase() as TactileTransducerProfileId;
  const profile = TACTILE_TRANSDUCER_PROFILES[key];
  if (!profile) {
    throw new Error(`Unknown tactile transducer profile "${profileId}".`);
  }
  return profile;
}
