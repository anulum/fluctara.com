// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Space weather: live geomagnetic, solar-wind and Schumann-resonance
// conditions, plus the entrainment recommendation the engine derives from them
// (an optimality score and suggested carrier frequencies for right now).
"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { AppHeader } from "@/components/AppHeader";
import { api, type SpaceWeather } from "@/lib/api";

function activityTone(activity: string): string {
  if (activity === "quiet") return "border-emerald-500/40 text-emerald-400";
  if (activity === "storm" || activity === "severe") return "border-red-500/40 text-red-400";
  return "border-amber-500/40 text-amber-400";
}

export default function SpaceWeatherPage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();

  const [data, setData] = useState<SpaceWeather | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  const load = useCallback(() => {
    api
      .spaceWeatherCurrent()
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load space weather"));
  }, []);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  if (!hydrated || !user) {
    return (
      <div className="flex-1 flex items-center justify-center text-muted">Loading…</div>
    );
  }

  const cards = data
    ? [
        { label: "Kp index", value: data.kp.value.toFixed(1), hint: "Geomagnetic" },
        { label: "Schumann", value: `${data.schumann.primary_hz.toFixed(2)} Hz`, hint: `quality ${Math.round(data.schumann.quality * 100)}%` },
        { label: "Solar wind", value: `${Math.round(data.solar_wind.speed_km_s)} km/s`, hint: `${data.solar_wind.density_cm3.toFixed(1)} p/cm³` },
        { label: "Cosmic rays", value: data.cosmic_ray_flux.toFixed(2), hint: "relative flux" },
      ]
    : [];

  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-3xl px-6 py-8">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold">Space weather</h2>
          {data && (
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
          Geomagnetic and Schumann conditions shape how readily the nervous system
          entrains. The engine tunes its recommendation to the present field.
        </p>

        {error && (
          <p className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
            {error}
          </p>
        )}

        {data && (
          <>
            <section className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {cards.map((c) => (
                <div key={c.label} className="rounded-xl border border-border bg-surface p-4">
                  <p className="font-mono text-xl">{c.value}</p>
                  <p className="mt-1 text-xs font-medium">{c.label}</p>
                  <p className="text-xs text-muted">{c.hint}</p>
                </div>
              ))}
            </section>

            <section className="mt-6 rounded-xl border border-border bg-surface p-6">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
                  Entrainment outlook
                </h3>
                <span className="text-xs text-muted">
                  {Math.round(data.recommendations.confidence * 100)}% confidence
                </span>
              </div>

              <div className="mt-3">
                <div className="flex justify-between text-xs text-muted">
                  <span>Optimality</span>
                  <span>{Math.round(data.recommendations.optimal_score * 100)}%</span>
                </div>
                <div
                  className="mt-1 h-2 overflow-hidden rounded-full bg-surface-2"
                  role="progressbar"
                  aria-label="Optimality"
                  aria-valuenow={Math.round(data.recommendations.optimal_score * 100)}
                >
                  <div
                    className="h-full bg-gradient-to-r from-accent to-accent-2"
                    style={{ width: `${Math.round(data.recommendations.optimal_score * 100)}%` }}
                  />
                </div>
              </div>

              <p className="mt-4 text-xs font-medium text-muted">Suggested frequencies</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {data.recommendations.recommended_frequencies.map((f, i) => (
                  <span
                    key={`${f}-${i}`}
                    className="rounded-full border border-accent/40 bg-surface-2 px-3 py-1 font-mono text-sm"
                  >
                    {f.toFixed(2)} Hz
                  </span>
                ))}
              </div>

              {data.recommendations.notes.length > 0 && (
                <ul className="mt-4 space-y-1 text-sm text-muted">
                  {data.recommendations.notes.map((n) => (
                    <li key={n}>• {n}</li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
