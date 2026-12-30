// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Device manager: browse the biosignal-device catalogue with each
// device's integration truth, connect a synthetic source or a discovered
// physical device where an adapter exists, and watch samples arrive live.
"use client";

import { SHARED_EXG_SELECTORS, sharedModalities } from "@/lib/brainflow-exg";
import { structureFragment } from "@/lib/structure-fragment";
import { failureText } from "@/lib/failure-text";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { AppHeader } from "@/components/AppHeader";
import { ConsumerOutputPanel } from "@/components/ConsumerOutputPanel";
import { DeviceCatalogue, samplingLabel, transportLabel } from "@/components/devices/DeviceCatalogue";
import { BrainFlowMontageEditor } from "@/components/devices/BrainFlowMontageEditor";
import { BrowserSensorBusPanel } from "@/components/devices/BrowserSensorBusPanel";
import { listSensorPlugins, sensorControlId, type SensorPluginDescriptor } from "@/lib/sensor-bus-plugins";
import type { SensorySiteSpec } from "@/lib/sensory-body-map-data";
import { SensoryBodyMap, type SensoryBodyMapProps } from "@/components/devices/SensoryBodyMap";
import { MidiInteropPanel } from "@/components/MidiInteropPanel";
import {
  acceptsPulseFrame,
  HARDWARE_EVIDENCE_NOTICE,
  connectedDeviceReading,
  honestStatusLabel,
  type BrowserSensorBusSnapshot,
} from "@/lib/sensory-body-map";
import type { CatalogLoadState } from "@/lib/sensory-body-map-data";
import { sessionDeliveryState, subscribeSessionDelivery } from "@/lib/session-delivery";
import { midiAudioTarget, useSharedAudioSlot } from "@/lib/shared-audio-player";
import {
  api,
  type CapabilityDescriptor,
  type ConnectDeviceBody,
  type DeviceCatalogEntry,
  type DeviceConnection,
  type DeviceData,
  type DevicePathEntry,
  type DeviceReference,
} from "@/lib/api";

const POLL_MS = 1500;
const ALL_DEVICES = { query: "", support: "" };

function isSynthetic(deviceType: string): boolean {
  return deviceType.startsWith("synthetic");
}

// These providers supply historical records even when a stale device poll reports samples.
const IMPORT_PROVIDERS = new Map([
  ["fitbit", "Google Health"],
  ["oura_ring", "Oura"],
  ["whoop_band", "WHOOP"],
  ["withings", "Withings"],
]);

/** Show sync instructions only for an implemented cloud path on this server. */
function importProvider(entry: DeviceCatalogEntry): string | undefined {
  return entry.server_connectable === false &&
    entry.integration === "adapter_implemented_unqualified" &&
    entry.paths?.some(path =>
      path.transport === "cloud_oauth" && path.status === "adapter_implemented_unqualified"
    ) === true
    ? IMPORT_PROVIDERS.get(entry.device_type)
    : undefined;
}

/** An import cannot participate in hardware discovery, even with inconsistent legacy flags. */
function supportsDiscovery(entry: DeviceCatalogEntry | null): boolean {
  return entry?.server_connectable === true && !isSynthetic(entry.device_type) &&
    !IMPORT_PROVIDERS.has(entry.device_type);
}

/** Link a model only to the browser transports that both the catalogue and this app support. */
function pairingOptions(entry: DeviceCatalogEntry, plugins: SensorPluginDescriptor[]) {
  if (entry.integration !== "adapter_implemented_unqualified") return [];
  return plugins.filter(plugin =>
    plugin.catalogueTypes?.includes(entry.device_type) && entry.paths?.some(path =>
      path.transport === plugin.transport && path.status === "adapter_implemented_unqualified"
    ),
  );
}

function unavailableConnectionMessage(entry: DeviceCatalogEntry): string {
  const provider = importProvider(entry);
  if (provider) {
    return `${entry.display_name} sync imports saved readings only. In the built-in web app, open Settings → Integrations → ${provider}. Live connections and feedback loops are unavailable.`;
  }
  if (entry.device_type === "emotibit" && entry.integration === "not_integrated") {
    return "Live EmotiBit connections are disabled. The backend can replay audited channels from existing files after a version check.";
  }
  if (entry.device_type === "movesense_hr2" || entry.device_type === "movesense_flash") {
    return `FLUCTARA can decode ${entry.display_name} frames. Browser pairing for Movesense GSP is unavailable.`;
  }
  return `${entry.display_name} cannot be connected from this app yet.`;
}

const STATUS_LABEL: Record<DevicePathEntry["status"], string> = {
  simulated_unqualified: "Simulated",
  adapter_implemented_unqualified: honestStatusLabel("adapter_implemented_unqualified"),
  operator_access_required: "Needs operator access",
  not_integrated: "Not integrated",
};

/** A descriptor can back a connection only while the device is present or degraded. */
function connectable(descriptor: CapabilityDescriptor, deviceType: string): boolean {
  return (
    descriptor.identity.catalogue_type === deviceType &&
    (descriptor.state === "present" || descriptor.state === "degraded")
  );
}

const CALLIBRI_MODES = new Map([
  ["callibri_eeg", "EEG"],
  ["callibri_emg", "EMG"],
  ["callibri_ecg", "ECG"],
]);

/** Keep the transport bound to its physical inputs, including an incomplete catalogue entry. */
function sharedInputs(entry: DeviceCatalogEntry | null) {
  if (!entry) return undefined;
  const selector = SHARED_EXG_SELECTORS.get(entry.device_type);
  return selector ? {
    rows: entry.eeg_channels ?? [],
    selector,
    modalities: sharedModalities(entry.device_type),
    nativeBle: entry.device_type === "openbci_ganglion_native",
    optionalMac: entry.device_type === "openbci_ganglion",
  } : undefined;
}

const SERIAL_INPUTS = {
  bled: { label: "BLED112 serial port", placeholder: "COM3 or /dev/ttyACM0" },
  shimmer: { label: "Shimmer3 Bluetooth serial port", placeholder: "COM5 or /dev/rfcomm0" },
  knight: { label: "Knight USB serial port", placeholder: "COM3 or /dev/ttyACM0" },
} as const;

interface SourceSettings {
  description: string;
  field?: keyof typeof SERIAL_INPUTS | "lsl" | "mac" | undefined;
}

function sourceSettings(entry: DeviceCatalogEntry): SourceSettings | null {
  const mode = CALLIBRI_MODES.get(entry.device_type);
  if (mode) {
    return {
      description: `One ${mode} channel at ${entry.sample_rate} Hz. Use one mode at a time on this Callibri Yellow.`,
    };
  }
  return localSource(entry.device_type) ?? fixedHeadset(entry);
}

/** Connection controls for local streams, serial sensors and the paired Enophone. */
function localSource(type: string): SourceSettings | null {
  switch (type) {
    case "neuropawn_knight":
    case "neuropawn_knight_imu":
      return {
        field: "knight",
        description: `Confirm ${type === "neuropawn_knight" ? 21 : 57}-byte packets at 125 Hz. Connecting enables all eight EEG inputs at gain 12. Allow ten seconds for startup. Verify the settings on the board.`,
      };
    case "shimmer3_gsr_plus":
      return {
        field: "shimmer",
        description: "Pair the original Shimmer3 GSR+ with the server computer. Enter its Bluetooth serial port for skin conductance. Shimmer3R is not supported.",
      };
    case "lsl_stream":
      return {
        field: "lsl",
        description: "Enter the exact EEG outlet name on the server network. Leave it blank to use the first available EEG stream.",
      };
    case "enophone":
      return {
        field: "mac",
        description: "Fixed EEG channels in BrainFlow order: A2, A1, C4, C3. 250 Hz.",
      };
    default:
      return null;
  }
}

/** Fixed headsets use a BLED112 port only on their corresponding models. */
function fixedHeadset(entry: DeviceCatalogEntry): SourceSettings | null {
  switch (entry.device_type) {
    case "brainbit":
    case "brainbit_bled":
      return {
        field: entry.device_type === "brainbit_bled" ? "bled" : undefined,
        description: "Fixed EEG channels in BrainFlow order: T3, T4, O1, O2. Reference at Fpz. 250 Hz.",
      };
    case "muse_s_bled":
    case "muse_2_bled":
      return {
        field: "bled",
        description: "Keep only the intended headset discoverable. Connect one Muse at a time via BLED112. Default p21 records TP9, AF7, AF8, TP10 at 256 Hz and motion at 52 Hz.",
      };
    case "muse_2016":
    case "muse_2016_bled":
      return {
        field: entry.device_type === "muse_2016_bled" ? "bled" : undefined,
        description: "Fixed EEG channels in BrainFlow order: TP9, AF7, AF8, TP10. EEG at 256 Hz and motion at 52 Hz.",
      };
    default:
      return null;
  }
}

/** Discovery accepts an empty address. A supplied address must have six hexadecimal pairs. */
function invalidBluetoothAddress(enabled: boolean, mac: string): boolean {
  return enabled && mac !== "" && !/^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(mac);
}

/** Show the appropriate port label or optional EEG outlet name. */
function SourceInput({ field, busy, target, setTarget }: {
  field: keyof typeof SERIAL_INPUTS | "lsl";
  busy: boolean;
  target: string;
  setTarget: (value: string) => void;
}) {
  const serial = field === "lsl" ? undefined : SERIAL_INPUTS[field];
  return (
    <label className="text-sm text-muted">
      <span className="block">
        {serial?.label ?? "EEG stream name (optional)"}
      </span>
      <input
        required={!!serial}
        autoComplete="off"
        spellCheck={false}
        placeholder={serial?.placeholder}
        disabled={busy}
        value={target}
        onChange={(event) => setTarget(event.target.value)}
        className="mt-1 w-full min-w-0 max-w-sm rounded-lg border border-border bg-surface-2 px-3 py-1.5 font-mono text-foreground placeholder:text-muted"
      />
    </label>
  );
}

/** A required serial endpoint must be present before connection. */
function sourceBlocked(busy: boolean, invalidMac: boolean, needsPort: boolean, value: string) {
  return busy || invalidMac || (needsPort && !value);
}

/** Keep connection settings local to one discovered source and account. */
function DeviceSourceConnection({
  field, description, busy, name, onConnect,
}: SourceSettings & {
  busy: boolean;
  name: string;
  onConnect: (params: Pick<ConnectDeviceBody, "serial_port" | "mac_address" | "lsl_stream_name">) => void;
}) {
  const [target, setTarget] = useState("");
  const value = target.trim();
  const needsPort = field !== undefined && Object.hasOwn(SERIAL_INPUTS, field);
  const lsl = field === "lsl";
  const bluetoothAddress = field === "mac";
  const invalidMac = invalidBluetoothAddress(bluetoothAddress, value);
  return (
    <>
      <p className="w-full text-sm text-muted">
        {description}
      </p>
      {bluetoothAddress && (
        <div className="w-full text-sm text-muted">
          <label htmlFor="enophone-address">Paired Bluetooth MAC address</label>
          <p id="enophone-pairing">
            Pair Enophone first. Enter its address if the BrainFlow host runs Linux.
            On Windows and macOS you can leave it blank for discovery.
          </p>
          <input
            id="enophone-address"
            aria-invalid={invalidMac}
            aria-describedby={invalidMac ? "enophone-pairing enophone-error" : "enophone-pairing"}
            autoComplete="off"
            spellCheck={false}
            placeholder="AA:BB:CC:DD:EE:FF"
            disabled={busy}
            value={target}
            onChange={(event) => setTarget(event.target.value)}
            className="mt-1 w-full min-w-0 max-w-sm rounded-lg border border-border bg-surface-2 px-3 py-1.5 font-mono text-foreground placeholder:text-muted"
          />
          {invalidMac && (
            <p id="enophone-error" role="status">
              Enter six hexadecimal pairs separated by colons, for example AA:BB:CC:DD:EE:FF.
            </p>
          )}
        </div>
      )}
      {field && field !== "mac" && (
        <SourceInput field={field} busy={busy} target={target} setTarget={setTarget} />
      )}
      <button
        type="button"
        onClick={() => onConnect({
          ...(needsPort && { serial_port: value }),
          ...(lsl && value && { lsl_stream_name: value }),
          ...(bluetoothAddress && value && { mac_address: value }),
        })}
        disabled={sourceBlocked(busy, invalidMac, needsPort, value)}
        className="rounded-full bg-gradient-to-r from-accent to-accent-2 px-6 py-2 text-sm font-medium text-white disabled:opacity-50"
      >
        {busy ? "Connecting…" : `Connect ${name}`}
      </button>
    </>
  );
}

type Connections = Record<string, DeviceConnection>;

/** Start the lifetime at request time so network latency cannot extend a reading. */
function freshConnections(connections: Connections, elapsed: number) {
  let next = Infinity;
  const visible: Connections = {};
  for (const [id, conn] of Object.entries(connections)) {
    if (!conn.recent_signals) {
      visible[id] = conn;
      continue;
    }
    const signals = Object.entries(conn.recent_signals).filter(([, value]) => {
      const left = value.remaining_ms - elapsed;
      if (!Number.isFinite(left) || left <= 0) return false;
      next = Math.min(next, left);
      return true;
    });
    visible[id] = { ...conn, recent_signals: Object.fromEntries(signals) };
  }
  return { visible, next };
}

/** Expire stale markers even if a subsequent status request stalls or fails. */
function useSignalExpiry() {
  const [connections, setConnections] = useState<Connections>({});
  const latest = useRef({ incoming: {} as Connections, started: 0 });
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const show = useCallback((incoming: Connections, started: number) => {
    clearTimeout(timer.current);
    latest.current = { incoming, started };
    function update() {
      const { visible, next } = freshConnections(incoming, performance.now() - started);
      setConnections(visible);
      if (Number.isFinite(next)) timer.current = setTimeout(update, Math.ceil(next));
    }
    update();
  }, []);
  const remove = useCallback((id: string) => {
    const { incoming, started } = latest.current;
    const remaining = { ...incoming };
    delete remaining[id];
    show(remaining, started);
  }, [show]);
  return [connections, show, remove] as const;
}

/** The 3D pulse needs the interval itself. Other modern markers need only counts. */
function needsDeviceFrame(connection: DeviceConnection) {
  return !connection.recent_signals || acceptsPulseFrame(connection);
}

/** Imported recordings have no live readings. */
async function liveConnections(): Promise<Connections> {
  const status = await api.deviceStatus();
  return Object.fromEntries(
    Object.entries(status.connections).filter(([, connection]) => !IMPORT_PROVIDERS.has(connection.device_type)),
  );
}

/**
 * Render the authenticated device manager for inspecting biosignal adapters,
 * connecting synthetic or discovered devices, and polling live stream status.
 */
export default function DevicesPage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (hydrated && !user) router.replace("/login" + structureFragment(window.location.hash));
  }, [hydrated, user, router]);

  if (!hydrated || !user) {
    return (
      <div className="flex-1 flex items-center justify-center text-muted">Loading…</div>
    );
  }

  return <DeviceWorkspace key={user.id} accountId={user.id} />;
}

/** State the signal rate or import provider and the number of inputs shown on one card. */
function modelSummary(device: DeviceCatalogEntry): string {
  const provider = importProvider(device);
  const mode = CALLIBRI_MODES.get(device.device_type);
  const rate = samplingLabel(device);
  const parts = [device.category];
  if (provider) parts.push(`${provider} sync only`);
  else if (rate) parts.push(rate);
  if (mode) parts.push(`1 ${mode} channel`);
  else if (device.eeg_channels?.length) parts.push(`${device.eeg_channels.length} ch`);
  return parts.join(" · ");
}

/** Explain each path and link to matching browser controls without opening a device. */
function DevicePaths({ entry, plugins, physicalConnectable }: {
  entry: DeviceCatalogEntry;
  plugins: SensorPluginDescriptor[];
  physicalConnectable: boolean;
}) {
  const browserControls = pairingOptions(entry, plugins);
  return (
    <>
      {entry.paths && entry.paths.length > 0 && (
        <ul aria-label={`${entry.display_name} connection paths`} className="mt-4 space-y-1 text-sm">
          {entry.paths.map((path) => (
            <li key={path.transport} className="text-muted">
              <span className="text-foreground">{transportLabel(path.transport)}</span>
              {" · "}
              {STATUS_LABEL[path.status]}. {path.requirement}
            </li>
          ))}
        </ul>
      )}

      {browserControls.length > 0 && (
        <div className="mt-4 text-sm">
          <p>Check browser support below. Choose Pair when you are ready to connect.</p>
          {browserControls.map(plugin => (
            <a key={plugin.pluginId} href={`#${sensorControlId(plugin)}`}
              className="flex min-h-11 items-center text-accent underline underline-offset-4">
              Show pairing controls for {plugin.displayName}
            </a>
          ))}
        </div>
      )}

      {!isSynthetic(entry.device_type) && !physicalConnectable && !browserControls.length && (
        <p className="mt-4 rounded-xl border border-border bg-surface p-4 text-sm text-muted">
          {unavailableConnectionMessage(entry)}
        </p>
      )}
    </>
  );
}

/** Remount the device controls, streams and pending requests together on account changes. */
function DeviceWorkspace({ accountId }: { accountId: string }) {
  const delivery = useSyncExternalStore(
    subscribeSessionDelivery,
    sessionDeliveryState,
    sessionDeliveryState,
  );
  const compiledAudioSlot = useSharedAudioSlot("session-compiled");
  const protocolAudioSlot = useSharedAudioSlot("session-protocol");
  const activeCompiledSession =
    delivery.accountId === accountId ? delivery.compiled : null;
  const { activeMidiAudioSlot, activeAudioLevelCeiling } = midiAudioTarget(compiledAudioSlot, protocolAudioSlot);

  const [catalog, setCatalog] = useState<DeviceCatalogEntry[]>([]);
  const [reference, setReference] = useState<DeviceReference>();
  const [plugins] = useState(listSensorPlugins);
  const [filters, setFilters] = useState(ALL_DEVICES);
  const catalogue = useRef<HTMLElement>(null);
  const [catalogState, setCatalogState] = useState<CatalogLoadState>("loading");
  const [connections, showConnections, removeConnection] = useSignalExpiry();
  const [data, setData] = useState<DeviceData | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [inspection, setInspection] = useState<SensoryBodyMapProps["inspection"]>();
  const [freq, setFreq] = useState("10");
  const [bpm, setBpm] = useState("60");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [descriptors, setDescriptors] = useState<CapabilityDescriptor[]>([]);
  const [descriptorId, setDescriptorId] = useState("");
  const [approved, setApproved] = useState<CapabilityDescriptor | null>(null);
  const [busSnapshot, setBusSnapshot] = useState<BrowserSensorBusSnapshot | null>(null);

  const accountEpochRef = useRef(0);
  const statusEpochRef = useRef(0);

  const refresh = useCallback(async () => {
    const epoch = ++statusEpochRef.current;
    try {
      const started = performance.now();
      const isCurrent = () => statusEpochRef.current === epoch;
      const current = await liveConnections();
      if (!isCurrent()) return;
      // Start expiry immediately, even when the optional frame is slow or missing.
      showConnections(current, started);
      const frame = Object.values(current).some(needsDeviceFrame)
        ? await api.deviceData().catch(() => null)
        : null;
      if (isCurrent()) setData(frame);
    } catch {
      // a transient poll failure should not clear the screen
    }
  }, [showConnections]);

  useEffect(() => {
    const accountEpoch = ++accountEpochRef.current;
    statusEpochRef.current += 1;
    api
      .deviceCatalog()
      .then((c) => {
        if (accountEpochRef.current !== accountEpoch) return;
        setError(null);
        setBusy(false);
        setCatalog(c.devices);
        setReference(c.reference);
        setCatalogState("loaded");
        return refresh();
      })
      .catch((e) => {
        if (accountEpochRef.current !== accountEpoch) return;
        setCatalog([]);
        setReference(undefined);
        setCatalogState("error");
        setError(failureText(e, "Could not load devices"));
      });
    return () => {
      accountEpochRef.current += 1;
      statusEpochRef.current += 1;
    };
  }, [refresh]);

  const hasConnections = Object.keys(connections).length > 0;

  useEffect(() => {
    if (!hasConnections) return;
    const timer = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [hasConnections, refresh]);

  const selectedEntry = catalog.find((d) => d.device_type === selected) ?? null;
  const source = selectedEntry && sourceSettings(selectedEntry);
  const sharedBoard = sharedInputs(selectedEntry);
  const physicalConnectable = supportsDiscovery(selectedEntry);
  const matching = physicalConnectable && selectedEntry
    ? descriptors.filter((descriptor) => connectable(descriptor, selectedEntry.device_type))
    : [];
  const chosen = matching.find((descriptor) => descriptor.descriptor_id === descriptorId) ?? matching[0] ?? null;

  const allowUnqualified = chosen !== null && chosen === approved;
  const rate = Number(selectedEntry?.category === "hr" ? bpm : freq);
  const invalidRate = !Number.isFinite(rate) || rate <= 0;

  const selectDevice = useCallback((type: string | null) => {
    // A new filter can remove the map's return target even with no device selected.
    setInspection(undefined);
    if (selected === type) return;
    setSelected(type);
    setDescriptorId("");
    setApproved(null);
    setDescriptors([]);
  }, [selected]);

  useEffect(() => {
    if (!physicalConnectable) return;
    let active = true;
    api
      .capabilities()
      .then((items) => {
        if (active) setDescriptors(items);
      })
      .catch((e) => {
        if (active) setError(failureText(e, "Could not load discovered devices"));
      });
    return () => {
      active = false;
    };
  }, [physicalConnectable, selected]);

  const connect = async (body: ConnectDeviceBody) => {
    const accountEpoch = accountEpochRef.current;
    statusEpochRef.current += 1;
    setError(null);
    setBusy(true);
    try {
      await api.connectDevice(body);
      if (accountEpochRef.current !== accountEpoch) return;
      await refresh();
    } catch (e) {
      if (accountEpochRef.current !== accountEpoch) return;
      setError(failureText(e, "Could not connect"));
    } finally {
      if (accountEpochRef.current === accountEpoch) {
        setBusy(false);
      }
    }
  };

  // Each physical input belongs to the descriptor whose consent was checked.
  // Synthetic rates never travel with device settings.
  const connectSelected = (
    entry: DeviceCatalogEntry,
    settings: Pick<ConnectDeviceBody,
      "serial_port" | "mac_address" | "lsl_stream_name" | "brainflow_exg_montage"> = {},
  ) => {
    const device_type = entry.device_type;
    if (chosen) {
      void connect({
        ...settings,
        device_type,
        discovery_device_id: chosen.descriptor_id,
        allow_unqualified_device: allowUnqualified,
      });
    } else if (entry.category === "hr") {
      void connect({ device_type, hr_bpm: rate });
    } else {
      void connect({ device_type, eeg_frequency_hz: rate });
    }
  };

  const disconnect = useCallback(
    async (deviceId: string) => {
      const accountEpoch = accountEpochRef.current;
      statusEpochRef.current += 1;
      setError(null);
      try {
        await api.disconnectDevice(deviceId);
        if (accountEpochRef.current !== accountEpoch) return;
        removeConnection(deviceId);
        setData(current => current?.device_id === deviceId ? null : current);
        await refresh();
      } catch (e) {
        if (accountEpochRef.current !== accountEpoch) return;
        setError(failureText(e, "Could not disconnect"));
      }
    },
    [refresh, removeConnection],
  );

  const renderCard = useCallback((d: DeviceCatalogEntry, board: ReactNode, sites: readonly SensorySiteSpec[]) => {
    const on = selected === d.device_type;
    return (
      <div key={d.device_type} className={`flex flex-col rounded-xl border transition-colors ${
        on ? "border-accent bg-surface-2" : "border-border bg-surface hover:border-accent/50"
      }`}>
        <button
          type="button"
          aria-pressed={on}
          onClick={() => selectDevice(d.device_type)}
          className="flex-1 rounded-xl p-4 text-left"
        >
          <span className="block font-medium">{d.display_name}</span>
          <span className="mt-1 block text-xs text-muted">{modelSummary(d)}</span>
          {d.integration && (
            <span className="mt-1 block text-xs text-muted">{STATUS_LABEL[d.integration]}</span>
          )}
          {board}
        </button>
        {catalogState === "loaded" && sites.length > 0 && (
          <div role="group" aria-label={`Map sites for ${d.display_name}`}
            className="px-4 flex flex-wrap items-center gap-x-3 border-t border-border text-xs">
            <span className="font-semibold uppercase tracking-wide text-muted">Map</span>
            {sites.map(site => (
              <button key={site.id} type="button"
                className="min-h-11 text-left font-medium text-accent underline underline-offset-4 hover:text-foreground"
                onClick={event => {
                  const origin = event.currentTarget;
                  setInspection({
                    owner: accountId,
                    deviceType: d.device_type,
                    siteId: site.id,
                    returnToCard() {
                      setInspection(undefined);
                      origin.focus({ preventScroll: true });
                      origin.scrollIntoView?.({ block: "center" });
                    },
                  });
                }}>
                {site.label}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }, [accountId, catalogState, selectDevice, selected]);

  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-3xl px-6 py-8">
        <h2 className="text-xl font-semibold">Devices</h2>
        <p className="mt-1 text-sm text-muted">
          Synthetic sources generate test signals. To connect a physical device, choose
          a supported connection path and select a discovered device. {HARDWARE_EVIDENCE_NOTICE}
        </p>

        {error && (
          <p role="alert" className="mt-4 rounded-lg border border-red-500/30 border-l-4 border-l-red-500 bg-red-500/10 px-4 py-2 text-sm text-foreground">
            {error}
          </p>
        )}

        <section className="mt-6" ref={catalogue}>
          <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
            Catalogue
          </h3>
          <DeviceCatalogue
            devices={catalog}
            reference={reference}
            selected={selected}
            filters={filters}
            onChange={next => {
              setFilters(next);
              selectDevice(null);
            }}
            renderCard={renderCard}
          >
            {selectedEntry && (
              <DevicePaths entry={selectedEntry} plugins={plugins} physicalConnectable={physicalConnectable} />
            )}

            {selectedEntry && physicalConnectable && !chosen && (
              <p className="mt-4 rounded-xl border border-border bg-surface p-4 text-sm text-muted">
                No discovered {selectedEntry.display_name} is available on the server. For a server
                connection, attach the device to the machine running FLUCTARA and run discovery.
              </p>
            )}

            {selectedEntry && (isSynthetic(selectedEntry.device_type) || chosen) && (
              <div className="mt-4 flex flex-wrap items-end gap-3 rounded-xl border border-border bg-surface p-4">
                {chosen && (
                  <label className="text-sm text-muted">
                    <span className="block">Discovered device</span>
                    <select
                      value={chosen.descriptor_id}
                      onChange={(e) => {
                        setDescriptorId(e.target.value);
                        setApproved(null);
                      }}
                      aria-label="Discovered device"
                      className="mt-1 rounded-lg border border-border bg-surface-2 px-3 py-1.5 text-foreground"
                    >
                      {matching.map((descriptor) => (
                        <option key={descriptor.descriptor_id} value={descriptor.descriptor_id}>
                          {descriptor.identity.model_name ?? descriptor.identity.runtime_device_id} ({descriptor.state})
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {chosen && chosen.identity.unknown_device && (
                  <label className="flex items-center gap-2 text-sm text-muted">
                    <input
                      type="checkbox"
                      checked={allowUnqualified}
                      onChange={(e) => setApproved(e.target.checked ? chosen : null)}
                    />
                    Use this unrecognised device without qualification
                  </label>
                )}
                {isSynthetic(selectedEntry.device_type) &&
                  (selectedEntry.category === "hr" ? (
                    <label className="text-sm text-muted">
                      <span className="block">Heart rate (BPM)</span>
                      <input
                        type="number"
                        step="any"
                        aria-invalid={invalidRate}
                        value={bpm}
                        onChange={(e) => setBpm(e.target.value)}
                        aria-label="Heart rate"
                        className="mt-1 w-28 rounded-lg border border-border bg-surface-2 px-3 py-1.5 font-mono text-foreground"
                      />
                    </label>
                  ) : (
                    <label className="text-sm text-muted">
                      <span className="block">Dominant frequency (Hz)</span>
                      <input
                        type="number"
                        step="any"
                        aria-invalid={invalidRate}
                        value={freq}
                        onChange={(e) => setFreq(e.target.value)}
                        aria-label="Dominant frequency"
                        className="mt-1 w-28 rounded-lg border border-border bg-surface-2 px-3 py-1.5 font-mono text-foreground"
                      />
                    </label>
                  ))}
                {isSynthetic(selectedEntry.device_type) && invalidRate && (
                  <p role="alert" className="border-l-4 border-red-500 pl-2 text-sm font-medium text-foreground">Enter a number greater than zero.</p>
                )}
                {chosen && source ? (
                  <DeviceSourceConnection
                    key={`${accountId}:${selected}:${chosen.descriptor_id}`}
                    {...source}
                    name={selectedEntry.display_name}
                    busy={busy}
                    onConnect={params => connectSelected(selectedEntry, params)}
                  />
                ) : chosen && (sharedBoard || selectedEntry.paths?.some(({ transport }) => transport === "brainflow_local")) ? (
                  <BrainFlowMontageEditor
                    key={`${accountId}:${selectedEntry.device_type}:${chosen.descriptor_id}`}
                    device={selectedEntry.display_name}
                    busy={busy}
                    shared={sharedBoard}
                    onConnect={settings => connectSelected(selectedEntry, settings)}
                  />
                ) : (
                  <button
                    onClick={() => connectSelected(selectedEntry)}
                    disabled={busy || (!chosen && invalidRate)}
                    className="rounded-full bg-gradient-to-r from-accent to-accent-2 px-6 py-2 text-sm font-medium text-white disabled:opacity-50"
                  >
                    {busy ? "Connecting…" : `Connect ${selectedEntry.display_name}`}
                  </button>
                )}
              </div>
            )}
          </DeviceCatalogue>
        </section>

        <section className="mt-8">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
            Connected
          </h3>
          {!hasConnections ? (
            <p className="mt-3 text-sm text-muted">No devices connected.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {Object.entries(connections).map(([id, c]) => (
                <li
                  key={id}
                  className="flex items-center justify-between rounded-xl border border-border bg-surface p-4"
                >
                  <div>
                    <p className="font-medium">{c.display_name}</p>
                    <p className="mt-1 font-mono text-xs text-muted">
                      {connectedDeviceReading(id, c, data)}
                    </p>
                  </div>
                  <button
                    onClick={() => void disconnect(id)}
                    className="rounded-full border border-border px-4 py-1.5 text-sm text-muted hover:text-foreground"
                  >
                    Disconnect
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
        <SensoryBodyMap
          key={accountId}
          inspection={catalogState === "loaded" && inspection?.owner === accountId ? inspection : undefined}
          catalog={catalog}
          catalogState={catalogState}
          connections={connections}
          deviceData={data}
          busSnapshot={busSnapshot}
          audioPlaying={compiledAudioSlot.playing || protocolAudioSlot.playing}
          audioArmed={Boolean(compiledAudioSlot.src || protocolAudioSlot.src)}
          onSelectDeviceType={type => {
            setFilters(ALL_DEVICES);
            selectDevice(type);
            requestAnimationFrame(() => {
              catalogue.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus();
            });
          }}
        />
        <BrowserSensorBusPanel plugins={plugins} onSnapshotChange={setBusSnapshot} />
        <MidiInteropPanel
          compiledSession={activeCompiledSession}
          activeAudioSlot={activeMidiAudioSlot}
          activeAudioLevelCeiling={activeAudioLevelCeiling}
        />
        <ConsumerOutputPanel />
      </main>
    </div>
  );
}
