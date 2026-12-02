// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Reported journal

import Link from "next/link";
import { useState } from "react";
import type { Messages } from "@/lib/sleep/messages";
import { useWorkspace } from "./useWorkspace";
import { SleepRecords } from "./SleepRecords";
import { DreamJournal } from "./DreamJournal";
import { ClockPreferences } from "./ClockPreferences";
import { SleepAudioAndTmr } from "./SleepAudioAndTmr";

/** Compose the full recording workflow; mounted account changes discard every private view. */
export function Workspace({ account, m }: {
  /** Actual authenticated page identity. */ account: string;
  /** Current complete translated labels. */ m: Messages;
}) {
  const w = useWorkspace(account), [exportFailed, setExportFailed] = useState(false);
  const run = (action: Parameters<typeof w.run>[0]) => { void w.run(action); };
  return <div className="space-y-6">
    <section className="space-y-3 rounded-xl border border-border bg-surface p-5">
      {w.busy && <p role="status">{w.busy === "load" ? m.loading : m.busy}</p>}
      {w.notice && <p role="status">{m[w.notice]}</p>}{w.error && <p role="alert">{m[w.error]}</p>}
      {w.uncertain && <div className="space-y-3"><p role="alert">{m.uncertain}</p>
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={w.reviewed} disabled={!w.readReady || !!w.busy} onChange={(event) => w.setReviewed(event.target.checked)} />{m.acknowledge}</label>
      </div>}
      <div className="flex flex-wrap gap-3"><button type="button" className="min-h-11 rounded border border-border px-4" disabled={!!w.busy} onClick={() => run({ kind: "load" })}>{m.refresh}</button>
        {w.busy && <button type="button" className="min-h-11 rounded border border-border px-4" onClick={w.cancel}>{m.cancel}</button>}
      </div><p className="text-sm text-muted">{m.limit}</p>
    </section>
    <p className="text-sm text-muted">{m.privacyNote} <Link href="/privacy" className="inline-flex min-h-11 items-center text-accent underline">{m.privacy}</Link></p>
    {w.data && <>
      <SleepRecords rows={w.data.sleep} value={w.sleep} catalogue={w.data.catalogue} m={m} busy={!!w.busy} disabled={w.writeDisabled} run={run} />
      <DreamJournal rows={w.data.dreams} value={w.dream} receipt={w.receipt} m={m} busy={!!w.busy} disabled={w.writeDisabled} run={run} choose={w.chooseDream} />
      <ClockPreferences value={w.profile} rule={w.rule} m={m} busy={!!w.busy} disabled={w.writeDisabled} run={run} />
      <SleepAudioAndTmr account={account} m={m} />
      <section className="space-y-3 rounded-xl border border-border bg-surface p-5"><p>{m.exportNote}</p>
        <button type="button" className="block min-h-11 w-full rounded border border-border px-4 py-2" disabled={!!w.busy || !!w.error || w.uncertain} onClick={() => {
          let url: string | undefined;
          try {
            const blob = new Blob([JSON.stringify({ schema_version: "reported-sleep-journal.v1", account, record_limit: 100, ...w.data }, null, 2)], { type: "application/json" });
            url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = "fluctara-sleep-journal.json"; link.click(); setExportFailed(false);
          } catch { setExportFailed(true); } finally { if (url !== undefined) URL.revokeObjectURL(url); }
        }}>{m.export}</button>{exportFailed && <p role="alert">{m.exportFailed}</p>}
      </section>
    </>}
  </div>;
}
