// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Pure runtime state derivation and filtering for the in-app sensory body map

import { SHARED_EXG_SELECTORS } from "@/lib/brainflow-exg";
import { channelQuantity } from "@/lib/signal-quantity";
import type { DeviceCatalogEntry, DeviceConnection, DeviceData } from "@/lib/api";
import type { BrowserSensorSession, ProjectedChannelSummary } from "@/lib/sensor-bus";
import {
  FEEDBACK_LOOP_SPECS,
  HEART_INTERVAL_SOURCES,
  KNIGHT_BOARDS,
  SENSORY_SITE_SPECS,
  type BodyView,
  type CatalogLoadState,
  type FeedbackLoopSpec,
  type SensoryDirection,
  type SensoryLiveState,
  type SensorySiteSpec,
  type SensoryStatus,
} from "@/lib/sensory-body-map-data";

/** Live snapshot published by the browser sensor bus panel for the body map. */
export interface BrowserSensorBusSnapshot {
  /** Currently open browser sensor sessions (empty after unplug or consent refusal). */
  readonly sessions: readonly BrowserSensorSession[];
  /** Latest admitted or quality-gated channel projections keyed by stream identifier. */
  readonly projections: Readonly<Record<string, readonly ProjectedChannelSummary[]>>;
  /** Latest bus-level refusal or transport error message, or null when clear. */
  readonly busError: string | null;
}

/** Combined server catalogue, active connections, browser bus, and audio state for the body map. */
export interface SensoryBodyMapRuntimeInput {
  /** Backend device catalogue rows returned for this account. */
  readonly catalog: readonly DeviceCatalogEntry[];
  /** Lifecycle state of the backend device catalogue request (defaults to `"loading"`). */
  readonly catalogState?: CatalogLoadState;
  /** Active server-side device connections keyed by connection identifier. */
  readonly connections: Readonly<Record<string, DeviceConnection>>;
  /** Latest polled server device sample frame, if any. */
  readonly deviceData: DeviceData | null;
  /** Live browser sensor bus snapshot, or null before the bus panel reports. */
  readonly busSnapshot: BrowserSensorBusSnapshot | null;
  /** True when a compiled or protocol audio slot is currently playing. */
  readonly audioPlaying: boolean;
  /** True when a compiled or protocol audio slot is loaded and ready to play. */
  readonly audioArmed: boolean;
}

/** Filter selections applied to the anatomical sensory body map. */
export interface SensoryFilterState {
  /** Active anatomical plane (`anterior` or `posterior`). */
  readonly view: BodyView;
  /** Direction filter: show all interfaces, measurements, outputs, or loop participants only. */
  readonly direction: "all" | SensoryDirection | "loop";
  /** Catalogue status filter: show all statuses or one honest status tier. */
  readonly status: "all" | SensoryStatus;
}

/** Derived display and runtime state for one anatomical sensory site. */
export interface DerivedSensorySite {
  /** Underlying static anatomical site contract. */
  readonly spec: SensorySiteSpec;
  /** Honest integration status reconciled against the live server catalogue. */
  readonly status: SensoryStatus;
  /** Catalogue loading state active when this site status was derived. */
  readonly catalogState: CatalogLoadState;
  /** Current runtime stream or actuation state (`live`, `simulated`, `refused`, or `idle`). */
  readonly liveState: SensoryLiveState;
  /** Live catalogue entries matched to this anatomical site. */
  readonly matchedCatalogEntries: readonly DeviceCatalogEntry[];
  /** Human-readable summaries of active streams or outputs currently driving this site. */
  readonly activeStreamNotes: readonly string[];
}

/** Keep in sync with the published Sensory qualification records. */
export const HARDWARE_EVIDENCE_NOTICE = "No physical device has been verified yet.";

/** Map an honest integration status value and catalogue load state to a non-colour text label. */
export function honestStatusLabel(
  status: SensoryStatus,
  catalogState: CatalogLoadState = "loaded",
): string {
  switch (status) {
    case "adapter_implemented_unqualified":
      return "Adapter ready · hardware unverified";
    case "browser_surface_unqualified":
      return "Browser surface (static claim · not hardware-qualified)";
    case "simulated_unqualified":
      return "Simulated · not hardware-qualified";
    case "operator_access_required":
      return "Needs operator access";
    case "not_integrated":
      return "Not integrated";
    case "catalog_unconfirmed":
      if (catalogState === "loading") {
        return "Catalogue not loaded — status unknown";
      }
      if (catalogState === "error") {
        return "Catalogue unavailable — status unknown";
      }
      return "Status unknown — no catalogue entry";
  }
}

/** Map a runtime stream state to a plain-text status badge. */
export function liveStateLabel(state: SensoryLiveState): string {
  switch (state) {
    case "live":
      return "Live";
    case "simulated":
      return "Simulated stream";
    case "refused":
      return "Refused / quality gated";
    case "idle":
      return "Idle";
  }
}

function resolveCatalogStatus(
  spec: SensorySiteSpec,
  matchedEntries: readonly DeviceCatalogEntry[],
  catalogState: CatalogLoadState,
  catalogLength: number,
): SensoryStatus {
  if (catalogState !== "loaded" || catalogLength === 0) {
    return spec.catalogueDeviceTypes.length === 0 && spec.unmatchedClaim === "not_integrated"
      ? "not_integrated"
      : "catalog_unconfirmed";
  }
  if (spec.catalogueDeviceTypes.length === 0 ||
      (matchedEntries.length === 0 && spec.unmatchedClaim === "browser_surface_unqualified")) {
    return spec.unmatchedClaim;
  }
  const integrations = matchedEntries
    .map((entry) => entry.integration)
    .filter((value): value is NonNullable<DeviceCatalogEntry["integration"]> => value !== undefined);
  if (integrations.length === 0) {
    return "catalog_unconfirmed";
  }
  if (integrations.includes("adapter_implemented_unqualified")) {
    return "adapter_implemented_unqualified";
  }
  if (integrations.includes("simulated_unqualified")) {
    return "simulated_unqualified";
  }
  if (integrations.includes("operator_access_required")) {
    return "operator_access_required";
  }
  // A planned catalogue device such as Spire cannot replace a separate browser input.
  return spec.unmatchedClaim;
}

/** Resolve the streams that belong to this site, including child sensors. */
function siteStreams(
  session: BrowserSensorSession,
  spec: SensorySiteSpec,
): readonly string[] {
  const ids = session.childStreamIds?.length ? session.childStreamIds : [session.streamId];
  return ids.filter(id => spec.browserStreamPrefixes.some(prefix => id.startsWith(prefix)));
}

/** The USB stream can carry unrelated channels alongside a physical effort measurement. */
function beltReading(id: string, channels: readonly ProjectedChannelSummary[]) {
  if (!/^serial\.biosignal(?:\.|$)/.test(id)) return "pending";
  const effort = channels.filter((channel) =>
    channel.stream_id === id &&
    typeof channel.measure_id === "string" &&
    /^respiration\.(belt|effort)$/i.test(channel.measure_id) &&
    typeof channel.unit_ucum === "string" &&
    channel.unit_ucum.trim().length > 0 &&
    channelQuantity(channel.measure_id, channel.unit_ucum.trim())?.quantity === "respiration",
  );
  if (!effort.length) return "pending";
  return effort.every(({ tier }) =>
    tier === "tier1_sub_cycle_phase_lock" || tier === "tier2_macro_control",
  ) ? "live" : "gated";
}

/** Browser OpenBCI adapters send cortical EEG, unlike configurable BrainFlow rows. */
function streamReading(id: string, projections: BrowserSensorBusSnapshot["projections"], site: string) {
  const channels = projections[id] ?? [];
  if (site === "thorax-breath") return beltReading(id, channels);
  const openBCI = id.startsWith("openbci.");
  const relevant = openBCI ? channels.filter(channel => channel.measure_id === "eeg.cortical") : channels;
  if (!relevant.length) return "pending";
  return relevant.every(channel => channel.tier === "inactive") ? "gated" : "live";
}

/** BPM can light the marker. Only a measured interval can animate the pulse. */
function hasHeartReading(frame: DeviceData): boolean {
  const values = [frame.hr_bpm, frame.hr_rr_ms, ...(frame.rr_intervals_ms ?? [])];
  return values.some(value => typeof value === "number" && Number.isFinite(value) && value > 0);
}

// A connection can expose several distinct channels or independently sampled presets.
// Older servers only identify the most recent frame across all connections.
const FRAME_SCOPED = new Set([
  ...SHARED_EXG_SELECTORS.keys(),
  ...KNIGHT_BOARDS,
  "muse_2", "muse_s", "muse_2016", "muse_2016_bled", "muse_s_bled", "muse_2_bled", "enophone",
  "callibri_emg", "callibri_eeg", "callibri_ecg",
  "shimmer3_gsr_plus", "lsl_stream", "generic_ble_hr", "movesense_hr2", "movesense_flash",
]);

/** Shimmer3 uses zero to signal that no conductance reading is available. */
function conductanceChannels(frame: DeviceData) {
  return frame.eda_channels?.filter(row => row.some(x => Number.isFinite(x) && x > 0)).length ?? 0;
}

function observedChannels(site: string, frame: DeviceData): number {
  const populated = (channels?: number[][] | null) =>
    channels?.filter((row) => row.some(Number.isFinite)).length ?? 0;
  switch (site) {
    case "scalp-eeg": return populated(frame.eeg_channels);
    case "surface-emg": return populated(frame.emg_channels);
    case "eyes-gaze": return populated(frame.eog_channels);
    case "wrist-autonomic": return conductanceChannels(frame);
    case "chest-ecg": return populated(frame.ecg_channels);
    case "chest-hr": return hasHeartReading(frame) ? 1 : 0;
    case "head-motion": return populated(frame.accel_channels) + populated(frame.gyro_channels);
    default: return 0;
  }
}

/** Display sample totals separately from channels in the selected frame. */
function connectionNote(conn: DeviceConnection, count: number | null | undefined) {
  const channelSuffix = count ? `, ${count} ch` : "";
  const unit = conn.samples_received === 1 ? "sample" : "samples";
  return `${conn.display_name} (${conn.samples_received} ${unit}${channelSuffix})`;
}

/** A summary can veto an old frame even while its timestamp still looks fresh. */
export function acceptsPulseFrame(conn: DeviceConnection): boolean {
  if (!HEART_INTERVAL_SOURCES.includes(conn.device_type)) return false;
  if (!conn.recent_signals) return true;
  const rr = conn.recent_signals.rr;
  return !!rr && rr.channels > 0 && rr.remaining_ms > 0 && Number.isFinite(rr.remaining_ms);
}

type SignalCounts = NonNullable<DeviceConnection["recent_signals"]>;
const SITE_SIGNALS: Record<string, readonly (keyof SignalCounts)[]> = {
  "scalp-eeg": ["eeg"],
  "eyes-gaze": ["eog"],
  "chest-ecg": ["ecg"],
  "chest-hr": ["rr"],
  "head-motion": ["accel", "gyro"],
  "chest-motion": ["accel", "gyro"],
  "surface-emg": ["emg"],
  "wrist-autonomic": ["eda"],
};

/** Independent presets can arrive between polls and have different expiry times. */
function recentReading(site: string, signals: SignalCounts, simulated: boolean) {
  let count = 0;
  for (const key of SITE_SIGNALS[site] ?? []) {
    const value = signals[key];
    if (!value || !(value.remaining_ms > 0) || !(value.channels > 0)) continue;
    count += value.channels;
    simulated ||= value.simulated;
  }
  return { count, simulated, active: count > 0 };
}

/** Use a device's summary when available, including an explicitly empty summary. */
function connectionTelemetry(site: string, id: string, conn: DeviceConnection, data: DeviceData | null) {
  const simulated = Boolean(conn.simulated || conn.device_type.startsWith("synthetic"));
  if (conn.recent_signals) return recentReading(site, conn.recent_signals, simulated);
  return legacyReading(site, id, conn, data, simulated);
}

/** Older servers only report the most recent frame for the whole account. */
function legacyReading(site: string, id: string, conn: DeviceConnection, data: DeviceData | null, simulated: boolean) {
  const frame = data?.device_id === id ? data : null;
  const scoped = FRAME_SCOPED.has(conn.device_type);
  const count = frame ? observedChannels(site, frame) : 0;
  return {
    count,
    simulated: simulated || frame?.frame?.source?.simulated,
    active: !scoped || count > 0,
  };
}

/** Describe only measured EEG rows and keep simulated sources identifiable between frames. */
export function connectedDeviceReading(id: string, conn: DeviceConnection, data: DeviceData | null) {
  const { count: channels, simulated } = connectionTelemetry("scalp-eeg", id, conn, data);
  const unit = conn.samples_received === 1 ? "sample" : "samples";
  const source = simulated ? "simulated" : "live";
  const detail = channels ? ` · ${channels} ch ${source}` : simulated ? " · simulated" : "";
  return `${id} · ${conn.samples_received} ${unit}${detail}`;
}

/**
 * Reconcile static anatomical sensory specifications against live server connections,
 * browser sensor-bus streams, and shared audio playback without ever overstating
 * integration or hardware-qualification status.
 */
export function deriveSensorySiteStates(
  input: SensoryBodyMapRuntimeInput,
  specs: readonly SensorySiteSpec[] = SENSORY_SITE_SPECS,
): DerivedSensorySite[] {
  const catalogState: CatalogLoadState = input.catalogState ?? "loading";
  const catalogByType = new Map<string, DeviceCatalogEntry>();
  for (const entry of input.catalog) {
    catalogByType.set(entry.device_type, entry);
  }
  const connectionEntries = Object.entries(input.connections);
  const busSessions = input.busSnapshot?.sessions ?? [];
  const busProjections = input.busSnapshot?.projections ?? {};
  const busError = input.busSnapshot?.busError ?? null;

  return specs.map((spec) => {
    const matchedCatalogEntries = spec.catalogueDeviceTypes
      .map((deviceType) => catalogByType.get(deviceType))
      .filter((entry): entry is DeviceCatalogEntry => entry !== undefined);
    const status = resolveCatalogStatus(
      spec,
      matchedCatalogEntries,
      catalogState,
      input.catalog.length,
    );

    const activeStreamNotes: string[] = [];
    let hasPhysicalLive = false;
    let hasSimulated = false;
    let hasRefused = false;

    for (const [connectionId, conn] of connectionEntries) {
      if (!spec.connectionDeviceTypes.includes(conn.device_type)) {
        continue;
      }
      const { count, simulated, active } = connectionTelemetry(spec.id, connectionId, conn, input.deviceData);
      if (!active) continue;
      const note = connectionNote(conn, count);
      activeStreamNotes.push(simulated && conn.recent_signals ? `${note} · simulated` : note);
      if (simulated) {
        hasSimulated = true;
      } else {
        hasPhysicalLive = true;
      }
    }

    for (const session of spec.browserStreamPrefixes.length ? busSessions : []) {
      const readings = siteStreams(session, spec).map(id => streamReading(id, busProjections, spec.id));
      if (readings.every(reading => reading === "pending")) continue;
      if (readings.includes("gated")) {
        hasRefused = true;
        activeStreamNotes.push(`${session.label}: quality gated`);
      } else {
        hasPhysicalLive = true;
        activeStreamNotes.push(`${session.label} (${session.streamId})`);
      }
    }

    if (spec.audioOutput) {
      if (input.audioPlaying) {
        hasPhysicalLive = true;
        activeStreamNotes.push("Audio output playing");
      } else if (input.audioArmed) {
        activeStreamNotes.push("Audio output armed (paused)");
      }
    }

    if (busError && busSessions.length === 0 && spec.browserStreamPrefixes.length > 0) {
      hasRefused = true;
      activeStreamNotes.push(busError);
    }

    let liveState: SensoryLiveState = "idle";
    if (hasPhysicalLive) {
      liveState = "live";
    } else if (hasSimulated) {
      liveState = "simulated";
    } else if (hasRefused) {
      liveState = "refused";
    }

    return {
      spec,
      status,
      catalogState,
      liveState,
      matchedCatalogEntries,
      activeStreamNotes,
    };
  });
}

/** Return the subset of derived anatomical sites matching the active view and filter controls. */
export function filterSensorySites(
  sites: readonly DerivedSensorySite[],
  filter: SensoryFilterState,
  loops: readonly FeedbackLoopSpec[] = FEEDBACK_LOOP_SPECS,
): DerivedSensorySite[] {
  const loopParticipants = new Set<string>();
  for (const loop of loops) {
    loopParticipants.add(loop.sourceSiteId);
    loopParticipants.add(loop.targetSiteId);
    if (loop.companionSiteId) loopParticipants.add(loop.companionSiteId);
  }
  return sites.filter((site) => {
    if (!site.spec.views.includes(filter.view)) {
      return false;
    }
    if (filter.direction === "loop" && !loopParticipants.has(site.spec.id)) {
      return false;
    }
    if (
      (filter.direction === "measures" || filter.direction === "acts") &&
      site.spec.direction !== filter.direction
    ) {
      return false;
    }
    if (filter.status !== "all" && site.status !== filter.status) {
      return false;
    }
    return true;
  });
}
