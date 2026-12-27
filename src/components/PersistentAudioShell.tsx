// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Bar that keeps the playing session's title, time and controls in view on every page
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { commandAudioSession, useActiveAudioSession } from "@/lib/audio-session-bus";
import { canKeepScreenOn, keepScreenOn } from "@/lib/screen-wake-lock";
import { useActiveSharedAudioSource } from "@/lib/shared-audio-player";

const noSubscription = () => () => {};

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function clock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(rest)}` : `${minutes}:${pad(rest)}`;
}

/**
 * Show the session that holds the shared controls, with pause, stop and an opt-in screen lock.
 *
 * The bar renders nothing while no session plays. A session that keeps playing after its page
 * is left links back to that page from everywhere else. "Keep screen on" applies to the current
 * session only, holds the screen only while it plays, and is asked for again after the page
 * returns from the background.
 */
export function PersistentAudioShell() {
  const session = useActiveAudioSession();
  const activeAudioSource = useActiveSharedAudioSource();
  const pathname = usePathname();
  const wakeLockAvailable = useSyncExternalStore(noSubscription, () => canKeepScreenOn(navigator), () => false);
  const [keepOnFor, setKeepOnFor] = useState<number | null>(null);
  const [refusedFor, setRefusedFor] = useState<number | null>(null);
  const sessionId = session?.id ?? null;
  const keepOn = sessionId !== null && keepOnFor === sessionId;
  const holdScreen = keepOn && session?.view.playing === true;

  useEffect(() => {
    if (!holdScreen) return;
    return keepScreenOn(navigator, document, (state) => setRefusedFor(state === "refused" ? sessionId : null));
  }, [holdScreen, sessionId]);

  if (session === null) return null;
  const { id, view, canPlay, href } = session;
  const time = view.durationS > 0 ? `${clock(view.positionS)} / ${clock(view.durationS)}` : clock(view.positionS);

  return (
    <section
      lang="en"
      aria-label="Now playing"
      className="sticky bottom-0 z-30 border-t border-border bg-surface px-4 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]"
    >
      <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-x-3 gap-y-1">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-foreground">{view.title}</p>
          <p className="font-mono text-xs text-muted">
            {time}
            {view.playing ? "" : " · Paused"}
          </p>
        </div>
        {canPlay && (
          <button
            type="button"
            onClick={() => commandAudioSession(id, view.playing ? "pause" : "play")}
            className="min-h-[44px] rounded-full border border-border bg-surface-2 px-4 text-sm text-foreground"
          >
            {view.playing ? "Pause" : "Resume"}
          </button>
        )}
        {activeAudioSource !== null && pathname !== "/cymatics" && (
          <Link
            href="/cymatics"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3.5 text-xs font-medium text-emerald-300"
          >
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-emerald-400" />
            Live cymatics
          </Link>
        )}
        {href !== null && href !== pathname && (
          <Link
            href={href}
            className="inline-flex min-h-[44px] items-center rounded-full border border-border px-4 text-sm text-foreground"
          >
            Open session
          </Link>
        )}
        <button
          type="button"
          onClick={() => commandAudioSession(id, "stop")}
          className="min-h-[44px] rounded-full bg-gradient-to-r from-accent to-accent-2 px-4 text-sm font-medium text-white"
        >
          Stop
        </button>
        {wakeLockAvailable && (
          <label className="flex min-h-[44px] items-center gap-2 text-xs text-muted">
            <input
              type="checkbox"
              checked={keepOn}
              onChange={(event) => setKeepOnFor(event.target.checked ? id : null)}
              className="h-5 w-5 shrink-0 accent-accent"
            />
            <span>Keep screen on</span>
          </label>
        )}
      </div>
      {keepOn && refusedFor === id && (
        <p role="status" className="mx-auto mt-1 max-w-3xl text-xs text-amber-400">
          The browser did not keep the screen on, for example because of battery saving.
        </p>
      )}
    </section>
  );
}
