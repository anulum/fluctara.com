// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Collective room participant list (presence only; no body or share controls)
"use client";

import type { TogetherMessages } from "@/lib/together/messages";

/** Presence-only participant summary rendered in the collective lobby and active room. */
export interface RoomMemberItem {
  /** Account identifier. */
  readonly userId: string;
  /** Name shown to room members. */
  readonly displayName: string;
}

/** Props for the presence-only participant roster card. */
export interface ParticipantsCardProps {
  /** Seated participants in the room. */
  participants: readonly RoomMemberItem[];
  /** Maximum room capacity (2–10). */
  maxParticipants: number;
  /** Account identifier of the room host. */
  hostUserId: string;
  /** Account identifier of the signed-in viewer. */
  currentUserId: string;
  /** Localised UI strings. */
  messages: TogetherMessages;
}

/**
 * Render the seated participants of a collective room (presence only).
 *
 * Intentionally displays no biometric score and no sharing-scope selector.
 *
 * @param props Seated participants, room capacity, host/viewer ids and localised labels.
 * @returns The participants card section.
 */
export function ParticipantsCard({
  participants,
  maxParticipants,
  hostUserId,
  currentUserId,
  messages: m,
}: ParticipantsCardProps) {
  return (
    <section
      aria-label={m.participantsHeading}
      className="rounded-xl border border-border bg-surface p-4 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
          {m.participantsHeading}
        </h3>
        <span className="font-mono text-xs text-muted">
          {participants.length} / {maxParticipants}
        </span>
      </div>
      <ul className="space-y-2 text-sm">
        {participants.map((member) => (
          <li
            key={member.userId}
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 px-3 py-2"
          >
            <span className="font-medium">{member.displayName}</span>
            <span className="flex items-center gap-2 text-xs text-muted">
              {member.userId === hostUserId && (
                <span className="rounded-full border border-border px-2 py-0.5">
                  {m.hostBadge}
                </span>
              )}
              {member.userId === currentUserId && (
                <span className="rounded-full border border-accent/50 px-2 py-0.5 text-accent">
                  {m.youBadge}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
