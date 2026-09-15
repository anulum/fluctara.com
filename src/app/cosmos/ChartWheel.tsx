// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Chart wheel: zodiac ring, houses, body markers and aspect lines.

import type { ChartBody, ChartPlace, SkyAspect, SkyBody } from "@/lib/cosmic-sky-api";
import {
  ASPECT_NATURE,
  BODY_INFO,
  SIGNS,
  chartPoint,
  formatZodiacal,
  normalizeDegrees,
  spreadLongitudes,
  type Element,
} from "./sky-chart";

const ELEMENT_FILL: Record<Element, string> = {
  fire: "rgba(249, 115, 22, 0.14)",
  earth: "rgba(132, 204, 22, 0.12)",
  air: "rgba(56, 189, 248, 0.13)",
  water: "rgba(129, 140, 248, 0.15)",
};

const ASPECT_STROKE = {
  harmonious: "var(--accent)",
  tense: "#ef4444",
  minor: "var(--muted)",
} as const;

const R_OUTER = 290;
const R_SIGNS = 244;
const R_TICKS = 238;
const R_MARKERS = 204;
const R_HOUSES = 168;
const R_ASPECTS = 142;
/** Smallest angular spacing, in degrees, between two body markers on the ring. */
export const MARKER_GAP = 12;

/** Data and interaction contract of the chart wheel. */
export interface ChartWheelProps {
  /** Bodies drawn as markers at their ecliptic longitudes. */
  bodies: SkyBody[];
  /** Aspects drawn as lines between the true longitudes of their two bodies. */
  aspects: SkyAspect[];
  /** Observer place with Ascendant, Midheaven and house cusps; `null` draws no houses. */
  place: ChartPlace | null;
  /** Body whose marker and aspects are emphasised, or `null` for none. */
  selected: ChartBody | null;
  /** Called with the body whose marker was activated. */
  onSelect: (body: ChartBody) => void;
  /** Accessible title of the chart image. */
  title: string;
}

function annularSector(start: number, end: number, inner: number, outer: number, left: number) {
  const a = chartPoint(start, outer, left);
  const b = chartPoint(end, outer, left);
  const c = chartPoint(end, inner, left);
  const d = chartPoint(start, inner, left);
  // Longitude increases counter-clockwise on screen, which is SVG sweep flag 0.
  return [
    `M ${a.x} ${a.y}`,
    `A ${outer} ${outer} 0 0 0 ${b.x} ${b.y}`,
    `L ${c.x} ${c.y}`,
    `A ${inner} ${inner} 0 0 1 ${d.x} ${d.y}`,
    "Z",
  ].join(" ");
}

/** Describe one body for assistive technology and tooltips. */
export function bodyDescription(body: SkyBody): string {
  const parts = [BODY_INFO[body.body].label, formatZodiacal(body.longitude)];
  if (body.retrograde) parts.push("retrograde");
  if (body.house !== null) parts.push(`house ${body.house}`);
  return parts.join(", ");
}

/**
 * Render a chart wheel. With a place, the Ascendant sits at the left and houses are drawn;
 * without one, 0° Aries sits at the left. Aspect lines join the bodies' true longitudes, and
 * markers are spread apart only for legibility.
 */
export function ChartWheel({ bodies, aspects, place, selected, onSelect, title }: ChartWheelProps) {
  const left = place ? place.ascendant : 0;
  const displayed = spreadLongitudes(
    bodies.map((body) => body.longitude),
    MARKER_GAP,
  );
  const byName = new Map(bodies.map((body) => [body.body, body]));
  return (
    <figure className="relative overflow-hidden rounded-2xl border border-border bg-surface p-2 sm:p-4">
      <svg
        viewBox="0 0 640 640"
        className="aspect-square w-full"
        role="img"
        aria-labelledby="chart-wheel-title chart-wheel-description"
      >
        <title id="chart-wheel-title">{title}</title>
        <desc id="chart-wheel-description">
          {place
            ? "Zodiac ring with the Ascendant at the left, house cusps, body markers and aspect lines."
            : "Zodiac ring with 0° Aries at the left, body markers and aspect lines."}{" "}
          Tab to a body and press Enter to inspect it; the tables below give every value.
        </desc>
        <circle cx="320" cy="320" r={R_OUTER} fill="var(--background)" stroke="var(--border)" />
        {SIGNS.map((sign, index) => {
          const glyph = chartPoint(index * 30 + 15, (R_OUTER + R_SIGNS) / 2, left);
          return (
            <g key={sign.key} data-sign={sign.key}>
              <path
                d={annularSector(index * 30, index * 30 + 30, R_SIGNS, R_OUTER, left)}
                fill={ELEMENT_FILL[sign.element]}
                stroke="var(--border)"
              />
              <text
                x={glyph.x}
                y={glyph.y}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize="22"
                fill="var(--foreground)"
              >
                <title>{sign.label}</title>
                {sign.glyph}
              </text>
            </g>
          );
        })}
        {Array.from({ length: 72 }, (_, index) => {
          const longitude = index * 5;
          const inner = chartPoint(longitude, longitude % 30 === 0 ? R_TICKS - 12 : R_TICKS - 5, left);
          const outer = chartPoint(longitude, R_SIGNS, left);
          return (
            <line
              key={longitude}
              x1={inner.x}
              y1={inner.y}
              x2={outer.x}
              y2={outer.y}
              stroke="var(--border)"
            />
          );
        })}
        <circle cx="320" cy="320" r={R_HOUSES} fill="var(--surface)" stroke="var(--border)" />
        {place?.houses.map((house, index) => {
          const next = place.houses[(index + 1) % place.houses.length];
          const middle = house.cusp + normalizeDegrees(next.cusp - house.cusp) / 2;
          const inner = chartPoint(house.cusp, R_ASPECTS, left);
          const outer = chartPoint(house.cusp, R_SIGNS, left);
          const label = chartPoint(middle, (R_HOUSES + R_ASPECTS) / 2, left);
          const angular = house.number % 3 === 1;
          return (
            <g key={house.number} data-house={house.number}>
              <line
                x1={inner.x}
                y1={inner.y}
                x2={outer.x}
                y2={outer.y}
                stroke={angular ? "var(--foreground)" : "var(--border)"}
                strokeWidth={angular ? 2 : 1}
              />
              <text
                x={label.x}
                y={label.y}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize="12"
                fill="var(--muted)"
              >
                {house.number}
              </text>
            </g>
          );
        })}
        {place &&
          [
            { key: "ASC", longitude: place.ascendant },
            { key: "MC", longitude: place.midheaven },
          ].map((angle) => {
            const point = chartPoint(angle.longitude, R_OUTER + 16, left);
            return (
              <text
                key={angle.key}
                x={point.x}
                y={point.y}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize="11"
                fontWeight="600"
                fill="var(--accent-2)"
              >
                {angle.key}
              </text>
            );
          })}
        <circle cx="320" cy="320" r={R_ASPECTS} fill="none" stroke="var(--border)" />
        {aspects.map((aspect) => {
          const nature = ASPECT_NATURE[aspect.aspect] ?? "minor";
          const first = byName.get(aspect.body1);
          const second = byName.get(aspect.body2);
          if (nature === "conjunction" || !first || !second) return null;
          const a = chartPoint(first.longitude, R_ASPECTS, left);
          const b = chartPoint(second.longitude, R_ASPECTS, left);
          const involved = selected === aspect.body1 || selected === aspect.body2;
          return (
            <line
              key={`${aspect.body1}-${aspect.body2}-${aspect.aspect}`}
              data-aspect={aspect.aspect}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke={ASPECT_STROKE[nature]}
              strokeDasharray={nature === "minor" ? "4 5" : undefined}
              strokeWidth={involved ? 2.4 : 1.2}
              strokeOpacity={selected && !involved ? 0.15 : 0.35 + 0.55 * aspect.strength}
            />
          );
        })}
        {bodies.map((body, index) => {
          const tick = chartPoint(body.longitude, R_TICKS, left);
          const anchor = chartPoint(displayed[index], R_MARKERS + 18, left);
          const marker = chartPoint(displayed[index], R_MARKERS, left);
          const isSelected = body.body === selected;
          return (
            <g key={body.body} data-body={body.body}>
              <line
                x1={tick.x}
                y1={tick.y}
                x2={anchor.x}
                y2={anchor.y}
                stroke="var(--muted)"
                strokeWidth="1"
              />
              <circle
                cx={tick.x}
                cy={tick.y}
                r="2.5"
                fill={isSelected ? "var(--accent)" : "var(--foreground)"}
              />
              <foreignObject
                x={marker.x - 22}
                y={marker.y - 22}
                width="44"
                height="44"
                overflow="visible"
              >
                <button
                  type="button"
                  onClick={() => onSelect(body.body)}
                  aria-label={bodyDescription(body)}
                  aria-pressed={isSelected}
                  title={bodyDescription(body)}
                  className="group flex h-11 w-11 cursor-pointer items-center justify-center rounded-full p-0 outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <span
                    aria-hidden="true"
                    className={`relative flex h-8 w-8 items-center justify-center rounded-full border text-lg leading-none transition-colors duration-150 motion-reduce:transition-none ${
                      isSelected
                        ? "border-accent bg-accent text-background"
                        : "border-border bg-surface text-foreground group-hover:border-accent/60"
                    }`}
                  >
                    {BODY_INFO[body.body].glyph}
                    {body.retrograde && (
                      <span className="absolute -right-1.5 -bottom-1 text-[10px] font-semibold text-red-400">
                        ℞
                      </span>
                    )}
                  </span>
                </button>
              </foreignObject>
            </g>
          );
        })}
      </svg>
      <figcaption className="flex flex-wrap items-center justify-between gap-2 px-2 pb-2 text-xs text-muted">
        <span>
          Tropical zodiac of date ·{" "}
          {place ? `${place.house_system.replace("_", " ")} houses` : "no houses without a place"}
        </span>
        <span className="flex flex-wrap gap-3">
          <span>
            <span aria-hidden="true" className="mr-1 inline-block h-0.5 w-4 bg-accent align-middle" />
            harmonious
          </span>
          <span>
            <span aria-hidden="true" className="mr-1 inline-block h-0.5 w-4 bg-red-500 align-middle" />
            tense
          </span>
          <span>
            <span
              aria-hidden="true"
              className="mr-1 inline-block w-4 border-t border-dashed border-muted align-middle"
            />
            minor
          </span>
        </span>
      </figcaption>
    </figure>
  );
}
