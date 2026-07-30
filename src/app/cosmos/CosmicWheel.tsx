// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Accessible ecliptic wheel for typed COSMIC catalogue records.

import type { CosmicBody } from "@/lib/api";
import { COSMIC_BODY_RENDER_BUDGET, projectEcliptic } from "./cosmic-map";

const ZODIAC = [
  "Aries",
  "Taurus",
  "Gemini",
  "Cancer",
  "Leo",
  "Virgo",
  "Libra",
  "Scorpio",
  "Sagittarius",
  "Capricorn",
  "Aquarius",
  "Pisces",
] as const;

/** Data and interaction contract for the accessible ecliptic wheel. */
export interface CosmicWheelProps {
  bodies: CosmicBody[];
  selectedKey: string | null;
  rotation: number;
  showCulturalLabels: boolean;
  showMappings: boolean;
  onSelect: (key: string) => void;
}

/** Render an interactive SVG sky wheel with real HTML buttons at each body. */
export function CosmicWheel({
  bodies,
  selectedKey,
  rotation,
  showCulturalLabels,
  showMappings,
  onSelect,
}: CosmicWheelProps) {
  const rendered = bodies.slice(0, COSMIC_BODY_RENDER_BUDGET);
  return (
    <figure className="relative overflow-hidden rounded-2xl border border-border bg-surface p-2 sm:p-4">
      <svg
        viewBox="0 0 640 640"
        className="aspect-square w-full"
        role="img"
        aria-labelledby="cosmic-wheel-title cosmic-wheel-description"
      >
        <title id="cosmic-wheel-title">Interactive ecliptic sky wheel</title>
        <desc id="cosmic-wheel-description">
          Catalogue bodies projected from J2000 ecliptic longitude and latitude. Use Tab to
          reach a body and Enter or Space to inspect it. A data-table alternative follows the
          wheel.
        </desc>
        <defs>
          <radialGradient id="cosmic-sky" cx="50%" cy="46%" r="55%">
            <stop offset="0%" stopColor="var(--surface-2)" />
            <stop offset="72%" stopColor="var(--surface)" />
            <stop offset="100%" stopColor="var(--background)" />
          </radialGradient>
        </defs>
        <circle cx="320" cy="320" r="300" fill="url(#cosmic-sky)" stroke="var(--border)" />
        {[75, 150, 225, 275].map((radius) => (
          <circle
            key={radius}
            cx="320"
            cy="320"
            r={radius}
            fill="none"
            stroke="var(--border)"
            strokeDasharray={radius === 275 ? undefined : "3 7"}
          />
        ))}
        {ZODIAC.map((sign, index) => {
          const angle = ((index * 30 + rotation - 90) * Math.PI) / 180;
          const labelAngle = (((index + 0.5) * 30 + rotation - 90) * Math.PI) / 180;
          return (
            <g key={sign}>
              <line
                x1="320"
                y1="320"
                x2={320 + Math.cos(angle) * 275}
                y2={320 + Math.sin(angle) * 275}
                stroke="var(--border)"
              />
              <text
                x={320 + Math.cos(labelAngle) * 288}
                y={320 + Math.sin(labelAngle) * 288}
                textAnchor="middle"
                dominantBaseline="middle"
                fill="var(--muted)"
                fontSize="11"
              >
                {showCulturalLabels ? sign.slice(0, 3) : `${index * 30}°`}
              </text>
            </g>
          );
        })}
        <circle cx="320" cy="320" r="5" fill="var(--accent-2)" />
        {rendered.map((body) => {
          const point = projectEcliptic(
            body.ecliptic_longitude,
            body.ecliptic_latitude,
            rotation,
          );
          const selected = body.key === selectedKey;
          const mapped = showMappings && body.frequency_hz !== null;
          return (
            <foreignObject
              key={body.key}
              x={point.x - 22}
              y={point.y - 22}
              width="44"
              height="44"
              overflow="visible"
            >
              <button
                type="button"
                onClick={() => onSelect(body.key)}
                aria-label={`${body.name}, ${body.degree_in_sign.toFixed(1)} degrees ${body.zodiac_sign}`}
                aria-pressed={selected}
                title={body.name}
                className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full outline-none transition-opacity duration-200 hover:bg-accent/10 focus-visible:ring-2 focus-visible:ring-accent motion-reduce:transition-none"
              >
                <span
                  className={`block rounded-full border-2 shadow-sm ${
                    selected
                      ? "h-4 w-4 border-foreground bg-accent"
                      : mapped
                        ? "h-3 w-3 border-accent-2 bg-accent-2"
                        : "h-3 w-3 border-accent bg-surface"
                  }`}
                />
              </button>
            </foreignObject>
          );
        })}
      </svg>
      <figcaption className="flex flex-wrap items-center justify-between gap-2 px-2 pb-2 text-xs text-muted">
        <span>North-ecliptic projection · FK5 J2000 → mean ecliptic J2000</span>
        <span>{rendered.length} plotted</span>
      </figcaption>
      {bodies.length > COSMIC_BODY_RENDER_BUDGET && (
        <p role="status" className="px-2 pb-2 text-xs text-amber-400">
          Rendering budget reached; narrow the body-type filter to inspect all records.
        </p>
      )}
    </figure>
  );
}
