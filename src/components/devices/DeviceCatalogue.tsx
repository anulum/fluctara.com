// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Device catalogue and recording guide
"use client";

import { Fragment, type ReactNode, useMemo } from "react";
import type {
  DeviceAccessProfile, DeviceCatalogEntry, DeviceRecordingBoard, DeviceReference,
} from "@/lib/api";
import { SENSORY_SITE_SPECS, type SensorySiteSpec } from "@/lib/sensory-body-map-data";

/** Index the fixed anatomy once. New readings do not change the model-to-site links. */
function indexDeviceSites(): ReadonlyMap<string, readonly SensorySiteSpec[]> {
  const groups = new Map<string, SensorySiteSpec[]>();
  for (const site of SENSORY_SITE_SPECS) {
    for (const type of new Set(site.catalogueDeviceTypes)) {
      const group = groups.get(type) ?? [];
      group.push(site);
      groups.set(type, group);
    }
  }
  return groups;
}

const SITES_BY_DEVICE = indexDeviceSites();

const TRANSPORT_LABELS = new Map([
  ["synthetic", "Generated on the server"],
  ["brainflow_local", "Local installation (BrainFlow)"],
  ["web_bluetooth", "Browser Bluetooth"],
  ["web_serial", "Browser serial port"],
  ["web_usb", "Browser USB"],
  ["lsl_local", "Local installation (Lab Streaming Layer)"],
  ["emotiv_cortex_local", "Emotiv Cortex app"],
  ["cloud_oauth", "Vendor cloud account"],
  ["vendor_sdk", "Vendor SDK"],
  ["companion_app", "Companion app"],
  ["none", "No known path"],
]);

/** Use the same words for search and the connection requirements on the card. */
export function transportLabel(transport: string): string {
  return TRANSPORT_LABELS.get(transport) ?? transport;
}

// In the HR category this number can describe the waveform used to derive
// the pulse. Motion and heartbeat intervals have separate timings.
const SAMPLED_SIGNAL = new Map([
  ["polar_h10", "ECG"],
  ["polar_verity", "PPG"],
  ["movesense_hr2", "ECG"],
  ["movesense_flash", "ECG"],
]);

/** Label a nominal sampling rate separately from the user's measured heart rate. */
export function samplingLabel(device: DeviceCatalogEntry): string {
  if (!(device.sample_rate > 0)) return "";
  const signal = SAMPLED_SIGNAL.get(device.device_type);
  return `Nominal ${signal ? signal + " " : ""}sampling ${device.sample_rate} Hz`;
}

interface Filters {
  query: string;
  support: string;
}

interface CatalogueProps {
  devices: DeviceCatalogEntry[];
  reference?: DeviceReference;
  filters: Filters;
  onChange: (filters: Filters) => void;
  selected: string | null;
  renderCard: (device: DeviceCatalogEntry, board: ReactNode, sites: readonly SensorySiteSpec[]) => ReactNode;
  children: ReactNode;
}

interface IndexEntry {
  text: string;
  board?: DeviceRecordingBoard;
}

function normalise(text: string) {
  // Match the map's R–R label whether typed as RR or with a keyboard hyphen.
  return text.toLowerCase().replace(/\br[-–]r\b/g, "rr").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function indexModels(devices: DeviceCatalogEntry[], guide?: DeviceReference) {
  const profiles = new Map<string, DeviceAccessProfile>();
  const layouts = new Map<string, DeviceRecordingBoard>();
  const other: { text: string; board: DeviceRecordingBoard }[] = [];
  if (guide) {
    for (const profile of guide.profiles) {
      for (const key of profile.devices) profiles.set(key, profile);
    }
    for (const board of guide.brainflow.boards) {
      if (board.device_type === null) {
        other.push({ text: normalise(board.display_name), board });
      } else {
        layouts.set(board.device_type, board);
      }
    }
  }
  const models = devices.map(device => {
    const key = device.device_type;
    const profile = profiles.get(key);
    const board = layouts.get(key);
    const sites = SITES_BY_DEVICE.get(key) ?? [];
    // Search visible labels. Shared access notes can mention sibling models.
    const text = normalise([
      device.display_name, key, device.category, board?.display_name, SAMPLED_SIGNAL.get(key),
      sites.map(site => site.label).join(" "),
      device.paths?.map(({ transport }) => `${transport} ${transportLabel(transport)}`).join(" "),
    ].join(" "));
    return { device, board, profile, sites, text };
  });
  return { models, other };
}

function supportFor(board: DeviceRecordingBoard) {
  if (board.local_adapter) return "adapter";
  return board.file_replay ? "file" : "neither";
}

function match({ query, support }: Filters, guide?: DeviceReference) {
  const id = guide && /^(?:#|id|board)?\s*(\d+)$/i.exec(query.trim());
  const words = normalise(query).split(" ");
  return ({ text, board }: IndexEntry) => {
    if (support && (!board || supportFor(board) !== support)) return false;
    if (id) return board?.board_id === Number(id[1]);
    return words.every(word => text.includes(word));
  };
}

function boardStatus(board: DeviceRecordingBoard) {
  if (board.local_adapter) {
    return board.file_replay ? "Local adapter and file replay" : "Local adapter only";
  }
  return board.file_replay ? "File replay only" : "No local adapter or file replay";
}

function boardLabel(board?: DeviceRecordingBoard) {
  if (!board) return null;
  return (
    <span className="mt-2 block text-xs leading-5 text-foreground">
      <span className="mr-2 inline-block rounded bg-accent/10 px-2 font-mono font-semibold text-foreground">
        ID {board.board_id}
      </span>{" "}
      {boardStatus(board)}
    </span>
  );
}

function Source({ label, href }: { label: string; href: string }) {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password) return null;
  return (
    <a className="inline-block min-h-7 text-accent underline underline-offset-4 hover:text-foreground"
      href={url.href} rel="noopener noreferrer" target="_blank">
      {label}<span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

function AccessNotes({ profile, date }: { profile: DeviceAccessProfile; date: string }) {
  return (
    <div className="mt-4 border-t border-border pt-4 text-sm">
      <h4 className="font-medium">{profile.title}</h4>
      <dl className="mt-3 grid gap-y-1 leading-relaxed sm:grid-cols-[7rem_1fr] sm:gap-y-3">
        {[
          ["Interface", profile.protocol],
          ["Account", profile.account],
          ["Terms", profile.terms],
          ["Availability", profile.availability],
          ["Regions", profile.regions],
        ].map(([label, text]) => (
          <Fragment key={label}>
            <dt className="font-medium text-muted">{label}</dt>
            <dd className="mb-2 min-w-0 sm:mb-0">{text}</dd>
          </Fragment>
        ))}
      </dl>
      <p className="mt-4 text-xs text-muted">Sources checked <time dateTime={date}>{date}</time></p>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
        {Object.entries(profile.sources).map(([label, href]) =>
          <Source key={label} label={label} href={href} />)}
      </div>
    </div>
  );
}

function CatalogueSearch({ filters, onChange, guide }: Pick<CatalogueProps, "filters" | "onChange"> & {
  guide?: DeviceReference;
}) {
  const field = "mt-1 min-h-11 w-full min-w-0 rounded-lg border border-border bg-surface px-3 text-base text-foreground";
  return (
    <div className="mt-3 flex flex-wrap items-end gap-3 text-sm">
      <label className="min-w-0 flex-[2_1_15rem]">
        {guide ? "Search devices or board IDs" : "Search devices"}
        <input type="search" className={`${field} placeholder:text-muted`} value={filters.query}
          onChange={event => onChange({ ...filters, query: event.target.value })}
          placeholder={guide ? "Model, signal, transport or ID" : "Model, signal or transport"} />
      </label>
      {guide && (
        <label className="min-w-0 flex-[1_1_13rem]">
          BrainFlow support
          <select className={field} value={filters.support}
            onChange={event => onChange({ ...filters, support: event.target.value })}>
            <option value="">All devices and formats</option>
            <option value="adapter">Local adapter</option>
            <option value="file">File replay only</option>
            <option value="neither">Neither local path</option>
          </select>
        </label>
      )}
      <button type="button" className="min-h-11 px-2 text-accent underline underline-offset-4 disabled:text-muted disabled:no-underline"
        disabled={!filters.query && !filters.support}
        onClick={() => onChange({ query: "", support: "" })}>
        Clear filters
      </button>
    </div>
  );
}

/** Show requirements beside the selected device. Formats with no device never offer controls. */
export function DeviceCatalogue({
  devices, reference, selected, filters, onChange, renderCard, children,
}: CatalogueProps) {
  const guide = reference?.schema === "fluctara.device-reference.v1" ? reference : undefined;
  const index = useMemo(() => indexModels(devices, guide), [devices, guide]);
  // A connection can update many times while the catalogue and filters stay fixed.
  // Keep the selected form outside this memo so its inputs always show the latest state.
  const { models, other } = useMemo(() => {
    const matches = match(filters, guide);
    const models = index.models.filter(matches).map(({ device, board, profile, sites }) => ({
      device,
      profile,
      card: renderCard(device, boardLabel(board), sites),
    }));
    return { models, other: index.other.filter(matches) };
  }, [filters, guide, index, renderCard]);
  if (devices.length === 0) return null;
  return (
    <div className="min-w-0 [overflow-wrap:anywhere]">
      <CatalogueSearch filters={filters} onChange={onChange} guide={guide} />
      <p role="status" className="mt-3 text-sm text-muted">
        {models.length} of {devices.length} devices
        {guide && ` · ${other.length} additional board layout${other.length === 1 ? "" : "s"}`}
        {models.length + other.length === 0 && " · No matches. Try a model name or clear the filters."}
      </p>
      {guide && (
        <p className="mt-1 text-sm text-muted">
          <Source label={`BrainFlow ${guide.brainflow.version}`} href={guide.brainflow.source} />
          {" · "}Use the original board ID for local file replay in Python. A file reader cannot
          connect to the device. Replay requires consent.
        </p>
      )}
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {models.map(({ device, card, profile }) => (
          <Fragment key={device.device_type}>
            {card}
            {selected === device.device_type && (
              <section aria-label={`Details for ${device.display_name}`}
                className="col-span-full mb-3 min-w-0 rounded-xl border border-accent/60 bg-surface-2 p-4 sm:p-5">
                <h4 className="text-base font-semibold">{device.display_name}</h4>
                {children}
                {guide && profile && <AccessNotes profile={profile} date={guide.checked_on} />}
              </section>
            )}
          </Fragment>
        ))}
      </div>
      {other.length > 0 && (
        <section aria-label="Other board layouts" className="mt-6">
          <h4 className="text-sm font-semibold">Board layouts without a device entry</h4>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {other.map(({ board }) => (
              <li key={board.board_id} className="rounded-xl border border-border p-4 text-sm">
                {board.display_name}
                {boardLabel(board)}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
