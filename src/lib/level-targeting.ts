// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Playing a tonal render a chosen number of decibels above the listener's threshold
//
// The hearing check measures, per ear and tone, the quietest level the listener hears on one
// output device, in dB re full scale of a sine's peak. A tonal render names its carrier and the
// level it is delivered at (the louder ear's sine-equivalent level, in the same scale). Playing
// the render N dB above the threshold (N dB SL) is then a gain: the threshold at the carrier, plus
// N, minus the delivered level. The gain only ever attenuates; a target above the render plays
// the render unchanged and says so.
import type { Ear, HearingComponent, HearingThreshold } from "./calibration-passport-contracts";

/** Sensation levels offered, in dB above the listener's threshold. */
export const LEVEL_TARGETS_DB_SL = [20, 30, 40] as const;

/** One of {@link LEVEL_TARGETS_DB_SL}. */
export type LevelTargetDbSl = (typeof LEVEL_TARGETS_DB_SL)[number];

/** What a tonal render says about its carrier, from its response headers. */
export interface CarrierLevel {
  /** Carrier frequency in Hz. */ carrierHz: number;
  /** Delivered level in dB re full scale, or ``null`` for a silent render. */ levelDbfs: number | null;
}

/** The playback gain for a level target, and whether the render is loud enough to reach it. */
export interface LevelTarget {
  /** Gain in ``(0, 1]`` applied as a ceiling on the player's output. */ gain: number;
  /** ``false`` when the target lies above the render: it then plays unchanged. */ reachable: boolean;
}

const LEVEL_PATTERN = /^-?\d+(?:\.\d+)?$/;

/**
 * Read ``X-Fluctara-Carrier-Hz`` and ``X-Fluctara-Carrier-Level-dBFS`` from a render's response.
 *
 * Returns ``null`` when either header is missing or malformed, or when the level is above full
 * scale: such a render offers no level target.
 */
export function carrierLevelFromHeaders(headers: Headers): CarrierLevel | null {
  const hz = headers.get("X-Fluctara-Carrier-Hz");
  const level = headers.get("X-Fluctara-Carrier-Level-dBFS");
  if (hz === null || level === null) return null;
  const carrierHz = Number(hz);
  if (!Number.isFinite(carrierHz) || carrierHz <= 0) return null;
  if (level === "silent") return { carrierHz, levelDbfs: null };
  if (!LEVEL_PATTERN.test(level)) return null;
  const levelDbfs = Number(level);
  return levelDbfs <= 0 ? { carrierHz, levelDbfs } : null;
}

/** One ear's threshold at ``frequencyHz``: interpolated in log₂ f between measured tones, nearest outside. */
function earThresholdDbfs(tones: readonly HearingThreshold[], frequencyHz: number): number | null {
  const sorted = [...tones].sort((a, b) => a.frequency_hz - b.frequency_hz);
  const above = sorted.findIndex((tone) => tone.frequency_hz >= frequencyHz);
  if (above === -1) return sorted.length > 0 ? sorted[sorted.length - 1].threshold_dbfs : null;
  const high = sorted[above];
  if (above === 0 || high.frequency_hz === frequencyHz) return high.threshold_dbfs;
  const low = sorted[above - 1];
  const position = Math.log2(frequencyHz / low.frequency_hz) / Math.log2(high.frequency_hz / low.frequency_hz);
  return low.threshold_dbfs + position * (high.threshold_dbfs - low.threshold_dbfs);
}

/**
 * The poorer ear's threshold at ``frequencyHz`` in dB re full scale, or ``null`` when an ear has no
 * measured tone. Each ear is interpolated in log₂ f between its measured tones and takes the nearest
 * tone outside their range; the higher (poorer) of the two ears counts.
 */
export function worseEarThresholdDbfs(hearing: HearingComponent, frequencyHz: number): number | null {
  const ears: readonly Ear[] = ["left", "right"];
  const levels = ears.map((ear) => earThresholdDbfs(hearing.thresholds.filter((tone) => tone.ear === ear), frequencyHz));
  if (levels[0] === null || levels[1] === null) return null;
  return Math.max(levels[0], levels[1]);
}

/**
 * The gain that plays a render delivered at ``carrierLevelDbfs`` ``targetDbSl`` dB above
 * ``thresholdDbfs``: ``10^((threshold + target − level) / 20)``, capped at 1 (attenuation only).
 */
export function levelTargetGain(thresholdDbfs: number, targetDbSl: LevelTargetDbSl, carrierLevelDbfs: number): LevelTarget {
  const gain = 10 ** ((thresholdDbfs + targetDbSl - carrierLevelDbfs) / 20);
  return gain > 1 ? { gain: 1, reachable: false } : { gain, reachable: true };
}
