// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Browser-native universal sensor bus panel (/ws/devices + WebBluetooth / WebSerial)
"use client";

import { failureText } from "@/lib/failure-text";
import { useCallback, useEffect, useRef, useState } from "react";
import { onWithdrawal, socketRefusedForChoice } from "@/lib/privacy-choice";
import { connectBleSigProfileSensor } from "@/lib/sensors/ble-sig-profiles";
import { connectMuseBleSensor } from "@/lib/sensors/muse-ble";
import { connectPolarPmdSensor, connectPolarVerityPmdSensor } from "@/lib/sensors/polar-pmd";
import {
  connectBleHeartRateSensor,
  connectSerialNdjsonSensor,
  detectBrowserSensorSupport,
  type BrowserSensorSession,
  type FrameProjectionSummary,
  type NavigatorBluetoothLike,
  type NavigatorSerialLike,
  type ProjectedChannelSummary,
  type SensorRoutingTier,
  type SignalFrameV1,
} from "@/lib/sensor-bus";
import { devicesSocketUrl, listSensorPlugins, sensorControlId, type SensorPluginDescriptor } from "@/lib/sensor-bus-plugins";
import { connectOpenBciCytonSensor } from "@/lib/sensors/openbci-cyton";
import { connectOpenBciGanglionSensor } from "@/lib/sensors/openbci-ganglion";
import type { NavigatorUsbLike } from "@/lib/sensors/webusb-serial";
import type { BrowserSensorBusSnapshot } from "@/lib/sensory-body-map";

const TIER_LABEL: Record<SensorRoutingTier, string> = {
  tier1_sub_cycle_phase_lock: "Tier 1 · Sub-cycle phase lock",
  tier2_macro_control: "Tier 2 · Macro rate control",
  inactive: "Inactive · Quality gated",
};

interface DevicesBusMessage {
  type: string;
  stream_id?: string;
  admitted?: boolean;
  /** `off` when this and every later frame is refused until the running session is started again. */
  admission?: string;
  projection?: FrameProjectionSummary | null;
  msg?: string;
  code?: string;
}

/** Return the channels an admitted frame projects to, and none for a refused frame. */
function projectedChannels(message: DevicesBusMessage) {
  return message.admitted === false ? [] : message.projection?.channels ?? [];
}

/** Say whether the server refused a message because the biometric choice is missing. */
function needsBiometricChoice(message: DevicesBusMessage): boolean {
  return (
    socketRefusedForChoice(message, "PUR-BIOMETRIC") ||
    message.type === "biometric_choice_required" ||
    message.code === "biometric_choice_required"
  );
}

// Match devices.orchestrator.SIGNAL_WINDOW_MS for receipt on the local display clock.
const SIGNAL_WINDOW_MS = 4500;
const CONNECTION_ERROR = "Sensor bus WebSocket connection error";

/** Say why a sensor shows no reading: it waits, or the running session has refused it for good. */
function StreamNote({ refused, waiting }: { refused: boolean; waiting: boolean }) {
  if (refused) {
    return (
      <p role="alert" className="mt-1 border-l-4 border-amber-500 pl-2 text-sm text-foreground">
        The running session no longer takes readings from this sensor, because too many were missing or
        unusable. Start the session again to use the sensor.
      </p>
    );
  }
  return waiting && (
    <p className="mt-1 font-mono text-xs text-muted">Awaiting first admitted SignalFrame…</p>
  );
}

/** A device can reuse its stream ID. Each attachment owns only its own queued writes. */
class StreamRegistrations {
  readonly active = new Map<string, symbol>();
  private readonly pending = new Map<string, number>();

  private readonly deadlines = new Map<string, number>();
  private timer?: ReturnType<typeof setTimeout>;

  constructor(private readonly removeReadings: (ids: readonly string[]) => void) {}

  /** High-rate frames move a deadline without replacing the shared timer. */
  received(id: string, populated: boolean) {
    if (!populated) {
      this.cancel(id);
      return;
    }
    this.deadlines.set(id, performance.now() + SIGNAL_WINDOW_MS);
    if (this.timer === undefined) this.timer = setTimeout(this.expire, SIGNAL_WINDOW_MS);
  }

  private readonly expire = () => {
    this.timer = undefined;
    const now = performance.now();
    const expired: string[] = [];
    let next = Infinity;
    for (const [id, deadline] of this.deadlines) {
      if (deadline > now) next = Math.min(next, deadline);
      else {
        this.deadlines.delete(id);
        expired.push(id);
      }
    }
    if (expired.length) this.removeReadings(expired);
    if (Number.isFinite(next)) this.timer = setTimeout(this.expire, Math.ceil(next - now));
  };

  private cancel(id: string) {
    this.deadlines.delete(id);
    if (!this.deadlines.size) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
  }

  /** A connection loss invalidates the outstanding replies and every queued send. */
  clear() {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.deadlines.clear();
    this.active.clear();
    this.pending.clear();
  }

  /** Server replies on one socket follow command order. Wait for every older detach. */
  unplug(ws: WebSocket, id: string) {
    this.cancel(id);
    if (!this.active.delete(id) || ws.readyState !== WebSocket.OPEN) return;
    this.pending.set(id, (this.pending.get(id) ?? 0) + 1);
    ws.send(JSON.stringify({ action: "unplug_sensor_stream", stream_id: id }));
  }

  /** Process a reply only when the stream belongs to the current attachment. */
  accepts(message: DevicesBusMessage): message is DevicesBusMessage & { stream_id: string } {
    const id = message.stream_id;
    if (!id) return false;
    if (message.type === "sensor_stream_unplugged") {
      const waiting = this.pending.get(id) ?? 0;
      if (waiting > 1) this.pending.set(id, waiting - 1);
      else this.pending.delete(id);
      return false;
    }
    return this.active.has(id) && !this.pending.has(id);
  }
}

/** Props accepted by the browser-native sensor bus panel. */
export interface BrowserSensorBusPanelProps {
  /** Share the catalogue's plugin list so each link targets the displayed pairing control. */
  readonly plugins?: readonly SensorPluginDescriptor[];
  /** Optional observer invoked whenever active sessions, channel projections, or bus errors change. */
  readonly onSnapshotChange?: (snapshot: BrowserSensorBusSnapshot) => void;
}

/** Browser-native WebBluetooth (0x180D, Polar H10 PMD, Muse 2/S) and WebSerial live SignalFrame bus panel. */
export function BrowserSensorBusPanel({ plugins: catalogue, onSnapshotChange }: BrowserSensorBusPanelProps = {}) {
  const [support] = useState(() => detectBrowserSensorSupport());
  const [plugins] = useState(() => catalogue ?? listSensorPlugins());
  const [sessions, setSessions] = useState<BrowserSensorSession[]>([]);
  const [projections, setProjections] = useState<Record<string, ProjectedChannelSummary[]>>({});
  // The streams that the running session refuses until it is started again.
  const [refused, setRefused] = useState<ReadonlySet<string>>(new Set());
  const [busError, setBusError] = useState<string | null>(null);
  const [retiring, setRetiring] = useState<string[]>([]);
  const [connectingPlugin, setConnectingPlugin] = useState<string | null>(null);

  const busEpoch = useRef(0);
  const wsRef = useRef<WebSocket | null>(null);
  const sessionsRef = useRef<BrowserSensorSession[]>([]);
  const sessionChildrenRef = useRef<Map<string, Set<string>>>(new Map());
  const removeReadings = useCallback((ids: readonly string[]) => {
    setProjections((prev) => {
      const copy = { ...prev };
      for (const sid of ids) {
        delete copy[sid];
      }
      return copy;
    });
    setRefused((prev) => new Set([...prev].filter((sid) => !ids.includes(sid))));
  }, []);
  const [streams] = useState(() => new StreamRegistrations(removeReadings));
  const nextObsIdxRef = useRef<number>(0);

  useEffect(() => {
    onSnapshotChange?.({ sessions, projections, busError });
  }, [onSnapshotChange, sessions, projections, busError]);

  const sendWhenOpen = useCallback((ws: WebSocket, id: string, payload: Record<string, unknown>) => {
    const token = streams.active.get(id);
    /* v8 ignore if -- @preserve configureStreamOnce registers every stream before its first send. */
    if (!token) return;
    const encoded = JSON.stringify(payload);
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(encoded);
      return;
    }
    const handleOpen = () => {
      ws.removeEventListener("open", handleOpen);
      if (wsRef.current === ws && streams.active.get(id) === token) ws.send(encoded);
    };
    ws.addEventListener("open", handleOpen);
  }, [streams]);

  // A failed transport invalidates every projection, but the devices remain paired.
  const forgetSocket = useCallback((ws: WebSocket) => {
    /* v8 ignore if -- @preserve A replaced socket has lost its handlers, so only the current one arrives here. */
    if (wsRef.current !== ws) return;
    wsRef.current = null;
    ws.onopen = null;
    ws.onclose = null;
    ws.onmessage = null;
    ws.onerror = null;
    streams.clear();
    setProjections({});
    setRefused(new Set());
  }, [streams]);

  const unplugStreamIds = useCallback((streamIds: Iterable<string>) => {
    const ws = wsRef.current;
    const ids = Array.from(new Set(streamIds));
    if (ws) {
      try {
        for (const sid of ids) streams.unplug(ws, sid);
      } catch {
        forgetSocket(ws);
        try {
          ws.close();
        } catch {
          // Even if close fails, callbacks and queued sends have been invalidated.
        }
        return;
      }
    }
    removeReadings(ids);
  }, [forgetSocket, removeReadings, streams]);

  const detachSessionState = useCallback(
    (parentStreamId: string) => {
      const tracked = sessionChildrenRef.current.get(parentStreamId);
      const idsToUnplug = tracked && tracked.size > 0 ? Array.from(tracked) : [parentStreamId];
      sessionChildrenRef.current.delete(parentStreamId);
      const next = sessionsRef.current.filter((s) => s.streamId !== parentStreamId);
      sessionsRef.current = next;
      setSessions(next);
      unplugStreamIds(idsToUnplug);
    },
    [unplugStreamIds],
  );

  // Invalidate pending choosers and queued sends before releasing any hardware.
  const retireBus = useCallback(() => {
    busEpoch.current += 1;
    const ws = wsRef.current;
    wsRef.current = null;
    if (ws) {
      ws.onopen = null;
      ws.onclose = null;
      ws.onmessage = null;
      ws.onerror = null;
      if (ws.readyState === WebSocket.OPEN) {
        for (const sid of streams.active.keys()) {
          try {
            ws.send(JSON.stringify({ action: "unplug_sensor_stream", stream_id: sid }));
          } catch {
            // A closing socket must not prevent local device cleanup.
          }
        }
      }
      try {
        ws.close();
      } catch {
        // The transport may already have closed.
      }
    }
    for (const session of sessionsRef.current) {
      void session.disconnect().catch(() => undefined);
    }
    sessionsRef.current = [];
    sessionChildrenRef.current.clear();
    streams.clear();
    nextObsIdxRef.current = 0;
  }, [streams]);

  const refuseBiometrics = useCallback((message?: string) => {
    retireBus();
    setConnectingPlugin(null);
    setSessions([]);
    setProjections({});
    setRefused(new Set());
    setBusError(message ?? "Biometric consent is required before streaming sensor frames");
  }, [retireBus]);

  useEffect(() => {
    const unsubscribe = onWithdrawal("PUR-BIOMETRIC", refuseBiometrics);
    return () => {
      unsubscribe();
      retireBus();
    };
  }, [refuseBiometrics, retireBus]);

  const ensureSocket = useCallback((): WebSocket => {
    const existing = wsRef.current;
    if (
      existing &&
      (existing.readyState === WebSocket.OPEN || existing.readyState === WebSocket.CONNECTING)
    ) {
      return existing;
    }
    if (existing) forgetSocket(existing);
    const ws = new WebSocket(devicesSocketUrl());
    // A paired sensor retries on its next frame. A new connection resolves only the transport warning.
    ws.onopen = () => setBusError(current => current === CONNECTION_ERROR ? null : current);
    ws.onmessage = (ev: MessageEvent) => {
      if (wsRef.current !== ws) return;
      const parsed = JSON.parse(String(ev.data)) as DevicesBusMessage;
      if (parsed.type === "sensor_stream_unplugged" || parsed.type === "frame_ingested") {
        if (!streams.accepts(parsed)) return;
        const sid = parsed.stream_id;
        const chans = projectedChannels(parsed);
        streams.received(sid, chans.length > 0);
        setProjections((prev) => ({ ...prev, [sid]: chans }));
        // Every other answer, also one the page does not know, says that the next frame is judged afresh.
        const off = parsed.admission === "off";
        setRefused((prev) => prev.has(sid) === off ? prev : new Set(off ? [...prev, sid] : [...prev].filter((id) => id !== sid)));
      } else if (needsBiometricChoice(parsed)) {
        refuseBiometrics(parsed.msg);
      } else if (parsed.type === "error" && parsed.msg) {
        setBusError(parsed.msg);
      }
    };
    ws.onclose = () => forgetSocket(ws);
    ws.onerror = () => {
      /* v8 ignore else -- @preserve A replaced socket has lost this handler. */
      if (wsRef.current === ws) setBusError(CONNECTION_ERROR);
    };
    wsRef.current = ws;
    return ws;
  }, [forgetSocket, refuseBiometrics, streams]);

  const configureStreamOnce = useCallback(
    (ws: WebSocket, streamId: string) => {
      if (streams.active.has(streamId)) return;
      streams.active.set(streamId, Symbol(streamId));
      const obsIdx = nextObsIdxRef.current % 64;
      nextObsIdxRef.current += 1;
      sendWhenOpen(ws, streamId, {
        action: "configure_sensor_bus",
        stream_id: streamId,
        channel_index: 0,
        mode: "auto",
        kuramoto_obs_idx: obsIdx,
      });
    },
    [sendWhenOpen, streams],
  );

  const forwardFrame = useCallback(
    (parentStreamId: string, frame: SignalFrameV1) => {
      sessionChildrenRef.current.get(parentStreamId)?.add(frame.stream_id);
      const ws = ensureSocket();
      configureStreamOnce(ws, frame.stream_id);
      sendWhenOpen(ws, frame.stream_id, { action: "ingest_frame", frame });
    },
    [configureStreamOnce, ensureSocket, sendWhenOpen],
  );

  const connectPlugin = useCallback(
    async (
      pluginId: string,
      transport: "web_bluetooth" | "web_serial" | "web_usb",
      streamId: string,
    ) => {
      setBusError(null);
      setConnectingPlugin(pluginId);
      const epoch = busEpoch.current;
      const children = new Set<string>();
      sessionChildrenRef.current.set(streamId, children);
      const current = () => sessionChildrenRef.current.get(streamId) === children;
      try {
        const nav = navigator as unknown as {
          bluetooth?: NavigatorBluetoothLike;
          serial?: NavigatorSerialLike;
          usb?: NavigatorUsbLike;
        };
        let session: BrowserSensorSession;
        const common = {
          streamId,
          onFrame: (frame: SignalFrameV1) => {
            if (current()) forwardFrame(streamId, frame);
          },
          onError: (err: Error) => {
            if (current()) setBusError(err.message);
          },
          onUnexpectedDisconnect: () => {
            if (current()) detachSessionState(streamId);
          },
        };
        if (pluginId === "ble.openbci_ganglion") {
          if (!nav.bluetooth) throw new Error("Web Bluetooth is not available in this browser");
          session = await connectOpenBciGanglionSensor({ bluetooth: nav.bluetooth, ...common });
        } else if (
          pluginId === "serial.openbci_cyton" ||
          pluginId === "serial.openbci_cyton_daisy"
        ) {
          if (!nav.serial) throw new Error("Web Serial is not available in this browser");
          session = await connectOpenBciCytonSensor({
            serial: nav.serial,
            daisyMode: pluginId === "serial.openbci_cyton_daisy",
            ...common,
          });
        } else if (
          pluginId === "usb.openbci_cyton_webusb" ||
          pluginId === "usb.openbci_cyton_daisy_webusb" ||
          transport === "web_usb"
        ) {
          if (!nav.usb) throw new Error("WebUSB is not available in this browser");
          session = await connectOpenBciCytonSensor({
            usb: nav.usb,
            daisyMode: pluginId === "usb.openbci_cyton_daisy_webusb",
            ...common,
          });
        } else if (transport === "web_bluetooth") {
          if (!nav.bluetooth) throw new Error("Web Bluetooth is not available in this browser");
          if (pluginId === "ble.polar_pmd_ecg_acc") {
            session = await connectPolarPmdSensor({
              bluetooth: nav.bluetooth,
              ...common,
              accSampleRateHz: 200,
            });
          } else if (pluginId === "ble.polar_verity_pmd_ppg_ppi") {
            session = await connectPolarVerityPmdSensor({
              bluetooth: nav.bluetooth,
              ...common,
            });
          } else if (
            pluginId === "ble.plx_spo2_0x1822" ||
            pluginId === "ble.health_thermometer_0x1809"
          ) {
            session = await connectBleSigProfileSensor({
              profile: pluginId === "ble.plx_spo2_0x1822" ? "plx" : "thermometer",
              bluetooth: nav.bluetooth,
              ...common,
            });
          } else if (pluginId === "ble.muse_2_s_eeg_ppg") {
            session = await connectMuseBleSensor({
              bluetooth: nav.bluetooth,
              ...common,
              onContactLoss: (ch, detail) => {
                if (current()) setBusError(`Muse ${ch.toUpperCase()} electrode contact lost (${detail})`);
              },
            });
          } else {
            session = await connectBleHeartRateSensor({ bluetooth: nav.bluetooth, ...common });
          }
        } else {
          if (!nav.serial) throw new Error("Web Serial is not available in this browser");
          session = await connectSerialNdjsonSensor({ serial: nav.serial, ...common });
        }
        // The chooser may resolve after unmount or a consent refusal. Never
        // open a fresh socket under the account that happens to be signed in.
        if (!current()) {
          await session.disconnect();
          return;
        }
        const initialStreams =
          session.childStreamIds && session.childStreamIds.length > 0
            ? [...session.childStreamIds]
            : [session.streamId];
        for (const sid of initialStreams) {
          children.add(sid);
        }

        const ws = ensureSocket();
        for (const sid of children) {
          configureStreamOnce(ws, sid);
        }
        const next = [...sessionsRef.current, session];
        sessionsRef.current = next;
        setSessions(next);
      } catch (err) {
        if (!current()) return;
        detachSessionState(streamId);
        setBusError(failureText(err, "Could not connect browser sensor"));
      } finally {
        if (epoch === busEpoch.current) setConnectingPlugin(null);
      }
    },
    [configureStreamOnce, detachSessionState, ensureSocket, forwardFrame],
  );

  const unplugSession = useCallback(
    async (streamId: string) => {
      setBusError(null);
      const target = sessionsRef.current.find((s) => s.streamId === streamId);
      if (!target) return;
      const epoch = busEpoch.current;
      setRetiring(ids => [...ids, streamId]);
      detachSessionState(streamId);
      try {
        await target.disconnect();
      } catch (error) {
        if (epoch === busEpoch.current) setBusError(failureText(error, "Could not disconnect browser sensor"));
      } finally {
        setRetiring(ids => ids.filter(id => id !== streamId));
      }
    },
    [detachSessionState],
  );

  return (
    <section className="mt-8 min-w-0 [overflow-wrap:anywhere]" aria-label="Browser sensor bus">
      <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
        Browser sensor bus (fluctara.frame.v1)
      </h3>
      <p className="mt-1 text-sm text-muted">
        Check which interfaces your browser offers. Choose Pair to open the device picker.
        Hardware compatibility still needs verification on your device.
      </p>
      <details className="mt-2 text-sm">
        <summary className="w-fit cursor-pointer py-2 text-accent underline underline-offset-4">
          Interfaces and signal formats
        </summary>
        <ul className="ml-5 max-w-prose list-disc space-y-2 leading-relaxed text-muted">
          <li>
            Web Bluetooth supports the Heart Rate (0x180D), Pulse Oximeter (0x1822) and
            Health Thermometer (0x1809) profiles, plus OpenBCI Ganglion (0xFE84).
          </li>
          <li>
            Polar H10 uses separate PMD streams for ECG at 130 Hz and acceleration at 200 Hz.
            Verity Sense uses optical pulse data, pulse intervals and acceleration.
          </li>
          <li>Muse 2 and Muse S use 256 Hz EEG, 64 Hz 24-bit PPG and motion data.</li>
          <li>
            OpenBCI Cyton and Cyton with Daisy use Web Serial or WebUSB with FTDI or CP2102.
            Web Serial also accepts biosignal frames in newline-delimited JSON (NDJSON).
          </li>
        </ul>
        <p className="mt-3 max-w-prose text-muted">
          FLUCTARA uses the selected streams for phase estimates and feedback.
          Check the model’s access notes for account and consent requirements.
        </p>
      </details>

      {!support.webBluetooth && (
        <p
          role="note"
          className="mt-3 rounded-lg border border-amber-500/30 border-l-4 border-l-amber-500 bg-amber-500/10 px-4 py-2 text-sm text-foreground"
        >
          Web Bluetooth is unavailable here. Some Chromium desktop and Android browsers
          support it. Check the catalogue for other ways to connect your model.
        </p>
      )}

      {busError && (
        <p role="alert" className="mt-3 rounded-lg border border-red-500/30 border-l-4 border-l-red-500 bg-red-500/10 px-4 py-2 text-sm text-foreground">
          {busError}
        </p>
      )}

      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {plugins.map((plugin) => {
          const supported =
            plugin.transport === "web_bluetooth"
              ? support.webBluetooth
              : plugin.transport === "web_usb"
                ? support.webUsb
                : support.webSerial;
          const alreadyConnected = sessions.some((s) => s.streamId === plugin.defaultStreamId);
          return (
            <div
              key={plugin.pluginId}
              id={sensorControlId(plugin)}
              role="group"
              aria-label={plugin.displayName}
              tabIndex={-1}
              className="flex scroll-mt-24 flex-col justify-between rounded-xl border border-border bg-surface p-4 focus:outline-2 focus:outline-offset-2 focus:outline-accent"
            >
              <div>
                <p className="font-medium">{plugin.displayName}</p>
                <p className="mt-1 font-mono text-xs text-muted">
                  {plugin.defaultStreamId} · {plugin.modality} ·{" "}
                  {supported ? "Browser API ready" : "Browser API unavailable"}
                </p>
              </div>
              <button
                type="button"
                disabled={!supported || alreadyConnected || retiring.includes(plugin.defaultStreamId) || connectingPlugin !== null}
                onClick={() =>
                  void connectPlugin(plugin.pluginId, plugin.transport, plugin.defaultStreamId)
                }
                className="mt-3 self-start rounded-full border border-border px-4 py-1.5 text-xs font-medium text-foreground enabled:hover:border-accent disabled:border-dashed disabled:text-muted"
              >
                {connectingPlugin === plugin.pluginId
                  ? "Pairing…"
                  : alreadyConnected
                    ? "Stream active"
                    : `Pair ${plugin.displayName}`}
              </button>
            </div>
          );
        })}
      </div>

      {sessions.length > 0 && (
        <ul className="mt-4 space-y-2" aria-label="Active browser sensor streams">
          {sessions.map((session) => {
            const candidateIds =
              session.childStreamIds && session.childStreamIds.length > 0
                ? [...session.childStreamIds]
                : [session.streamId];
            const activeProjections = candidateIds
              .map((sid) => ({ sid, chan: projections[sid]?.[0] ?? null }))
              .filter(
                (entry): entry is { sid: string; chan: ProjectedChannelSummary } =>
                  entry.chan !== null,
              );
            return (
              <li
                key={session.streamId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4"
              >
                <div>
                  <p className="font-medium">
                    {session.label} ({session.streamId})
                  </p>
                  {activeProjections.length > 0 && (
                    <div className="mt-1 space-y-0.5 font-mono text-xs text-muted">
                      {activeProjections.map(({ sid, chan }) => (
                        <p key={sid}>
                          {candidateIds.length > 1 ? `${sid} · ` : ""}
                          {TIER_LABEL[chan.tier]} · φ {chan.phase_rad.toFixed(2)} rad · q{" "}
                          {Math.round(chan.quality * 100)}%
                        </p>
                      ))}
                    </div>
                  )}
                  <StreamNote
                    refused={candidateIds.some((sid) => refused.has(sid))}
                    waiting={activeProjections.length === 0}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void unplugSession(session.streamId)}
                  className="rounded-full border border-border px-4 py-1.5 text-xs text-muted hover:text-foreground"
                >
                  Unplug stream
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
