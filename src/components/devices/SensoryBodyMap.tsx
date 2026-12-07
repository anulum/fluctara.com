// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Interactive anatomical sensory body map component for the in-app device manager
"use client";

import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import type { DeviceCatalogEntry, DeviceConnection, DeviceData } from "@/lib/api";
import {
  ANATOMY_SVG_PATHS,
  FEEDBACK_LOOP_SPECS,
  type BodyView,
  type CatalogLoadState,
  type SensoryDirection,
  type SensoryLiveState,
  type SensoryStatus,
} from "@/lib/sensory-body-map-data";
import {
  deriveSensorySiteStates,
  filterSensorySites,
  honestStatusLabel,
  liveStateLabel,
  type BrowserSensorBusSnapshot,
  type DerivedSensorySite,
} from "@/lib/sensory-body-map";

/** Props accepted by the in-app anatomical sensory body map component. */
export interface SensoryBodyMapProps {
  /** Backend device catalogue entries fetched by the device manager. */
  readonly catalog: readonly DeviceCatalogEntry[];
  /** Lifecycle state of the backend device catalogue request (defaults to `"loading"`). */
  readonly catalogState?: CatalogLoadState;
  /** Active server device connections keyed by connection identifier. */
  readonly connections: Readonly<Record<string, DeviceConnection>>;
  /** Latest polled server device data snapshot, or null before data arrives. */
  readonly deviceData: DeviceData | null;
  /** Live browser sensor bus snapshot emitted by the browser sensor bus panel. */
  readonly busSnapshot: BrowserSensorBusSnapshot | null;
  /** True when a compiled or protocol shared audio slot is currently playing. */
  readonly audioPlaying: boolean;
  /** True when a compiled or protocol shared audio slot has audio loaded. */
  readonly audioArmed: boolean;
  /** Optional callback invoked when the user focuses a catalogued device from the inspector. */
  readonly onSelectDeviceType?: (deviceType: string) => void;
}

const DIRECTION_OPTIONS: ReadonlyArray<{
  readonly value: "all" | SensoryDirection | "loop";
  readonly label: string;
}> = [
  { value: "all", label: "All interfaces" },
  { value: "measures", label: "Measures" },
  { value: "acts", label: "Acts" },
  { value: "loop", label: "Loops" },
];

const STATUS_OPTIONS: ReadonlyArray<{
  readonly value: "all" | SensoryStatus;
  readonly label: string;
}> = [
  { value: "all", label: "All statuses" },
  { value: "adapter_implemented_unqualified", label: "Adapter available" },
  { value: "browser_surface_unqualified", label: "Browser surface" },
  { value: "simulated_unqualified", label: "Simulated" },
  { value: "operator_access_required", label: "Needs operator access" },
  { value: "not_integrated", label: "Not integrated" },
  { value: "catalog_unconfirmed", label: "Status unknown" },
];

function isDashedStatus(status: SensoryStatus): boolean {
  return (
    status === "not_integrated" ||
    status === "operator_access_required" ||
    status === "catalog_unconfirmed"
  );
}

function markerStrokeClass(liveState: SensoryLiveState, direction: SensoryDirection): string {
  if (liveState === "refused") return "stroke-red-400";
  if (liveState === "live") return "stroke-emerald-400";
  if (liveState === "simulated") return "stroke-amber-400";
  return direction === "measures" ? "stroke-cyan-400" : "stroke-violet-400";
}

function markerFillClass(liveState: SensoryLiveState, status: SensoryStatus): string {
  if (liveState === "refused") return "fill-red-500/30";
  if (liveState === "live") return "fill-emerald-500/35";
  if (liveState === "simulated") return "fill-amber-500/35";
  if (isDashedStatus(status)) return "fill-transparent";
  return "fill-surface-2";
}

function liveBadgeClass(liveState: SensoryLiveState): string {
  if (liveState === "live") return "border-emerald-500/40 bg-emerald-500/15 text-emerald-300";
  if (liveState === "simulated") return "border-amber-500/40 bg-amber-500/15 text-amber-300";
  if (liveState === "refused") return "border-red-500/40 bg-red-500/15 text-red-300";
  return "border-border bg-surface-2 text-muted";
}

function readOsReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Interactive anatomical sensory body map showing every measurement interface,
 * sensory output actuator, closed-loop pathway, honest integration status,
 * and live runtime state on the authenticated device manager screen.
 */
export function SensoryBodyMap({
  catalog,
  catalogState = "loading",
  connections,
  deviceData,
  busSnapshot,
  audioPlaying,
  audioArmed,
  onSelectDeviceType,
}: SensoryBodyMapProps) {
  const [view, setView] = useState<BodyView>("anterior");
  const [direction, setDirection] = useState<"all" | SensoryDirection | "loop">("all");
  const [statusFilter, setStatusFilter] = useState<"all" | SensoryStatus>("all");
  const [selectedSiteId, setSelectedSiteId] = useState<string>("scalp-eeg");
  const [activeLoopId, setActiveLoopId] = useState<string | null>(null);
  const [osReducedMotion, setOsReducedMotion] = useState<boolean>(readOsReducedMotion);
  const [motionPaused, setMotionPaused] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const handleChange = (event: MediaQueryListEvent) => {
      setOsReducedMotion(event.matches);
    };
    query.addEventListener("change", handleChange);
    return () => {
      query.removeEventListener("change", handleChange);
    };
  }, []);

  const reducedMotion = osReducedMotion || motionPaused;

  const derivedSites = useMemo(
    () =>
      deriveSensorySiteStates({
        catalog,
        catalogState,
        connections,
        deviceData,
        busSnapshot,
        audioPlaying,
        audioArmed,
      }),
    [catalog, catalogState, connections, deviceData, busSnapshot, audioPlaying, audioArmed],
  );

  const visibleSites = useMemo(
    () => filterSensorySites(derivedSites, { view, direction, status: statusFilter }),
    [derivedSites, view, direction, statusFilter],
  );

  const activeLoop = useMemo(
    () => FEEDBACK_LOOP_SPECS.find((loop) => loop.id === activeLoopId) ?? null,
    [activeLoopId],
  );

  const selectedSite: DerivedSensorySite | null = useMemo(() => {
    const inVisible = visibleSites.find((site) => site.spec.id === selectedSiteId);
    return inVisible ?? visibleSites[0] ?? null;
  }, [visibleSites, selectedSiteId]);

  const handleMarkerKeyDown = (event: KeyboardEvent<SVGGElement>, siteId: string) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      setSelectedSiteId(siteId);
    }
  };

  const figurePaths = ANATOMY_SVG_PATHS[view];
  const liveCount = derivedSites.filter(
    (site) => site.liveState === "live" || site.liveState === "simulated",
  ).length;
  const refusedCount = derivedSites.filter((site) => site.liveState === "refused").length;

  return (
    <section
      aria-label="Sensory body map"
      className="mt-8 rounded-2xl border border-border bg-surface p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
            Sensory body map
          </h3>
          <p className="mt-1 text-sm text-muted">
            Inspect where biosignal inputs measure the body, where outputs act, and how closed
            loops connect them. Every interface displays its confirmed catalogue status; no hardware
            adapter is clinically qualified yet.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-full border border-border bg-surface-2 px-3 py-1 font-mono text-foreground">
            {liveCount} active · {refusedCount} gated
          </span>
          <button
            type="button"
            aria-pressed={motionPaused}
            onClick={() => setMotionPaused((prev) => !prev)}
            className="rounded-full border border-border px-3 py-1 text-xs text-muted hover:text-foreground"
          >
            {reducedMotion ? "Motion paused" : "Pause motion"}
          </button>
        </div>
      </div>

      {catalogState !== "loaded" && (
        <p
          role="status"
          className="mt-3 rounded-lg border border-border bg-surface-2 px-3 py-2 text-xs text-muted"
        >
          {catalogState === "loading"
            ? "Device catalogue loading — integration statuses remain unconfirmed until the server responds."
            : "Device catalogue unavailable — integration statuses remain unconfirmed."}
        </p>
      )}

      {busSnapshot?.busError && (
        <p
          role="status"
          className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300"
        >
          Sensor bus gated: {busSnapshot.busError}
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-3 text-xs">
        <div role="group" aria-label="Body view" className="flex flex-wrap gap-1.5">
          {(["anterior", "posterior"] as const).map((plane) => (
            <button
              key={plane}
              type="button"
              aria-pressed={view === plane}
              onClick={() => setView(plane)}
              className={`rounded-full border px-3 py-1 capitalize transition-colors ${
                view === plane
                  ? "border-accent bg-surface-2 text-foreground"
                  : "border-border text-muted hover:text-foreground"
              }`}
            >
              {plane}
            </button>
          ))}
        </div>

        <div role="group" aria-label="Interface direction" className="flex flex-wrap gap-1.5">
          {DIRECTION_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              aria-pressed={direction === opt.value}
              onClick={() => setDirection(opt.value)}
              className={`rounded-full border px-3 py-1 transition-colors ${
                direction === opt.value
                  ? "border-accent bg-surface-2 text-foreground"
                  : "border-border text-muted hover:text-foreground"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div role="group" aria-label="Integration status filter" className="flex flex-wrap gap-1.5">
          {STATUS_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              aria-pressed={statusFilter === opt.value}
              onClick={() => setStatusFilter(opt.value)}
              className={`rounded-full border px-3 py-1 transition-colors ${
                statusFilter === opt.value
                  ? "border-accent bg-surface-2 text-foreground"
                  : "border-border text-muted hover:text-foreground"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div role="group" aria-label="Feedback loop overlay" className="mt-3 flex flex-wrap gap-1.5 text-xs">
        <button
          type="button"
          aria-pressed={activeLoopId === null}
          onClick={() => setActiveLoopId(null)}
          className={`rounded-full border px-3 py-1 transition-colors ${
            activeLoopId === null
              ? "border-accent bg-surface-2 text-foreground"
              : "border-border text-muted hover:text-foreground"
          }`}
        >
          No loop overlay
        </button>
        {FEEDBACK_LOOP_SPECS.map((loop) => (
          <button
            key={loop.id}
            type="button"
            aria-pressed={activeLoopId === loop.id}
            onClick={() => {
              setActiveLoopId(loop.id);
              setSelectedSiteId(loop.sourceSiteId);
            }}
            className={`rounded-full border px-3 py-1 transition-colors ${
              activeLoopId === loop.id
                ? "border-accent bg-surface-2 text-foreground"
                : "border-border text-muted hover:text-foreground"
            }`}
          >
            {loop.label}
          </button>
        ))}
      </div>

      <div className="mt-5 grid gap-5 md:grid-cols-[260px_1fr]">
        <div className="flex flex-col items-center rounded-xl border border-border bg-surface-2 p-3">
          <svg
            viewBox="0 0 280 520"
            role="img"
            aria-label={`Anatomical ${view} sensory body map showing ${visibleSites.length} interfaces`}
            className="h-auto w-full max-w-[240px]"
          >
            <path
              d={figurePaths.silhouette}
              className="fill-surface stroke-border"
              strokeWidth={1.6}
            />
            {figurePaths.guides.map((guidePath) => (
              <path
                key={guidePath}
                d={guidePath}
                className="fill-none stroke-border/70"
                strokeWidth={1}
                strokeDasharray="3 3"
              />
            ))}

            {activeLoop && (
              <path
                data-testid="active-loop-path"
                d={view === "anterior" ? activeLoop.anteriorPath : activeLoop.posteriorPath}
                className={
                  reducedMotion
                    ? "fill-none stroke-accent"
                    : "fill-none stroke-accent animate-pulse"
                }
                strokeWidth={2.5}
                strokeDasharray="5 3"
              />
            )}

            {visibleSites.map((site) => {
              const point = site.spec.coords[view]!;
              const isSelected = selectedSite?.spec.id === site.spec.id;
              const isActive = site.liveState === "live" || site.liveState === "simulated";
              const dashed = isDashedStatus(site.status);
              const isLoopNode =
                activeLoop !== null &&
                (activeLoop.sourceSiteId === site.spec.id ||
                  activeLoop.targetSiteId === site.spec.id);
              const pulseActive = isActive && !reducedMotion;

              return (
                <g
                  key={site.spec.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`${site.spec.label} — ${site.spec.direction === "measures" ? "Measures" : "Acts"} — ${honestStatusLabel(site.status, site.catalogState)} — ${liveStateLabel(site.liveState)}`}
                  aria-pressed={isSelected}
                  data-site-id={site.spec.id}
                  data-live-state={site.liveState}
                  data-status={site.status}
                  onClick={() => setSelectedSiteId(site.spec.id)}
                  onKeyDown={(event) => handleMarkerKeyDown(event, site.spec.id)}
                  className="cursor-pointer focus:outline-none"
                >
                  {isActive && (
                    <circle
                      data-testid={`pulse-ring-${site.spec.id}`}
                      cx={point.x}
                      cy={point.y}
                      r={13}
                      className={
                        pulseActive
                          ? "fill-none stroke-emerald-400/70 animate-pulse"
                          : "fill-none stroke-emerald-400/70"
                      }
                      strokeWidth={1.5}
                    />
                  )}
                  <circle
                    cx={point.x}
                    cy={point.y}
                    r={isSelected || isLoopNode ? 9 : 7}
                    className={`${markerFillClass(site.liveState, site.status)} ${markerStrokeClass(site.liveState, site.spec.direction)}`}
                    strokeWidth={isSelected || isLoopNode ? 2.5 : 1.75}
                    strokeDasharray={dashed ? "2 2" : undefined}
                  />
                </g>
              );
            })}
          </svg>
          <p className="mt-2 text-center text-[11px] text-muted">
            Solid ring: adapter / browser surface · Dashed ring: unconfirmed, operator-gated, or not
            integrated · Highlight ring: live / simulated
          </p>
        </div>

        <div className="flex flex-col gap-4">
          {selectedSite ? (
            <div
              aria-live="polite"
              className="rounded-xl border border-border bg-surface-2 p-4 text-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-semibold text-foreground">{selectedSite.spec.label}</h4>
                <div className="flex flex-wrap gap-1.5 text-xs">
                  <span className="rounded-full border border-border bg-surface px-2.5 py-0.5 text-muted">
                    {selectedSite.spec.direction === "measures" ? "Measures" : "Acts"}
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 ${liveBadgeClass(selectedSite.liveState)}`}
                  >
                    {liveStateLabel(selectedSite.liveState)}
                  </span>
                </div>
              </div>

              <p className="mt-1 text-xs text-muted">{selectedSite.spec.regionLabel}</p>
              <p className="mt-2 text-sm text-muted">{selectedSite.spec.summary}</p>

              <dl className="mt-3 space-y-2 text-xs">
                <div>
                  <dt className="font-semibold text-foreground">Integration status</dt>
                  <dd className="text-muted">
                    {honestStatusLabel(selectedSite.status, selectedSite.catalogState)}
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold text-foreground">Modalities</dt>
                  <dd className="text-muted">{selectedSite.spec.modalities.join(" · ")}</dd>
                </div>
                {selectedSite.activeStreamNotes.length > 0 && (
                  <div>
                    <dt className="font-semibold text-foreground">Runtime telemetry</dt>
                    <dd className="font-mono text-foreground">
                      {selectedSite.activeStreamNotes.join(" · ")}
                    </dd>
                  </div>
                )}
                {selectedSite.matchedCatalogEntries.length > 0 && (
                  <div>
                    <dt className="font-semibold text-foreground">Catalogued devices</dt>
                    <dd className="mt-1 flex flex-wrap gap-2">
                      {selectedSite.matchedCatalogEntries.map((entry) => (
                        <span
                          key={entry.device_type}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1 text-foreground"
                        >
                          <span>{entry.display_name}</span>
                          {onSelectDeviceType && (
                            <button
                              type="button"
                              aria-label={`Focus ${entry.device_type} in catalogue`}
                              onClick={() => onSelectDeviceType(entry.device_type)}
                              className="text-accent underline hover:text-foreground"
                            >
                              Focus
                            </button>
                          )}
                        </span>
                      ))}
                    </dd>
                  </div>
                )}
                {selectedSite.spec.plannedDevices.length > 0 && (
                  <div>
                    <dt className="font-semibold text-foreground">Planned devices</dt>
                    <dd className="text-muted">{selectedSite.spec.plannedDevices.join(", ")}</dd>
                  </div>
                )}
              </dl>
            </div>
          ) : (
            <p className="rounded-xl border border-border bg-surface-2 p-4 text-sm text-muted">
              No interfaces match the active filter combination.
            </p>
          )}

          {activeLoop && (
            <div className="rounded-xl border border-accent/40 bg-surface-2 p-4 text-xs">
              <p className="font-semibold text-foreground">{activeLoop.label}</p>
              <ol className="mt-2 space-y-1 text-muted">
                <li>
                  <span className="font-semibold text-foreground">1. Measure:</span>{" "}
                  {activeLoop.measuresSummary}
                </li>
                <li>
                  <span className="font-semibold text-foreground">2. Decide:</span>{" "}
                  {activeLoop.decidesSummary}
                </li>
                <li>
                  <span className="font-semibold text-foreground">3. Act:</span>{" "}
                  {activeLoop.actsSummary}
                </li>
              </ol>
            </div>
          )}

          <details className="rounded-xl border border-border bg-surface-2 p-3 text-xs">
            <summary className="cursor-pointer font-medium text-foreground">
              Accessible interface inventory ({visibleSites.length} shown)
            </summary>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-border text-muted">
                    <th className="py-1 pr-2">Interface</th>
                    <th className="py-1 pr-2">Direction</th>
                    <th className="py-1 pr-2">Status</th>
                    <th className="py-1">Runtime</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleSites.map((site) => (
                    <tr key={site.spec.id} className="border-b border-border/50">
                      <td className="py-1 pr-2 font-medium text-foreground">{site.spec.label}</td>
                      <td className="py-1 pr-2 text-muted">
                        {site.spec.direction === "measures" ? "Measures" : "Acts"}
                      </td>
                      <td className="py-1 pr-2 text-muted">
                        {honestStatusLabel(site.status, site.catalogState)}
                      </td>
                      <td className="py-1 text-muted">{liveStateLabel(site.liveState)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </div>
      </div>
    </section>
  );
}
