// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — COSMIC observatory: the sky of any moment as a chart wheel, and the deep-sky
// catalogue with typed evidence layers, source custody and explicit unavailable states.
"use client";

import { failureText } from "@/lib/failure-text";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import {
  api,
  type CosmicBody,
  type CosmicDataLayer,
  type CosmicRecord,
  type CosmicSource,
  type CosmicStatistics,
  type GalacticPosition,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { CosmicWheel } from "./CosmicWheel";
import { LearnView } from "./LearnView";
import { MoonView } from "./MoonView";
import { NatalView } from "./NatalView";
import { SkyView } from "./SkyView";
import {
  DEFAULT_COSMIC_DATE,
  DEFAULT_LAYERS,
  formatDistance,
  parseCosmicViewState,
  physicalFacts,
  serializeCosmicViewState,
  type CosmicView,
  type CosmicViewState,
} from "./cosmic-map";

const VIEW_TABS: Array<{ key: CosmicView; label: string }> = [
  { key: "sky", label: "Sky" },
  { key: "natal", label: "Natal chart" },
  { key: "moon", label: "Moon" },
  { key: "learn", label: "Learn" },
  { key: "deep-sky", label: "Deep sky" },
];

const LAYERS: Array<{ key: CosmicDataLayer; label: string; description: string }> = [
  {
    key: "astronomical_catalogue",
    label: "Astronomical catalogue",
    description: "Offline J2000 positions; upstream precision and citations remain unresolved.",
  },
  {
    key: "cultural_interpretation",
    label: "Cultural interpretation",
    description: "Zodiac and historical annotations, kept outside astronomical claims.",
  },
  {
    key: "speculative_mapping",
    label: "Experimental mappings",
    description: "Assigned audio-design values; not measured emissions or validated effects.",
  },
  {
    key: "space_weather_measurement",
    label: "Measured space weather",
    description: "Unavailable until a licensed, attributable provider is configured.",
  },
  {
    key: "computed_ephemeris",
    label: "Computed ephemeris",
    description: "Computed per request in the Sky view; the catalogue snapshot holds none.",
  },
];

function pretty(value: string): string {
  return value.replace(/_/g, " ");
}

function availabilityClasses(availability: string): string {
  if (availability === "unavailable" || availability === "stale") {
    return "border-amber-500/50 bg-amber-500/10 text-amber-300";
  }
  if (availability === "simulated") {
    return "border-violet-500/50 bg-violet-500/10 text-violet-300";
  }
  return "border-accent/40 bg-accent/10 text-foreground";
}

/** Render the interactive COSMIC observatory across sky, natal, moon, learn, and deep-sky views. */
export default function CosmosPage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();
  const [view, setView] = useState<CosmicViewState>({
    view: "sky",
    entry: null,
    body: null,
    bodyType: "all",
    date: DEFAULT_COSMIC_DATE,
    latitude: 0,
    longitude: 0,
    rotation: 0,
    layers: [...DEFAULT_LAYERS],
  });
  const [urlReady, setUrlReady] = useState(false);
  const [stats, setStats] = useState<CosmicStatistics | null>(null);
  const [galactic, setGalactic] = useState<GalacticPosition | null>(null);
  const [metronome, setMetronome] = useState<number[]>([]);
  const [bodies, setBodies] = useState<CosmicBody[]>([]);
  const [sources, setSources] = useState<CosmicSource[]>([]);
  const [selectedProvenance, setSelectedProvenance] = useState<{
    body: string;
    records: CosmicRecord[];
  }>({ body: "", records: [] });
  const [providerRecords, setProviderRecords] = useState<CosmicRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [online, setOnline] = useState(true);
  const [copyStatus, setCopyStatus] = useState("");
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  useEffect(() => {
    const initialise = window.setTimeout(() => {
      setView(parseCosmicViewState(new URLSearchParams(window.location.search)));
      setOnline(navigator.onLine);
      setUrlReady(true);
    }, 0);
    const markOnline = () => setOnline(true);
    const markOffline = () => setOnline(false);
    window.addEventListener("online", markOnline);
    window.addEventListener("offline", markOffline);
    return () => {
      window.clearTimeout(initialise);
      window.removeEventListener("online", markOnline);
      window.removeEventListener("offline", markOffline);
    };
  }, []);

  useEffect(() => {
    if (!urlReady) return;
    const query = serializeCosmicViewState(view);
    const next = `${window.location.pathname}${query ? `?${query}` : ""}`;
    window.history.replaceState(null, "", next);
  }, [urlReady, view]);

  const fail = useCallback((reason: unknown) => {
    setError(failureText(reason, "Could not load COSMIC data"));
  }, []);

  const loadOverview = useCallback(
    async (isActive: () => boolean) => {
      setLoading(true);
      try {
        const [nextStats, nextGalactic, nextMetronome, nextSources, weather, ephemeris] =
          await Promise.all([
            api.cosmicStatistics(),
            api.cosmicGalacticPosition(),
            api.cosmicMetronome(),
            api.cosmicProvenanceSources(),
            api.cosmicProvenanceRecords("space_weather_measurement"),
            api.cosmicProvenanceRecords("computed_ephemeris"),
          ]);
        if (!isActive()) return;
        setStats(nextStats);
        setGalactic(nextGalactic);
        setMetronome(nextMetronome.frequencies);
        setSources(nextSources.sources);
        setProviderRecords([...weather.records, ...ephemeris.records]);
      } catch (reason) {
        if (isActive()) fail(reason);
      } finally {
        if (isActive()) setLoading(false);
      }
    },
    [fail],
  );

  const deepSky = urlReady && view.view === "deep-sky";

  useEffect(() => {
    if (!user || !deepSky) return;
    let active = true;
    const pending = window.setTimeout(() => void loadOverview(() => active), 0);
    return () => {
      active = false;
      window.clearTimeout(pending);
    };
  }, [user, deepSky, loadOverview, reloadToken]);

  useEffect(() => {
    if (!user || !deepSky) return;
    let active = true;
    api
      .cosmicBodies(view.bodyType === "all" ? undefined : view.bodyType)
      .then((response) => {
        if (!active) return;
        setBodies(response.bodies);
        setView((current) => {
          if (current.body && response.bodies.some((body) => body.key === current.body)) {
            return current;
          }
          return { ...current, body: response.bodies[0]?.key ?? null };
        });
      })
      .catch((reason) => {
        if (active) fail(reason);
      });
    return () => {
      active = false;
    };
  }, [user, deepSky, view.bodyType, fail, reloadToken]);

  useEffect(() => {
    if (!user || !deepSky || !view.body) return;
    const requestedBody = view.body;
    let active = true;
    api
      .cosmicProvenanceRecords(undefined, requestedBody)
      .then((response) => {
        if (active) setSelectedProvenance({ body: requestedBody, records: response.records });
      })
      .catch((reason) => {
        if (active) fail(reason);
      });
    return () => {
      active = false;
    };
  }, [user, deepSky, view.body, fail, reloadToken]);

  const selected = useMemo(
    () => bodies.find((body) => body.key === view.body) ?? null,
    [bodies, view.body],
  );
  const sourceById = useMemo(
    () => new Map(sources.map((source) => [source.source_id, source])),
    [sources],
  );
  const selectedRecords =
    view.body && selectedProvenance.body === view.body ? selectedProvenance.records : [];
  const visibleRecords = selectedRecords.filter((record) => view.layers.includes(record.layer));
  const activeSources = sources.filter((source) => view.layers.includes(source.layer));
  const types = stats ? Object.keys(stats.by_type).sort() : [];

  const updateView = useCallback((patch: Partial<CosmicViewState>) => {
    setView((current) => ({ ...current, ...patch }));
  }, []);

  const learn = useCallback(
    (entry: string) => {
      updateView({ view: "learn", entry });
      window.scrollTo({ top: 0 });
    },
    [updateView],
  );

  const toggleLayer = useCallback((layer: CosmicDataLayer) => {
    setView((current) => {
      const enabled = current.layers.includes(layer);
      const layers = enabled
        ? current.layers.filter((candidate) => candidate !== layer)
        : [...current.layers, layer];
      return { ...current, layers: layers.length > 0 ? layers : [...DEFAULT_LAYERS] };
    });
  }, []);

  const copyViewLink = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopyStatus("View link copied");
    } catch {
      setCopyStatus("Copy unavailable; use the browser address bar");
    }
  }, []);

  if (!hydrated || !user) {
    return (
      <>
        <div className="flex flex-1 items-center justify-center text-muted">Loading…</div>
        <noscript>
          <div className="mx-auto max-w-3xl p-6 text-sm">
            The interactive COSMIC sky wheel requires JavaScript. Versioned coordinates and
            provenance remain available through the COSMIC API.
          </div>
        </noscript>
      </>
    );
  }

  return (
    <div className="flex-1">
      <AppHeader />
      <noscript>
        <div className="mx-auto max-w-4xl p-6 text-sm">
          The interactive sky wheel requires JavaScript. The same coordinates remain available
          through the versioned COSMIC API and catalogue data table.
        </div>
      </noscript>
      <main id="cosmic-main" className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <header className="max-w-3xl">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-accent">
            Data-to-experience observatory
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
            COSMIC observatory
          </h1>
          <p className="mt-3 text-sm leading-6 text-muted sm:text-base">
            The sky of any moment and place, and the deep-sky catalogue, without flattening
            astronomy, cultural interpretation, simulations or experimental audio mappings into
            one claim. Astrological readings shown here are tradition, not evidence.
          </p>
          <Link
            href="/cosmos/lab"
            className="mt-5 inline-flex min-h-11 items-center rounded-lg border border-dashed border-accent/60 bg-accent/10 px-4 text-sm font-semibold text-accent hover:bg-accent/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            Open the private Experimental Lab
          </Link>
        </header>

        <nav aria-label="Observatory views" className="mt-6 flex flex-wrap gap-2 border-b border-border">
          {VIEW_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => updateView({ view: tab.key })}
              aria-current={view.view === tab.key ? "page" : undefined}
              className={`-mb-px min-h-11 cursor-pointer rounded-t-lg border-b-2 px-4 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                view.view === tab.key
                  ? "border-accent text-foreground"
                  : "border-transparent text-muted hover:text-foreground"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        {urlReady && view.view === "sky" && (
          <div className="mt-6">
            <SkyView onLearn={learn} />
          </div>
        )}
        {urlReady && view.view === "natal" && (
          <div className="mt-6">
            <NatalView onLearn={learn} />
          </div>
        )}
        {urlReady && view.view === "moon" && (
          <div className="mt-6">
            <MoonView onLearn={learn} />
          </div>
        )}
        {urlReady && view.view === "learn" && (
          <div className="mt-6">
            <LearnView entryId={view.entry} onSelect={(entry) => updateView({ entry })} />
          </div>
        )}

        {deepSky && (
          <>
            {!online && (
              <div
                role="status"
                className="mt-5 rounded-xl border border-amber-500/50 bg-amber-500/10 px-4 py-3 text-sm text-amber-300"
              >
                Offline. The currently loaded J2000 snapshot remains explorable; live providers and
                uncached records are unavailable.
              </div>
            )}
            {error && (
              <div
                role="alert"
                className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300"
              >
                <span>{error}. Check the backend connection, then retry.</span>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setReloadToken((value) => value + 1);
                  }}
                  className="min-h-11 cursor-pointer rounded-lg border border-red-400/50 px-4 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
                >
                  Retry
                </button>
              </div>
            )}

            <section aria-labelledby="context-heading" className="mt-8 rounded-2xl border border-border bg-surface p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h2 id="context-heading" className="text-lg font-semibold">
                    View context
                  </h2>
                  <p className="mt-1 max-w-2xl text-sm text-muted">
                    Date and observer are preserved in the shareable URL. The current offline
                    catalogue remains at J2000.0 TT until a verified ephemeris is available.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void copyViewLink()}
                  className="min-h-11 cursor-pointer rounded-lg border border-accent/50 bg-accent/10 px-4 text-sm font-medium hover:bg-accent/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  Copy view link
                </button>
              </div>
              <p aria-live="polite" className="mt-2 text-xs text-muted">
                {copyStatus}
              </p>
              <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <label className="text-sm font-medium">
                  Exploration date
                  <input
                    type="date"
                    value={view.date}
                    min="1900-01-01"
                    max="2100-12-31"
                    onChange={(event) => updateView({ date: event.target.value })}
                    className="mt-2 min-h-11 w-full rounded-lg border border-border bg-background px-3 font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  />
                </label>
                <label className="text-sm font-medium">
                  Observer latitude
                  <input
                    type="number"
                    value={view.latitude}
                    min={-90}
                    max={90}
                    step="0.01"
                    onChange={(event) => updateView({ latitude: Number(event.target.value) })}
                    className="mt-2 min-h-11 w-full rounded-lg border border-border bg-background px-3 font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  />
                </label>
                <label className="text-sm font-medium">
                  Observer longitude
                  <input
                    type="number"
                    value={view.longitude}
                    min={-180}
                    max={180}
                    step="0.01"
                    onChange={(event) => updateView({ longitude: Number(event.target.value) })}
                    className="mt-2 min-h-11 w-full rounded-lg border border-border bg-background px-3 font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  />
                </label>
                <label className="text-sm font-medium">
                  Wheel rotation · {view.rotation}°
                  <input
                    type="range"
                    value={view.rotation}
                    min={0}
                    max={359}
                    onChange={(event) => updateView({ rotation: Number(event.target.value) })}
                    className="mt-2 min-h-11 w-full cursor-pointer accent-[var(--accent)]"
                  />
                </label>
              </div>
            </section>

            <fieldset className="mt-6 rounded-2xl border border-border bg-surface p-5">
              <legend className="px-2 text-lg font-semibold">Evidence layers</legend>
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {LAYERS.map((layer) => (
                  <label
                    key={layer.key}
                    className="flex min-h-20 cursor-pointer gap-3 rounded-xl border border-border bg-background p-4 hover:border-accent/60"
                  >
                    <input
                      type="checkbox"
                      checked={view.layers.includes(layer.key)}
                      onChange={() => toggleLayer(layer.key)}
                      className="mt-1 h-5 w-5 shrink-0 accent-[var(--accent)]"
                    />
                    <span>
                      <span className="block text-sm font-semibold">{layer.label}</span>
                      <span className="mt-1 block text-xs leading-5 text-muted">
                        {layer.description}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            {loading ? (
              <section aria-label="Loading COSMIC observatory" className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(20rem,0.8fr)]">
                <div className="aspect-square animate-pulse rounded-2xl border border-border bg-surface motion-reduce:animate-none" />
                <div className="min-h-80 animate-pulse rounded-2xl border border-border bg-surface motion-reduce:animate-none" />
              </section>
            ) : (
              <section className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(20rem,0.8fr)]">
                <div>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                    <label className="text-sm font-medium">
                      Body type
                      <select
                        value={view.bodyType}
                        onChange={(event) => updateView({ bodyType: event.target.value, body: null })}
                        className="ml-3 min-h-11 rounded-lg border border-border bg-surface px-3 capitalize focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        <option value="all">All bodies</option>
                        {types.map((type) => (
                          <option key={type} value={type}>
                            {pretty(type)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <span className="rounded-full border border-accent/40 px-3 py-1 text-xs">
                      {bodies.length} visible · {stats?.total_bodies ?? 0} total
                    </span>
                  </div>
                  {bodies.length > 0 ? (
                    <CosmicWheel
                      bodies={bodies}
                      selectedKey={view.body}
                      rotation={view.rotation}
                      showCulturalLabels={view.layers.includes("cultural_interpretation")}
                      showMappings={view.layers.includes("speculative_mapping")}
                      onSelect={(body) => updateView({ body })}
                    />
                  ) : (
                    <div className="rounded-2xl border border-border bg-surface p-8 text-center text-sm text-muted">
                      No catalogue bodies match this view. Choose another body type or retry the data
                      source.
                    </div>
                  )}
                </div>

                <aside aria-labelledby="selection-heading" className="rounded-2xl border border-border bg-surface p-5 lg:sticky lg:top-4">
                  <h2 id="selection-heading" className="text-lg font-semibold">
                    Selected record
                  </h2>
                  {selected ? (
                    <>
                      <p className="mt-3 text-xl font-semibold">{selected.name}</p>
                      <p className="mt-1 text-sm capitalize text-muted">
                        {pretty(selected.type)} · {pretty(selected.scale)}
                      </p>
                      <dl className="mt-5 grid grid-cols-2 gap-3 text-sm">
                        <div className="rounded-lg bg-background p-3">
                          <dt className="text-xs text-muted">Ecliptic</dt>
                          <dd className="mt-1 font-mono">{selected.ecliptic_longitude.toFixed(3)}°</dd>
                        </div>
                        <div className="rounded-lg bg-background p-3">
                          <dt className="text-xs text-muted">Latitude</dt>
                          <dd className="mt-1 font-mono">{selected.ecliptic_latitude.toFixed(3)}°</dd>
                        </div>
                        <div className="rounded-lg bg-background p-3">
                          <dt className="text-xs text-muted">Reference</dt>
                          <dd className="mt-1">J2000.0 TT</dd>
                        </div>
                        <div className="rounded-lg bg-background p-3">
                          <dt className="text-xs text-muted">Uncertainty</dt>
                          <dd className="mt-1">Unknown</dd>
                        </div>
                      </dl>
                      {selected.description && (
                        <p className="mt-4 text-sm leading-6">{selected.description}</p>
                      )}
                      <dl className="mt-4 space-y-2 text-sm">
                        <div className="flex justify-between gap-3">
                          <dt className="text-muted">Distance</dt>
                          <dd className="text-right font-mono">{formatDistance(selected.distance_ly)}</dd>
                        </div>
                        <div className="flex justify-between gap-3">
                          <dt className="text-muted">Apparent magnitude</dt>
                          <dd className="text-right font-mono">
                            {selected.magnitude === null ? "Not applicable" : selected.magnitude.toFixed(2)}
                          </dd>
                        </div>
                        {physicalFacts(selected.properties).map((fact) => (
                          <div key={fact.label} className="flex justify-between gap-3">
                            <dt className="text-muted">{fact.label}</dt>
                            <dd className="text-right">{fact.value}</dd>
                          </div>
                        ))}
                      </dl>
                      <p className="mt-2 text-xs text-muted">
                        Catalogue values are legacy compilations whose upstream citations are still
                        being reconstructed.
                      </p>
                      {visibleRecords.length === 0 ? (
                        <p className="mt-5 rounded-lg border border-border bg-background p-3 text-sm text-muted">
                          No enabled interpretive layer applies to this body. Its astronomical point
                          remains visible through the base catalogue layer.
                        </p>
                      ) : (
                        <div className="mt-5 space-y-3">
                          {visibleRecords.map((record) => {
                            const source = sourceById.get(record.source_id);
                            return (
                              <article key={record.record_id} className="rounded-xl border border-border bg-background p-4">
                                <div className="flex flex-wrap items-center gap-2">
                                  <h3 className="text-sm font-semibold capitalize">{pretty(record.layer)}</h3>
                                  <span className={`rounded-full border px-2 py-0.5 text-[11px] ${availabilityClasses(record.freshness.availability)}`}>
                                    {pretty(record.freshness.availability)}
                                  </span>
                                </div>
                                <p className="mt-2 text-xs leading-5 text-muted">{record.provenance_note}</p>
                                <dl className="mt-3 space-y-1 text-xs">
                                  <div className="flex justify-between gap-3">
                                    <dt className="text-muted">Source</dt>
                                    <dd className="text-right">{source?.label ?? record.source_id}</dd>
                                  </div>
                                  <div className="flex justify-between gap-3">
                                    <dt className="text-muted">Licence</dt>
                                    <dd>{source?.licence ?? "unknown"}</dd>
                                  </div>
                                  <div className="flex justify-between gap-3">
                                    <dt className="text-muted">Lineage</dt>
                                    <dd className="capitalize">{source?.provenance_status ?? "unknown"}</dd>
                                  </div>
                                </dl>
                              </article>
                            );
                          })}
                        </div>
                      )}
                    </>
                  ) : (
                    <p className="mt-3 text-sm text-muted">Select a plotted body or table row.</p>
                  )}
                </aside>
              </section>
            )}

            <section aria-labelledby="provider-heading" className="mt-8">
              <h2 id="provider-heading" className="text-lg font-semibold">Provider state</h2>
              <p className="mt-1 text-sm text-muted">
                Unavailable means no value is substituted. Cached, stale, and simulated states remain
                visibly distinct.
              </p>
              <div className="mt-4 grid gap-3 md:grid-cols-2">
                {providerRecords.map((record) => (
                  <article key={record.record_id} className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-semibold capitalize">{pretty(record.layer)}</h3>
                      <span className="rounded-full border border-amber-500/50 px-2 py-0.5 text-xs text-amber-300">
                        {record.freshness.availability}
                      </span>
                    </div>
                    <p className="mt-2 text-sm text-muted">
                      {record.freshness.availability_reason ?? record.provenance_note}
                    </p>
                  </article>
                ))}
              </div>
            </section>

            <section aria-labelledby="table-heading" className="mt-8 rounded-2xl border border-border bg-surface p-5">
              <h2 id="table-heading" className="text-lg font-semibold">Accessible catalogue table</h2>
              <p className="mt-1 text-sm text-muted">
                Exact values and selection controls provide a non-spatial alternative to the wheel.
              </p>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[42rem] border-collapse text-left text-sm">
                  <thead className="text-xs uppercase tracking-wide text-muted">
                    <tr>
                      <th scope="col" className="border-b border-border px-3 py-3">Body</th>
                      <th scope="col" className="border-b border-border px-3 py-3">Type</th>
                      <th scope="col" className="border-b border-border px-3 py-3">Longitude</th>
                      <th scope="col" className="border-b border-border px-3 py-3">Latitude</th>
                      <th scope="col" className="border-b border-border px-3 py-3">Epoch / frame</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bodies.map((body) => (
                      <tr key={body.key} className={body.key === view.body ? "bg-accent/10" : undefined}>
                        <th scope="row" className="border-b border-border/70 px-3 py-2 font-medium">
                          <button
                            type="button"
                            onClick={() => updateView({ body: body.key })}
                            aria-pressed={body.key === view.body}
                            className="min-h-11 cursor-pointer text-left underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                          >
                            {body.name}
                          </button>
                        </th>
                        <td className="border-b border-border/70 px-3 py-2 capitalize">{pretty(body.type)}</td>
                        <td className="border-b border-border/70 px-3 py-2 font-mono">{body.ecliptic_longitude.toFixed(4)}°</td>
                        <td className="border-b border-border/70 px-3 py-2 font-mono">{body.ecliptic_latitude.toFixed(4)}°</td>
                        <td className="border-b border-border/70 px-3 py-2">J2000.0 · mean ecliptic</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="mt-8 grid gap-4 md:grid-cols-3">
              {galactic && (
                <article className="rounded-xl border border-border bg-surface p-5">
                  <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Sun in the galaxy</h2>
                  <p className="mt-3 font-mono text-xl">{galactic.distance_from_center_ly.toLocaleString()} ly</p>
                  <p className="mt-1 text-sm text-muted">{galactic.spiral_arm}</p>
                  <dl className="mt-3 space-y-1 text-xs">
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted">Neighbourhood</dt>
                      <dd className="text-right">{galactic.local_environment}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted">Orbital speed</dt>
                      <dd className="text-right font-mono">{galactic.velocity_around_center_kms} km/s</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted">Galactic year</dt>
                      <dd className="text-right font-mono">{galactic.orbital_period_my} million years</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted">Supercluster</dt>
                      <dd className="text-right">{galactic.position_in_supercluster}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted">Moving towards</dt>
                      <dd className="text-right">{galactic.movement_toward}</dd>
                    </div>
                  </dl>
                </article>
              )}
              <article className="rounded-xl border border-border bg-surface p-5">
                <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Source custody</h2>
                <p className="mt-3 font-mono text-xl">{activeSources.length}</p>
                <p className="mt-1 text-sm text-muted">sources for enabled layers</p>
              </article>
              <article className="rounded-xl border border-border bg-surface p-5">
                <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Pulsar timing references</h2>
                <p className="mt-3 font-mono text-xl">{metronome.length}</p>
                <p className="mt-1 text-sm text-muted">0.5–100 Hz display values; no biological effect implied</p>
                <ul aria-label="Pulsar timing reference frequencies" className="mt-3 flex flex-wrap gap-2">
                  {metronome.map((frequency) => (
                    <li key={frequency} className="rounded-full border border-border px-2 py-0.5 font-mono text-xs">
                      {frequency.toLocaleString("en", { maximumFractionDigits: 3 })} Hz
                    </li>
                  ))}
                </ul>
              </article>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
