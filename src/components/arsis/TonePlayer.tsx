// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Account-admitted existing procedural tone player
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ListeningAllowance } from "@/components/ListeningAllowance";
import { ListeningClient, type ListeningLease } from "@/lib/listening-client";
import { createSessionPlayer, type SessionPlayer } from "@/lib/session-player";
import type { SessionPlan } from "@/lib/session-plans";
import { tonePlan } from "@/lib/arsis/tone";
import type { Protocol } from "@/lib/arsis/contracts";
import { label, type Messages } from "@/lib/arsis/messages";
import { useAudioSession } from "@/lib/audio-session-bus";

/** Play one explicit frozen interpretation; disposal owns pending admission and audio resources. */
export function TonePlayer({ account, protocol, m }: { account: string; protocol: Protocol; m: Messages }) {
  const listening = useMemo(() => new ListeningClient(account), [account]);
  const player = useRef<SessionPlayer | null>(null); const lease = useRef<ListeningLease | null>(null);
  const epoch = useRef(0); const starting = useRef(false); const intent = useRef<string | null>(null);
  const frozen = useRef<SessionPlan | null>(null);
  const [minutes, setMinutes] = useState(String(protocol.duration_minutes)); const [method, setMethod] = useState<"binaural" | "isochronic">("binaural");
  const [running, setRunning] = useState(false); const [paused, setPaused] = useState(false); const [pending, setPending] = useState(false);
  const [elapsed, setElapsed] = useState(0); const [volume, setVolume] = useState(0.25); const [balance, setBalance] = useState(0);
  const [announcement, setAnnouncement] = useState<"ready" | "playing" | "paused" | "stopped" | "complete">("ready");
  const [reserved, setReserved] = useState(false); const [error, setError] = useState(false);

  const dispose = useCallback(() => {
    epoch.current += 1; starting.current = false; intent.current = null; frozen.current = null;
    const owned = lease.current; lease.current = null;
    if (owned) void owned.cancel().catch(() => undefined);
    player.current?.dispose(); player.current = null;
  }, []);
  useEffect(() => () => dispose(), [dispose]);
  const finish = (message: "stopped" | "complete") => {
    dispose(); setReserved(false); setPending(false); setRunning(false); setPaused(false); setElapsed(0); setAnnouncement(message);
  };
  const start = async () => {
    if (starting.current || player.current) return;
    let plan;
    try { if (!minutes.trim()) throw new Error(m.invalid); plan = frozen.current ?? tonePlan(protocol, Number(minutes), method); } catch { setError(true); return; }
    frozen.current = plan; setReserved(true);
    const attempt = epoch.current; starting.current = true; setPending(true); setError(false);
    intent.current ??= crypto.randomUUID();
    try {
      const admitted = await listening.local(intent.current, plan.id, plan.scenes[0].durationMs / 1000);
      if (attempt !== epoch.current) { await admitted.cancel(); return; }
      lease.current = admitted;
      const owned = createSessionPlayer(plan, {
        // The shared player's disposal invalidates its scheduled position/end callbacks.
        onPosition: (position) => setElapsed(position.totalElapsedMs),
        onEnded: () => finish("complete"),
      });
      player.current = owned; owned.setVolume(volume); owned.setPan(balance);
      await owned.start();
      if (attempt !== epoch.current) return;
      void admitted.started().catch(() => undefined);
      setRunning(true); setAnnouncement("playing");
    } catch {
      if (attempt === epoch.current) {
        if (lease.current) finish("stopped");
        setError(true);
      }
    } finally {
      if (attempt === epoch.current) { starting.current = false; setPending(false); }
    }
  };
  const toggle = async () => {
    const owned = player.current; if (!owned || pending) return;
    const attempt = epoch.current; setPending(true); setError(false);
    try {
      if (paused) await owned.resume(); else await owned.pause();
      if (attempt === epoch.current) { setPaused(!paused); setAnnouncement(paused ? "playing" : "paused"); }
    } catch { if (attempt === epoch.current) setError(true); }
    finally { if (attempt === epoch.current) setPending(false); }
  };
  const seek = async (value: number) => {
    const owned = player.current; if (!owned) return;
    const attempt = epoch.current; setError(false);
    try { await owned.seek(value); } catch { if (attempt === epoch.current) setError(true); }
  };
  // The lock screen and media keys drive the same transport as the buttons below.
  useAudioSession(
    running
      ? { title: `${label(m, protocol.goal)} · ${protocol.frequency_hz} Hz`, playing: !paused, positionS: elapsed / 1000, durationS: Number(minutes) * 60 }
      : null,
    {
      play: () => { if (paused) void toggle(); },
      pause: () => { if (!paused) void toggle(); },
      stop: () => finish("stopped"),
      seekTo: (seconds) => void seek(Math.round(seconds * 1000)),
    },
  );
  return <section aria-label={m.playback} className="space-y-4 rounded-xl border border-border bg-surface p-5">
    <h2 className="text-xl font-semibold">{m.playback} · {protocol.frequency_hz} Hz</h2><p className="text-sm leading-6 text-muted"><span lang="en" translate="no">{m.toneNote}</span></p>
    <ListeningAllowance client={listening} localStarts /><p role="status">{pending ? m.busy : m[announcement]}</p>{error && <p role="alert">{m.playbackFailed}</p>}
    <fieldset disabled={pending || running || reserved} className="grid gap-3 sm:grid-cols-2">
      <label className="grid gap-2 text-sm"><span>{m.method}</span><select aria-label={m.method} className="min-h-11 rounded border border-border bg-background px-3" value={method} onChange={(event) => setMethod(event.target.value as "binaural" | "isochronic")}><option value="binaural">{m.binaural}</option><option value="isochronic">{m.isochronic}</option></select></label>
      <label className="grid gap-2 text-sm"><span>{m.minutes}</span><input className="min-h-11 rounded border border-border bg-background px-3" type="number" min={1} max={60} step={1} value={minutes} onChange={(event) => setMinutes(event.target.value)} /></label>
    </fieldset>
    <div className="flex gap-3"><button type="button" className="min-h-11 rounded-lg bg-accent px-4 font-medium text-background disabled:opacity-50" disabled={pending} onClick={() => void (running ? toggle() : start())}>{running ? paused ? m.resume : m.pause : m.play}</button>
      <button type="button" className="min-h-11 rounded border border-border px-4" disabled={!running && !pending && !reserved} onClick={() => finish("stopped")}>{m.stop}</button></div>
    <label className="grid gap-2 text-sm"><span>{m.seek} · {(elapsed / 1000).toFixed(1)} s / {Number(minutes) * 60} s</span><input aria-label={m.seek} type="range" min={0} max={Number(minutes) * 60000 || 0} step={100} value={elapsed} disabled={!running || pending} onChange={(event) => void seek(Number(event.target.value))} /></label>
    <div className="grid gap-3 sm:grid-cols-2"><label className="grid gap-2 text-sm"><span>{m.volume} · {Math.round(volume * 100)}%</span><input aria-label={m.volume} type="range" min={0} max={1} step={0.01} value={volume} onChange={(event) => { const value = Number(event.target.value); setVolume(value); player.current?.setVolume(value); }} /></label>
      <label className="grid gap-2 text-sm"><span>{m.balance} · {balance}</span><input aria-label={m.balance} type="range" min={-1} max={1} step={0.01} value={balance} onChange={(event) => {
        const value = Number(event.target.value);
        try { player.current?.setPan(value); setBalance(value); setError(false); } catch { setError(true); }
      }} /></label></div>
  </section>;
}
