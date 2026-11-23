// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Host controls, host-only join code, friend invite, and participant leave
"use client";

import { useEffect, useState, type FocusEvent, type FormEvent } from "react";
import type { TogetherRoomStatus } from "@/lib/together/clock";
import type { TogetherMessages } from "@/lib/together/messages";

/** Minimum host-selectable synchronised start countdown in seconds. */
export const MIN_LEAD_SECONDS = 2;

/** Maximum host-selectable synchronised start countdown in seconds. */
export const MAX_LEAD_SECONDS = 30;

/** Default synchronised start countdown in seconds. */
export const DEFAULT_LEAD_SECONDS = 5;

/** Milliseconds before an unconfirmed inline destructive action disarms itself. */
export const CONFIRM_RESET_MS = 8_000;

/** Props for the collective room action controls and host-only sharing/invite panels. */
export interface HostRoomControlsProps {
  /** True when the signed-in account hosts this room. */
  isHost: boolean;
  /** Six-character join code (server supplies this to the host only; `null` for others). */
  joinCode: string | null;
  /** Current room lifecycle state. */
  status: TogetherRoomStatus;
  /** Confirmed friend account identifiers available to invite. */
  friends: readonly string[];
  /** True while a room mutation is in flight. */
  busy: boolean;
  /** Start the waiting room with `leadSeconds` countdown (2–30). */
  onStart: (leadSeconds: number) => void;
  /** Pause the active room. */
  onPause: () => void;
  /** Resume the paused room. */
  onResume: () => void;
  /** End the room for every participant (host only). */
  onEnd: () => void;
  /** Leave the room (host leaving ends it; participant leaving frees only their seat). */
  onLeave: () => void;
  /** Invite a confirmed friend into the open room (host only). */
  onInvite: (friendId: string) => Promise<boolean>;
  /** Return to the lobby after a room has ended. */
  onBackToLobby: () => void;
  /** Delete a waiting or ended room whole (host only). */
  onDelete?: () => void;
  /** Localised UI strings. */
  messages: TogetherMessages;
}

/**
 * Render host-only join code, friend invitation form, playback transport controls,
 * and the participant leave action.
 *
 * Non-host members never see the join code, invite form or start/pause/end buttons.
 *
 * @param props Role flags, join code, lifecycle state, friend list and callbacks.
 * @returns The room controls section.
 */
export function HostRoomControls({
  isHost,
  joinCode,
  status,
  friends,
  busy,
  onStart,
  onPause,
  onResume,
  onEnd,
  onLeave,
  onInvite,
  onBackToLobby,
  onDelete,
  messages: m,
}: HostRoomControlsProps) {
  const [leadSeconds, setLeadSeconds] = useState(DEFAULT_LEAD_SECONDS);
  const [selectedFriend, setSelectedFriend] = useState("");
  const [copied, setCopied] = useState(false);
  const [inviteSent, setInviteSent] = useState(false);
  const [confirmDeleteStatus, setConfirmDeleteStatus] = useState<TogetherRoomStatus | null>(null);

  const confirmDelete = confirmDeleteStatus === status;
  const effectiveFriend = selectedFriend || friends[0] || "";

  useEffect(() => {
    if (!confirmDelete) return;
    const timer = window.setTimeout(() => setConfirmDeleteStatus(null), CONFIRM_RESET_MS);
    return () => window.clearTimeout(timer);
  }, [confirmDelete]);

  const handleConfirmBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setConfirmDeleteStatus(null);
    }
  };

  const handleCopy = () => {
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(joinCode!).then(
        () => setCopied(true),
        () => setCopied(false),
      );
    }
  };

  const handleInvite = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setInviteSent(false);
    void onInvite(effectiveFriend).then((ok) => {
      if (ok) setInviteSent(true);
    });
  };

  const handleStart = () => {
    const clamped = Math.min(MAX_LEAD_SECONDS, Math.max(MIN_LEAD_SECONDS, Math.round(leadSeconds)));
    onStart(clamped);
  };

  return (
    <section className="rounded-xl border border-border bg-surface p-4 space-y-4">
      {isHost && joinCode && status !== "ended" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/70 p-3">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted">{m.hostJoinCodeLabel}</p>
            <p data-testid="host-join-code" className="mt-0.5 font-mono text-xl tracking-widest">
              {joinCode}
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopy}
            className="min-h-11 rounded-lg border border-border px-4 text-sm font-medium hover:border-accent"
          >
            {copied ? m.codeCopied : m.copyCode}
          </button>
        </div>
      )}

      {isHost && status !== "ended" && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
            {m.inviteFriendHeading}
          </h3>
          {friends.length === 0 ? (
            <p className="text-sm text-muted">{m.noFriendsYet}</p>
          ) : (
            <form onSubmit={handleInvite} className="flex flex-wrap items-end gap-2">
              <label className="flex flex-1 flex-col gap-1 text-xs text-muted">
                <span>{m.inviteFriendLabel}</span>
                <select
                  value={effectiveFriend}
                  onChange={(event) => {
                    setSelectedFriend(event.target.value);
                    setInviteSent(false);
                  }}
                  aria-label={m.inviteFriendLabel}
                  className="min-h-11 rounded-lg border border-border bg-background px-3 text-sm text-foreground"
                >
                  {friends.map((friendId) => (
                    <option key={friendId} value={friendId}>
                      {friendId}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="submit"
                disabled={busy}
                className="min-h-11 rounded-lg border border-border px-4 text-sm font-medium hover:border-accent disabled:opacity-50"
              >
                {m.inviteButton}
              </button>
            </form>
          )}
          {inviteSent && (
            <p role="status" className="text-xs text-accent">
              {m.invitationSent}
            </p>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-end gap-3">
        {isHost && status === "waiting" && (
          <>
            <label className="flex flex-col gap-1 text-xs text-muted">
              <span>{m.leadSecondsLabel}</span>
              <input
                type="number"
                min={MIN_LEAD_SECONDS}
                max={MAX_LEAD_SECONDS}
                value={leadSeconds}
                onChange={(event) => setLeadSeconds(Number(event.target.value))}
                aria-label={m.leadSecondsLabel}
                className="min-h-11 w-24 rounded-lg border border-border bg-background px-3 text-sm text-foreground"
              />
            </label>
            <button
              type="button"
              disabled={busy}
              onClick={handleStart}
              className="min-h-11 rounded-lg bg-accent px-5 text-sm font-medium text-background disabled:opacity-50"
            >
              {m.startButton}
            </button>
          </>
        )}

        {isHost && status === "active" && (
          <button
            type="button"
            disabled={busy}
            onClick={onPause}
            className="min-h-11 rounded-lg border border-border px-4 text-sm font-medium hover:border-accent disabled:opacity-50"
          >
            {m.pauseButton}
          </button>
        )}

        {isHost && status === "paused" && (
          <button
            type="button"
            disabled={busy}
            onClick={onResume}
            className="min-h-11 rounded-lg bg-accent px-5 text-sm font-medium text-background disabled:opacity-50"
          >
            {m.resumeButton}
          </button>
        )}

        {isHost && status !== "ended" && (
          <button
            type="button"
            disabled={busy}
            onClick={onEnd}
            className="min-h-11 rounded-lg border border-red-500/40 px-4 text-sm font-medium text-red-400 hover:border-red-400 disabled:opacity-50"
          >
            {m.endButton}
          </button>
        )}

        {isHost && onDelete && (status === "waiting" || status === "ended") && (
          confirmDelete ? (
            <div className="flex flex-wrap items-center gap-2" onBlur={handleConfirmBlur}>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setConfirmDeleteStatus(null);
                  onDelete();
                }}
                className="min-h-11 rounded-lg bg-red-600 px-4 text-sm font-medium text-white hover:bg-red-500 disabled:opacity-50"
              >
                {m.deleteRoomConfirmButton}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmDeleteStatus(null)}
                className="min-h-11 rounded-lg border border-border px-4 text-sm font-medium text-muted hover:border-accent hover:text-foreground disabled:opacity-50"
              >
                {m.cancelActionButton}
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmDeleteStatus(status)}
              className="min-h-11 rounded-lg border border-red-500/40 px-4 text-sm font-medium text-red-400 hover:border-red-400 disabled:opacity-50"
            >
              {m.deleteRoomButton}
            </button>
          )
        )}

        {status !== "ended" ? (
          <button
            type="button"
            disabled={busy}
            onClick={onLeave}
            className="min-h-11 rounded-lg border border-border px-4 text-sm font-medium text-muted hover:border-accent hover:text-foreground disabled:opacity-50"
          >
            {m.leaveButton}
          </button>
        ) : (
          <button
            type="button"
            onClick={onBackToLobby}
            className="min-h-11 rounded-lg bg-accent px-5 text-sm font-medium text-background"
          >
            {m.backToLobby}
          </button>
        )}
      </div>
    </section>
  );
}
