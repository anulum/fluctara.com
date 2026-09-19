// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Private observation and explicitly synthetic replay workspace

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { api, type HealthDataConsent, type Observation } from "@/lib/api";
import { traceSegments, type ObservationReplay, type TracePoint } from "@/lib/inspection/observation";

function tracePath(points: TracePoint[], min: number, max: number, startMs: number, durationMs: number): string {
  const span = Math.max(max - min, 1);
  return points.map((point, index) =>
    `${index === 0 ? "M" : "L"}${((point.source_ms - startMs) / durationMs) * 600},${140 - ((point.value - min) / span) * 120}`,
  ).join(" ");
}

function ReplayTrace({ replay }: { replay: ObservationReplay }) {
  const [selected, setSelected] = useState(0);
  const segments = traceSegments(replay, selected);
  const values = segments.flat().map((point) => point.value);
  const min = values.length ? Math.min(...values) : 0;
  const max = values.length ? Math.max(...values) : 0;
  const startMs = replay.frames[0].source_ticks_ns / 1_000_000;
  const finalFrame = replay.frames[replay.frames.length - 1];
  const endMs = finalFrame.source_ticks_ns / 1_000_000 + (finalFrame.values[selected].length - 1) * 125;
  const durationMs = Math.max(endMs - startMs, 1);
  const gaps = replay.frames.flatMap((frame) => frame.missing_spans).length;
  const discontinuities = replay.frames.filter((frame) => frame.state !== "contiguous").length;
  return <div className="mt-4 space-y-3">
    <label className="flex flex-wrap items-center gap-2 text-sm">Source channel
      <select value={selected} onChange={(event) => setSelected(Number(event.target.value))}
        className="min-h-11 rounded-lg border border-border bg-surface px-3 focus-visible:outline-2 focus-visible:outline-accent">
        {replay.channels.map((channel, index) => <option key={`${channel.channel_id}:${index}`} value={index}>
          {channel.channel_id} ({channel.unit_ucum})
        </option>)}
      </select>
    </label>
    <figure aria-label={`Raw synthetic ${replay.channels[selected].channel_id} trace`} className="rounded-lg border border-border p-3">
      <svg role="img" aria-label="Exact raw samples on the synthetic source timeline; gaps are not joined"
        viewBox="0 0 620 170" className="h-44 w-full" preserveAspectRatio="none">
        <path d="M0,150 L600,150" stroke="currentColor" strokeOpacity="0.5" fill="none" />
        {segments.map((segment, index) => <path key={`${index}:${segment[0].source_ms}`}
          d={tracePath(segment, min, max, startMs, durationMs)} stroke="currentColor" strokeWidth="2" fill="none" />)}
        {segments.flat().map((point) => <circle key={`${point.source_ms}:${point.value}`}
          cx={((point.source_ms - startMs) / durationMs) * 600} cy={140 - ((point.value - min) / Math.max(max - min, 1)) * 120}
          r="3" fill="currentColor" />)}
      </svg>
      <figcaption className="mt-2 text-sm text-muted">
        Source-relative time 0–{durationMs} ms; {replay.channels[selected].unit_ucum}. Raw EDF-16 values, no
        interpolation or physiological band analysis. {gaps} explicit missing span(s), {discontinuities} continuity warning(s).
      </figcaption>
    </figure>
    <div className="max-h-56 overflow-auto rounded-lg border border-border">
      <table className="w-full text-left text-sm"><caption className="p-2 text-left">Exact replay samples</caption>
        <thead><tr><th scope="col" className="p-2">Source time (ms)</th><th scope="col" className="p-2">Value ({replay.channels[selected].unit_ucum})</th></tr></thead>
        <tbody>{segments.flat().map((point) => <tr key={point.source_ms} className="border-t border-border">
          <td className="p-2">{point.source_ms}</td><td className="p-2">{point.value.toFixed(4)}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </div>;
}

/** Account-keyed, non-actuating observation surface over existing owner authorities. */
export function ObservationWorkspace() {
  const [replay, setReplay] = useState<ObservationReplay | null>(null);
  const [observations, setObservations] = useState<Observation[]>([]);
  const [consents, setConsents] = useState<HealthDataConsent[]>([]);
  const [loading, setLoading] = useState(true);
  const [privateLoadFailed, setPrivateLoadFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState("");
  const [deleteConfirmed, setDeleteConfirmed] = useState(false);
  const replayRequest = useRef(0);

  useEffect(() => {
    let current = true;
    Promise.all([api.healthObservations(), api.healthConsents()])
      .then(([stored, permissions]) => {
        if (!current) return;
        setObservations(stored.observations);
        setConsents(permissions.consents);
      })
      .catch((reason: unknown) => {
        if (current) {
          setPrivateLoadFailed(true);
          setError(reason instanceof Error ? reason.message : "Private observations unavailable");
        }
      })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; replayRequest.current += 1; };
  }, []);

  async function refreshPrivate() {
    const [stored, permissions] = await Promise.all([api.healthObservations(), api.healthConsents()]);
    setObservations(stored.observations);
    setConsents(permissions.consents);
  }

  async function startReplay() {
    const request = ++replayRequest.current;
    setReplay(null);
    setBusy("replay");
    setError(null);
    try {
      const result = await api.bioObservationReplay();
      if (request === replayRequest.current) setReplay(result);
    } catch (reason: unknown) {
      if (request === replayRequest.current) setError(reason instanceof Error ? reason.message : "Replay unavailable");
    } finally {
      if (request === replayRequest.current) setBusy(null);
    }
  }

  function disconnectReplay() {
    replayRequest.current += 1;
    setReplay(null);
    setBusy(null);
    setNotice("Synthetic replay cleared from this browser view. No sample was stored by this workspace.");
  }

  async function withdraw(id: string) {
    setBusy(`consent:${id}`);
    setError(null);
    try {
      const result = await api.withdrawHealthConsent(id);
      await refreshPrivate();
      setNotice(`Future imports stopped. ${result.existing_observations_kept} existing observations remain until separately deleted.`);
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : "Consent withdrawal failed");
    } finally { setBusy(null); }
  }

  async function remove() {
    if (!deleteConfirmed || !deleteId) return;
    setBusy("delete");
    setError(null);
    try {
      await api.deleteObservation(deleteId);
      await refreshPrivate();
      setDeleteId("");
      setDeleteConfirmed(false);
      setNotice("Selected observation deleted from its owning store.");
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : "Observation deletion failed");
    } finally { setBusy(null); }
  }

  async function download() {
    setBusy("export");
    setError(null);
    try {
      const blob = await api.downloadPrivacyExport("machine");
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "fluctara-personal-data.json";
      anchor.click();
      URL.revokeObjectURL(url);
      setNotice("Account data export downloaded. It may include more than observations.");
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : "Account export failed");
    } finally { setBusy(null); }
  }

  return <section aria-label="Private observation workspace" className="mt-6 space-y-5">
    <div className="rounded-xl border border-border bg-surface p-5">
      <h2 className="text-lg font-semibold">Acquisition observation</h2>
      <p className="mt-2 text-sm text-muted">No connected, qualified sensor is available here. The optional
        replay below is a fixed, non-human 8 Hz EDF example; it is not your EEG, a live device or a clinical result.</p>
      <div className="mt-4 flex flex-wrap gap-3">
        <button type="button" disabled={busy === "replay"} onClick={() => void startReplay()}
          className="min-h-11 rounded-lg border border-border px-4 focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50">
          {replay ? "Restart synthetic replay" : "Load synthetic replay"}
        </button>
        {replay || busy === "replay" ? <button type="button" onClick={disconnectReplay}
          className="min-h-11 rounded-lg border border-border px-4 focus-visible:outline-2 focus-visible:outline-accent">Disconnect replay</button> : null}
      </div>
      {busy === "replay" ? <p role="status" className="mt-3">Reading exact source frames…</p> : null}
      {replay ? <>
        <p className="mt-3 text-sm">Source: synthetic EDF · {replay.sample_rate_hz} Hz · {replay.frames.length} frames ·
          source uncertainty {replay.source_uncertainty_ns} ns (declared), arrival uncertainty unmeasured ·
          acquisition time unavailable · replayed on request · no server retention.</p>
        <p className="mt-1 text-xs text-muted">Source digest <code className="break-all">{replay.source_digest}</code></p>
        <details className="mt-3 rounded-lg border border-border p-3 text-sm">
          <summary className="cursor-pointer font-medium">Frame timing and quality flags</summary>
          <p className="mt-2 text-muted">Synthetic source ticks and host-monotonic arrival ticks have different
            clock domains; subtracting them does not establish latency. A contiguous flag does not prove a physical sensor.</p>
          <div className="mt-2 overflow-x-auto"><table className="w-full text-left">
            <thead><tr><th scope="col" className="p-2">Sequence</th><th scope="col" className="p-2">Source tick (ns)</th>
              <th scope="col" className="p-2">Arrival tick (ns)</th><th scope="col" className="p-2">Continuity</th>
              <th scope="col" className="p-2">Quality flags</th><th scope="col" className="p-2">Missing spans</th></tr></thead>
            <tbody>{replay.frames.map((frame) => <tr key={`${frame.source_epoch_id}:${frame.sequence}`} className="border-t border-border">
              <th scope="row" className="p-2">{frame.sequence}</th><td className="p-2">{frame.source_ticks_ns}</td>
              <td className="p-2">{frame.arrival_ticks_ns}</td><td className="p-2">{frame.state}</td>
              <td className="p-2">{frame.quality_codes.join(", ") || "none recorded"}</td>
              <td className="p-2">{frame.missing_spans.map(([offset, length]) => `${offset}+${length}`).join(", ") || "none recorded"}</td>
            </tr>)}</tbody>
          </table></div>
        </details>
        <ReplayTrace replay={replay} />
      </> : <p className="mt-3 text-sm text-muted">Disconnected: no signal trace is shown.</p>}
    </div>
    <div className="rounded-xl border border-border bg-surface p-5">
      <h2 className="text-lg font-semibold">Your retained observations</h2>
      <p className="mt-1 text-sm text-muted">Read from your existing protected health-data store; these are
        separate from the synthetic replay. Withdrawing import consent stops future imports, not older rows.</p>
      {loading ? <p role="status" className="mt-3">Loading private records…</p> : null}
      {!loading && !privateLoadFailed && observations.length === 0 ? <p className="mt-3 text-sm">No retained observations found.</p> : null}
      {observations.length ? <div className="mt-3 max-h-72 overflow-auto"><table className="w-full text-left text-sm">
        <thead><tr><th scope="col" className="p-2">Type</th><th scope="col" className="p-2">Value</th>
          <th scope="col" className="p-2">Recorded</th><th scope="col" className="p-2">Source</th></tr></thead>
        <tbody>{observations.map((item) => <tr key={item.id} className="border-t border-border">
          <th scope="row" className="p-2">{item.type}</th>
          <td className="p-2">{item.value === null ? "unavailable" : `${item.value} ${item.unit}`}</td>
          <td className="p-2">{item.started_at}</td><td className="p-2">{item.provenance}; {item.source}</td>
        </tr>)}</tbody>
      </table></div> : null}
      {observations.length === 100 ? <p className="mt-2 text-sm text-muted">Showing the latest 100 records;
        older records may exist. Use the account export or privacy controls for your full data.</p> : null}
      <h3 className="mt-5 font-medium">Import consent</h3>
      {consents.length === 0 && !privateLoadFailed ? <p className="mt-2 text-sm">No import consent recorded.</p> : null}
      {consents.length > 0 ? <ul className="mt-2 space-y-2">
        {consents.map((item) => <li key={item.id} className="flex flex-wrap items-center gap-2 text-sm">
          <span>{item.source}: {item.scope.join(", ")} — {item.revoked_at ? "withdrawn" : "active"}</span>
          {!item.revoked_at ? <button type="button" disabled={busy !== null} onClick={() => void withdraw(item.id)}
            className="min-h-11 rounded-lg border border-border px-3 underline disabled:opacity-50">Withdraw future imports</button> : null}
        </li>)}
      </ul> : null}
      <div className="mt-5 flex flex-wrap gap-3">
        <button type="button" disabled={busy !== null} onClick={() => void download()}
          className="min-h-11 rounded-lg border border-border px-4 underline disabled:opacity-50">Download my account data</button>
        <Link href="/privacy" className="min-h-11 content-center underline">Full privacy and account erasure controls</Link>
      </div>
      {observations.some((item) => !item.projected_from) ? <div className="mt-4 space-y-3 rounded-lg border border-amber-500/50 p-3">
        <label className="flex flex-col gap-1 text-sm">Delete one retained observation
          <select value={deleteId} onChange={(event) => { setDeleteId(event.target.value); setDeleteConfirmed(false); }}
            className="min-h-11 rounded-lg border border-border bg-surface px-3">
            <option value="">Choose a record</option>
            {observations.filter((item) => !item.projected_from).map((item) =>
              <option key={item.id} value={item.id}>{item.type} · {item.started_at} · {item.id}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={deleteConfirmed}
          onChange={(event) => setDeleteConfirmed(event.target.checked)} />I understand this deletes the selected record.</label>
        <button type="button" disabled={!deleteId || !deleteConfirmed || busy !== null} onClick={() => void remove()}
          className="min-h-11 rounded-lg border border-amber-500 px-4 disabled:opacity-50">Delete selected observation</button>
      </div> : null}
    </div>
    {error ? <p role="alert" className="rounded-lg border border-red-500/50 p-3 text-sm">{error}</p> : null}
    {notice ? <p role="status" className="text-sm">{notice}</p> : null}
  </section>;
}
