// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Today's concealed session of a double-blind personal study
"use client";

import { failureText } from "@/lib/failure-text";
import { useEffect, useRef, useState } from "react";
import {
  experimentStudioApi,
  type PlaybackReceipt,
  type PlaybackTicket,
} from "@/lib/experiment-studio-api";

interface Props {
  studyId: string;
  periodIndex: number;
  onConfirmed: (receipt: PlaybackReceipt) => void;
}

/** Longest listening time a confirmation may claim, as the server accepts it. */
const MAX_LISTENED_SECONDS = 3_600;

/**
 * Play today's concealed session of a double-blind study and confirm it.
 *
 * The sound is a seamless 20 s loop that does not name its arm; the player repeats it and counts
 * the seconds actually played, including across loop restarts. The period's observation unlocks
 * once the playback is confirmed.
 */
export function BlindedPeriodPlayer({ studyId, periodIndex, onConfirmed }: Props) {
  const [session, setSession] = useState<{ ticket: PlaybackTicket; url: string } | null>(null);
  const [listened, setListened] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastPosition = useRef(0);
  const seeking = useRef(false);

  useEffect(() => () => {
    if (session) URL.revokeObjectURL(session.url);
  }, [session]);

  const load = async () => {
    setBusy(true);
    setError(null);
    try {
      const issued = await experimentStudioApi.playbackTicket(studyId, periodIndex);
      const sound = await experimentStudioApi.blindedAudio(studyId, periodIndex, issued.ticket_id);
      lastPosition.current = 0;
      seeking.current = false;
      setListened(0);
      setSession({ ticket: issued, url: URL.createObjectURL(sound) });
    } catch (cause) {
      setError(failureText(cause, "Could not load today's session"));
    } finally {
      setBusy(false);
    }
  };

  /** Add the time played since the last update; a loop restart counts from zero again. */
  const track = (position: number) => {
    // A seek can dispatch timeupdate before seeked, even with the audio paused.
    if (seeking.current) return;
    const step = position >= lastPosition.current ? position - lastPosition.current : position;
    lastPosition.current = position;
    setListened((total) => total + step);
  };

  const confirm = async (ticket: PlaybackTicket) => {
    setBusy(true);
    setError(null);
    try {
      const receipt = await experimentStudioApi.confirmPlayback(studyId, periodIndex, {
        ticket_id: ticket.ticket_id,
        listened_seconds: Math.min(MAX_LISTENED_SECONDS, Math.floor(listened)),
      });
      onConfirmed(receipt);
    } catch (cause) {
      setError(failureText(cause, "Could not confirm the session"));
    } finally {
      setBusy(false);
    }
  };

  const minutes = Math.floor(listened / 60);
  return (
    <section className="rounded-xl border border-accent/50 bg-surface p-5" aria-label="Today's blinded session">
      <h3 className="font-semibold">Today&apos;s session</h3>
      <p className="mt-1 text-sm text-muted">
        Condition concealed until the study ends. Play the session, then confirm it to record this period.
      </p>
      {error && <p role="alert" className="mt-3 text-sm text-red-400">{error}</p>}
      {!session ? (
        <button type="button" disabled={busy} onClick={() => void load()} className="mt-4 min-h-11 rounded-lg bg-accent px-5 font-medium text-white disabled:opacity-50">
          {busy ? "Preparing…" : "Load today's session"}
        </button>
      ) : (
        <div className="mt-4 space-y-3">
          <audio
            controls
            loop
            src={session.url}
            aria-label="Concealed session sound"
            onTimeUpdate={(event) => track(event.currentTarget.currentTime)}
            onSeeking={() => { seeking.current = true; }}
            onSeeked={(event) => {
              lastPosition.current = event.currentTarget.currentTime;
              seeking.current = false;
            }}
            className="w-full"
          />
          <p className="text-sm text-muted">
            Played {minutes} of {session.ticket.session_minutes} minutes
          </p>
          <button type="button" disabled={busy || listened < 1} onClick={() => void confirm(session.ticket)} className="min-h-11 rounded-lg border border-border px-5 disabled:opacity-50">
            Confirm today&apos;s session
          </button>
        </div>
      )}
    </section>
  );
}
