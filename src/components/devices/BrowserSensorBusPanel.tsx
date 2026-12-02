// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Browser-native universal sensor bus panel (/ws/devices + WebBluetooth / WebSerial)
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  connectBleHeartRateSensor,
  connectSerialNdjsonSensor,
  detectBrowserSensorSupport,
  devicesSocketUrl,
  listSensorPlugins,
  type BrowserSensorSession,
  type FrameProjectionSummary,
  type NavigatorBluetoothLike,
  type NavigatorSerialLike,
  type ProjectedChannelSummary,
  type SensorRoutingTier,
  type SignalFrameV1,
} from "@/lib/sensor-bus";
import { connectOpenBciCytonSensor } from "@/lib/sensors/openbci-cyton";
import { connectOpenBciGanglionSensor } from "@/lib/sensors/openbci-ganglion";
import type { NavigatorUsbLike } from "@/lib/sensors/webusb-serial";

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
}

/** Browser-native WebBluetooth (0x180D) and WebSerial live SignalFrame bus panel. */
export function BrowserSensorBusPanel() {
  const [support] = useState(() => detectBrowserSensorSupport());
  const [plugins] = useState(() => listSensorPlugins());
  const [sessions, setSessions] = useState<BrowserSensorSession[]>([]);
  const [projections, setProjections] = useState<Record<string, ProjectedChannelSummary[]>>({});
  const [busError, setBusError] = useState<string | null>(null);
  const [connectingPlugin, setConnectingPlugin] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const sessionsRef = useRef<BrowserSensorSession[]>([]);

  const ensureSocket = useCallback((): WebSocket => {
    const existing = wsRef.current;
    if (existing && (existing.readyState === WebSocket.OPEN || existing.readyState === WebSocket.CONNECTING)) {
      return existing;
    }
    const ws = new WebSocket(devicesSocketUrl());
    ws.onmessage = (ev: MessageEvent) => {
      const parsed = JSON.parse(String(ev.data)) as DevicesBusMessage;
      if (parsed.type === "frame_ingested" && parsed.stream_id && parsed.projection) {
        const sid = parsed.stream_id;
        const chans = parsed.projection.channels;
        setProjections((prev) => ({ ...prev, [sid]: chans }));
      } else if (parsed.type === "error" && parsed.msg) {
        setBusError(parsed.msg);
      }
    };
    ws.onerror = () => setBusError("Sensor bus WebSocket connection error");
    wsRef.current = ws;
    return ws;
  }, []);

  const sendWhenOpen = useCallback((ws: WebSocket, payload: Record<string, unknown>) => {
    const encoded = JSON.stringify(payload);
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(encoded);
      return;
    }
    const handleOpen = () => {
      ws.removeEventListener("open", handleOpen);
      ws.send(encoded);
    };
    ws.addEventListener("open", handleOpen);
  }, []);

  const forwardFrame = useCallback(
    (frame: SignalFrameV1) => {
      const ws = ensureSocket();
      sendWhenOpen(ws, { action: "ingest_frame", frame });
    },
    [ensureSocket, sendWhenOpen],
  );

  const retireSessionState = useCallback(
    (streamId: string) => {
      const hadSession = sessionsRef.current.some((s) => s.streamId === streamId);
      if (!hadSession) return;
      const next = sessionsRef.current.filter((s) => s.streamId !== streamId);
      sessionsRef.current = next;
      setSessions(next);
      setProjections((prev) => {
        if (!(streamId in prev)) return prev;
        const copy = { ...prev };
        delete copy[streamId];
        return copy;
      });
      const ws = wsRef.current;
      if (ws && ws.readyState !== WebSocket.CLOSED && ws.readyState !== WebSocket.CLOSING) {
        sendWhenOpen(ws, { action: "unplug_sensor_stream", stream_id: streamId });
      }
    },
    [sendWhenOpen],
  );

  const connectPlugin = useCallback(
    async (
      pluginId: string,
      transport: "web_bluetooth" | "web_serial" | "web_usb",
      streamId: string,
    ) => {
      setBusError(null);
      setConnectingPlugin(pluginId);
      try {
        const nav = navigator as unknown as {
          bluetooth?: NavigatorBluetoothLike;
          serial?: NavigatorSerialLike;
          usb?: NavigatorUsbLike;
        };
        let session: BrowserSensorSession;
        if (pluginId === "ble.openbci_ganglion") {
          if (!nav.bluetooth) {
            throw new Error("Web Bluetooth is not available in this browser");
          }
          session = await connectOpenBciGanglionSensor({
            bluetooth: nav.bluetooth,
            streamId,
            onFrame: (frame) => forwardFrame(frame),
            onError: (err) => setBusError(err.message),
          });
        } else if (
          pluginId === "serial.openbci_cyton" ||
          pluginId === "serial.openbci_cyton_daisy"
        ) {
          if (!nav.serial) {
            throw new Error("Web Serial is not available in this browser");
          }
          session = await connectOpenBciCytonSensor({
            serial: nav.serial,
            daisyMode: pluginId === "serial.openbci_cyton_daisy",
            streamId,
            onFrame: (frame) => forwardFrame(frame),
            onError: (err) => setBusError(err.message),
            onUnexpectedDisconnect: () => retireSessionState(streamId),
          });
        } else if (
          pluginId === "usb.openbci_cyton_webusb" ||
          pluginId === "usb.openbci_cyton_daisy_webusb" ||
          transport === "web_usb"
        ) {
          if (!nav.usb) {
            throw new Error("WebUSB is not available in this browser");
          }
          session = await connectOpenBciCytonSensor({
            usb: nav.usb,
            daisyMode: pluginId === "usb.openbci_cyton_daisy_webusb",
            streamId,
            onFrame: (frame) => forwardFrame(frame),
            onError: (err) => setBusError(err.message),
            onUnexpectedDisconnect: () => retireSessionState(streamId),
          });
        } else if (transport === "web_bluetooth") {
          if (!nav.bluetooth) {
            throw new Error("Web Bluetooth is not available in this browser");
          }
          session = await connectBleHeartRateSensor({
            bluetooth: nav.bluetooth,
            streamId,
            onFrame: (frame) => forwardFrame(frame),
          });
        } else {
          if (!nav.serial) {
            throw new Error("Web Serial is not available in this browser");
          }
          session = await connectSerialNdjsonSensor({
            serial: nav.serial,
            streamId,
            onFrame: (frame) => forwardFrame(frame),
            onError: (err) => setBusError(err.message),
          });
        }
        const ws = ensureSocket();
        sendWhenOpen(ws, {
          action: "configure_sensor_bus",
          stream_id: session.streamId,
          channel_index: 0,
          mode: "auto",
          kuramoto_obs_idx: sessionsRef.current.length,
        });
        const next = [...sessionsRef.current, session];
        sessionsRef.current = next;
        setSessions(next);
      } catch (err) {
        setBusError(err instanceof Error ? err.message : "Could not connect browser sensor");
      } finally {
        setConnectingPlugin(null);
      }
    },
    [ensureSocket, forwardFrame, retireSessionState, sendWhenOpen],
  );

  const unplugSession = useCallback(
    async (streamId: string) => {
      setBusError(null);
      const target = sessionsRef.current.find((s) => s.streamId === streamId);
      if (target) {
        await target.disconnect();
      }
      retireSessionState(streamId);
    },
    [retireSessionState],
  );

  useEffect(() => {
    return () => {
      for (const s of sessionsRef.current) {
        void s.disconnect();
      }
      sessionsRef.current = [];
      if (wsRef.current) {
        wsRef.current.onmessage = null;
        try {
          wsRef.current.close();
        } catch {
          /* ignore close fault on teardown */
        }
        wsRef.current = null;
      }
    };
  }, []);

  return (
    <section className="mt-8" aria-label="Browser sensor bus">
      <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
        Browser sensor bus (fluctara.frame.v1)
      </h3>
      <p className="mt-1 text-sm text-muted">
        Connect Bluetooth Low Energy Heart Rate (0x180D), OpenBCI Ganglion (WebBLE 0xFE84),
        OpenBCI Cyton/Daisy (WebSerial / WebUSB FTDI &amp; CP2102), or USB/Serial NDJSON
        biosignal streams directly in Chromium browsers for causal phase projection. Safari,
        iOS WebKit, and Firefox users require the native desktop or mobile host.
      </p>

      {busError && (
        <p className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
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
            const chan = projections[session.streamId]?.[0] ?? null;
            return (
              <li
                key={session.streamId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4"
              >
                <div>
                  <p className="font-medium">
                    {session.label} ({session.streamId})
                  </p>
                  <p className="mt-1 font-mono text-xs text-muted">
                    {chan
                      ? `${TIER_LABEL[chan.tier]} · φ ${chan.phase_rad.toFixed(2)} rad · q ${Math.round(chan.quality * 100)}%`
                      : "Awaiting first admitted SignalFrame…"}
                  </p>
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
