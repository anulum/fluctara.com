// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — "Sky now": live chart wheel, positions, aspects, moon and ephemeris provenance.
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  cosmicSkyApi,
  type ChartBody,
  type HouseSystem,
  type SkySnapshot,
} from "@/lib/cosmic-sky-api";
import { ChartWheel } from "./ChartWheel";
import {
  AspectList,
  BodyTable,
  EphemerisBadge,
  FixedStarList,
  HouseSystemNote,
  MoonCard,
  PositionRecordNote,
} from "./SkyDetails";
import { LearnLinks } from "./LearnLinks";
import { localInputValue, zonedMoment } from "./sky-chart";

const STEPS: Array<{ label: string; minutes: number }> = [
  { label: "−1 day", minutes: -1440 },
  { label: "−1 hour", minutes: -60 },
  { label: "+1 hour", minutes: 60 },
  { label: "+1 day", minutes: 1440 },
];

/** Time zones offered by the browser, always including `current` and UTC. */
export function availableTimeZones(current: string): string[] {
  const supported = (Intl as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf;
  const zones = supported ? supported("timeZone") : [];
  return [...new Set([current, "UTC", ...zones])];
}

/** The browser's own time zone. */
export function browserTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** A moment as `YYYY-MM-DD HH:MM UTC`. */
export function utcMinute(iso: string): string {
  return `${new Date(iso).toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

/** Controls and panels for the sky at a chosen moment and, optionally, a place. */
export function SkyView({ onLearn }: { onLearn?: (id: string) => void } = {}) {
  const [timeZone, setTimeZone] = useState(browserTimeZone);
  const [local, setLocal] = useState(() => localInputValue(Date.now(), browserTimeZone()));
  const [live, setLive] = useState(true);
  const [usePlace, setUsePlace] = useState(false);
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [houseSystem, setHouseSystem] = useState<HouseSystem>("placidus");
  const [includeMinor, setIncludeMinor] = useState(true);
  const [snapshot, setSnapshot] = useState<SkySnapshot | null>(null);
  const [selected, setSelected] = useState<ChartBody | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [geoStatus, setGeoStatus] = useState("");
  const latestRequest = useRef(0);

  const moment = zonedMoment(local, timeZone);
  const momentIso = moment?.iso ?? null;
  const lat = Number(latitude);
  const lon = Number(longitude);
  const placeValid =
    latitude.trim() !== "" &&
    longitude.trim() !== "" &&
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lon) <= 180;

  const load = useCallback(async () => {
    if (!momentIso) {
      setError("Enter a valid date and time");
      return;
    }
    if (usePlace && !placeValid) {
      setError("Latitude must be between −90 and 90, longitude between −180 and 180");
      return;
    }
    // Only the newest request may update the view: an older answer that arrives late is dropped.
    const request = ++latestRequest.current;
    setLoading(true);
    setError(null);
    try {
      const answer = await cosmicSkyApi.sky({
        at: momentIso,
        ...(usePlace ? { latitude: lat, longitude: lon, houseSystem } : {}),
        includeMinor,
      });
      if (request === latestRequest.current) setSnapshot(answer);
    } catch (reason) {
      if (request === latestRequest.current) {
        setError(reason instanceof Error ? reason.message : "Could not load the sky");
      }
    } finally {
      if (request === latestRequest.current) setLoading(false);
    }
  }, [momentIso, usePlace, placeValid, lat, lon, houseSystem, includeMinor]);

  useEffect(() => {
    const pending = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(pending);
  }, [load]);

  useEffect(() => {
    if (!live) return;
    const timer = window.setInterval(() => {
      setLocal(localInputValue(Date.now(), timeZone));
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [live, timeZone]);

  const selectedBody = snapshot?.bodies.find((body) => body.body === selected);

  const step = (minutes: number) => {
    if (!momentIso) return;
    setLive(false);
    setLocal(localInputValue(Date.parse(momentIso) + minutes * 60_000, timeZone));
  };

  const locate = () => {
    if (!navigator.geolocation) {
      setGeoStatus("Location is not available in this browser");
      return;
    }
    setGeoStatus("Requesting location…");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLatitude(position.coords.latitude.toFixed(4));
        setLongitude(position.coords.longitude.toFixed(4));
        setUsePlace(true);
        setGeoStatus("Location used for this view only; it is not stored");
      },
      () => setGeoStatus("Location permission was not granted"),
    );
  };

  return (
    <div className="space-y-6">
      <section
        aria-labelledby="sky-controls-heading"
        className="rounded-2xl border border-border bg-surface p-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="sky-controls-heading" className="text-lg font-semibold">
              Moment and place
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-muted">
              Positions are apparent geocentric longitudes of date. Houses need a place; the
              sky itself does not.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {STEPS.map((entry) => (
              <button
                key={entry.label}
                type="button"
                onClick={() => step(entry.minutes)}
                className="min-h-11 cursor-pointer rounded-lg border border-border px-3 text-sm hover:border-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                {entry.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setLive(true);
                setLocal(localInputValue(Date.now(), timeZone));
              }}
              aria-pressed={live}
              className="min-h-11 cursor-pointer rounded-lg border border-accent/50 bg-accent/10 px-3 text-sm font-medium hover:bg-accent/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              Now
            </button>
          </div>
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm font-medium">
            Date and time
            <input
              type="datetime-local"
              value={local}
              onChange={(event) => {
                setLive(false);
                setLocal(event.target.value);
              }}
              className="mt-2 min-h-11 w-full rounded-lg border border-border bg-background px-3 font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            />
          </label>
          <label className="text-sm font-medium">
            Time zone
            <select
              value={timeZone}
              onChange={(event) => {
                // Live, the instant stays "now"; otherwise the entered clock time is kept and
                // read in the new zone.
                setTimeZone(event.target.value);
                if (live) setLocal(localInputValue(Date.now(), event.target.value));
              }}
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
            House system
            <select
              value={houseSystem}
              disabled={!usePlace}
              onChange={(event) => setHouseSystem(event.target.value as HouseSystem)}
              className="mt-2 min-h-11 w-full rounded-lg border border-border bg-background px-3 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <option value="placidus">Placidus</option>
              <option value="whole_sign">Whole sign</option>
              <option value="equal">Equal</option>
            </select>
          </label>
          <label className="flex items-center gap-3 self-end text-sm font-medium">
            <input
              type="checkbox"
              checked={includeMinor}
              onChange={(event) => setIncludeMinor(event.target.checked)}
              className="h-5 w-5 accent-[var(--accent)]"
            />
            Minor aspects
          </label>
        </div>
        <fieldset className="mt-5 rounded-xl border border-border p-4">
          <legend className="px-2 text-sm font-semibold">Place</legend>
          <div className="grid gap-4 sm:grid-cols-[auto_1fr_1fr_auto] sm:items-end">
            <label className="flex items-center gap-3 text-sm font-medium">
              <input
                type="checkbox"
                checked={usePlace}
                onChange={(event) => setUsePlace(event.target.checked)}
                className="h-5 w-5 accent-[var(--accent)]"
              />
              Cast for a place
            </label>
            <label className="text-sm font-medium">
              Latitude
              <input
                type="number"
                inputMode="decimal"
                min={-90}
                max={90}
                step="0.0001"
                value={latitude}
                onChange={(event) => setLatitude(event.target.value)}
                className="mt-2 min-h-11 w-full rounded-lg border border-border bg-background px-3 font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              />
            </label>
            <label className="text-sm font-medium">
              Longitude (east positive)
              <input
                type="number"
                inputMode="decimal"
                min={-180}
                max={180}
                step="0.0001"
                value={longitude}
                onChange={(event) => setLongitude(event.target.value)}
                className="mt-2 min-h-11 w-full rounded-lg border border-border bg-background px-3 font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              />
            </label>
            <button
              type="button"
              onClick={locate}
              className="min-h-11 cursor-pointer rounded-lg border border-border px-3 text-sm hover:border-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              Use my location
            </button>
          </div>
          <p aria-live="polite" className="mt-2 text-xs text-muted">
            {geoStatus}
          </p>
        </fieldset>
        {moment && (moment.skipped || moment.ambiguous) && (
          <p role="status" className="mt-3 text-xs text-amber-300">
            {moment.skipped
              ? "That clock time was skipped by a daylight-saving change; the next valid time is used."
              : "That clock time occurs twice; the earlier occurrence is used."}
          </p>
        )}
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

      {snapshot ? (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(20rem,1fr)]">
          <div className={`min-w-0 space-y-3 ${loading ? "opacity-70" : ""}`} aria-busy={loading}>
            <EphemerisBadge ephemeris={snapshot.ephemeris} />
            <p role="status" className="text-xs text-muted">
              {loading
                ? `Calculating ${momentIso ? utcMinute(momentIso) : "the sky"}…`
                : error
                  ? `Showing ${utcMinute(snapshot.moment)}: the latest request failed.`
                  : `Current: ${utcMinute(snapshot.moment)}`}
            </p>
            <HouseSystemNote place={snapshot.place} />
            <ChartWheel
              bodies={snapshot.bodies}
              aspects={snapshot.aspects}
              place={snapshot.place}
              selected={selected}
              onSelect={(body) => setSelected((current) => (current === body ? null : body))}
              title={`Sky at ${utcMinute(snapshot.moment)}`}
            />
          </div>
          <div className="min-w-0 space-y-4">
            <MoonCard moon={snapshot.moon} onLearn={onLearn} />
            <section
              aria-labelledby="aspects-heading"
              className="rounded-2xl border border-border bg-surface p-4"
            >
              <h3 id="aspects-heading" className="text-sm font-semibold uppercase tracking-wide text-muted">
                Aspects{selected ? " of the selected body" : ""}
              </h3>
              <div className="mt-2">
                <AspectList aspects={snapshot.aspects} selected={selected} />
              </div>
              {selectedBody && onLearn && (
                <LearnLinks body={selectedBody} aspects={snapshot.aspects} onLearn={onLearn} />
              )}
            </section>
            {snapshot.patterns.length > 0 && (
              <section className="rounded-2xl border border-border bg-surface p-4">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">Patterns</h3>
                <ul className="mt-2 list-disc pl-5 text-sm">
                  {snapshot.patterns.map((pattern) => (
                    <li key={pattern}>{pattern}</li>
                  ))}
                </ul>
              </section>
            )}
            <section className="rounded-2xl border border-border bg-surface p-4">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">Fixed stars</h3>
              <div className="mt-2">
                <FixedStarList contacts={snapshot.fixed_stars} />
              </div>
            </section>
          </div>
          <section
            aria-labelledby="positions-heading"
            className="min-w-0 rounded-2xl border border-border bg-surface p-4 lg:col-span-2"
          >
            <h3 id="positions-heading" className="text-sm font-semibold uppercase tracking-wide text-muted">
              Positions
            </h3>
            <div className="mt-2">
              <BodyTable bodies={snapshot.bodies} selected={selected} onSelect={setSelected} />
            </div>
            {selectedBody?.record && <PositionRecordNote record={selectedBody.record} />}
            <p className="mt-3 text-xs text-muted">{snapshot.disclaimer}</p>
          </section>
        </div>
      ) : (
        loading && (
          <div
            aria-label="Loading the sky"
            className="aspect-square max-w-xl animate-pulse rounded-2xl border border-border bg-surface motion-reduce:animate-none"
          />
        )
      )}
    </div>
  );
}
