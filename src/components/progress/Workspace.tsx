// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Account lifetime and recoverable progress refresh
"use client";
import { useEffect, useState } from "react";
import { loadOverview } from "@/lib/progress/client";
import type { Overview } from "@/lib/progress/contracts";
import type { ProgressMessages } from "@/lib/progress/messages";
import { Results } from "./Results";

/** Own one authenticated account lifetime, clear old results on refresh and abort on exit. */
export function Workspace({ account, messages: m }: { account: string; messages: ProgressMessages }) {
  return <Reader key={account} account={account} messages={m} />;
}

/** A keyed read lifetime; initial and user-requested loading states require no cascading effect. */
function Reader({ account, messages: m }: { account: string; messages: ProgressMessages }) {
  const [refresh, setRefresh] = useState(0), [value, setValue] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true), [failed, setFailed] = useState(false);
  useEffect(() => {
    const control = new AbortController();
    void loadOverview(account, control.signal).then((result) => {
      if (!control.signal.aborted) setValue(result);
    }).catch(() => {
      if (!control.signal.aborted) setFailed(true);
    }).finally(() => {
      if (!control.signal.aborted) setLoading(false);
    });
    return () => control.abort();
  }, [account, refresh]);
  return <div className="space-y-4">
    <button type="button" disabled={loading} className="min-h-11 rounded-lg border border-border px-4" onClick={() => {
      setValue(null); setLoading(true); setFailed(false); setRefresh((n) => n + 1);
    }}>{m.refresh}</button>
    {loading && <p role="status">{m.loading}</p>}
    {failed && <p role="alert">{m.failed}</p>}
    {value && <Results value={value} messages={m} />}
  </div>;
}
