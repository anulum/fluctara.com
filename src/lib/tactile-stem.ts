// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Secondary-sink 25–80 Hz somatic tactile stem with LR4 low-pass and safety gates
//
// Mixing a sub-bass tactile stem into the primary headphone AudioContext would alter the
// headphone signal and break bit-exact parity with Studio WAV/FLAC exports. Instead, this
// module opens an independent secondary AudioContext routed via `setSinkId(sinkId)` to a
// concrete non-default audio output device selected by the listener, generating a 25–80 Hz
// tactile stem derived from the session's own rhythm (2nd-order Butterworth 25 Hz high-pass
// + 4th-order Linkwitz-Riley 80 Hz low-pass, hard <= -12 dBFS excursion ceiling, 12 ms
// click-free AudioParam ramps), gated per session by the four-item somatic contraindication
// screen, and muted immediately when tactile output is switched off or the page is hidden.

import type { DiscreteMultichannelHost } from "./audio-graph";
import { verifiedModuleBytes, verifyRuntimeModule, type IntegrityFetcher } from "./module-integrity";
import { isTactileOutputAllowed } from "./sensory-axes";
import {
  validateDiscreteMultichannelRoute,
  type DiscreteMultichannelRouteV1,
} from "./channel-route";
import type { Scene } from "./session-plans";
import type { VagalMode } from "./vagal-rhythm";

/** Lower cutoff of the tactile transducer passband in hertz (infrasonic excursion guard). */
export const TACTILE_MIN_HZ = 25;

/** Upper cutoff of the 4th-order Linkwitz-Riley low-pass filter in hertz. */
export const TACTILE_MAX_HZ = 80;

/**
 * Centre carrier in hertz for sub-25 Hz rhythms so raised-cosine AM sidebands
 * `52.5 ± rhythmHz` remain strictly inside `(27.5, 77.5) Hz ⊂ [25, 80] Hz`.
 */
export const TACTILE_SUBBASS_CARRIER_HZ = 52.5;

/** Hard tactile amplitude ceiling in dBFS (`-12 dBFS`). */
export const TACTILE_CEILING_DBFS = -12;

/** Linear peak gain corresponding to {@link TACTILE_CEILING_DBFS} (`10^(-12/20) ≈ 0.251189`). */
export const TACTILE_CEILING_GAIN = Math.pow(10, TACTILE_CEILING_DBFS / 20);

/** Passive resonance-damping notch attenuation in decibels (`-3 dB`, strictly attenuating). */
export const RESONANCE_DAMPING_GAIN_DB = -3;

/** Quality factor of the passive resonance-damping peaking filter (`2.0`). */
export const RESONANCE_DAMPING_Q = 2;

/** Eight-hour daily reference duration in seconds (`28,800 s`) for `A(8)` exposure calculations. */
export const VIBRATION_EIGHT_HOUR_SECONDS = 28_800;

/** ISO 2631-1:1997 / EU Directive 2002/44/EC whole-body daily exposure action value `A(8)` (`m/s²`). */
export const ISO_2631_EAV_A8_M_S2 = 0.5;

/** ISO 2631-1:1997 / EU Directive 2002/44/EC whole-body daily exposure limit value `A(8)` (`m/s²`). */
export const ISO_2631_ELV_A8_M_S2 = 1.15;

/** ISO 2631-1:1997 / EU Directive 2002/44/EC whole-body daily VDV action threshold (`m/s^1.75`). */
export const ISO_2631_EAV_VDV_M_S175 = 9.1;

/** ISO 2631-1:1997 / EU Directive 2002/44/EC whole-body daily VDV limit threshold (`m/s^1.75`). */
export const ISO_2631_ELV_VDV_M_S175 = 21.0;

/** ISO 5349-1:2001 / EU Directive 2002/44/EC hand-arm daily exposure action value `A(8)` (`m/s²`). */
export const ISO_5349_EAV_A8_M_S2 = 2.5;

/** ISO 5349-1:2001 / EU Directive 2002/44/EC hand-arm daily exposure limit value `A(8)` (`m/s²`). */
export const ISO_5349_ELV_A8_M_S2 = 5.0;

/** Conservative uncalibrated digital-domain `A(8)` proxy action threshold in full-scale RMS units. */
export const DEFAULT_UNCALIBRATED_PROXY_EAV_A8_FS = 0.05;

/** Conservative uncalibrated digital-domain `A(8)` proxy limit threshold in full-scale RMS units. */
export const DEFAULT_UNCALIBRATED_PROXY_ELV_A8_FS = 0.115;

/** Maximum caller-calibrated bone-conduction delay compensation in milliseconds (`20 ms`). */
export const MAX_BONE_CONDUCTION_DELAY_MS = 20;

/** Minimum passive bone-conduction trim attenuation in decibels (`-24 dB`). */
export const MIN_BONE_CONDUCTION_TRIM_DB = -24;

/** Explicit authority label for uncalibrated ISO 2631-1 digital vibration-dose proxies. */
export const ISO_2631_PROXY_AUTHORITY =
  "digital_iso2631_weighted_proxy_not_calibrated_vibrometer" as const;

/** Explicit authority label for uncalibrated ISO 5349-1 digital vibration-dose proxies. */
export const ISO_5349_PROXY_AUTHORITY =
  "digital_iso5349_weighted_proxy_not_calibrated_vibrometer" as const;

/** Explicit authority label for accelerometer-calibrated ISO 2631-1 vibration-dose readouts. */
export const ISO_2631_CALIBRATED_AUTHORITY = "calibrated_transducer_iso2631_dose" as const;

/** Explicit authority label for accelerometer-calibrated ISO 5349-1 vibration-dose readouts. */
export const ISO_5349_CALIBRATED_AUTHORITY = "calibrated_transducer_iso5349_dose" as const;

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

/** Air+bone phase-alignment options for hybrid bone-conduction headsets (e.g. Shokz OpenRun Pro 2). */
export interface BoneConductionRouteOptions {
  /** Explicit caller-calibrated bone-stem delay in `[0, 20] ms` (defaults to `0` uncalibrated). */
  readonly boneDelayMs?: number;
  /** Passive bone-stem trim in `[-24, 0] dB` (strictly attenuating, defaults to `0`). */
  readonly boneTrimDb?: number;
  /** Whether to invert polarity (`180°`) on the bone-conduction stem relative to air. */
  readonly invertBonePolarity?: boolean;
}

interface ResolvedBoneConduction {
  readonly delayMs: number;
  readonly trimLinear: number;
  readonly polaritySign: 1 | -1;
}

function resolveBoneConduction(
  profile: TactileTransducerProfile,
  options?: BoneConductionRouteOptions,
): ResolvedBoneConduction {
  if (!options) {
    return { delayMs: 0, trimLinear: 1, polaritySign: 1 };
  }
  if (!profile.supportsAirBoneRouting) {
    throw new Error(
      `Transducer profile "${profile.profileId}" does not support air+bone phase routing.`,
    );
  }
  const delayMs = options.boneDelayMs ?? 0;
  const trimDb = options.boneTrimDb ?? 0;
  if (!Number.isFinite(delayMs) || delayMs < 0 || delayMs > MAX_BONE_CONDUCTION_DELAY_MS) {
    throw new Error(
      `Bone-conduction delay must be finite within [0, ${MAX_BONE_CONDUCTION_DELAY_MS}] ms.`,
    );
  }
  if (!Number.isFinite(trimDb) || trimDb > 0 || trimDb < MIN_BONE_CONDUCTION_TRIM_DB) {
    throw new Error(
      `Bone-conduction trim must be passive and finite within [${MIN_BONE_CONDUCTION_TRIM_DB}, 0] dB.`,
    );
  }
  return {
    delayMs,
    trimLinear: Math.pow(10, trimDb / 20),
    polaritySign: options.invertBonePolarity ? -1 : 1,
  };
}

/** Advisory exposure tier for cumulative ISO vibration-dose tracking. */
export type TactileVibrationDoseStatus = "nominal" | "tapering" | "limit_reached";

/** Authority boundary attached to every ISO vibration-dose snapshot. */
export type TactileVibrationDoseAuthority =
  | typeof ISO_2631_PROXY_AUTHORITY
  | typeof ISO_5349_PROXY_AUTHORITY
  | typeof ISO_2631_CALIBRATED_AUTHORITY
  | typeof ISO_5349_CALIBRATED_AUTHORITY;

/** Path of the tactile vibration-dose `AudioWorklet` module. */
export const TACTILE_DOSE_WORKLET_PATH = "/tactile-dose-worklet.js" as const;

/** Path of the worklet engine whose Rust limiter the dose worklet runs. */
export const TACTILE_DOSE_WASM_PATH = "/fluctara_worklet_wasm_bg.wasm" as const;

/** Name the tactile vibration-dose processor registers under. */
export const TACTILE_DOSE_PROCESSOR_NAME = "fluctara-tactile-dose-v1" as const;

const DOSE_WEIGHTING_CODES: Readonly<Record<TactileVibrationWeighting, number>> = {
  iso_2631_wk: 0,
  iso_2631_wd: 1,
  iso_5349_wh: 2,
};

/** The tactile stem's live vibration dose, as its limiter last reported it. */
export interface TactileDoseReport {
  /** Exposure tier. */
  readonly status: TactileVibrationDoseStatus;
  /** Dose taper in `[0, 1]`: it never rises and is `0` at the daily exposure limit value. */
  readonly taper: number;
  /** Frames counted until the stem fell silent. */
  readonly framesCounted: number;
  /** Frequency-weighted 8-hour equivalent digital RMS counted so far, an upper bound on delivery. */
  readonly weightedA8Fs: number;
  /** Calibrated `A(8)` in `m/s²`, or `null` for an uncalibrated transducer. */
  readonly estimatedA8MS2: number | null;
  /** Authority boundary: a digital proxy unless the transducer is calibrated. */
  readonly authority: TactileVibrationDoseAuthority;
}

/**
 * The sample-accurate vibration-dose limiter between the tactile ceiling and the transducer.
 *
 * It runs the Rust ISO 2631-1 / ISO 5349-1 limiter on the `AudioWorklet` thread: every sample,
 * with the level, the safety scale and the ceiling applied, is counted and then scaled by a dose
 * taper that never rises and reaches silence at the daily exposure limit value.
 */
export interface TactileDoseLimiter {
  /** Node to connect after the ceiling and before the output. */
  readonly node: AudioNode;
  /** Weighting the limiter counts with. */
  readonly weighting: TactileVibrationWeighting;
  /** Measured sensitivity in `m/s²` per full scale, or `null` when uncalibrated. */
  readonly calibrationMS2PerFs: number | null;
  /** Cap the limiter's gain in `[0, 1]`; the dose taper still applies. */
  setCap(cap: number): void;
  /** Receive each dose report; a later listener replaces an earlier one. */
  onReport(listener: (report: TactileDoseReport) => void): void;
  /** Stop counting; the limiter renders silence from then on. */
  stop(): void;
}

/** Digital proxy `A(8)` thresholds for an uncalibrated transducer, in full-scale RMS units. */
export interface TactileDoseProxyLimits {
  /** Exposure action value, where the taper begins. */
  readonly proxyEavA8Fs: number;
  /** Exposure limit value, where the stem falls silent. */
  readonly proxyElvA8Fs: number;
}

/** Message the dose worklet posts. */
interface TactileDoseWorkletMessage {
  readonly type?: string;
  readonly status?: TactileVibrationDoseStatus;
  readonly taper?: number;
  readonly framesCounted?: number;
  readonly weightedA8Fs?: number;
  readonly estimatedA8MS2?: number | null;
}

function doseAuthority(
  weighting: TactileVibrationWeighting,
  calibrated: boolean,
): TactileVibrationDoseAuthority {
  const handArm = weighting === "iso_5349_wh";
  if (calibrated) return handArm ? ISO_5349_CALIBRATED_AUTHORITY : ISO_2631_CALIBRATED_AUTHORITY;
  return handArm ? ISO_5349_PROXY_AUTHORITY : ISO_2631_PROXY_AUTHORITY;
}

function doseCalibration(profile: TactileTransducerProfile): number | null {
  return profile.sensitivityMS2PerFs.value;
}

/** Refuse a profile switch that would change how the running limiter counts the dose. */
function assertSameDoseCounting(limiter: TactileDoseLimiter, next: TactileTransducerProfile): void {
  if (
    next.defaultWeighting !== limiter.weighting ||
    doseCalibration(next) !== limiter.calibrationMS2PerFs
  ) {
    throw new Error(
      "This transducer counts vibration dose differently. Stop tactile output and start it again to switch.",
    );
  }
}

/**
 * Start the vibration-dose limiter for `profile` on `context`.
 *
 * The dose worklet and the worklet engine are verified against the build's runtime module
 * manifest before the worklet registers and the engine compiles. A browser without
 * `AudioWorklet`, or a module that fails its check, is refused, and tactile output must not start.
 *
 * An uncalibrated transducer is judged against the digital proxy thresholds; `stricterLimits` may
 * lower them (a personal limit, for example) but never raise them past the defaults.
 *
 * @param context Context the tactile stem renders on (live or offline).
 * @param profile Transducer profile whose weighting and calibration the limiter counts with.
 * @param env Optional fetch and `AudioWorkletNode` overrides.
 * @param stricterLimits Optional proxy thresholds at or below the defaults.
 * @returns The running limiter.
 */
export async function createTactileDoseLimiter(
  context: BaseAudioContext,
  profile: TactileTransducerProfile,
  env: Pick<TactileStemEnvironment, "fetcher" | "audioWorkletNode"> = {},
  stricterLimits?: TactileDoseProxyLimits,
): Promise<TactileDoseLimiter> {
  const limits = stricterLimits ?? {
    proxyEavA8Fs: DEFAULT_UNCALIBRATED_PROXY_EAV_A8_FS,
    proxyElvA8Fs: DEFAULT_UNCALIBRATED_PROXY_ELV_A8_FS,
  };
  if (
    !(limits.proxyEavA8Fs > 0) ||
    !(limits.proxyElvA8Fs > limits.proxyEavA8Fs) ||
    !(limits.proxyEavA8Fs <= DEFAULT_UNCALIBRATED_PROXY_EAV_A8_FS) ||
    !(limits.proxyElvA8Fs <= DEFAULT_UNCALIBRATED_PROXY_ELV_A8_FS)
  ) {
    throw new RangeError(
      "Vibration-dose limits must satisfy 0 < action value < limit value, at or below the defaults.",
    );
  }
  const NodeCtor = env.audioWorkletNode ?? globalThis.AudioWorkletNode;
  if (!context.audioWorklet || typeof NodeCtor !== "function") {
    throw new Error("This browser cannot run the tactile vibration-dose limiter.");
  }
  const moduleUrl = await verifyRuntimeModule(TACTILE_DOSE_WORKLET_PATH, env.fetcher);
  await context.audioWorklet.addModule(moduleUrl);
  const wasmModule = await WebAssembly.compile(
    await verifiedModuleBytes(TACTILE_DOSE_WASM_PATH, env.fetcher),
  );
  const calibration = doseCalibration(profile);
  const node = new NodeCtor(context, TACTILE_DOSE_PROCESSOR_NAME, {
    numberOfInputs: 1,
    numberOfOutputs: 1,
    outputChannelCount: [1],
    channelCount: 1,
    channelCountMode: "explicit",
    processorOptions: {
      wasmModule,
      weightingCode: DOSE_WEIGHTING_CODES[profile.defaultWeighting],
      calibrationMS2PerFs: calibration ?? 0,
      proxyEavA8Fs: limits.proxyEavA8Fs,
      proxyElvA8Fs: limits.proxyElvA8Fs,
    },
  });
  const authority = doseAuthority(profile.defaultWeighting, calibration !== null);
  let listener: ((report: TactileDoseReport) => void) | null = null;
  node.port.onmessage = (event: MessageEvent<TactileDoseWorkletMessage>) => {
    const message = event.data;
    const report: TactileDoseReport =
      message.type === "dose"
        ? {
            status: message.status ?? "limit_reached",
            taper: message.taper ?? 0,
            framesCounted: message.framesCounted ?? 0,
            weightedA8Fs: message.weightedA8Fs ?? 0,
            estimatedA8MS2: message.estimatedA8MS2 ?? null,
            authority,
          }
        : // A refused limiter renders silence; report it as the limit.
          {
            status: "limit_reached",
            taper: 0,
            framesCounted: 0,
            weightedA8Fs: 0,
            estimatedA8MS2: null,
            authority,
          };
    listener?.(report);
  };
  return {
    node,
    weighting: profile.defaultWeighting,
    calibrationMS2PerFs: calibration,
    setCap: (cap: number) => node.port.postMessage({ type: "cap", value: clampUnit(cap) }),
    onReport: (next) => {
      listener = next;
    },
    stop: () => node.port.postMessage({ type: "stop" }),
  };
}

/** Odd lookup-table length for the hard `-12 dBFS` `WaveShaperNode` ceiling curve. */
export const TACTILE_CEILING_CURVE_SAMPLES = 8193;

/**
 * Build an odd-symmetric `WaveShaperNode` transfer curve that passes `[-c, +c]` linearly and
 * hard-clips every sample outside `[-c, +c]` to `±TACTILE_CEILING_GAIN` (`-12 dBFS`).
 *
 * Web Audio maps input `x ∈ [-1, 1]` linearly across `curve[0 .. N-1]` and clamps `|x| > 1` to
 * the endpoints, so `curve[i] = max(-c, min(c, x_i))` with `oversample = "none"` guarantees
 * `|y[n]| <= TACTILE_CEILING_GAIN` regardless of AM envelope products, FM glides or LR4
 * biquad step-response overshoot.
 *
 * @param samples Odd sample count (`>= 3`, defaults to `8193`) so `x = 0` maps to an exact `0` entry.
 * @returns `Float32Array` transfer curve bounded by `±TACTILE_CEILING_GAIN`.
 */
export function buildTactileCeilingCurve(
  samples: number = TACTILE_CEILING_CURVE_SAMPLES,
): Float32Array<ArrayBuffer> {
  const count = Math.max(3, Math.floor(samples) | 1);
  const ceiling = Math.fround(TACTILE_CEILING_GAIN);
  const curve = new Float32Array(new ArrayBuffer(count * Float32Array.BYTES_PER_ELEMENT));
  const half = (count - 1) / 2;
  for (let i = 0; i < count; i += 1) {
    const x = (i - half) / half;
    if (x <= -ceiling) curve[i] = -ceiling;
    else if (x >= ceiling) curve[i] = ceiling;
    else curve[i] = Math.fround(x);
  }
  return curve;
}

const TACTILE_CEILING_CURVE = buildTactileCeilingCurve();

/** Click-free AudioParam ramp duration in seconds (`12 ms`). */
export const TACTILE_RAMP_S = 0.012;

/** Butterworth second-order quality factor (`1 / sqrt(2)`), cascaded twice for LR4. */
const BUTTERWORTH_Q = Math.SQRT1_2;

/** Four-item per-session somatic contraindication screen (never persisted). */
export interface TactileScreenConfirmation {
  /** Listener confirms absence of cardiac pacemaker, ICD, neurostimulator or electronic implant. */
  readonly noPacemakerOrImplant: boolean;
  /** Listener confirms absence of acute venous thrombosis or thrombophlebitis. */
  readonly noAcuteThrombosis: boolean;
  /** Listener confirms they are not pregnant when using a body-worn transducer. */
  readonly notPregnant: boolean;
  /** Listener confirms intact skin without wounds, inflammation or rash at the contact site. */
  readonly intactContactSkin: boolean;
}

/** Initial unchecked somatic screening state for a fresh session. */
export const EMPTY_TACTILE_SCREEN: TactileScreenConfirmation = Object.freeze({
  noPacemakerOrImplant: false,
  noAcuteThrombosis: false,
  notPregnant: false,
  intactContactSkin: false,
});

/** Return `true` only when all four somatic contraindication checks are confirmed. */
export function isTactileScreenComplete(screen: TactileScreenConfirmation): boolean {
  return (
    screen.noPacemakerOrImplant &&
    screen.noAcuteThrombosis &&
    screen.notPregnant &&
    screen.intactContactSkin
  );
}

/** Selectable non-default audio output sink for tactile transducer routing. */
export interface TactileOutputSink {
  /** Browser-assigned `MediaDeviceInfo.deviceId` (never `""`, `"default"`, or `"communications"`). */
  readonly sinkId: string;
  /** Human-readable device label, or numbered fallback when permission hides labels. */
  readonly label: string;
}

/** Minimal `MediaDeviceInfo`-compatible entry returned by device enumeration or selection. */
export interface TactileMediaDeviceEntry {
  /** Browser media device kind (for example `"audiooutput"` or `"audioinput"`). */
  readonly kind?: string;
  /** Opaque device identifier passed to `AudioContext.setSinkId`. */
  readonly deviceId: string;
  /** Human-readable device name when permission has been granted. */
  readonly label: string;
}

/** Browser `MediaDevices` surface used to list or prompt for secondary audio outputs. */
export interface TactileMediaDevices {
  /** Enumerate known media input and output devices. */
  enumerateDevices?: () => Promise<ArrayLike<TactileMediaDeviceEntry>>;
  /** Optional W3C Audio Output Devices prompt for granting a specific speaker/transducer sink. */
  selectAudioOutput?: () => Promise<TactileMediaDeviceEntry>;
}

/** Web Audio context capable of routing its destination to an explicit `sinkId`. */
export interface SinkCapableAudioContext extends BaseAudioContext {
  /** Route this context's output exclusively to `sinkId` without affecting other contexts. */
  setSinkId(sinkId: string): Promise<void>;
  /** Resume a suspended context. */
  resume(): Promise<void>;
  /** Close the context and release hardware resources. */
  close(): Promise<void>;
}

/** Injectable browser environment seams for capability checks and unit tests. */
export interface TactileStemEnvironment {
  /** Custom factory creating a fresh secondary `SinkCapableAudioContext`. */
  createContext?: () => SinkCapableAudioContext;
  /** Explicit override indicating whether `AudioContext.prototype.setSinkId` exists. */
  supportsSetSinkId?: boolean;
  /** Custom `MediaDevices` implementation for sink enumeration. */
  mediaDevices?: TactileMediaDevices;
  /** Document observed for `visibilityState` and `dataset.tactileOutput`. */
  document?: Document;
  /** Window whose `AudioContext` constructor creates the secondary context. */
  window?: Window;
  /** Optional explicit override for hardware `AudioDestinationNode.maxChannelCount`. */
  maxChannelCount?: number;
  /** Custom factory for the vibration-dose limiter (defaults to {@link createTactileDoseLimiter}). */
  createDoseLimiter?: (
    context: BaseAudioContext,
    profile: TactileTransducerProfile,
  ) => Promise<TactileDoseLimiter>;
  /** Fetch used to verify the dose worklet and its engine against the runtime module manifest. */
  fetcher?: IntegrityFetcher;
  /** `AudioWorkletNode` constructor (defaults to the global one). */
  audioWorkletNode?: typeof AudioWorkletNode;
}

function nativeAudioContextCtor(win?: Window): (new () => SinkCapableAudioContext) | undefined {
  const target = win ?? globalThis.window;
  const candidate = (target as { AudioContext?: unknown } | undefined)?.AudioContext;
  return typeof candidate === "function"
    ? (candidate as new () => SinkCapableAudioContext)
    : undefined;
}

function defaultMediaDevices(media?: TactileMediaDevices): TactileMediaDevices | undefined {
  return (
    media ??
    (globalThis.navigator?.mediaDevices as TactileMediaDevices | undefined)
  );
}

/**
 * Whether this browser supports secondary `AudioContext` routing via `setSinkId` and
 * output-device enumeration (`Chromium`-only where `AudioContext.prototype.setSinkId` exists).
 *
 * @param env Optional injectable browser environment.
 * @returns `true` when `setSinkId` and `enumerateDevices` are both available.
 */
export function canRouteTactileStem(env: TactileStemEnvironment = {}): boolean {
  const media = defaultMediaDevices(env.mediaDevices);
  if (typeof media?.enumerateDevices !== "function") return false;
  if (env.supportsSetSinkId !== undefined) return env.supportsSetSinkId;
  const Ctx = nativeAudioContextCtor(env.window);
  if (!Ctx) return false;
  return typeof (Ctx.prototype as { setSinkId?: unknown })?.setSinkId === "function";
}

/**
 * Whether `navigator.mediaDevices.selectAudioOutput` is available to authorise a sink directly.
 *
 * @param media Optional injectable `MediaDevices` object.
 * @returns `true` when `selectAudioOutput` is a function.
 */
export function canSelectAudioOutput(media?: TactileMediaDevices): boolean {
  return typeof defaultMediaDevices(media)?.selectAudioOutput === "function";
}

function isConcreteSecondarySinkId(deviceId: string): boolean {
  const trimmed = deviceId.trim();
  return trimmed !== "" && trimmed !== "default" && trimmed !== "communications";
}

/**
 * Enumerate concrete non-default `audiooutput` sinks suitable for a tactile transducer.
 *
 * The system `"default"` and `"communications"` aliases are excluded so the secondary
 * `AudioContext` is never routed implicitly into the primary headphone output.
 *
 * @param media Optional injectable `MediaDevices` object.
 * @returns Concrete selectable output sinks.
 */
export async function listTactileOutputSinks(
  media?: TactileMediaDevices,
): Promise<TactileOutputSink[]> {
  const target = defaultMediaDevices(media);
  if (typeof target?.enumerateDevices !== "function") return [];
  const raw = Array.from(await target.enumerateDevices());
  const seen = new Set<string>();
  const sinks: TactileOutputSink[] = [];
  for (const device of raw) {
    if (device.kind !== "audiooutput" || !isConcreteSecondarySinkId(device.deviceId)) continue;
    if (seen.has(device.deviceId)) continue;
    seen.add(device.deviceId);
    const label = device.label.trim() || `Secondary audio output ${sinks.length + 1}`;
    sinks.push({ sinkId: device.deviceId, label });
  }
  return sinks;
}

/**
 * Prompt the listener via `selectAudioOutput()` to grant access to one transducer sink.
 *
 * @param media Optional injectable `MediaDevices` object.
 * @returns Selected sink, or `null` when unsupported or referring to a default alias.
 */
export async function promptTactileOutputSink(
  media?: TactileMediaDevices,
): Promise<TactileOutputSink | null> {
  const target = defaultMediaDevices(media);
  if (typeof target?.selectAudioOutput !== "function") return null;
  const chosen = await target.selectAudioOutput();
  if (!isConcreteSecondarySinkId(chosen.deviceId)) return null;
  return {
    sinkId: chosen.deviceId,
    label: chosen.label.trim() || "Selected tactile output",
  };
}

/** Vagal preset rhythm descriptor driving the 25–80 Hz tactile stem. */
export interface TactileVagalRhythmInput {
  /** Discriminator selecting a vagal acoustic preset. */
  readonly kind: "vagal";
  /** Active vagal acoustic preset mode. */
  readonly mode: VagalMode;
}

/** Steady beat or pulse rhythm descriptor driving the 25–80 Hz tactile stem. */
export interface TactileSteadyRhythmInput {
  /** Discriminator selecting a steady beat or pulse frequency. */
  readonly kind: "steady";
  /** Session beat or pulse frequency in hertz, or `null` when the scene has no rhythm. */
  readonly rhythmHz: number | null;
}

/** Session rhythm descriptor from which the 25–80 Hz tactile stem is derived. */
export type TactileRhythmInput = TactileVagalRhythmInput | TactileSteadyRhythmInput;

/** Synthesised oscillator/envelope parameters inside `[25, 80] Hz`. */
export interface TactileStemSpec {
  /** Base tactile carrier frequency in `[25, 80] Hz`. */
  readonly carrierHz: number;
  /** Sinusoidal FM glide excursion in hertz (`0` when steady). */
  readonly glideHz: number;
  /** FM glide rate in hertz (`0` when steady). */
  readonly glideRateHz: number;
  /** Raised-cosine amplitude-modulation frequency in `(0, 25) Hz` (`0` for direct carrier). */
  readonly modulationHz: number;
  /** Optional slow burst-envelope frequency in hertz (`0.5 Hz` for 1 s on / 1 s off, else `0`). */
  readonly burstHz: number;
  /** Concise human-readable description of the active stem derivation. */
  readonly summary: string;
}

/**
 * Derive a `25–80 Hz` tactile stem specification from a `/plans` scene's own rhythm.
 *
 * Noise and unmodulated Solfeggio scenes carry no sub-80 Hz beat or pulse rhythm, returning
 * `{ kind: "steady", rhythmHz: null }` so the tactile stem stays silent during those scenes.
 *
 * @param scene Active plan scene, or `null` when no scene is playing.
 * @returns Rhythm input descriptor for {@link deriveTactileStemSpec}.
 */
export function tactileRhythmFromScene(scene: Scene | null): TactileRhythmInput {
  if (!scene) return { kind: "steady", rhythmHz: null };
  if (scene.body.type === "binaural") {
    return { kind: "steady", rhythmHz: scene.body.beatHz };
  }
  if (scene.body.type === "isochronic") {
    return { kind: "steady", rhythmHz: scene.body.pulseHz };
  }
  return { kind: "steady", rhythmHz: null };
}

/**
 * Map a session rhythm onto a `25–80 Hz` tactile stem specification.
 *
 * - Rhythms already inside `[25, 80] Hz` drive a direct fundamental tactile sine at `rhythmHz`.
 * - Vagal `"anti_stress"` (`25 ± 1.5 Hz` at `0.1 Hz`) centres its `± 1.5 Hz` glide at `26.5 Hz`
 *   so instantaneous frequency `25.0–28.0 Hz` remains strictly inside `[25, 80] Hz`.
 * - Sub-25 Hz rhythms (`(0, 25) Hz`) amplitude-modulate a `52.5 Hz` sub-bass carrier so both
 *   sidebands `52.5 ± rhythmHz` stay inside `(27.5, 77.5) Hz`.
 * - Rhythms above `80 Hz` fold down by powers of two into `[40, 80] Hz`.
 * - Non-positive or absent rhythms return `null` (silent stem).
 *
 * @param input Rhythm descriptor from the active session.
 * @returns Derived stem specification, or `null` when no rhythm is present.
 */
export function deriveTactileStemSpec(input: TactileRhythmInput): TactileStemSpec | null {
  if (input.kind === "vagal") {
    switch (input.mode) {
      case "anti_stress":
        return {
          carrierHz: 26.5,
          glideHz: 1.5,
          glideRateHz: 0.1,
          modulationHz: 0,
          burstHz: 0,
          summary: "26.5 ± 1.5 Hz direct glide (0.1 Hz sweep)",
        };
      case "anti_inflammatory":
        return {
          carrierHz: TACTILE_SUBBASS_CARRIER_HZ,
          glideHz: 0,
          glideRateHz: 0,
          modulationHz: 10,
          burstHz: 0.5,
          summary: "52.5 Hz sub-bass pulsed at 10 Hz (0.5 Hz envelope)",
        };
      case "low_frequency":
        return {
          carrierHz: TACTILE_SUBBASS_CARRIER_HZ,
          glideHz: 0,
          glideRateHz: 0,
          modulationHz: 1,
          burstHz: 0,
          summary: "52.5 Hz sub-bass modulated at 1 Hz",
        };
      case "ssp_inspired":
        return {
          carrierHz: TACTILE_SUBBASS_CARRIER_HZ,
          glideHz: 0,
          glideRateHz: 0,
          modulationHz: 0.1,
          burstHz: 0,
          summary: "52.5 Hz sub-bass modulated at 0.1 Hz",
        };
    }
  }

  const raw = input.rhythmHz;
  if (raw === null || !Number.isFinite(raw) || raw <= 0) return null;
  if (raw >= TACTILE_MIN_HZ && raw <= TACTILE_MAX_HZ) {
    const rounded = Math.round(raw * 100) / 100;
    return {
      carrierHz: raw,
      glideHz: 0,
      glideRateHz: 0,
      modulationHz: 0,
      burstHz: 0,
      summary: `${rounded} Hz direct tactile carrier`,
    };
  }
  if (raw > TACTILE_MAX_HZ) {
    let folded = raw;
    while (folded > TACTILE_MAX_HZ) folded /= 2;
    const rounded = Math.round(folded * 100) / 100;
    return {
      carrierHz: folded,
      glideHz: 0,
      glideRateHz: 0,
      modulationHz: 0,
      burstHz: 0,
      summary: `${rounded} Hz subharmonic tactile carrier`,
    };
  }
  const rounded = Math.round(raw * 100) / 100;
  return {
    carrierHz: TACTILE_SUBBASS_CARRIER_HZ,
    glideHz: 0,
    glideRateHz: 0,
    modulationHz: raw,
    burstHz: 0,
    summary: `52.5 Hz sub-bass modulated at ${rounded} Hz`,
  };
}

/** Reason a running tactile stem is currently muted to `0` linear gain. */
export type TactileMuteReason = "tactile_off" | "page_hidden" | "no_rhythm" | null;

/** Observable runtime snapshot emitted by {@link TactileStemController}. */
export interface TactileStemStatus {
  /** True while the secondary `AudioContext` is active and routed to `sinkId`. */
  readonly active: boolean;
  /** Bound output `sinkId`, or `null` when stopped. */
  readonly sinkId: string | null;
  /** Listener-chosen relative level in `[0, 1]` (scaled beneath `-12 dBFS`). */
  readonly level: number;
  /** Current linear gain target in `[0, TACTILE_CEILING_GAIN]`. */
  readonly targetGainLinear: number;
  /** Reason output is muted to `0`, or `null` when unmuted. */
  readonly muteReason: TactileMuteReason;
  /** Active stem derivation summary, or `null` when silent. */
  readonly summary: string | null;
  /** Active tactile transport mode (`"secondary-sink"` or `"discrete-multichannel"`). */
  readonly routingMode?: TactileRoutingMode;
  /** Active calibrated transducer profile identifier. */
  readonly profileId?: TactileTransducerProfileId;
  /** Current physiological-safety supervisor scale factor in `[0, 1]`. */
  readonly safetyScale?: number;
  /** Gain the vibration-dose limiter applies in `[0, 1]`: the lower of its cap and its dose taper. */
  readonly doseTaperGain?: number;
  /** The limiter's last dose report, or `null` before its first. */
  readonly dose?: TactileDoseReport | null;
  /** Effective lower crossover cutoff in hertz (`>= 25 Hz`). */
  readonly effectiveMinHz?: number;
  /** Effective upper LR4 crossover cutoff in hertz (`<= 80 Hz`). */
  readonly effectiveMaxHz?: number;
}

/** Tactile output routing transport mode. */
export type TactileRoutingMode = "secondary-sink" | "discrete-multichannel";

/** Handle controlling a running secondary-context `25–80 Hz` tactile stem. */
export interface TactileStemController {
  /** Read the current status snapshot. */
  status(): TactileStemStatus;
  /** Update the listener's relative level in `[0, 1]` (`1.0` maps to `-12 dBFS`). */
  setLevel(level: number): void;
  /**
   * Update the single physiological-safety supervisor scale point in `[0, 1]`.
   *
   * Strictly scales tactile output downward through the single pre-limiter gain
   * stage; `0` (stop) silences output and never adds vibration. Non-finite inputs
   * fail closed to `0`.
   */
  setSafetyScale(scale: number): void;
  /**
   * Cap the vibration-dose limiter's gain in `[0, 1]`. The limiter's own dose taper still applies
   * and never rises, so the cap can only lower output further.
   */
  setDoseTaperGain(taper: number): void;
  /**
   * Switch the active transducer calibration profile within `[25, 80] Hz`. Unknown IDs throw, and
   * so does a profile that counts vibration dose differently: restart the stem to switch to it.
   */
  setProfile(profileId: TactileTransducerProfileId): void;
  /** Update the session rhythm driving the tactile stem without reopening the sink. */
  setRhythm(rhythm: TactileRhythmInput): void;
  /** Ramp output to `0` over `12 ms` and close the secondary `AudioContext`. */
  stop(): Promise<void>;
}

/** Parameters required to start a secondary-sink tactile stem. */
export interface StartTactileStemOptions {
  /** Concrete non-default output device `sinkId`. */
  readonly sinkId: string;
  /** Completed per-session somatic contraindication screen. */
  readonly screen: TactileScreenConfirmation;
  /** Initial rhythm descriptor from the active session. */
  readonly rhythm: TactileRhythmInput;
  /** Initial relative level in `[0, 1]` (defaults to `0.7`, capped at `-12 dBFS`). */
  readonly level?: number;
  /** Optional calibrated transducer profile (defaults to `"generic_bounded_25_80hz"`). */
  readonly profileId?: TactileTransducerProfileId;
  /** Initial physiological-safety supervisor scale factor in `[0, 1]` (defaults to `1`). */
  readonly safetyScale?: number;
  /** Initial cap on the vibration-dose limiter's gain in `[0, 1]` (defaults to `1`). */
  readonly doseTaperGain?: number;
  /** Optional air+bone phase-alignment routing (valid only for `supportsAirBoneRouting` profiles). */
  readonly boneConduction?: BoneConductionRouteOptions;
  /** Optional status listener invoked whenever gain, mute state or rhythm changes. */
  readonly onStatus?: (status: TactileStemStatus) => void;
  /** Optional abort signal cancelling pending sink selection or resume before oscillators start. */
  readonly signal?: AbortSignal;
  /** Optional injectable browser environment. */
  readonly env?: TactileStemEnvironment;
}

function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function rampAudioParam(param: AudioParam, target: number, context: BaseAudioContext): void {
  if (
    context.state === "running" &&
    typeof context.currentTime === "number" &&
    typeof param.setValueAtTime === "function" &&
    typeof param.linearRampToValueAtTime === "function"
  ) {
    const now = context.currentTime;
    if (typeof param.cancelAndHoldAtTime === "function") {
      param.cancelAndHoldAtTime(now);
    } else {
      param.cancelScheduledValues(now);
      param.setValueAtTime(param.value, now);
    }
    param.linearRampToValueAtTime(target, now + TACTILE_RAMP_S);
    return;
  }
  param.value = target;
}

interface TactileFilterChain {
  readonly highpass: BiquadFilterNode;
  readonly lowpassA: BiquadFilterNode;
  readonly lowpassB: BiquadFilterNode;
  readonly resonanceNotch: BiquadFilterNode | null;
  readonly tailNode: AudioNode;
}

function buildTactileFilterChain(
  context: BaseAudioContext,
  profile: TactileTransducerProfile,
  resolvedBone: ResolvedBoneConduction,
): TactileFilterChain {
  const highpass = context.createBiquadFilter();
  highpass.type = "highpass";
  highpass.frequency.value = profile.effectiveMinHz;
  highpass.Q.value = BUTTERWORTH_Q;

  const lowpassA = context.createBiquadFilter();
  lowpassA.type = "lowpass";
  lowpassA.frequency.value = profile.effectiveMaxHz;
  lowpassA.Q.value = BUTTERWORTH_Q;

  const lowpassB = context.createBiquadFilter();
  lowpassB.type = "lowpass";
  lowpassB.frequency.value = profile.effectiveMaxHz;
  lowpassB.Q.value = BUTTERWORTH_Q;

  highpass.connect(lowpassA);
  lowpassA.connect(lowpassB);
  let tailNode: AudioNode = lowpassB;

  let resonanceNotch: BiquadFilterNode | null = null;
  if (profile.resonanceNotchHz !== null) {
    resonanceNotch = context.createBiquadFilter();
    resonanceNotch.type = "peaking";
    resonanceNotch.frequency.value = profile.resonanceNotchHz;
    resonanceNotch.Q.value = profile.resonanceNotchQ;
    if (resonanceNotch.gain) {
      resonanceNotch.gain.value = profile.resonanceNotchGainDb;
    }
    tailNode.connect(resonanceNotch);
    tailNode = resonanceNotch;
  }

  if (resolvedBone.delayMs > 0 && typeof context.createDelay === "function") {
    const boneDelayNode = context.createDelay(0.025);
    boneDelayNode.delayTime.value = resolvedBone.delayMs / 1000;
    tailNode.connect(boneDelayNode);
    tailNode = boneDelayNode;
  }

  return { highpass, lowpassA, lowpassB, resonanceNotch, tailNode };
}

function retuneTactileFilterChain(
  chain: TactileFilterChain,
  next: TactileTransducerProfile,
  context: BaseAudioContext,
): void {
  rampAudioParam(chain.highpass.frequency, next.effectiveMinHz, context);
  rampAudioParam(chain.lowpassA.frequency, next.effectiveMaxHz, context);
  rampAudioParam(chain.lowpassB.frequency, next.effectiveMaxHz, context);
  if (chain.resonanceNotch?.gain) {
    if (next.resonanceNotchHz !== null) {
      rampAudioParam(chain.resonanceNotch.frequency, next.resonanceNotchHz, context);
      rampAudioParam(chain.resonanceNotch.gain, next.resonanceNotchGainDb, context);
    } else {
      rampAudioParam(chain.resonanceNotch.gain, 0, context);
    }
  }
}

async function safeCloseContext(context: Pick<SinkCapableAudioContext, "close">): Promise<void> {
  try {
    await context.close();
  } catch {
    // Ignore secondary-context teardown errors during cleanup.
  }
}

/**
 * Start the secondary `AudioContext`, bind it via `setSinkId` to `options.sinkId`, and build
 * the `25–80 Hz` tactile stem graph (`25 Hz` Butterworth HPF -> cascaded LR4 `80 Hz` LPF ->
 * `12 ms` ramped output gain -> `±TACTILE_CEILING_GAIN` `WaveShaperNode` hard ceiling).
 *
 * Fails closed before starting any oscillator if:
 * - any of the four somatic screening items is unconfirmed,
 * - `sinkId` is empty or refers to `"default"` / `"communications"`,
 * - `setSinkId` is unsupported or rejects (closing the context immediately).
 *
 * @param options Sink, screening confirmation, initial rhythm, level and environment seams.
 * @returns Running {@link TactileStemController}.
 */
export async function startTactileStem(
  options: StartTactileStemOptions,
): Promise<TactileStemController> {
  if (!isTactileScreenComplete(options.screen)) {
    throw new Error("Confirm all four somatic screening items before starting tactile output.");
  }
  if (!isConcreteSecondarySinkId(options.sinkId)) {
    throw new Error("Choose a dedicated secondary audio output device for the tactile stem.");
  }
  let currentProfile = getTactileTransducerProfile(
    options.profileId ?? "generic_bounded_25_80hz",
  );
  const resolvedBone = resolveBoneConduction(currentProfile, options.boneConduction);
  const makeAbortError = (): Error => {
    const err = new Error("Tactile stem startup cancelled.");
    err.name = "AbortError";
    return err;
  };
  if (options.signal?.aborted) {
    throw makeAbortError();
  }
  const env = options.env ?? {};
  const doc = env.document ?? globalThis.document;
  const win = env.window ?? globalThis.window;
  const createContext =
    env.createContext ??
    (() => {
      const Ctx = nativeAudioContextCtor(win);
      if (!Ctx || typeof (Ctx.prototype as { setSinkId?: unknown }).setSinkId !== "function") {
        throw new Error("This browser does not support secondary audio-device routing.");
      }
      return new Ctx();
    });

  const context = createContext();
  if (typeof context.setSinkId !== "function") {
    await safeCloseContext(context);
    throw new Error("This browser does not support secondary audio-device routing.");
  }

  const onAbort = () => {
    void safeCloseContext(context);
  };
  options.signal?.addEventListener("abort", onAbort, { once: true });

  try {
    if (options.signal?.aborted) {
      throw makeAbortError();
    }
    await context.setSinkId(options.sinkId);
    if (options.signal?.aborted) {
      throw makeAbortError();
    }
    if (context.state === "suspended") await context.resume();
    if (options.signal?.aborted) {
      throw makeAbortError();
    }
  } catch (cause) {
    options.signal?.removeEventListener("abort", onAbort);
    await safeCloseContext(context);
    if (options.signal?.aborted || (cause instanceof Error && cause.name === "AbortError")) {
      throw makeAbortError();
    }
    throw new Error(
      cause instanceof Error && cause.message
        ? `Could not route tactile output to the selected device: ${cause.message}`
        : "Could not route tactile output to the selected device.",
    );
  } finally {
    options.signal?.removeEventListener("abort", onAbort);
  }

  let doseLimiter: TactileDoseLimiter;
  try {
    doseLimiter = await (env.createDoseLimiter ?? ((ctx, profile) => createTactileDoseLimiter(ctx, profile, env)))(
      context,
      currentProfile,
    );
  } catch (cause) {
    await safeCloseContext(context);
    throw new Error(
      cause instanceof Error && cause.message
        ? `Tactile output needs its vibration-dose limiter, which could not start: ${cause.message}`
        : "Tactile output needs its vibration-dose limiter, which could not start.",
    );
  }

  const carrierOsc = context.createOscillator();
  carrierOsc.type = "sine";
  const glideOsc = context.createOscillator();
  glideOsc.type = "sine";
  const glideGain = context.createGain();
  glideOsc.connect(glideGain);
  glideGain.connect(carrierOsc.frequency);

  const modGain = context.createGain();
  const modOsc = context.createOscillator();
  modOsc.type = "sine";
  const modDepth = context.createGain();
  modOsc.connect(modDepth);
  modDepth.connect(modGain.gain);

  const burstGain = context.createGain();
  const burstOsc = context.createOscillator();
  burstOsc.type = "sine";
  const burstDepth = context.createGain();
  burstOsc.connect(burstDepth);
  burstDepth.connect(burstGain.gain);

  const filterChain = buildTactileFilterChain(context, currentProfile, resolvedBone);

  const outputGain = context.createGain();
  outputGain.gain.value = 0;

  const ceilingLimiter = context.createWaveShaper();
  ceilingLimiter.curve = TACTILE_CEILING_CURVE;
  ceilingLimiter.oversample = "none";

  carrierOsc.connect(modGain);
  modGain.connect(burstGain);
  burstGain.connect(filterChain.highpass);
  filterChain.tailNode.connect(outputGain);
  outputGain.connect(ceilingLimiter);
  ceilingLimiter.connect(doseLimiter.node);
  doseLimiter.node.connect(context.destination);

  let currentLevel = clampUnit(options.level ?? 0.7);
  let currentSafetyScale = clampUnit(options.safetyScale ?? 1);
  let currentDoseCap = clampUnit(options.doseTaperGain ?? 1);
  let currentDose: TactileDoseReport | null = null;
  doseLimiter.setCap(currentDoseCap);
  const doseGain = () => Math.min(currentDoseCap, currentDose?.taper ?? 1);
  let currentSpec = deriveTactileStemSpec(options.rhythm);
  let stopped = false;

  const applySpec = (spec: TactileStemSpec | null) => {
    if (!spec) return;
    rampAudioParam(carrierOsc.frequency, spec.carrierHz, context);
    glideOsc.frequency.value = spec.glideRateHz > 0 ? spec.glideRateHz : 0.1;
    rampAudioParam(glideGain.gain, spec.glideHz, context);
    if (spec.modulationHz > 0) {
      modOsc.frequency.value = spec.modulationHz;
      rampAudioParam(modGain.gain, 0.5, context);
      rampAudioParam(modDepth.gain, 0.5, context);
    } else {
      rampAudioParam(modGain.gain, 1, context);
      rampAudioParam(modDepth.gain, 0, context);
    }
    if (spec.burstHz > 0) {
      burstOsc.frequency.value = spec.burstHz;
      rampAudioParam(burstGain.gain, 0.5, context);
      rampAudioParam(burstDepth.gain, 0.5, context);
    } else {
      rampAudioParam(burstGain.gain, 1, context);
      rampAudioParam(burstDepth.gain, 0, context);
    }
  };

  const currentMuteReason = (): TactileMuteReason => {
    // Reduced motion governs visual motion only; tactile output has its own axis.
    if (doc?.documentElement && !isTactileOutputAllowed(doc)) {
      return "tactile_off";
    }
    if (doc && doc.visibilityState !== "visible") return "page_hidden";
    if (!currentSpec) return "no_rhythm";
    return null;
  };

  let snapshot: TactileStemStatus = {
    active: true,
    sinkId: options.sinkId,
    level: currentLevel,
    targetGainLinear: 0,
    muteReason: currentMuteReason(),
    summary: currentSpec?.summary ?? null,
    profileId: currentProfile.profileId,
    safetyScale: currentSafetyScale,
    doseTaperGain: doseGain(),
    dose: currentDose,
    effectiveMinHz: currentProfile.effectiveMinHz,
    effectiveMaxHz: currentProfile.effectiveMaxHz,
  };

  const syncOutputGain = () => {
    if (stopped) return;
    const muteReason = currentMuteReason();
    const targetGainLinear =
      muteReason === null
        ? currentLevel * currentSafetyScale * resolvedBone.trimLinear * TACTILE_CEILING_GAIN
        : 0;
    rampAudioParam(outputGain.gain, resolvedBone.polaritySign * targetGainLinear, context);
    snapshot = {
      active: true,
      sinkId: options.sinkId,
      level: currentLevel,
      targetGainLinear,
      muteReason,
      summary: currentSpec?.summary ?? null,
      profileId: currentProfile.profileId,
      safetyScale: currentSafetyScale,
      doseTaperGain: doseGain(),
      dose: currentDose,
      effectiveMinHz: currentProfile.effectiveMinHz,
      effectiveMaxHz: currentProfile.effectiveMaxHz,
    };
    options.onStatus?.(snapshot);
  };
  // A report only updates the status: the limiter applies the taper on the audio thread, so the
  // main thread never reschedules the output gain because of it.
  doseLimiter.onReport((report) => {
    currentDose = report;
    if (stopped) return;
    snapshot = { ...snapshot, doseTaperGain: doseGain(), dose: currentDose };
    options.onStatus?.(snapshot);
  });

  applySpec(currentSpec);
  carrierOsc.start();
  glideOsc.start();
  modOsc.start();
  burstOsc.start();
  syncOutputGain();

  const onEnvironmentChange = () => syncOutputGain();
  doc?.addEventListener("visibilitychange", onEnvironmentChange);
  const observer = doc?.documentElement ? new MutationObserver(onEnvironmentChange) : null;
  observer?.observe(doc!.documentElement, {
    attributes: true,
    attributeFilter: ["data-tactile-output"],
  });

  let stopPromise: Promise<void> | null = null;

  return {
    status: () => snapshot,
    setLevel: (nextLevel: number) => {
      currentLevel = clampUnit(nextLevel);
      syncOutputGain();
    },
    setSafetyScale: (nextScale: number) => {
      currentSafetyScale = clampUnit(nextScale);
      syncOutputGain();
    },
    setDoseTaperGain: (nextTaper: number) => {
      currentDoseCap = clampUnit(nextTaper);
      doseLimiter.setCap(currentDoseCap);
      syncOutputGain();
    },
    setProfile: (nextProfileId: TactileTransducerProfileId) => {
      const next = getTactileTransducerProfile(nextProfileId);
      assertSameDoseCounting(doseLimiter, next);
      currentProfile = next;
      if (stopped) return;
      retuneTactileFilterChain(filterChain, next, context);
      syncOutputGain();
    },
    setRhythm: (nextRhythm: TactileRhythmInput) => {
      currentSpec = deriveTactileStemSpec(nextRhythm);
      applySpec(currentSpec);
      syncOutputGain();
    },
    stop: () => {
      if (stopPromise) return stopPromise;
      stopped = true;
      doc?.removeEventListener("visibilitychange", onEnvironmentChange);
      observer?.disconnect();
      rampAudioParam(outputGain.gain, 0, context);
      snapshot = {
        active: false,
        sinkId: null,
        level: currentLevel,
        targetGainLinear: 0,
        muteReason: null,
        summary: null,
        profileId: currentProfile.profileId,
        safetyScale: 0,
        doseTaperGain: doseGain(),
        dose: currentDose,
        effectiveMinHz: currentProfile.effectiveMinHz,
        effectiveMaxHz: currentProfile.effectiveMaxHz,
      };
      options.onStatus?.(snapshot);
      const settleMs = context.state === "running" ? Math.ceil(TACTILE_RAMP_S * 1000) : 0;
      stopPromise = new Promise<void>((resolve) => {
        setTimeout(() => {
          carrierOsc.stop();
          glideOsc.stop();
          modOsc.stop();
          burstOsc.stop();
          doseLimiter.stop();
          void safeCloseContext(context).finally(resolve);
        }, settleMs);
      });
      return stopPromise;
    },
  };
}


/**
 * Probe the hardware destination maximum channel count without leaving an open `AudioContext`.
 * Returns `2` when Web Audio is unavailable.
 *
 * @param env Optional injectable browser environment.
 * @returns Integer hardware `maxChannelCount` (`>= 1`).
 */
export function probeHardwareMaxChannelCount(env: TactileStemEnvironment = {}): number {
  if (
    typeof env.maxChannelCount === "number" &&
    Number.isFinite(env.maxChannelCount) &&
    env.maxChannelCount >= 1
  ) {
    return Math.floor(env.maxChannelCount);
  }
  const Ctx = nativeAudioContextCtor(env.window);
  if (!Ctx) return 2;
  let probe: SinkCapableAudioContext | null = null;
  try {
    probe = new Ctx();
    const count = probe.destination?.maxChannelCount;
    return typeof count === "number" && Number.isFinite(count) && count >= 1
      ? Math.floor(count)
      : 2;
  } catch {
    return 2;
  } finally {
    if (probe && typeof probe.close === "function") {
      void safeCloseContext(probe);
    }
  }
}

/**
 * Whether this device exposes `>= 4` discrete Web Audio output channels for clock-locked
 * headphone + tactile multichannel routing.
 *
 * @param env Optional injectable browser environment.
 * @returns `true` when `probeHardwareMaxChannelCount(env) >= 4`.
 */
export function canRouteDiscreteMultichannel(env: TactileStemEnvironment = {}): boolean {
  return probeHardwareMaxChannelCount(env) >= 4;
}

/**
 * Derive a `25–80 Hz` tactile rhythm descriptor from an audited Studio generator request body.
 * Recognises beat, pulse, and modulation frequency keys; returns silent `{ rhythmHz: null }`
 * for unmodulated noise or pure-carrier renders.
 *
 * @param body Frozen Studio generator request parameters.
 * @returns Rhythm input descriptor for {@link deriveTactileStemSpec}.
 */
export function tactileRhythmFromStudioRequest(
  body: Readonly<Record<string, unknown>>,
): TactileRhythmInput {
  const rhythmKeys = [
    "beat_frequency",
    "beat_hz",
    "pulse_frequency",
    "pulse_hz",
    "modulation_frequency",
    "modulation_hz",
    "rhythm_hz",
  ] as const;
  for (const key of rhythmKeys) {
    const raw = body[key];
    if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
      return { kind: "steady", rhythmHz: raw };
    }
  }
  return { kind: "steady", rhythmHz: null };
}

/** Parameters required to attach a clock-locked `25–80 Hz` tactile stem to a discrete multichannel merger. */
export interface AttachDiscreteTactileOptions {
  /** Shared `BaseAudioContext` (live `AudioContext` or `OfflineAudioContext`) owning the hardware clock. */
  readonly context: BaseAudioContext;
  /** Explicit discrete `ChannelMergerNode` feeding `context.destination`. */
  readonly merger: ChannelMergerNode;
  /** Validated discrete multichannel route declaring non-overlapping headphone and tactile channels. */
  readonly route: DiscreteMultichannelRouteV1;
  /** Completed per-session four-item somatic contraindication screen. */
  readonly screen: TactileScreenConfirmation;
  /** Initial rhythm descriptor from the active session. */
  readonly rhythm: TactileRhythmInput;
  /** Initial relative level in `[0, 1]` (defaults to `0.7`, capped at `-12 dBFS`). */
  readonly level?: number;
  /** Optional calibrated transducer profile (defaults to `"generic_bounded_25_80hz"`). */
  readonly profileId?: TactileTransducerProfileId;
  /** Initial physiological-safety supervisor scale factor in `[0, 1]` (defaults to `1`). */
  readonly safetyScale?: number;
  /** Initial cap on the vibration-dose limiter's gain in `[0, 1]` (defaults to `1`). */
  readonly doseTaperGain?: number;
  /** Optional air+bone phase-alignment routing (valid only for `supportsAirBoneRouting` profiles). */
  readonly boneConduction?: BoneConductionRouteOptions;
  /** Optional status listener invoked whenever gain, mute state or rhythm changes. */
  readonly onStatus?: (status: TactileStemStatus) => void;
  /** Optional live discrete multichannel host so merger rebuilds (e.g. seek) keep tactile output wired. */
  readonly host?: DiscreteMultichannelHost;
  /** Running vibration-dose limiter on `context` (see {@link createTactileDoseLimiter}); required. */
  readonly doseLimiter: TactileDoseLimiter;
  /** Optional injectable browser environment (e.g. custom `document`). */
  readonly env?: TactileStemEnvironment;
}

/**
 * Attach the `25–80 Hz` somatic tactile stem (`25 Hz` Butterworth HPF -> cascaded LR4 `80 Hz`
 * LPF -> `12 ms` ramped gain -> hard `-12 dBFS` `WaveShaperNode` ceiling) strictly onto
 * `options.route.tactileChannels` of `options.merger`, locked to the exact same hardware sample
 * clock as the dichotic headphone channels with zero cross-channel bleed.
 *
 * Enforces the identical four-item somatic contraindication screen, independent
 * `data-tactile-output` accessibility axis, and `visibilityState` mute rule. Stopping tears down
 * only the tactile oscillator/filter nodes without closing the shared `BaseAudioContext`.
 *
 * @param options Shared context, discrete merger, validated route, screening confirmation and rhythm.
 * @returns Running {@link TactileStemController}.
 */
export function attachDiscreteMultichannelTactileStem(
  options: AttachDiscreteTactileOptions,
): TactileStemController {
  if (!isTactileScreenComplete(options.screen)) {
    throw new Error("Confirm all four somatic screening items before starting tactile output.");
  }
  const { context, merger, route, doseLimiter } = options;
  validateDiscreteMultichannelRoute(route, context.destination.maxChannelCount);
  let currentProfile = getTactileTransducerProfile(
    options.profileId ?? "generic_bounded_25_80hz",
  );
  if (!doseLimiter) {
    throw new Error("Tactile output needs its vibration-dose limiter; create it before attaching.");
  }
  assertSameDoseCounting(doseLimiter, currentProfile);
  const resolvedBone = resolveBoneConduction(currentProfile, options.boneConduction);

  const doc = options.env?.document ?? globalThis.document;
  const [tactileLeft, tactileRight] = route.tactileChannels;
  const channelLabel = `channels:${tactileLeft + 1}-${tactileRight + 1}`;

  const carrierOsc = context.createOscillator();
  carrierOsc.type = "sine";
  const glideOsc = context.createOscillator();
  glideOsc.type = "sine";
  const glideGain = context.createGain();
  glideOsc.connect(glideGain);
  glideGain.connect(carrierOsc.frequency);

  const modGain = context.createGain();
  const modOsc = context.createOscillator();
  modOsc.type = "sine";
  const modDepth = context.createGain();
  modOsc.connect(modDepth);
  modDepth.connect(modGain.gain);

  const burstGain = context.createGain();
  const burstOsc = context.createOscillator();
  burstOsc.type = "sine";
  const burstDepth = context.createGain();
  burstOsc.connect(burstDepth);
  burstDepth.connect(burstGain.gain);

  const filterChain = buildTactileFilterChain(context, currentProfile, resolvedBone);

  const outputGain = context.createGain();
  outputGain.gain.value = 0;

  const ceilingLimiter = context.createWaveShaper();
  ceilingLimiter.curve = TACTILE_CEILING_CURVE;
  ceilingLimiter.oversample = "none";

  carrierOsc.connect(modGain);
  modGain.connect(burstGain);
  burstGain.connect(filterChain.highpass);
  filterChain.tailNode.connect(outputGain);
  outputGain.connect(ceilingLimiter);
  ceilingLimiter.connect(doseLimiter.node);
  let activeMerger: ChannelMergerNode = merger;
  doseLimiter.node.connect(activeMerger, 0, tactileLeft);
  doseLimiter.node.connect(activeMerger, 0, tactileRight);

  let currentLevel = clampUnit(options.level ?? 0.7);
  let currentSafetyScale = clampUnit(options.safetyScale ?? 1);
  let currentDoseCap = clampUnit(options.doseTaperGain ?? 1);
  let currentDose: TactileDoseReport | null = null;
  doseLimiter.setCap(currentDoseCap);
  const doseGain = () => Math.min(currentDoseCap, currentDose?.taper ?? 1);
  let currentSpec = deriveTactileStemSpec(options.rhythm);
  let stopped = false;

  const applySpec = (spec: TactileStemSpec | null) => {
    if (!spec) return;
    rampAudioParam(carrierOsc.frequency, spec.carrierHz, context);
    glideOsc.frequency.value = spec.glideRateHz > 0 ? spec.glideRateHz : 0.1;
    rampAudioParam(glideGain.gain, spec.glideHz, context);
    if (spec.modulationHz > 0) {
      modOsc.frequency.value = spec.modulationHz;
      rampAudioParam(modGain.gain, 0.5, context);
      rampAudioParam(modDepth.gain, 0.5, context);
    } else {
      rampAudioParam(modGain.gain, 1, context);
      rampAudioParam(modDepth.gain, 0, context);
    }
    if (spec.burstHz > 0) {
      burstOsc.frequency.value = spec.burstHz;
      rampAudioParam(burstGain.gain, 0.5, context);
      rampAudioParam(burstDepth.gain, 0.5, context);
    } else {
      rampAudioParam(burstGain.gain, 1, context);
      rampAudioParam(burstDepth.gain, 0, context);
    }
  };

  const currentMuteReason = (): TactileMuteReason => {
    if (doc?.documentElement && !isTactileOutputAllowed(doc)) {
      return "tactile_off";
    }
    if (doc && doc.visibilityState !== "visible") return "page_hidden";
    if (!currentSpec) return "no_rhythm";
    return null;
  };

  let snapshot: TactileStemStatus = {
    active: true,
    sinkId: channelLabel,
    level: currentLevel,
    targetGainLinear: 0,
    muteReason: currentMuteReason(),
    summary: currentSpec?.summary ?? null,
    routingMode: "discrete-multichannel",
    profileId: currentProfile.profileId,
    safetyScale: currentSafetyScale,
    doseTaperGain: doseGain(),
    dose: currentDose,
    effectiveMinHz: currentProfile.effectiveMinHz,
    effectiveMaxHz: currentProfile.effectiveMaxHz,
  };

  const syncOutputGain = () => {
    if (stopped) return;
    const muteReason = currentMuteReason();
    const targetGainLinear =
      muteReason === null
        ? currentLevel * currentSafetyScale * resolvedBone.trimLinear * TACTILE_CEILING_GAIN
        : 0;
    rampAudioParam(outputGain.gain, resolvedBone.polaritySign * targetGainLinear, context);
    snapshot = {
      active: true,
      sinkId: channelLabel,
      level: currentLevel,
      targetGainLinear,
      muteReason,
      summary: currentSpec?.summary ?? null,
      routingMode: "discrete-multichannel",
      profileId: currentProfile.profileId,
      safetyScale: currentSafetyScale,
      doseTaperGain: doseGain(),
      dose: currentDose,
      effectiveMinHz: currentProfile.effectiveMinHz,
      effectiveMaxHz: currentProfile.effectiveMaxHz,
    };
    options.onStatus?.(snapshot);
  };
  // A report only updates the status: the limiter applies the taper on the audio thread, so the
  // main thread never reschedules the output gain because of it.
  doseLimiter.onReport((report) => {
    currentDose = report;
    if (stopped) return;
    snapshot = { ...snapshot, doseTaperGain: doseGain(), dose: currentDose };
    options.onStatus?.(snapshot);
  });

  applySpec(currentSpec);
  carrierOsc.start();
  glideOsc.start();
  modOsc.start();
  burstOsc.start();
  syncOutputGain();

  const onEnvironmentChange = () => syncOutputGain();
  doc?.addEventListener("visibilitychange", onEnvironmentChange);
  const observer = doc?.documentElement ? new MutationObserver(onEnvironmentChange) : null;
  observer?.observe(doc!.documentElement, {
    attributes: true,
    attributeFilter: ["data-tactile-output"],
  });
  const unsubscribeReattach = options.host?.onDiscreteOutputReattached?.((nextOutput) => {
    if (stopped || nextOutput.merger === activeMerger) return;
    try {
      doseLimiter.node.disconnect(activeMerger);
    } catch {
      // Ignore already-disconnected merger.
    }
    activeMerger = nextOutput.merger;
    doseLimiter.node.connect(activeMerger, 0, nextOutput.route.tactileChannels[0]);
    doseLimiter.node.connect(activeMerger, 0, nextOutput.route.tactileChannels[1]);
  });

  let stopPromise: Promise<void> | null = null;

  return {
    status: () => snapshot,
    setLevel: (nextLevel: number) => {
      currentLevel = clampUnit(nextLevel);
      syncOutputGain();
    },
    setSafetyScale: (nextScale: number) => {
      currentSafetyScale = clampUnit(nextScale);
      syncOutputGain();
    },
    setDoseTaperGain: (nextTaper: number) => {
      currentDoseCap = clampUnit(nextTaper);
      doseLimiter.setCap(currentDoseCap);
      syncOutputGain();
    },
    setProfile: (nextProfileId: TactileTransducerProfileId) => {
      const next = getTactileTransducerProfile(nextProfileId);
      assertSameDoseCounting(doseLimiter, next);
      currentProfile = next;
      if (stopped) return;
      retuneTactileFilterChain(filterChain, next, context);
      syncOutputGain();
    },
    setRhythm: (nextRhythm: TactileRhythmInput) => {
      currentSpec = deriveTactileStemSpec(nextRhythm);
      applySpec(currentSpec);
      syncOutputGain();
    },
    stop: () => {
      if (stopPromise) return stopPromise;
      stopped = true;
      unsubscribeReattach?.();
      doc?.removeEventListener("visibilitychange", onEnvironmentChange);
      observer?.disconnect();
      rampAudioParam(outputGain.gain, 0, context);
      snapshot = {
        active: false,
        sinkId: null,
        level: currentLevel,
        targetGainLinear: 0,
        muteReason: null,
        summary: null,
        routingMode: "discrete-multichannel",
        profileId: currentProfile.profileId,
        safetyScale: 0,
        doseTaperGain: doseGain(),
        dose: currentDose,
        effectiveMinHz: currentProfile.effectiveMinHz,
        effectiveMaxHz: currentProfile.effectiveMaxHz,
      };
      options.onStatus?.(snapshot);
      const settleMs = context.state === "running" ? Math.ceil(TACTILE_RAMP_S * 1000) : 0;
      stopPromise = new Promise<void>((resolve) => {
        setTimeout(() => {
          try {
            carrierOsc.stop();
            glideOsc.stop();
            modOsc.stop();
            burstOsc.stop();
          } catch {
            // Ignore oscillators already stopped on teardown.
          }
          try {
            ceilingLimiter.disconnect();
          } catch {
            // Ignore already-disconnected limiter.
          }
          try {
            doseLimiter.node.disconnect();
          } catch {
            // Ignore an already-disconnected dose limiter.
          }
          doseLimiter.stop();
          resolve();
        }, settleMs);
      });
      return stopPromise;
    },
  };
}
