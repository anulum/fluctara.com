// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Shared panels for sky and chart snapshots: moon, ephemeris, bodies, aspects.

import type {
  ChartBody,
  ChartPlace,
  EphemerisRecord,
  FixedStarContact,
  MoonPhase,
  SkyAspect,
  SkyBody,
} from "@/lib/cosmic-sky-api";
import type { CosmicRecord } from "@/lib/api";
import { canReadAspect } from "@/lib/learn-reading-api";
import { ASPECT_NATURE, BODY_INFO, formatSpeed, formatZodiacal, humanize, moonLitPath } from "./sky-chart";

/** Lunar disc with the lit fraction drawn from the snapshot's phase. */
export function MoonDisc({ moon, size = 96 }: { moon: MoonPhase; size?: number }) {
  const percent = Math.round(moon.illumination * 100);
  return (
    <svg
      viewBox="-52 -52 104 104"
      width={size}
      height={size}
      role="img"
      aria-label={`${humanize(moon.phase_name)}, ${percent}% illuminated`}
    >
      <circle r="50" fill="var(--surface-2)" stroke="var(--border)" />
      <path d={moonLitPath(moon.illumination, moon.waxing, 50)} fill="#f5f1dc" />
    </svg>
  );
}

/** Card with the lunar phase, elongation and illuminated fraction, and a Learn link when given. */
export function MoonCard({ moon, onLearn }: { moon: MoonPhase; onLearn?: (id: string) => void }) {
  return (
    <section
      aria-labelledby="moon-card-heading"
      className="flex items-center gap-4 rounded-2xl border border-border bg-surface p-4"
    >
      <MoonDisc moon={moon} />
      <div>
        <h3 id="moon-card-heading" className="text-sm font-semibold uppercase tracking-wide text-muted">
          Moon
        </h3>
        <p className="mt-1 text-lg font-semibold">{humanize(moon.phase_name)}</p>
        <p className="text-sm text-muted">
          {Math.round(moon.illumination * 100)}% lit · {moon.elongation.toFixed(1)}° from the Sun ·{" "}
          {moon.waxing ? "waxing" : "waning"}
        </p>
        {onLearn && (
          <button
            type="button"
            onClick={() => onLearn(`lunar_phase:${moon.phase_name}`)}
            className="mt-1 min-h-11 cursor-pointer text-sm text-accent underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            Learn about this phase
          </button>
        )}
      </div>
    </section>
  );
}

/** Says when the chart could not use the requested house system (Placidus within the polar circles). */
export function HouseSystemNote({ place }: { place: ChartPlace | null }) {
  if (!place || place.house_system === place.requested_house_system) return null;
  return (
    <p role="note" className="rounded-xl border border-amber-500/50 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
      {humanize(place.requested_house_system)} houses do not exist within the polar circles, where
      some degrees never rise or set. {humanize(place.house_system)} houses are shown instead, as
      Swiss Ephemeris does.
    </p>
  );
}

/** Where the positions came from, and which bodies were extrapolated. */
export function EphemerisBadge({ ephemeris }: { ephemeris: EphemerisRecord }) {
  const label =
    ephemeris.source === "jpl_spk"
      ? `JPL ephemeris ${ephemeris.kernel} · Chiron and lunar node use the approximate model`
      : "Approximate ephemeris · precision varies by body and date";
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="rounded-full border border-accent/40 bg-accent/10 px-3 py-1">{label}</span>
      {ephemeris.extrapolated_bodies.length > 0 && (
        <span
          role="status"
          className="rounded-full border border-amber-500/50 bg-amber-500/10 px-3 py-1 text-amber-300"
        >
          Extrapolated beyond validated span:{" "}
          {ephemeris.extrapolated_bodies
            .map((body) => BODY_INFO[body as ChartBody]?.label ?? humanize(body))
            .join(", ")}
        </span>
      )}
    </div>
  );
}

/** Explain what the selected computed position does and does not measure. */
export function PositionRecordNote({ record }: { record: CosmicRecord }) {
  const coordinate = record.coordinates[0];
  if (
    !coordinate ||
    coordinate.kind !== "ecliptic_longitude" ||
    coordinate.frame !== "geocentric_apparent_ecliptic_of_date"
  ) return null;
  const uncertainty = coordinate.uncertainty_status === "known" && coordinate.uncertainty_arcsec !== null
    ? `${coordinate.uncertainty_arcsec} arcseconds`
    : "not quantified";
  return (
    <p role="note" className="mt-3 text-xs text-muted">
      Position at {record.time.observed_at} from Earth&apos;s centre. Latitude is not supplied.
      {" "}Per-body numerical uncertainty is {uncertainty}.
      {" "}Calculated by {record.transformations[0]?.algorithm ?? "the declared ephemeris"}.
    </p>
  );
}

/** Table of every body with exact position, motion, house and dignity. */
export function BodyTable({
  bodies,
  selected,
  onSelect,
}: {
  bodies: SkyBody[];
  selected: ChartBody | null;
  onSelect: (body: ChartBody) => void;
}) {
  const withHouses = bodies.some((body) => body.house !== null);
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[34rem] border-collapse text-left text-sm">
        <caption className="sr-only">Positions of the chart bodies</caption>
        <thead className="text-xs uppercase tracking-wide text-muted">
          <tr>
            <th scope="col" className="border-b border-border px-3 py-2">Body</th>
            <th scope="col" className="border-b border-border px-3 py-2">Position</th>
            <th scope="col" className="border-b border-border px-3 py-2">Motion</th>
            {withHouses && <th scope="col" className="border-b border-border px-3 py-2">House</th>}
            <th scope="col" className="border-b border-border px-3 py-2">Dignity</th>
          </tr>
        </thead>
        <tbody>
          {bodies.map((body) => (
            <tr key={body.body} className={body.body === selected ? "bg-accent/10" : undefined}>
              <th scope="row" className="border-b border-border/70 px-3 py-1 font-medium">
                <button
                  type="button"
                  onClick={() => onSelect(body.body)}
                  aria-pressed={body.body === selected}
                  className="min-h-11 cursor-pointer text-left underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <span aria-hidden="true" className="mr-2 inline-block w-5 text-center text-lg">
                    {BODY_INFO[body.body].glyph}
                  </span>
                  {BODY_INFO[body.body].label}
                </button>
              </th>
              <td className="border-b border-border/70 px-3 py-1 font-mono">
                {formatZodiacal(body.longitude)}
              </td>
              <td className="border-b border-border/70 px-3 py-1 font-mono">
                {formatSpeed(body.speed)}
                {body.retrograde && <span className="ml-2 font-sans text-red-400">℞ retrograde</span>}
              </td>
              {withHouses && (
                <td className="border-b border-border/70 px-3 py-1">{body.house ?? "—"}</td>
              )}
              <td className="border-b border-border/70 px-3 py-1 capitalize">
                {body.dignity && body.dignity !== "peregrine" ? body.dignity : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const NATURE_CLASS = {
  harmonious: "text-accent",
  tense: "text-red-400",
  conjunction: "text-foreground",
  minor: "text-muted",
} as const;

/** Aspects, tightest first, optionally narrowed to those of the selected body. */
export function AspectList({
  aspects,
  selected,
  onRead,
}: {
  aspects: SkyAspect[];
  selected: ChartBody | null;
  onRead?: (aspect: SkyAspect) => void;
}) {
  const shown = aspects
    .filter((aspect) => !selected || aspect.body1 === selected || aspect.body2 === selected)
    .sort((a, b) => a.orb - b.orb);
  if (shown.length === 0) {
    return <p className="text-sm text-muted">No aspects within orb{selected ? " for this body" : ""}.</p>;
  }
  return (
    <ul className="divide-y divide-border/70 text-sm">
      {shown.map((aspect) => {
        const nature = ASPECT_NATURE[aspect.aspect] ?? "minor";
        return (
          <li
            key={`${aspect.body1}-${aspect.body2}-${aspect.aspect}`}
            className="flex flex-wrap items-center justify-between gap-2 py-2"
          >
            <span>
              {BODY_INFO[aspect.body1].label}{" "}
              <span className={`font-semibold ${NATURE_CLASS[nature]}`}>{aspect.aspect}</span>{" "}
              {BODY_INFO[aspect.body2].label}
            </span>
            <span className="font-mono text-xs text-muted">
              {aspect.orb.toFixed(2)}° · {aspect.applying ? "applying" : "separating"}
            </span>
            {onRead && (canReadAspect(aspect) ? (
              <button
                type="button"
                onClick={() => onRead(aspect)}
                className="min-h-11 cursor-pointer text-accent underline focus-visible:ring-2 focus-visible:ring-accent"
                aria-label={`Read ${BODY_INFO[aspect.body1].label} ${aspect.aspect} ${BODY_INFO[aspect.body2].label}`}
              >
                Read tradition
              </button>
            ) : <span className="text-xs text-muted">Reading unavailable for this contact</span>)}
          </li>
        );
      })}
    </ul>
  );
}

/** Fixed-star contacts with their traditional meaning, labelled as tradition. */
export function FixedStarList({ contacts }: { contacts: FixedStarContact[] }) {
  if (contacts.length === 0) {
    return <p className="text-sm text-muted">No body within 1.5° of a catalogued fixed star.</p>;
  }
  return (
    <ul className="space-y-2 text-sm">
      {contacts.map((contact) => (
        <li key={`${contact.star}-${contact.body}`}>
          <span className="font-semibold">{contact.star}</span> with {BODY_INFO[contact.body].label}{" "}
          <span className="font-mono text-xs text-muted">({contact.orb.toFixed(2)}°)</span>
          <span className="block text-xs text-muted">
            Tradition: {contact.nature} — {contact.meaning}
          </span>
        </li>
      ))}
    </ul>
  );
}
