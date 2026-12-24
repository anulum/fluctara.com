// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Interactive anatomical sensory body map component for the in-app device manager
"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { SensoryVolume, useStructureAddress } from "./SensoryVolume";
import { SensoryPathway, SensoryRelief } from "./SensoryPathway";
import styles from "./Atlas.module.css";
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
  HARDWARE_EVIDENCE_NOTICE,
  honestStatusLabel,
  liveStateLabel,
  type BrowserSensorBusSnapshot,
  type DerivedSensorySite,
} from "@/lib/sensory-body-map";

/** Props accepted by the in-app anatomical sensory body map component. */
export interface SensoryBodyMapProps {
  /** Navigation from one catalogue card, with keyboard focus return. */
  readonly inspection?: {
    /** Account ID used by the device manager to discard inspection across account changes. */
    readonly owner: string;
    /** Catalogue device type used to look up the selected device and its capabilities. */
    readonly deviceType: string;
    /** Sensory site to reveal and frame in the anatomical view. */
    readonly siteId: string;
    /** Clear the inspection and restore focus to the originating catalogue control. */
    readonly returnToCard: () => void;
  };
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
  {
    value: "adapter_implemented_unqualified",
    label: honestStatusLabel("adapter_implemented_unqualified"),
  },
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
  return direction === "measures" ? "stroke-cyan-400" : "stroke-amber-300";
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
  inspection,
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
  const navigation = useRef<HTMLDivElement>(null);
  const [focusRequest, setFocusRequest] = useState<{ siteId: string }>();
  function revealSite(id: string) {
    setFocusRequest({ siteId: id });
    setView("anterior");
    setDirection("all");
    setStatusFilter("all");
    setSelectedSiteId(id);
  }

  // Apply a new catalogue request before the renderer sees the new props.
  // Polling with the same request must preserve subsequent camera adjustments.
  const [previousInspection, setPreviousInspection] = useState<SensoryBodyMapProps["inspection"]>();
  if (inspection !== previousInspection) {
    setPreviousInspection(inspection);
    if (inspection) revealSite(inspection.siteId);
  }

  useEffect(() => {
    if (!inspection) return;
    navigation.current?.focus({ preventScroll: true });
    navigation.current?.scrollIntoView?.({ block: "start" });
  }, [inspection]);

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

  const [phase, setPhase] = useState(0);
  const [stepping, setStepping] = useState(false);
  const [internal, setInternal] = useState(true);
  const [volume, setVolume] = useState<"off" | "on" | "failed">("off");
  const { structure, notice } = useStructureAddress(setVolume);
  const volumeToggle = useRef<HTMLButtonElement>(null);
  const restoreVolumeFocus = useRef(false);
  useLayoutEffect(() => {
    // Wait for the modal to leave the document before focusing its retry control.
    if (volume === "failed" && restoreVolumeFocus.current && document.activeElement === document.body) {
      volumeToggle.current?.focus();
    }
    restoreVolumeFocus.current = false;
  }, [volume]);
  const [zoom, setZoom] = useState(false);
  const routeSites = activeLoop
    ? derivedSites.filter(({ spec }) =>
        [activeLoop.sourceSiteId, activeLoop.targetSiteId, activeLoop.companionSiteId].includes(
          spec.id,
        ),
      )
    : [];
  const gated = routeSites.some((site) => site.liveState === "refused");
  const complete =
    routeSites.length === (activeLoop?.companionSiteId ? 3 : 2) &&
    routeSites.every((site) => visibleSites.includes(site));
  function selectPhase(index: number) {
    if (!activeLoop || gated || !complete) return;
    setStepping(true);
    setPhase(index);
    if (index !== 1) {
      setSelectedSiteId(index === 0 ? activeLoop.sourceSiteId : activeLoop.targetSiteId);
    }
  }
  const routeLabels = (direction: SensoryDirection) =>
    routeSites
      .filter(({ spec }) => spec.direction === direction)
      .map(({ spec }) => spec.label)
      .join(" / ");
  const playing = Boolean(activeLoop && !reducedMotion && !gated && complete && !stepping);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setPhase((current) => (current + 1) % 3);
    }, 1800);
    return () => window.clearInterval(timer);
  }, [playing, activeLoopId]);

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
  const inspectedDevice = catalog.find(entry => entry.device_type === inspection?.deviceType);
  const relatedSites = derivedSites.filter(site => site.matchedCatalogEntries.some(
    entry => entry.device_type === inspection?.deviceType,
  ));
  const inspectingSite = relatedSites.some(site => site === selectedSite);
  const liveCount = derivedSites.filter(
    (site) => site.liveState === "live" || site.liveState === "simulated",
  ).length;
  const refusedCount = derivedSites.filter((site) => site.liveState === "refused").length;

  return (
    <section
      aria-label="Sensory body map"
      className={`${styles.atlas} mt-8 rounded-2xl border border-border bg-surface p-3 sm:p-5`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
            Sensory body map
          </h3>
          <p className="mt-1 text-sm text-muted">
            Choose a sensor or trace a feedback loop. Organ motion is illustrative.{" "}
            {HARDWARE_EVIDENCE_NOTICE}
          </p>
          <p className="mt-2 text-sm">
            <a className="text-accent underline" href="/human-holonomic-atlas/index.html">
              Human Holonomic Atlas
            </a>{" "}
            · Explore group tissue estimates and uncertainty without sending device data.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-full border border-border bg-surface-2 px-3 py-1 font-mono text-foreground">
            {liveCount} active · {refusedCount} gated
          </span>
          <button
            type="button"
            aria-pressed={reducedMotion}
            disabled={osReducedMotion}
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

      <div className={`${styles.filters} mt-4 flex flex-wrap gap-3 text-xs`}>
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
              {opt.value === "adapter_implemented_unqualified" && catalogState !== "loaded"
                ? "Device adapters"
                : opt.label}
            </button>
          ))}
        </div>
      </div>

      {inspection && inspectedDevice && (
        <div ref={navigation} role="group" aria-label={`Explore ${inspectedDevice.display_name}`} tabIndex={-1}
          className="mt-4 flex scroll-mt-24 flex-wrap items-center gap-2 rounded-xl border border-accent bg-surface-2 p-3 text-sm">
          <div className="mr-auto">
            <strong>{inspectedDevice.display_name}</strong>
            <p className="text-xs text-muted">Catalogue locations only · Connection unchanged</p>
          </div>
          {relatedSites.map(({ spec }) => (
            <button key={spec.id} type="button" aria-pressed={spec.id === selectedSite?.spec.id}
              className="min-h-11 rounded-lg border border-border px-3 aria-pressed:border-accent aria-pressed:text-accent"
              onClick={() => revealSite(spec.id)}>
              {spec.label}
            </button>
          ))}
          {volume === "on" && (
            <button type="button" className="min-h-11 px-2 text-accent underline underline-offset-4"
              onClick={() => {
                const canvas = navigation.current?.closest("section")
                  ?.querySelector<HTMLCanvasElement>(".volume-scene canvas[tabindex]");
                canvas?.focus({ preventScroll: true });
                canvas?.scrollIntoView({ block: "center" });
              }}>
              View 3D scene
            </button>
          )}
          <button type="button" onClick={inspection.returnToCard}
            className="min-h-11 px-2 underline underline-offset-4">Back to device</button>
        </div>
      )}

      <div
        role="group"
        aria-label="Feedback loop overlay"
        className={`${styles.loops} mt-3 flex gap-1.5 text-xs`}
      >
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
              setPhase(0);
              setStepping(false);
              setView("anterior");
              setDirection("all");
              setStatusFilter("all");
              setSelectedSiteId(loop.sourceSiteId);
            }}
            className={`rounded-full border px-3 py-1 transition-colors ${
              activeLoopId === loop.id
                ? "border-accent bg-surface-2 text-foreground"
                : "border-border text-muted hover:text-foreground"
            }`}
          >
            {loop.label}
            {inspectingSite && (loop.sourceSiteId === selectedSite?.spec.id ||
              loop.targetSiteId === selectedSite?.spec.id) && " · This site"}
          </button>
        ))}
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(290px,42%)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col items-center rounded-xl border border-border bg-surface-2 p-2 sm:p-3">
          <div className="mb-2 flex w-full flex-wrap items-center justify-between gap-2 text-xs text-muted">
            <button
              type="button"
              ref={volumeToggle}
              aria-pressed={volume === "on"}
              className="rounded-full border border-accent px-3 py-2 text-accent"
              onClick={() => setVolume(volume === "on" ? "off" : "on")}
            >
              {volume === "on" ? "2D atlas" : "3D volume"}
            </button>
            {volume !== "on" && (
              <>
                <button
                  type="button"
                  aria-pressed={internal}
                  onClick={() => setInternal(!internal)}
                  className="rounded-full border border-border px-3 py-2 aria-pressed:text-accent"
                >
                  Anatomy
                </button>
                <button
                  type="button"
                  aria-pressed={zoom}
                  onClick={() => setZoom(!zoom)}
                  className="rounded-full border border-border px-3 py-2 text-foreground"
                >
                  {zoom ? "Full body" : "Upper body"}
                </button>
              </>
            )}
            <span role="status" hidden={!notice}>{notice}</span>
            {volume === "failed" && (
              <span role="status">3D unavailable. The 2D atlas is active.</span>
            )}
          </div>
          {activeLoop && (
            <div className="mb-3 w-full text-xs">
              <p className="mb-2 text-muted" role="status">
                {gated
                  ? "Gated interface · pathway stopped"
                  : !complete
                    ? "Pathway hidden · show all interfaces in anterior view"
                    : "Illustrative pathway · device states shown separately"}
              </p>
              <div role="group" aria-label="Pathway phase" className="flex flex-wrap gap-1">
                {["Measure", "Decide", "Act"].map((label, index) => (
                  <button
                    key={label}
                    type="button"
                    disabled={gated || !complete}
                    aria-pressed={complete && (gated ? index === 1 : phase === index)}
                    className="rounded-md border border-border px-2 py-2 aria-pressed:border-accent aria-pressed:text-accent"
                    onClick={() => selectPhase(index)}
                  >
                    {label}
                  </button>
                ))}
                {complete && !gated && !reducedMotion && (
                  <button
                    type="button"
                    className="rounded-md border border-border px-2 py-2"
                    onClick={() => setStepping(!stepping)}
                  >
                    {stepping ? "Play" : "Pause"}
                  </button>
                )}
              </div>
            </div>
          )}
          {activeLoop && complete && (
            <p className="mb-2 text-center text-xs text-muted">
              {routeLabels("measures")}
              {" → "}
              {activeLoop.controller}
              {" → "}
              {gated ? "Blocked" : routeLabels("acts")}
            </p>
          )}
          {volume === "on" ? (
            <SensoryVolume
              structure={structure}
              connections={connections}
              frame={busSnapshot?.busError ? null : deviceData}
              sites={visibleSites}
              route={complete ? routeSites : []}
              focusRequest={inspection ? focusRequest : undefined}
              selected={selectedSite?.spec.id}
              controller={complete ? activeLoop?.controller : undefined}
              view={view}
              phase={phase}
              onPhase={selectPhase}
              playing={playing}
              blocked={gated}
              reduced={reducedMotion}
              onSelect={setSelectedSiteId}
              onUnavailable={(hadFocus) => {
                restoreVolumeFocus.current = hadFocus;
                setVolume("failed");
              }}
            />
          ) : (
            <>
              <svg
                viewBox={zoom ? "0 12 280 294" : "0 0 280 520"}
                role="group"
                aria-label={`Anatomical ${view} sensory body map showing ${visibleSites.length} interfaces`}
                className={styles.stage}
                data-motion={reducedMotion ? "pause" : "play"}
              >
                <SensoryRelief outline={figurePaths.silhouette} view={view} internal={internal} />
                {internal &&
                  figurePaths.guides.map((guidePath) => (
                    <path
                      key={guidePath}
                      d={guidePath}
                      fill="none"
                      stroke="#a0d8ec"
                      opacity=".45"
                      strokeWidth={1}
                      strokeDasharray="3 3"
                    />
                  ))}
                {activeLoop && complete && (
                  <SensoryPathway
                    loop={activeLoop}
                    sites={routeSites}
                    view={view}
                    phase={gated ? 1 : phase}
                    playing={playing}
                    gated={gated}
                  />
                )}

                {visibleSites.map((site) => {
                  const point = site.spec.coords[view]!;
                  const isSelected = selectedSite?.spec.id === site.spec.id;
                  const isActive = site.liveState === "live" || site.liveState === "simulated";
                  const dashed = isDashedStatus(site.status);
                  const isLoopNode = complete && routeSites.includes(site);
                  const pulseActive = isActive && !reducedMotion;

                  return (
                    <g
                      key={site.spec.id}
                      role="button"
                      tabIndex={0}
                      aria-label={`${site.spec.label} — ${site.spec.direction === "measures" ? "Measures" : "Acts"} — ${honestStatusLabel(site.status, site.catalogState)} — ${liveStateLabel(site.liveState)}`}
                      aria-pressed={isSelected}
                      opacity={
                        activeLoop &&
                        complete &&
                        !isLoopNode &&
                        !isSelected &&
                        !isActive &&
                        site.liveState !== "refused"
                          ? 0.45
                          : 1
                      }
                      data-site-id={site.spec.id}
                      data-live-state={site.liveState}
                      data-status={site.status}
                      onClick={() => setSelectedSiteId(site.spec.id)}
                      onKeyDown={(event) => handleMarkerKeyDown(event, site.spec.id)}
                      className="cursor-pointer focus:opacity-100 focus:outline-accent"
                    >
                      <circle cx={point.x} cy={point.y} r={7} fill="#071724" />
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
                      {isLoopNode && (
                        <circle
                          cx={point.x}
                          cy={point.y}
                          r={12}
                          fill="none"
                          stroke={site.spec.direction === "measures" ? "#69edff" : "#ffbd72"}
                          strokeWidth={1.3}
                          strokeDasharray={site.spec.direction === "acts" ? "3 2" : undefined}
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
                      {site.spec.direction === "measures" ? (
                        <circle cx={point.x} cy={point.y} r={2.8} fill="#69edff" />
                      ) : (
                        <path d={`M${point.x} ${point.y - 4}l4 4-4 4-4-4Z`} fill="#ffbd72" />
                      )}
                    </g>
                  );
                })}
              </svg>
              <p className="mt-2 text-center text-xs text-muted">
                Illustrative anatomy · ● Input · ◆ Output
              </p>
              <p className="mt-1 text-center text-[11px] text-muted">
                Solid ring: adapter / browser surface · Dashed ring: unconfirmed, operator-gated, or
                not integrated · Highlight ring: live / simulated
              </p>
            </>
          )}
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
                    <dt className="font-semibold text-foreground">Device examples and plans</dt>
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
            <div className="order-first rounded-xl border border-accent/40 bg-surface-2 p-4 text-sm">
              <p className="font-semibold text-foreground">{activeLoop.label}</p>
              <ol className="mt-2 space-y-1 text-muted">
                <li className={complete && !gated && phase === 0 ? "text-accent" : undefined}>
                  <span className="font-semibold text-foreground">1. Measure:</span>{" "}
                  {activeLoop.measuresSummary}
                </li>
                <li className={complete && !gated && phase === 1 ? "text-accent" : undefined}>
                  <span className="font-semibold text-foreground">2. Decide:</span>{" "}
                  {activeLoop.decidesSummary}
                </li>
                <li className={complete && !gated && phase === 2 ? "text-accent" : undefined}>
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
