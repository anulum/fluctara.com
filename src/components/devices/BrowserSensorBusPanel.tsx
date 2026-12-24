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
import { devicesSocketUrl, listSensorPlugins } from "@/lib/sensor-bus-plugins";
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
  projection?: FrameProjectionSummary | null;
  msg?: string;
  code?: string;
}

/** Props accepted by the browser-native sensor bus panel. */
export interface BrowserSensorBusPanelProps {
  /** Optional observer invoked whenever active sessions, channel projections, or bus errors change. */
  readonly onSnapshotChange?: (snapshot: BrowserSensorBusSnapshot) => void;
}

/** Browser-native WebBluetooth (0x180D, Polar H10 PMD, Muse 2/S) and WebSerial live SignalFrame bus panel. */
export function BrowserSensorBusPanel({ onSnapshotChange }: BrowserSensorBusPanelProps = {}) {
  const [support] = useState(() => detectBrowserSensorSupport());
  const [plugins] = useState(() => listSensorPlugins());
  const [sessions, setSessions] = useState<BrowserSensorSession[]>([]);
  const [projections, setProjections] = useState<Record<string, ProjectedChannelSummary[]>>({});
  const [busError, setBusError] = useState<string | null>(null);
  const [connectingPlugin, setConnectingPlugin] = useState<string | null>(null);

  const busEpoch = useRef(0);
  const wsRef = useRef<WebSocket | null>(null);
  const sessionsRef = useRef<BrowserSensorSession[]>([]);
  const sessionChildrenRef = useRef<Map<string, Set<string>>>(new Map());
  const configuredStreamsRef = useRef<Set<string>>(new Set());
  const nextObsIdxRef = useRef<number>(0);

  useEffect(() => {
    onSnapshotChange?.({ sessions, projections, busError });
  }, [onSnapshotChange, sessions, projections, busError]);

  const sendWhenOpen = useCallback((ws: WebSocket, payload: Record<string, unknown>) => {
    const encoded = JSON.stringify(payload);
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(encoded);
      return;
    }
    const handleOpen = () => {
      ws.removeEventListener("open", handleOpen);
      if (wsRef.current === ws) ws.send(encoded);
    };
    ws.addEventListener("open", handleOpen);
  }, []);

  const unplugStreamIds = useCallback((streamIds: Iterable<string>) => {
    const ws = wsRef.current;
    const ids = Array.from(new Set(streamIds));
    for (const sid of ids) {
      configuredStreamsRef.current.delete(sid);
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ action: "unplug_sensor_stream", stream_id: sid }));
      }
    }
    setProjections((prev) => {
      const copy = { ...prev };
      for (const sid of ids) {
        delete copy[sid];
      }
      return copy;
    });
  }, []);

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
      ws.onmessage = null;
      ws.onerror = null;
      if (ws.readyState === WebSocket.OPEN) {
        for (const sid of configuredStreamsRef.current) {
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
    configuredStreamsRef.current.clear();
    nextObsIdxRef.current = 0;
  }, []);

  const refuseBiometrics = useCallback((message?: string) => {
    retireBus();
    setSessions([]);
    setProjections({});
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
    const ws = new WebSocket(devicesSocketUrl());
    ws.onmessage = (ev: MessageEvent) => {
      const parsed = JSON.parse(String(ev.data)) as DevicesBusMessage;
      if (parsed.type === "frame_ingested" && parsed.stream_id && parsed.projection) {
        const sid = parsed.stream_id;
        const chans = parsed.projection.channels;
        setProjections((prev) => ({ ...prev, [sid]: chans }));
      } else if (
        socketRefusedForChoice(parsed, "PUR-BIOMETRIC") ||
        parsed.type === "biometric_choice_required" ||
        parsed.code === "biometric_choice_required"
      ) {
        refuseBiometrics(parsed.msg);
      } else if (parsed.type === "error" && parsed.msg) {
        setBusError(parsed.msg);
      }
    };
    ws.onerror = () => setBusError("Sensor bus WebSocket connection error");
    wsRef.current = ws;
    return ws;
  }, [refuseBiometrics]);

  const configureStreamOnce = useCallback(
    (ws: WebSocket, streamId: string) => {
      if (configuredStreamsRef.current.has(streamId)) return;
      configuredStreamsRef.current.add(streamId);
      const obsIdx = nextObsIdxRef.current % 64;
      nextObsIdxRef.current += 1;
      sendWhenOpen(ws, {
        action: "configure_sensor_bus",
        stream_id: streamId,
        channel_index: 0,
        mode: "auto",
        kuramoto_obs_idx: obsIdx,
      });
    },
    [sendWhenOpen],
  );

  const forwardFrame = useCallback(
    (parentStreamId: string, frame: SignalFrameV1) => {
      let children = sessionChildrenRef.current.get(parentStreamId);
      if (!children) {
        children = new Set<string>();
        sessionChildrenRef.current.set(parentStreamId, children);
      }
      children.add(frame.stream_id);
      const ws = ensureSocket();
      configureStreamOnce(ws, frame.stream_id);
      sendWhenOpen(ws, { action: "ingest_frame", frame });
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
            if (busEpoch.current === epoch) forwardFrame(streamId, frame);
          },
          onError: (err: Error) => {
            if (busEpoch.current === epoch) setBusError(err.message);
          },
          onUnexpectedDisconnect: () => {
            if (busEpoch.current === epoch) detachSessionState(streamId);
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
                if (busEpoch.current === epoch) setBusError(`Muse ${ch.toUpperCase()} electrode contact lost (${detail})`);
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
        if (epoch !== busEpoch.current) {
          await session.disconnect();
          return;
        }
        const initialStreams =
          session.childStreamIds && session.childStreamIds.length > 0
            ? [...session.childStreamIds]
            : [session.streamId];
        const existingChildren = sessionChildrenRef.current.get(session.streamId) ?? new Set<string>();
        for (const sid of initialStreams) {
          existingChildren.add(sid);
        }
        sessionChildrenRef.current.set(session.streamId, existingChildren);

        const ws = ensureSocket();
        for (const sid of existingChildren) {
          configureStreamOnce(ws, sid);
        }
        const next = [...sessionsRef.current, session];
        sessionsRef.current = next;
        setSessions(next);
      } catch (err) {
        if (busEpoch.current !== epoch) return;
        detachSessionState(streamId);
        setBusError(failureText(err, "Could not connect browser sensor"));
      } finally {
        setConnectingPlugin(null);
      }
    },
    [configureStreamOnce, detachSessionState, ensureSocket, forwardFrame],
  );

  const unplugSession = useCallback(
    async (streamId: string) => {
      setBusError(null);
      const target = sessionsRef.current.find((s) => s.streamId === streamId);
      if (target) {
        await target.disconnect();
      }
      detachSessionState(streamId);
    },
    [detachSessionState],
  );

  return (
    <section className="mt-8" aria-label="Browser sensor bus">
      <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
        Browser sensor bus (fluctara.frame.v1)
      </h3>
      <p className="mt-1 text-sm text-muted">
        Connect Chromium Web Bluetooth peripherals (Polar H10 PMD 130 Hz ECG/ACC, Muse 2/S 256 Hz
        EEG &amp; 64 Hz 24-bit PPG, standard 0x180D Heart Rate, 0x1822 Pulse Oximeter SpO2, 0x1809
        Health Thermometer, OpenBCI Ganglion 0xFE84), OpenBCI Cyton/Daisy (WebSerial / WebUSB
        FTDI &amp; CP2102), or USB/Serial NDJSON biosignal streams directly in Chromium browsers
        for causal phase projection and hot-pluggable feedback. Safari, iOS WebKit, and Firefox
        users require the native desktop or mobile host.
      </p>

      {!support.webBluetooth && (
        <p
          role="note"
          className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs text-amber-300"
        >
          Web Bluetooth is supported in Chromium desktop and Android browsers only. Safari, iOS
          WebKit, and Firefox users should connect Polar or Muse sensors through the native host.
        </p>
      )}

      {busError && (
        <p role="alert" className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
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
              className="flex flex-col justify-between rounded-xl border border-border bg-surface p-4"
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
                disabled={!supported || alreadyConnected || connectingPlugin !== null}
                onClick={() =>
                  void connectPlugin(plugin.pluginId, plugin.transport, plugin.defaultStreamId)
                }
                className="mt-3 self-start rounded-full border border-border px-4 py-1.5 text-xs font-medium text-foreground hover:border-accent disabled:opacity-40"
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
                  {activeProjections.length > 0 ? (
                    <div className="mt-1 space-y-0.5 font-mono text-xs text-muted">
                      {activeProjections.map(({ sid, chan }) => (
                        <p key={sid}>
                          {candidateIds.length > 1 ? `${sid} · ` : ""}
                          {TIER_LABEL[chan.tier]} · φ {chan.phase_rad.toFixed(2)} rad · q{" "}
                          {Math.round(chan.quality * 100)}%
                        </p>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-1 font-mono text-xs text-muted">
                      Awaiting first admitted SignalFrame…
                    </p>
                  )}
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
