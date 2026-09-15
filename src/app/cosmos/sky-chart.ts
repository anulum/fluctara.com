// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Pure geometry, notation and time-zone helpers for the COSMIC chart views.

import type { ChartBody } from "@/lib/cosmic-sky-api";

/** Text variation selector: keeps astrological symbols from rendering as colour emoji. */
const TEXT = "︎";

/** Display name and symbol of each chart body. */
export const BODY_INFO: Record<ChartBody, {
  /** Display name. */
  label: string;
  /** Astronomical symbol with the text-presentation selector. */
  glyph: string;
}> = {
  sun: { label: "Sun", glyph: `☉${TEXT}` },
  moon: { label: "Moon", glyph: `☽${TEXT}` },
  mercury: { label: "Mercury", glyph: `☿${TEXT}` },
  venus: { label: "Venus", glyph: `♀${TEXT}` },
  mars: { label: "Mars", glyph: `♂${TEXT}` },
  jupiter: { label: "Jupiter", glyph: `♃${TEXT}` },
  saturn: { label: "Saturn", glyph: `♄${TEXT}` },
  uranus: { label: "Uranus", glyph: `♅${TEXT}` },
  neptune: { label: "Neptune", glyph: `♆${TEXT}` },
  pluto: { label: "Pluto", glyph: `♇${TEXT}` },
  north_node: { label: "North Node", glyph: `☊${TEXT}` },
  chiron: { label: "Chiron", glyph: `⚷${TEXT}` },
};

/** Classical element of a sign, used only to tint the zodiac ring. */
export type Element = "fire" | "earth" | "air" | "water";

/** The twelve tropical signs in order from 0° (the equinox of date). */
export const SIGNS: ReadonlyArray<{
  /** Sign name as the backend spells it. */
  key: string;
  /** Display name. */
  label: string;
  /** Zodiac symbol with the text-presentation selector. */
  glyph: string;
  /** Classical element, used to tint the ring. */
  element: Element;
}> =
  [
    { key: "aries", label: "Aries", glyph: `♈${TEXT}`, element: "fire" },
    { key: "taurus", label: "Taurus", glyph: `♉${TEXT}`, element: "earth" },
    { key: "gemini", label: "Gemini", glyph: `♊${TEXT}`, element: "air" },
    { key: "cancer", label: "Cancer", glyph: `♋${TEXT}`, element: "water" },
    { key: "leo", label: "Leo", glyph: `♌${TEXT}`, element: "fire" },
    { key: "virgo", label: "Virgo", glyph: `♍${TEXT}`, element: "earth" },
    { key: "libra", label: "Libra", glyph: `♎${TEXT}`, element: "air" },
    { key: "scorpio", label: "Scorpio", glyph: `♏${TEXT}`, element: "water" },
    { key: "sagittarius", label: "Sagittarius", glyph: `♐${TEXT}`, element: "fire" },
    { key: "capricorn", label: "Capricorn", glyph: `♑${TEXT}`, element: "earth" },
    { key: "aquarius", label: "Aquarius", glyph: `♒${TEXT}`, element: "air" },
    { key: "pisces", label: "Pisces", glyph: `♓${TEXT}`, element: "water" },
  ];

/** How an aspect is traditionally read; `minor` covers the quincunx and semisextile. */
export type AspectNature = "harmonious" | "tense" | "conjunction" | "minor";

/** Traditional reading of each aspect name the backend returns. */
export const ASPECT_NATURE: Record<string, AspectNature> = {
  conjunction: "conjunction",
  opposition: "tense",
  square: "tense",
  trine: "harmonious",
  sextile: "harmonious",
  quincunx: "minor",
  semisextile: "minor",
};

/** Human label for snake_case identifiers such as `waxing_gibbous` or `north_node`. */
export function humanize(value: string): string {
  const text = value.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Normalise an angle to `[0, 360)`. */
export function normalizeDegrees(value: number): number {
  return ((value % 360) + 360) % 360;
}

/** Sign index and whole degrees and minutes within the sign (minutes rounded, carried). */
export function signPosition(longitude: number): {
  /** Index into {@link SIGNS}, 0 for Aries. */
  sign: number;
  /** Whole degrees within the sign, 0–29. */
  degrees: number;
  /** Whole arc minutes within the degree, 0–59. */
  minutes: number;
} {
  const totalMinutes = Math.round(normalizeDegrees(longitude) * 60) % (360 * 60);
  return {
    sign: Math.floor(totalMinutes / (30 * 60)),
    degrees: Math.floor((totalMinutes % (30 * 60)) / 60),
    minutes: totalMinutes % 60,
  };
}

/** `14°07′ Cancer` notation for an ecliptic longitude. */
export function formatZodiacal(longitude: number): string {
  const { sign, degrees, minutes } = signPosition(longitude);
  return `${degrees}°${String(minutes).padStart(2, "0")}′ ${SIGNS[sign].label}`;
}

/** Signed daily motion as `+0.985°/d`. */
export function formatSpeed(speed: number): string {
  return `${speed >= 0 ? "+" : "−"}${Math.abs(speed).toFixed(3)}°/d`;
}

/** Point on the chart circle: the ascendant (or 0° Aries) at the left, longitude counter-clockwise. */
export function chartPoint(
  longitude: number,
  radius: number,
  leftLongitude: number,
  centre = 320,
): {
  /** Horizontal coordinate in the view box. */
  x: number;
  /** Vertical coordinate in the view box, downward. */
  y: number;
} {
  const angle = ((180 + longitude - leftLongitude) * Math.PI) / 180;
  return { x: centre + radius * Math.cos(angle), y: centre - radius * Math.sin(angle) };
}

/**
 * Display longitudes for markers so that no two sit closer than `minimumGap` degrees.
 *
 * Markers keep their circular order. The circle is opened at its widest gap, so a crowded run
 * never straddles the cut; runs are spread around their mean and merged when they touch. The
 * true longitude is always shown separately; only the marker moves.
 */
export function spreadLongitudes(longitudes: number[], minimumGap: number): number[] {
  const count = longitudes.length;
  if (count < 2 || minimumGap * count >= 360) return longitudes.map(normalizeDegrees);
  const order = longitudes
    .map((longitude, index) => ({ index, longitude: normalizeDegrees(longitude) }))
    .sort((a, b) => a.longitude - b.longitude);
  // Open the circle at the widest gap so no cluster straddles the cut.
  let widest = 0;
  let widestGap = -1;
  for (let position = 0; position < count; position += 1) {
    const next = order[(position + 1) % count].longitude + (position + 1 === count ? 360 : 0);
    const gap = next - order[position].longitude;
    if (gap > widestGap) {
      widestGap = gap;
      widest = (position + 1) % count;
    }
  }
  const base = order[widest].longitude;
  const items = [...order.slice(widest), ...order.slice(0, widest)].map((item) => ({
    index: item.index,
    value: item.longitude < base ? item.longitude + 360 : item.longitude,
  }));
  // Each cluster is spread evenly around the mean of its members' true positions; clusters that
  // then touch are merged and spread again, until none overlap.
  const clusters = items.map((item, position) => ({ start: position, end: position, sum: item.value }));
  const firstOf = (cluster: { start: number; end: number; sum: number }) =>
    cluster.sum / (cluster.end - cluster.start + 1) - ((cluster.end - cluster.start) * minimumGap) / 2;
  const lastOf = (cluster: { start: number; end: number; sum: number }) =>
    firstOf(cluster) + (cluster.end - cluster.start) * minimumGap;
  let merged = true;
  while (merged) {
    merged = false;
    for (let position = 0; position + 1 < clusters.length; position += 1) {
      if (firstOf(clusters[position + 1]) - lastOf(clusters[position]) < minimumGap - 1e-9) {
        const next = clusters[position + 1];
        clusters[position] = {
          start: clusters[position].start,
          end: next.end,
          sum: clusters[position].sum + next.sum,
        };
        clusters.splice(position + 1, 1);
        merged = true;
        break;
      }
    }
  }
  const placed = new Array<number>(count);
  for (const cluster of clusters) {
    for (let position = cluster.start; position <= cluster.end; position += 1) {
      placed[position] = firstOf(cluster) + (position - cluster.start) * minimumGap;
    }
  }
  const result = new Array<number>(count);
  items.forEach((item, position) => {
    result[item.index] = normalizeDegrees(placed[position]);
  });
  return result;
}

/**
 * SVG path of the lit part of a lunar disc of radius `r` centred on the origin.
 *
 * The limb half is lit on the right while waxing and on the left while waning (as seen from the
 * northern hemisphere); the terminator is a half-ellipse whose width follows the lit fraction.
 */
export function moonLitPath(illumination: number, waxing: boolean, r: number): string {
  const lit = Math.min(1, Math.max(0, illumination));
  const terminator = Math.abs(1 - 2 * lit) * r;
  const limbSweep = waxing ? 1 : 0;
  const terminatorSweep = lit > 0.5 === waxing ? 1 : 0;
  return [
    `M 0 ${-r}`,
    `A ${r} ${r} 0 0 ${limbSweep} 0 ${r}`,
    `A ${terminator.toFixed(3)} ${r} 0 0 ${terminatorSweep} 0 ${-r}`,
    "Z",
  ].join(" ");
}

function partsInZone(epochMs: number, timeZone: string): number {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const values: Record<string, number> = {};
  for (const part of formatter.formatToParts(new Date(epochMs))) {
    if (part.type !== "literal") values[part.type] = Number(part.value);
  }
  const wall = new Date(0);
  wall.setUTCFullYear(values.year, values.month - 1, values.day);
  wall.setUTCHours(values.hour, values.minute, values.second, 0);
  return wall.getTime();
}

/** UTC offset of `timeZone` at an instant, in minutes east of UTC. */
export function zoneOffsetMinutes(epochMs: number, timeZone: string): number {
  return Math.round((partsInZone(epochMs, timeZone) - epochMs) / 60000);
}

/** ISO 8601 text for an instant rendered at a fixed offset, e.g. `1990-05-15T16:30:00+02:00`. */
export function isoWithOffset(epochMs: number, offsetMinutes: number): string {
  const shifted = new Date(epochMs + offsetMinutes * 60000);
  const sign = offsetMinutes < 0 ? "-" : "+";
  const absolute = Math.abs(offsetMinutes);
  const pad = (value: number, width = 2) => String(value).padStart(width, "0");
  return (
    `${pad(shifted.getUTCFullYear(), 4)}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}` +
    `T${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}:${pad(shifted.getUTCSeconds())}` +
    `${sign}${pad(Math.floor(absolute / 60))}:${pad(absolute % 60)}`
  );
}

/** Result of reading a wall-clock time in a time zone. */
export interface ZonedMoment {
  /** ISO 8601 instant with the zone's offset at that instant. */
  iso: string;
  /** Offset from UTC in minutes, east positive. */
  offsetMinutes: number;
  /** The wall time does not exist (skipped by a daylight-saving change) and was moved forward. */
  skipped: boolean;
  /** The wall time occurs twice (a daylight-saving fall-back); the earlier instant is used. */
  ambiguous: boolean;
}

/**
 * Instant of a `YYYY-MM-DDTHH:mm` wall-clock time in an IANA time zone.
 *
 * Uses the browser's time-zone database, so historical offsets apply. Returns `null` for text
 * that is not a valid local date-time.
 */
export function zonedMoment(local: string, timeZone: string): ZonedMoment | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  const wall = new Date(0);
  wall.setUTCFullYear(year, month - 1, day);
  wall.setUTCHours(hour, minute, 0, 0);
  if (
    wall.getUTCFullYear() !== year ||
    wall.getUTCMonth() !== month - 1 ||
    wall.getUTCDate() !== day ||
    hour > 23 ||
    minute > 59
  ) {
    return null;
  }
  const wallMs = wall.getTime();
  const candidates = [-26 * 60, 26 * 60]
    .map((probe) => zoneOffsetMinutes(wallMs + probe * 60000, timeZone))
    .map((offset) => wallMs - offset * 60000)
    .filter((instant) => partsInZone(instant, timeZone) === wallMs);
  const unique = [...new Set(candidates)].sort((a, b) => a - b);
  if (unique.length > 0) {
    const instant = unique[0];
    return {
      iso: isoWithOffset(instant, zoneOffsetMinutes(instant, timeZone)),
      offsetMinutes: zoneOffsetMinutes(instant, timeZone),
      skipped: false,
      ambiguous: unique.length > 1,
    };
  }
  // A skipped wall time: read it with the offset in force before the change.
  const before = zoneOffsetMinutes(wallMs - 26 * 3600000, timeZone);
  const instant = wallMs - before * 60000;
  const offset = zoneOffsetMinutes(instant, timeZone);
  return { iso: isoWithOffset(instant, offset), offsetMinutes: offset, skipped: true, ambiguous: false };
}

/** Wall-clock `YYYY-MM-DDTHH:mm` of an instant in a time zone (for `datetime-local` inputs). */
export function localInputValue(epochMs: number, timeZone: string): string {
  return isoWithOffset(epochMs, zoneOffsetMinutes(epochMs, timeZone)).slice(0, 16);
}

/** Readable wall-clock date and time of an instant in a time zone, e.g. `Thu, 2 Apr 2026, 04:12`. */
export function formatMoment(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso));
}

/** Short duration from days: whole hours below a day (at least 1 h), otherwise days to 0.1. */
export function formatDuration(days: number): string {
  return days < 1 ? `${Math.max(1, Math.round(days * 24))} h` : `${days.toFixed(1)} d`;
}
