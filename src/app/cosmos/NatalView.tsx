// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Natal chart and transits from a birth moment, its time zone and a birthplace.
"use client";

import { type FormEvent, useRef, useState } from "react";
import {
  cosmicSkyApi,
  type ChartBody,
  type HouseSystem,
  type SkySnapshot,
  type TransitsResult,
} from "@/lib/cosmic-sky-api";
import { ChartWheel } from "./ChartWheel";
import { LearnLinks } from "./LearnLinks";
import {
  AspectList,
  BodyTable,
  EphemerisBadge,
  HouseSystemNote,
  FixedStarList,
  MoonCard,
} from "./SkyDetails";
import { availableTimeZones, browserTimeZone } from "./SkyView";
import {
  BODY_INFO,
  ASPECT_NATURE,
  formatDuration,
  formatMoment,
  formatZodiacal,
  localInputValue,
  zonedMoment,
} from "./sky-chart";

const INPUT =
  "mt-2 min-h-11 w-full rounded-lg border border-border bg-background px-3 font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

const NATURE_TEXT = {
  harmonious: "text-accent",
  tense: "text-red-400",
  conjunction: "text-foreground",
  minor: "text-muted",
} as const;

function errorText(reason: unknown, fallback: string): string {
  return reason instanceof Error ? reason.message : fallback;
}

/** Birth-data form, natal chart panels and a transit calculator for the same chart. */
export function NatalView({ onLearn }: { onLearn?: (id: string) => void } = {}) {
  const [timeZone, setTimeZone] = useState(browserTimeZone);
  const [birth, setBirth] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [houseSystem, setHouseSystem] = useState<HouseSystem>("placidus");
  const [chart, setChart] = useState<SkySnapshot | null>(null);
  const [selected, setSelected] = useState<ChartBody | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [transitLocal, setTransitLocal] = useState(() =>
    localInputValue(Date.now(), browserTimeZone()),
  );
  const [orbFactor, setOrbFactor] = useState("1");
  const [transits, setTransits] = useState<TransitsResult | null>(null);
  const [transitError, setTransitError] = useState<string | null>(null);
  const latestTransits = useRef(0);

  const birthMoment = zonedMoment(birth, timeZone);
  const selectedBody = chart?.bodies.find((body) => body.body === selected);

  const cast = async (event: FormEvent) => {
    event.preventDefault();
    const lat = Number(latitude);
    const lon = Number(longitude);
    if (!birthMoment) {
      setError("Enter the birth date and time");
      return;
    }
    if (
      latitude.trim() === "" ||
      longitude.trim() === "" ||
      !(Math.abs(lat) <= 90) ||
      !(Math.abs(lon) <= 180)
    ) {
      setError("Enter the birthplace: latitude −90 to 90, longitude −180 to 180");
      return;
    }
    setBusy(true);
    setError(null);
    setTransits(null);
    try {
      setChart(
        await cosmicSkyApi.natal({
          moment: birthMoment.iso,
          latitude: lat,
          longitude: lon,
          house_system: houseSystem,
          include_minor: true,
        }),
      );
      setSelected(null);
    } catch (reason) {
      setError(errorText(reason, "Could not cast the chart"));
    } finally {
      setBusy(false);
    }
  };

  const calculateTransits = async (event: FormEvent) => {
    event.preventDefault();
    const transitMoment = zonedMoment(transitLocal, timeZone);
    if (!chart || !transitMoment) {
      setTransitError("Enter the transit date and time");
      return;
    }
    // A second calculation started before the first answers replaces it; the older answer is dropped.
    const request = ++latestTransits.current;
    setTransitError(null);
    try {
      const answer = await cosmicSkyApi.transits(chart.moment, transitMoment.iso, Number(orbFactor));
      if (request === latestTransits.current) setTransits(answer);
    } catch (reason) {
      if (request === latestTransits.current) {
        setTransitError(errorText(reason, "Could not calculate transits"));
      }
    }
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={(event) => void cast(event)}
        aria-labelledby="natal-form-heading"
        className="rounded-2xl border border-border bg-surface p-5"
      >
        <h2 id="natal-form-heading" className="text-lg font-semibold">
          Birth data
        </h2>
        <p className="mt-1 max-w-3xl text-sm text-muted">
          Enter the local clock time of birth and its time zone; historical daylight-saving rules
          apply. The data is sent only to compute the chart, is not stored, and is not written
          into the page address.
        </p>
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <label className="text-sm font-medium lg:col-span-2">
            Birth date and time
            <input
              type="datetime-local"
              required
              value={birth}
              onChange={(event) => setBirth(event.target.value)}
              className={INPUT}
            />
          </label>
          <label className="text-sm font-medium">
            Time zone at birth
            <select
              value={timeZone}
              onChange={(event) => setTimeZone(event.target.value)}
              className={INPUT}
            >
              {availableTimeZones(timeZone).map((zone) => (
                <option key={zone} value={zone}>
                  {zone}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium">
            Latitude
            <input
              type="number"
              inputMode="decimal"
              step="0.0001"
              min={-90}
              max={90}
              value={latitude}
              onChange={(event) => setLatitude(event.target.value)}
              className={INPUT}
            />
          </label>
          <label className="text-sm font-medium">
            Longitude (east positive)
            <input
              type="number"
              inputMode="decimal"
              step="0.0001"
              min={-180}
              max={180}
              value={longitude}
              onChange={(event) => setLongitude(event.target.value)}
              className={INPUT}
            />
          </label>
        </div>
        <div className="mt-4 flex flex-wrap items-end gap-4">
          <label className="text-sm font-medium">
            House system
            <select
              value={houseSystem}
              onChange={(event) => setHouseSystem(event.target.value as HouseSystem)}
              className={INPUT}
            >
              <option value="placidus">Placidus</option>
              <option value="whole_sign">Whole sign</option>
              <option value="equal">Equal</option>
            </select>
          </label>
          <button
            type="submit"
            disabled={busy}
            className="min-h-11 cursor-pointer rounded-lg bg-accent px-5 text-sm font-semibold text-background hover:opacity-90 disabled:cursor-wait disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {busy ? "Casting…" : "Cast chart"}
          </button>
          {birthMoment && (
            <p className="text-xs text-muted">
              Read as {birthMoment.iso}
              {birthMoment.skipped && " (that clock time was skipped; the next valid time is used)"}
              {birthMoment.ambiguous && " (that clock time occurred twice; the earlier is used)"}
            </p>
          )}
        </div>
        {error && (
          <p role="alert" className="mt-4 text-sm text-red-300">
            {error}
          </p>
        )}
      </form>

      {chart && chart.place && (
        <>
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(20rem,1fr)]">
            <div className="min-w-0 space-y-3">
              <EphemerisBadge ephemeris={chart.ephemeris} />
              <HouseSystemNote place={chart.place} />
              <ChartWheel
                bodies={chart.bodies}
                aspects={chart.aspects}
                place={chart.place}
                selected={selected}
                onSelect={(body) => setSelected((current) => (current === body ? null : body))}
                title={`Natal chart for ${formatMoment(chart.moment, timeZone)} (${timeZone})`}
              />
            </div>
            <div className="min-w-0 space-y-4">
              <section className="rounded-2xl border border-border bg-surface p-4">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">Angles</h3>
                <dl className="mt-2 grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-lg bg-background p-3">
                    <dt className="text-xs text-muted">Ascendant</dt>
                    <dd className="mt-1 font-mono">{formatZodiacal(chart.place.ascendant)}</dd>
                  </div>
                  <div className="rounded-lg bg-background p-3">
                    <dt className="text-xs text-muted">Midheaven</dt>
                    <dd className="mt-1 font-mono">{formatZodiacal(chart.place.midheaven)}</dd>
                  </div>
                </dl>
              </section>
              <MoonCard moon={chart.moon} onLearn={onLearn} />
              <section className="rounded-2xl border border-border bg-surface p-4">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
                  Aspects{selected ? " of the selected body" : ""}
                </h3>
                <div className="mt-2">
                  <AspectList aspects={chart.aspects} selected={selected} />
                </div>
                {selectedBody && onLearn && (
                  <LearnLinks body={selectedBody} aspects={chart.aspects} onLearn={onLearn} />
                )}
              </section>
              {chart.patterns.length > 0 && (
                <section className="rounded-2xl border border-border bg-surface p-4">
                  <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">Patterns</h3>
                  <ul className="mt-2 list-disc pl-5 text-sm">
                    {chart.patterns.map((pattern) => (
                      <li key={pattern}>{pattern}</li>
                    ))}
                  </ul>
                </section>
              )}
              <section className="rounded-2xl border border-border bg-surface p-4">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">Fixed stars</h3>
                <div className="mt-2">
                  <FixedStarList contacts={chart.fixed_stars} />
                </div>
              </section>
            </div>
          </div>

          <section className="rounded-2xl border border-border bg-surface p-4">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">Positions</h3>
            <div className="mt-2">
              <BodyTable bodies={chart.bodies} selected={selected} onSelect={setSelected} />
            </div>
          </section>

          <section className="rounded-2xl border border-border bg-surface p-4">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">Arabic Parts</h3>
            <p className="mt-1 text-xs text-muted">
              Traditional Lots computed from the Ascendant, bodies and cusps, with day and night
              sect. Their meanings are tradition.
            </p>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[34rem] border-collapse text-left text-sm">
                <caption className="sr-only">Arabic Parts of the natal chart</caption>
                <thead className="text-xs uppercase tracking-wide text-muted">
                  <tr>
                    <th scope="col" className="border-b border-border px-3 py-2">Part</th>
                    <th scope="col" className="border-b border-border px-3 py-2">Position</th>
                    <th scope="col" className="border-b border-border px-3 py-2">Formula</th>
                    <th scope="col" className="border-b border-border px-3 py-2">Tradition</th>
                  </tr>
                </thead>
                <tbody>
                  {chart.place.arabic_parts.map((part) => (
                    <tr key={part.key}>
                      <th scope="row" className="border-b border-border/70 px-3 py-2 font-medium">
                        {part.name}
                      </th>
                      <td className="border-b border-border/70 px-3 py-2 font-mono">
                        {formatZodiacal(part.longitude)}
                      </td>
                      <td className="border-b border-border/70 px-3 py-2 font-mono text-xs">
                        {part.formula}
                      </td>
                      <td className="border-b border-border/70 px-3 py-2 text-muted">{part.meaning}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <form
            onSubmit={(event) => void calculateTransits(event)}
            aria-labelledby="transits-heading"
            className="rounded-2xl border border-border bg-surface p-5"
          >
            <h3 id="transits-heading" className="text-lg font-semibold">
              Transits
            </h3>
            <p className="mt-1 text-sm text-muted">
              Aspects from the bodies at another moment to this chart, read in the same time zone.
            </p>
            <div className="mt-4 flex flex-wrap items-end gap-4">
              <label className="text-sm font-medium">
                Transit date and time
                <input
                  type="datetime-local"
                  value={transitLocal}
                  onChange={(event) => setTransitLocal(event.target.value)}
                  className={INPUT}
                />
              </label>
              <label className="text-sm font-medium">
                Orbs
                <select
                  value={orbFactor}
                  onChange={(event) => setOrbFactor(event.target.value)}
                  className={INPUT}
                >
                  <option value="0.5">Tight (½×)</option>
                  <option value="1">Standard</option>
                  <option value="1.5">Wide (1½×)</option>
                </select>
              </label>
              <button
                type="submit"
                className="min-h-11 cursor-pointer rounded-lg border border-accent/50 bg-accent/10 px-5 text-sm font-semibold hover:bg-accent/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                Calculate transits
              </button>
            </div>
            {transitError && (
              <p role="alert" className="mt-3 text-sm text-red-300">
                {transitError}
              </p>
            )}
            {transits && (
              <div className="mt-4 space-y-3">
                <EphemerisBadge ephemeris={transits.transit_ephemeris} />
                {transits.transits.length === 0 ? (
                  <p className="text-sm text-muted">No transit within orb at that moment.</p>
                ) : (
                  <ul aria-label="Transit contacts" className="divide-y divide-border/70 text-sm">
                    {[...transits.transits]
                      .sort((a, b) => a.orb - b.orb)
                      .map((contact) => {
                        const nature = ASPECT_NATURE[contact.aspect] ?? "minor";
                        return (
                          <li
                            key={`${contact.transiting}-${contact.natal}-${contact.aspect}`}
                            className="flex flex-wrap items-center justify-between gap-2 py-2"
                          >
                            <span>
                              Transiting {BODY_INFO[contact.transiting].label}{" "}
                              <span className={`font-semibold ${NATURE_TEXT[nature]}`}>
                                {contact.aspect}
                              </span>{" "}
                              natal {BODY_INFO[contact.natal].label}
                            </span>
                            <span className="font-mono text-xs text-muted">
                              {contact.orb.toFixed(2)}° ·{" "}
                              {contact.applying
                                ? `applying, about ${formatDuration(contact.days_to_exact)} to exact`
                                : "separating"}
                            </span>
                          </li>
                        );
                      })}
                  </ul>
                )}
              </div>
            )}
          </form>
          <p className="text-xs text-muted">{chart.disclaimer}</p>
        </>
      )}
    </div>
  );
}
