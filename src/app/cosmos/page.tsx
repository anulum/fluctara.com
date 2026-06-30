// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Cosmic map: the extended celestial catalogue with each body's
// computed ecliptic position and zodiac placement, the Sun's place in the
// galaxy, catalogue statistics, and the pulsar cosmic-metronome frequencies.
"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { AppHeader } from "@/components/AppHeader";
import {
  api,
  type CosmicBody,
  type CosmicStatistics,
  type GalacticPosition,
} from "@/lib/api";

const DISCLAIMER =
  "Experimental. Astrological placements are cultural tradition, not evidence-based science.";

/** Humanise a snake_case body-type into a display label. */
function prettyType(type: string): string {
  return type.replace(/_/g, " ");
}

export default function CosmosPage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();

  const [stats, setStats] = useState<CosmicStatistics | null>(null);
  const [galactic, setGalactic] = useState<GalacticPosition | null>(null);
  const [metronome, setMetronome] = useState<number[]>([]);
  const [bodies, setBodies] = useState<CosmicBody[]>([]);
  const [filter, setFilter] = useState<string>("all");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  const fail = useCallback((e: unknown) => {
    setError(e instanceof Error ? e.message : "Could not load the cosmic map");
  }, []);

  const loadOverview = useCallback(() => {
    api.cosmicStatistics().then(setStats).catch(fail);
    api.cosmicGalacticPosition().then(setGalactic).catch(fail);
    api.cosmicMetronome().then((r) => setMetronome(r.frequencies)).catch(fail);
  }, [fail]);

  const loadBodies = useCallback(
    (type: string) => {
      api
        .cosmicBodies(type === "all" ? undefined : type)
        .then((r) => setBodies(r.bodies))
        .catch(fail);
    },
    [fail],
  );

  useEffect(() => {
    if (user) loadOverview();
  }, [user, loadOverview]);

  useEffect(() => {
    if (user) loadBodies(filter);
  }, [user, filter, loadBodies]);

  if (!hydrated || !user) {
    return (
      <div className="flex-1 flex items-center justify-center text-muted">Loading…</div>
    );
  }

  const types = stats ? Object.keys(stats.by_type).sort() : [];

  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-3xl px-6 py-8">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold">Cosmic map</h2>
          {stats && (
            <span className="rounded-full border border-accent/40 px-3 py-1 text-xs">
              {stats.total_bodies} bodies
            </span>
          )}
        </div>
        <p className="mt-1 text-sm text-muted">
          Each body&apos;s zodiac placement is computed from its J2000 equatorial
          coordinates, not tabulated. {DISCLAIMER}
        </p>

        {error && (
          <p className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
            {error}
          </p>
        )}

        {galactic && (
          <section className="mt-6 rounded-xl border border-border bg-surface p-6">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
              The Sun in the galaxy
            </h3>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div>
                <p className="font-mono text-lg">
                  {galactic.distance_from_center_ly.toLocaleString()} ly
                </p>
                <p className="text-xs text-muted">from the centre</p>
              </div>
              <div>
                <p className="font-mono text-lg">{galactic.velocity_around_center_kms} km/s</p>
                <p className="text-xs text-muted">orbital velocity</p>
              </div>
              <div>
                <p className="font-mono text-lg">{galactic.orbital_period_my} My</p>
                <p className="text-xs text-muted">galactic year</p>
              </div>
            </div>
            <p className="mt-3 text-sm text-muted">
              {galactic.spiral_arm} · {galactic.position_in_supercluster} · drifting toward{" "}
              {galactic.movement_toward}
            </p>
          </section>
        )}

        {stats && (
          <section className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: "Bodies", value: stats.total_bodies },
              { label: "Pulsars", value: stats.pulsars },
              { label: "Royal stars", value: stats.royal_stars },
              { label: "Frequencies", value: stats.frequency_mappings },
            ].map((c) => (
              <div key={c.label} className="rounded-xl border border-border bg-surface p-4">
                <p className="font-mono text-xl">{c.value}</p>
                <p className="mt-1 text-xs font-medium">{c.label}</p>
              </div>
            ))}
          </section>
        )}

        {metronome.length > 0 && (
          <section className="mt-6 rounded-xl border border-border bg-surface p-6">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
              Cosmic metronome
            </h3>
            <p className="mt-1 text-xs text-muted">
              Pulsar rotation harmonics inside the 0.5–100 Hz brainwave band.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {metronome.map((f, i) => (
                <span
                  key={`${f}-${i}`}
                  className="rounded-full border border-accent/40 bg-surface-2 px-3 py-1 font-mono text-sm"
                >
                  {f.toFixed(2)} Hz
                </span>
              ))}
            </div>
          </section>
        )}

        <section className="mt-6">
          <div className="flex flex-wrap gap-2">
            {["all", ...types].map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setFilter(t)}
                aria-pressed={filter === t}
                className={`rounded-full border px-3 py-1 text-xs capitalize transition-colors ${
                  filter === t
                    ? "border-accent bg-surface-2 text-foreground"
                    : "border-border text-muted hover:text-foreground"
                }`}
              >
                {t === "all" ? "All" : prettyType(t)}
              </button>
            ))}
          </div>

          <ul className="mt-4 space-y-2">
            {bodies.map((b) => (
              <li
                key={b.key}
                className="flex items-center justify-between rounded-xl border border-border bg-surface px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">{b.name}</p>
                  <p className="text-xs capitalize text-muted">
                    {prettyType(b.type)}
                    {b.distance_ly !== null && ` · ${b.distance_ly.toLocaleString()} ly`}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-mono text-sm">
                    {b.degree_in_sign.toFixed(1)}° {b.zodiac_sign}
                  </p>
                  {b.frequency_hz !== null && (
                    <p className="text-xs text-muted">{b.frequency_hz} Hz</p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
