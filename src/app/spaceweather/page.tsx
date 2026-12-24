// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Space weather: the estimated planetary Kp index and solar wind measured by
// NOAA SWPC, or the reason no measurement is available. No recommendation is derived.
"use client";

import { failureText } from "@/lib/failure-text";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { AppHeader } from "@/components/AppHeader";
import { api, type SpaceWeather } from "@/lib/api";

/** Badge colours per Kp activity class. */
function activityTone(activity: string): string {
  if (activity === "quiet") return "border-emerald-500/40 text-emerald-400";
  if (activity === "storm") return "border-red-500/40 text-red-400";
  return "border-amber-500/40 text-amber-400";
}

/** Format a UTC epoch in the viewer's locale and time zone. */
function observedAt(epochSeconds: number): string {
  return new Date(epochSeconds * 1000).toLocaleString();
}

/** Measured space weather, or why there is none. */
export default function SpaceWeatherPage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();

  const [data, setData] = useState<SpaceWeather | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loadEpochRef = useRef(0);

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  const load = useCallback(() => {
    const epoch = ++loadEpochRef.current;
    api
      .spaceWeatherCurrent()
      .then((next) => {
        if (loadEpochRef.current !== epoch) return;
        setData(next);
        setError(null);
      })
      .catch((e) => {
        if (loadEpochRef.current !== epoch) return;
        setError(failureText(e, "Could not load space weather"));
      });
  }, []);

  useEffect(() => {
    loadEpochRef.current += 1;
    if (!user) return;
    load();
    return () => {
      loadEpochRef.current += 1;
    };
  }, [user, load]);

  if (!hydrated || !user) {
    return (
      <div className="flex-1 flex items-center justify-center text-muted">Loading…</div>
    );
  }

  const kp = data?.kp ?? null;
  const wind = data?.solar_wind ?? null;

  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-3xl px-6 py-8">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold">Space weather</h2>
          {data?.geomagnetic_activity && (
            <span
              className={`rounded-full border px-3 py-1 text-xs capitalize ${activityTone(
                data.geomagnetic_activity,
              )}`}
            >
              {data.geomagnetic_activity}
            </span>
          )}
        </div>
        <p className="mt-1 text-sm text-muted">
          The estimated planetary Kp index and the solar wind, as measured by NOAA&apos;s Space
          Weather Prediction Center. They describe conditions in near-Earth space; no effect on
          sessions, heart-rate variability or wellbeing is established.
        </p>

        {error && (
          <p role="alert" className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
            {error}
          </p>
        )}

        {data && data.data_source === "unavailable" && (
          <p
            role="status"
            className="mt-6 rounded-xl border border-border bg-surface p-4 text-sm text-muted"
          >
            No current measurement. {data.unavailable_reason}
          </p>
        )}

        {kp && wind && (
          <section className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-border bg-surface p-4">
              <p className="font-mono text-xl">{kp.value.toFixed(2)}</p>
              <p className="mt-1 text-xs font-medium">Kp index (estimated)</p>
              <p className="text-xs text-muted">
                {kp.storm_level ? `NOAA storm level ${kp.storm_level}` : "No geomagnetic storm"}
              </p>
              <p className="text-xs text-muted">Observed {observedAt(kp.timestamp)}</p>
            </div>
            <div className="rounded-xl border border-border bg-surface p-4">
              <p className="font-mono text-xl">{Math.round(wind.speed_km_s)} km/s</p>
              <p className="mt-1 text-xs font-medium">Solar wind</p>
              <p className="text-xs text-muted">
                {wind.density_cm3.toFixed(1)} p/cm³ · {Math.round(wind.temperature_k)} K ·{" "}
                {wind.spacecraft}
              </p>
              <p className="text-xs text-muted">Observed {observedAt(wind.timestamp)}</p>
            </div>
          </section>
        )}

        {data && (
          <section className="mt-6 text-xs text-muted">
            <p>Not measured:</p>
            <ul className="mt-1 space-y-1">
              {Object.entries(data.not_measured).map(([quantity, reason]) => (
                <li key={quantity}>
                  {quantity.replaceAll("_", " ")} — {reason}
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}
