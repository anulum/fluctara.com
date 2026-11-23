// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Room chat panel for /session/together
"use client";

import { useState, type FormEvent } from "react";
import type { TogetherMessages } from "@/lib/together/messages";

/** One chat entry shown in the collective room log. */
export interface TogetherChatEntry {
  /** Stable local identifier for list rendering. */
  readonly id: string;
  /** Account identifier of the sender. */
  readonly userId: string;
  /** Display name resolved from the room roster at receive time. */
  readonly senderName: string;
  /** Plain-text message body. */
  readonly text: string;
}

/** Props for the collective room chat panel. */
export interface RoomChatPanelProps {
  /** Ordered list of messages received in the active room. */
  entries: readonly TogetherChatEntry[];
  /** True while the user may send messages (connected and room not ended). */
  canSend: boolean;
  /** Callback invoked with a non-empty trimmed message. */
  onSend: (text: string) => void;
  /** Localised UI strings. */
  messages: TogetherMessages;
}

/**
 * Render the room message log and a short message composer.
 *
 * @param props Chat entries, send availability, send handler and localised labels.
 * @returns The room chat section.
 */
export function RoomChatPanel({
  entries,
  canSend,
  onSend,
  messages: m,
}: RoomChatPanelProps) {
  const [draft, setDraft] = useState("");

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text || !canSend) return;
    onSend(text);
    setDraft("");
  };

  return (
    <section
      aria-label={m.chatHeading}
      className="rounded-xl border border-border bg-surface p-4 space-y-3"
    >
      <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
        {m.chatHeading}
      </h3>
      {entries.length === 0 ? (
        <p className="text-sm text-muted">{m.noChatYet}</p>
      ) : (
        <ul className="max-h-48 space-y-2 overflow-y-auto text-sm">
          {entries.map((entry) => (
            <li key={entry.id} className="rounded-lg border border-border/60 px-3 py-2">
              <span className="font-medium">{entry.senderName}:</span>{" "}
              <span>{entry.text}</span>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={handleSubmit} className="flex gap-2">
        <input
          type="text"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={m.chatPlaceholder}
          aria-label={m.chatPlaceholder}
          disabled={!canSend}
          maxLength={400}
          className="min-h-11 flex-1 rounded-lg border border-border bg-background px-3 text-sm"
        />
        <button
          type="submit"
          disabled={!canSend || draft.trim().length === 0}
          className="min-h-11 rounded-lg border border-border px-4 text-sm font-medium hover:border-accent disabled:opacity-50"
        >
          {m.chatSend}
        </button>
      </form>
    </section>
  );
}
