// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Device manager: browse the biosignal-device catalogue, open a
// connection (real hardware or a synthetic source), and watch samples arrive
// live. This is the pairing surface the closed-loop biofeedback screen needs.
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { AppHeader } from "@/components/AppHeader";
import { ConsumerOutputPanel } from "@/components/ConsumerOutputPanel";
import {
  api,
  type DeviceCatalogEntry,
  type DeviceConnection,
  type DeviceData,
} from "@/lib/api";

const POLL_MS = 1500;

function isSynthetic(deviceType: string): boolean {
  return deviceType.startsWith("synthetic");
}

export default function DevicesPage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();

  const [catalog, setCatalog] = useState<DeviceCatalogEntry[]>([]);
  const [connections, setConnections] = useState<Record<string, DeviceConnection>>({});
  const [data, setData] = useState<DeviceData | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [freq, setFreq] = useState("10");
  const [bpm, setBpm] = useState("60");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  const refresh = useCallback(async () => {
    try {
      const [s, d] = await Promise.all([api.deviceStatus(), api.deviceData()]);
      setConnections(s.connections);
      setData(d);
    } catch {
      // a transient poll failure should not clear the screen
    }
  }, []);

  const load = useCallback(() => {
    api
      .deviceCatalog()
      .then((c) => {
        setCatalog(c.devices);
        return refresh();
      })
      .catch((e) =>
        setError(e instanceof Error ? e.message : "Could not load devices"),
      );
  }, [refresh]);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  const hasConnections = Object.keys(connections).length > 0;

  useEffect(() => {
    if (!hasConnections) {
      if (timer.current) clearInterval(timer.current);
      timer.current = null;
      return;
    }
    timer.current = setInterval(() => void refresh(), POLL_MS);
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, [hasConnections, refresh]);

  const selectedEntry = catalog.find((d) => d.device_type === selected) ?? null;

  const connect = useCallback(async () => {
    if (!selectedEntry) return;
    setError(null);
    setBusy(true);
    try {
      const body =
        selectedEntry.category === "hr"
          ? { device_type: selectedEntry.device_type, hr_bpm: Number(bpm) }
          : { device_type: selectedEntry.device_type, eeg_frequency_hz: Number(freq) };
      await api.connectDevice(body);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not connect");
    } finally {
      setBusy(false);
    }
  }, [selectedEntry, freq, bpm, refresh]);

  const disconnect = useCallback(
    async (deviceId: string) => {
      setError(null);
      try {
        await api.disconnectDevice(deviceId);
        await refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not disconnect");
      }
    },
    [refresh],
  );

  if (!hydrated || !user) {
    return (
      <div className="flex-1 flex items-center justify-center text-muted">Loading…</div>
    );
  }

  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-3xl px-6 py-8">
        <h2 className="text-xl font-semibold">Devices</h2>
        <p className="mt-1 text-sm text-muted">
          Connect an EEG or heart-rate device — or a synthetic source for
          testing — to drive closed-loop sessions.
        </p>

        {error && (
          <p className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
            {error}
          </p>
        )}

        <section className="mt-6">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
            Catalogue
          </h3>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {catalog.map((d) => {
              const on = selected === d.device_type;
              return (
                <button
                  key={d.device_type}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setSelected(d.device_type)}
                  className={`rounded-xl border p-4 text-left transition-colors ${
                    on ? "border-accent bg-surface-2" : "border-border bg-surface hover:border-accent/50"
                  }`}
                >
                  <p className="font-medium">{d.display_name}</p>
                  <p className="mt-1 text-xs text-muted">
                    {d.category} · {d.sample_rate} Hz · {d.eeg_channels.length} ch
                  </p>
                </button>
              );
            })}
          </div>

          {selectedEntry && (
            <div className="mt-4 flex flex-wrap items-end gap-3 rounded-xl border border-border bg-surface p-4">
              {isSynthetic(selectedEntry.device_type) &&
                (selectedEntry.category === "hr" ? (
                  <label className="text-sm text-muted">
                    <span className="block">Heart rate (BPM)</span>
                    <input
                      type="number"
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
                      value={freq}
                      onChange={(e) => setFreq(e.target.value)}
                      aria-label="Dominant frequency"
                      className="mt-1 w-28 rounded-lg border border-border bg-surface-2 px-3 py-1.5 font-mono text-foreground"
                    />
                  </label>
                ))}
              <button
                onClick={() => void connect()}
                disabled={busy}
                className="rounded-full bg-gradient-to-r from-accent to-accent-2 px-6 py-2 text-sm font-medium text-white disabled:opacity-50"
              >
                {busy ? "Connecting…" : `Connect ${selectedEntry.display_name}`}
              </button>
            </div>
          )}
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
                      {id} · {c.samples_received} samples
                      {data?.device_id === id && data.eeg_channels
                        ? ` · ${data.eeg_channels.length} ch live`
                        : ""}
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
        <ConsumerOutputPanel />
      </main>
    </div>
  );
}
