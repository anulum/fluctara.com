// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Moon: the current phase and a calendar of exact new, quarter and full moons.
"use client";

import { failureText } from "@/lib/failure-text";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  cosmicSkyApi,
  type LunationCalendar,
  type LunationKind,
  type MoonPhase,
  type SkySnapshot,
} from "@/lib/cosmic-sky-api";
import { EphemerisBadge, MoonCard, MoonDisc } from "./SkyDetails";
import { availableTimeZones, browserTimeZone } from "./SkyView";
import { formatMoment, isoWithOffset } from "./sky-chart";

/** How each principal phase looks, for its calendar icon. */
export const LUNATION_LOOK: Record<LunationKind, MoonPhase> = {
  new_moon: { elongation: 0, illumination: 0, phase_name: "new_moon", waxing: true },
  first_quarter: { elongation: 90, illumination: 0.5, phase_name: "first_quarter", waxing: true },
  full_moon: { elongation: 180, illumination: 1, phase_name: "full_moon", waxing: false },
  last_quarter: { elongation: 270, illumination: 0.5, phase_name: "last_quarter", waxing: false },
};

const LUNATION_LABEL: Record<LunationKind, string> = {
  new_moon: "New moon",
  first_quarter: "First quarter",
  full_moon: "Full moon",
  last_quarter: "Last quarter",
};

const WINDOWS = [30, 90, 180, 365];

/** Month heading of an instant in a time zone, e.g. `April 2026`. */
export function monthLabel(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone, month: "long", year: "numeric" }).format(
    new Date(iso),
  );
}

/** Current lunar phase and the lunation calendar from now over a chosen window. */
export function MoonView({ onLearn }: { onLearn?: (id: string) => void } = {}) {
  const [timeZone, setTimeZone] = useState(browserTimeZone);
  const [days, setDays] = useState(90);
  const [now, setNow] = useState<SkySnapshot | null>(null);
  const [calendar, setCalendar] = useState<LunationCalendar | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latestRequest = useRef(0);

  const load = useCallback(async () => {
    // Changing the window twice quickly must not let the first, slower answer win.
    const request = ++latestRequest.current;
    setError(null);
    const start = isoWithOffset(Date.now(), 0);
    try {
      const [sky, lunations] = await Promise.all([
        cosmicSkyApi.sky({ at: start, includeMinor: false }),
        cosmicSkyApi.lunations(start, days),
      ]);
      if (request !== latestRequest.current) return;
      setNow(sky);
      setCalendar(lunations);
    } catch (reason) {
      if (request === latestRequest.current) {
        setError(failureText(reason, "Could not load the Moon"));
      }
    }
  }, [days]);

  useEffect(() => {
    const pending = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(pending);
  }, [load]);

  const months = new Map<string, LunationCalendar["lunations"]>();
  for (const lunation of calendar?.lunations ?? []) {
    const label = monthLabel(lunation.moment, timeZone);
    months.set(label, [...(months.get(label) ?? []), lunation]);
  }

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-border bg-surface p-5">
        <div>
          <h2 className="text-lg font-semibold">Moon</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            Exact moments when the Moon’s elongation from the Sun reaches 0°, 90°, 180° and 270°,
            shown in your chosen time zone.
          </p>
        </div>
        <div className="flex flex-wrap gap-4">
          <label className="text-sm font-medium">
            Time zone
            <select
              value={timeZone}
              onChange={(event) => setTimeZone(event.target.value)}
              className="mt-2 min-h-11 w-full rounded-lg border border-border bg-background px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {availableTimeZones(timeZone).map((zone) => (
                <option key={zone} value={zone}>
                  {zone}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium">
            Look ahead
            <select
              value={days}
              onChange={(event) => setDays(Number(event.target.value))}
              className="mt-2 min-h-11 w-full rounded-lg border border-border bg-background px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {WINDOWS.map((window) => (
                <option key={window} value={window}>
                  {window} days
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void load()}
            className="min-h-11 cursor-pointer rounded-lg border border-red-400/50 px-4 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
          >
            Retry
          </button>
        </div>
      )}

      {now && <MoonCard moon={now.moon} onLearn={onLearn} />}

      {calendar && (
        <section aria-labelledby="lunations-heading" className="rounded-2xl border border-border bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 id="lunations-heading" className="text-sm font-semibold uppercase tracking-wide text-muted">
              Lunation calendar
            </h3>
            <EphemerisBadge ephemeris={calendar.ephemeris} />
          </div>
          {months.size === 0 ? (
            <p className="mt-3 text-sm text-muted">No principal phase in this window.</p>
          ) : (
            <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {[...months.entries()].map(([month, entries]) => (
                <article key={month} className="rounded-xl border border-border bg-background p-4">
                  <h4 className="font-semibold">{month}</h4>
                  <ul className="mt-3 space-y-2 text-sm">
                    {entries.map((lunation) => (
                      <li key={lunation.moment} className="flex items-center gap-3">
                        <MoonDisc moon={LUNATION_LOOK[lunation.kind]} size={28} />
                        <span className="flex-1">{LUNATION_LABEL[lunation.kind]}</span>
                        <time dateTime={lunation.moment} className="font-mono text-xs text-muted">
                          {formatMoment(lunation.moment, timeZone)}
                        </time>
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          )}
          <p className="mt-4 text-xs text-muted">{calendar.disclaimer}</p>
        </section>
      )}
    </div>
  );
}
