// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Reported journal

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BiometricChoiceRequired, onWithdrawal } from "@/lib/privacy-choice";
import { SleepClient } from "@/lib/sleep/client";
import type { ClockInput, ClockProfile, ClockSuggestion, CueReceipt, DreamRecord, Intent, Overview, SleepRecord, Stage } from "@/lib/sleep/contracts";

/** Frozen intent supplied by a visible journal control. */
export type Action =
  {
    /** Read all four saved owner/catalogue resources. */
    kind: "load";
  }
  |
  {
    /** Read the exact selected sleep document. */
    kind: "readSleep";
    /** Admitted owner document identifier. */
    id: string;
  }
  |
  {
    /** Create a new reported sleep document. */
    kind: "startSleep";
    /** Caller-declared target label, without stage detection. */
    stage: Stage;
  }
  |
  {
    /** Append a caller-reported stage event. */
    kind: "stage";
    /** Frozen owner document identifier. */
    id: string;
    /** Reported stage label. */
    stage: Stage;
    /** Finite declared minutes, inclusive 0..1440. */
    minutes: number;
  }
  |
  {
    /** Finish the selected reported document. */
    kind: "stopSleep";
    /** Frozen owner document identifier. */
    id: string;
  }
  |
  {
    /** Persist validated civil-clock declarations. */
    kind: "saveClock";
    /** Self-description and distinct HH:MM times. */
    value: ClockInput;
  }
  |
  {
    /** Inspect an editorial rule for a supplied civil hour. */
    kind: "recommend";
    /** Integer civil-clock hour, inclusive 0..23. */
    hour: number;
  }
  |
  {
    /** Create a new personal dream document. */
    kind: "startDream";
    /** Legacy-labelled intention, without efficacy or emitted output. */
    intent: Intent;
  }
  |
  {
    /** Record an intention without emitting a cue. */
    kind: "cue";
    /** Frozen owner dream identifier. */
    id: string;
  }
  |
  {
    /** Finish and freeze a personal dream document. */
    kind: "stopDream";
    /** Frozen owner dream identifier. */
    id: string;
    /** Complete narrative, at most 8000 Unicode code points. */
    narrative: string;
  };
/** One operation in progress; its write is confirmed before the journal is read again. */
interface Pending {
  action: Action;
  controller: AbortController;
  confirmed: boolean;
}

/** Own one mounted account's serial requests and uncertain-write readback workflow. */
export function useWorkspace(account: string) {
  const client = useMemo(() => new SleepClient(account), [account]);
  const active = useRef<Pending | null>(null);
  const selected = useRef<{ sleep: string | null; dream: string | null }>({ sleep: null, dream: null });
  const [data, setData] = useState<Overview | null>(null);
  const [profile, setProfile] = useState<ClockProfile | null>(null);
  const [sleep, setSleep] = useState<SleepRecord | null>(null), [dream, setDream] = useState<DreamRecord | null>(null);
  const [rule, setRule] = useState<ClockSuggestion | null>(null), [receipt, setReceipt] = useState<CueReceipt | null>(null);
  const [busy, setBusy] = useState<Action["kind"] | null>("load");
  const [notice, setNotice] = useState<"saved" | "refreshed" | "cancelled" | null>(null);
  const [error, setError] = useState<"failed" | "refreshFailed" | null>(null);
  const [uncertain, setUncertain] = useState(false), [readReady, setReadReady] = useState(false), [reviewed, setReviewed] = useState(false);
  /** Forget the selected records and any receipt that still identifies a dream. */
  const forgetSelection = useCallback(() => {
    selected.current = { sleep: null, dream: null };
    setSleep(null); setDream(null); setReceipt(null);
  }, []);
  /** Invalidate any outstanding report read before hiding the last admitted list and its drafts. */
  const clearReports = useCallback(() => {
    active.current?.controller.abort();
    active.current = null;
    forgetSelection();
    setData(previous => previous && { ...previous, reportsAllowed: false, sleep: [], dreams: [] });
    setBusy(null); setNotice(null); setError(null);
    setUncertain(false); setReadReady(false); setReviewed(false);
  }, [forgetSelection]);
  /** Replace only an admitted overview while retaining actual selected IDs. */
  const apply = useCallback((next: Overview) => {
    setData(next); setProfile(next.profile);
    if (!next.reportsAllowed) return forgetSelection();
    setSleep(next.sleep.find((row) => row.session_id === selected.current.sleep) ?? null);
    setDream(next.dreams.find((row) => row.session_id === selected.current.dream) ?? null);
  }, [forgetSelection]);
  /** A refused report was never accepted. A lost acknowledgement needs readback. */
  const handleFailure = useCallback((cause: unknown, write: boolean, { action, confirmed }: Pending) => {
    if (cause instanceof BiometricChoiceRequired) {
      clearReports();
      // A read of the whole journal names a refusal only when another part of it failed too.
      if (action.kind !== "load" && !confirmed) return;
      if (confirmed) setNotice("saved");
    }
    setError(confirmed ? "refreshFailed" : "failed");
    if (write && !confirmed) {
      setUncertain(true); setReadReady(false); setReviewed(false);
    }
  }, [clearReports]);
  /** Serialise one frozen intent; preserve confirmation separately from its later read lifetime. */
  const run = useCallback(async (action: Action) => {
    if (active.current) return;
    const controller = new AbortController(), pending: Pending = { action, controller, confirmed: false }; active.current = pending;
    setBusy(action.kind); setError(null); setNotice(null);
    const write = !["load", "readSleep", "recommend"].includes(action.kind);
    try {
      if (action.kind === "load") {
        const next = await client.load(controller.signal); controller.signal.throwIfAborted();
        apply(next); setReadReady(true); setReviewed(false); setNotice("refreshed");
      } else if (action.kind === "readSleep") {
        const next = await client.readSleep(action.id, controller.signal); controller.signal.throwIfAborted();
        selected.current.sleep = next.session_id; setSleep(next);
      } else if (action.kind === "recommend") {
        const next = await client.recommend(action.hour, controller.signal); controller.signal.throwIfAborted(); setRule(next);
      } else {
        if (action.kind === "startSleep" || action.kind === "stage" || action.kind === "stopSleep") {
          const next = action.kind === "startSleep" ? await client.startSleep(action.stage, controller.signal)
            : action.kind === "stage" ? await client.stage(action.id, action.stage, action.minutes, controller.signal)
              : await client.stopSleep(action.id, controller.signal);
          controller.signal.throwIfAborted(); selected.current.sleep = next.session_id; setSleep(next);
        } else if (action.kind === "startDream" || action.kind === "stopDream") {
          const next = action.kind === "startDream" ? await client.startDream(action.intent, controller.signal)
            : await client.stopDream(action.id, action.narrative, controller.signal);
          controller.signal.throwIfAborted(); selected.current.dream = next.session_id; setDream(next); setReceipt(null);
        } else if (action.kind === "cue") {
          const next = await client.cue(action.id, controller.signal); controller.signal.throwIfAborted(); setReceipt(next);
        } else {
          const saved = await client.saveClock(action.value, controller.signal); controller.signal.throwIfAborted();
          setProfile(saved); setRule(null);
        }
        pending.confirmed = true; setNotice("saved"); setUncertain(false); setReviewed(false);
        const next = await client.load(controller.signal); controller.signal.throwIfAborted(); apply(next);
      }
    } catch (cause) {
      if (!controller.signal.aborted) handleFailure(cause, write, pending);
    } finally {
      if (active.current?.controller === controller) { active.current = null; setBusy(null); }
    }
  }, [client, apply, handleFailure]);
  useEffect(() => onWithdrawal("PUR-BIOMETRIC", () => {
    clearReports();
    void run({ kind: "load" });
  }), [clearReports, run]);
  useEffect(() => {
    let mounted = true;
    queueMicrotask(() => { if (mounted) void run({ kind: "load" }); });
    return () => { mounted = false; active.current?.controller.abort(); active.current = null; };
  }, [run]);
  /** Abort only the waiting lifetime; this does not imply a server-side rollback. */
  const cancel = () => {
    const pending = active.current;
    if (!pending) return;
    pending.controller.abort(); active.current = null; setBusy(null); setNotice(pending.confirmed ? "saved" : "cancelled");
    setError(pending.confirmed ? "refreshFailed" : null);
    if (!pending.confirmed && !["load", "readSleep", "recommend"].includes(pending.action.kind)) { setUncertain(true); setReadReady(false); setReviewed(false); }
  };
  /** Select a loaded journal document; none is manufactured when it was not in the actual list. */
  const chooseDream = (row: DreamRecord) => {
    selected.current.dream = row.session_id; setDream(row); setReceipt(null);
  };
  return {
    /** Last admitted overview; a failed read may leave its lists stale. */ data,
    /** Confirmed saved clock profile, retained independently of list-refresh failure. */ profile,
    /** Selected admitted sleep document, or null when absent from the loaded list. */ sleep,
    /** Selected admitted personal journal, or null when no document is selected. */ dream,
    /** Last requested editorial rule; never calculated from an unsaved draft. */ rule,
    /** Latest recorded cue intention; emitted output remains false. */ receipt,
    /** Current serial operation, or null when the request owner is idle. */ busy,
    /** Visible confirmation, successful read or stopped-waiting notice. */ notice,
    /** Unconfirmed operation or failed refresh after a confirmed write. */ error,
    /** An unconfirmed sent write requires current readback and explicit acknowledgement. */ uncertain,
    /** Successful readback since the latest uncertain write. */ readReady,
    /** The caller explicitly acknowledged the uncertain write after readback. */ reviewed,
    /** Set deliberate acknowledgement; write admission also requires successful readback. */ setReviewed,
    run, cancel, chooseDream, clearReports,
    /** Export only a complete and confirmed read of this account. */
    downloadDisabled: !!busy || !!error || uncertain,
    /** Prevent writes during a request or before uncertainty readback and acknowledgement. */
    writeDisabled: !!busy || uncertain && !(readReady && reviewed),
  };
}
