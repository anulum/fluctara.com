// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Account time-zone setting
"use client";

import { useState } from "react";
import { currentCachedUserId, refreshCachedAccount, updateCachedPreferences, useAuth } from "@/lib/auth";
import { useMessages } from "@/lib/i18n";
import { sameSessionLineage, sessionEpoch } from "@/lib/session-transition";
import {
  accountTimeZone,
  beginExplicitTimeZoneWrite,
  browserTimeZone,
  enqueueExplicitTimeZoneSave,
  isCurrentTimeZoneWrite,
  timeZoneChoices,
} from "@/lib/account-time-zone";

/**
 * Shows and changes the account's IANA time zone, which ARSIS uses for local time.
 *
 * The select shows the account's stored zone (or the browser's before one is stored) until
 * the listener picks another; a saved zone is mirrored into the cached account, so it is
 * what this and every later view shows.
 */
export function TimeZoneSetting() {
  const { user } = useAuth();
  const messages = useMessages();
  const currentUserId = user?.id ?? null;
  const [trackedUserId, setTrackedUserId] = useState<string | null>(currentUserId);
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<"idle" | "saved" | "error">("idle");

  if (trackedUserId !== currentUserId) {
    setTrackedUserId(currentUserId);
    setDraft(null);
    setStatus("idle");
    setSaving(false);
  }

  const zone = draft ?? accountTimeZone(user) ?? browserTimeZone();

  async function save(): Promise<void> {
    if (saving) return;
    const capturedUserId = currentUserId;
    const capturedEpoch = sessionEpoch();
    const token = beginExplicitTimeZoneWrite();
    const ownsAction = (): boolean =>
      isCurrentTimeZoneWrite(token) &&
      sameSessionLineage(capturedEpoch) &&
      currentCachedUserId() === capturedUserId;

    setSaving(true);
    setStatus("idle");
    try {
      const result = await enqueueExplicitTimeZoneSave(zone, capturedUserId, token);
      if (result.discarded) {
        if (isCurrentTimeZoneWrite(token) && currentCachedUserId() === capturedUserId) {
          setDraft(null);
          refreshCachedAccount();
        }
        return;
      }
      if (!result.preferences || !ownsAction()) return;
      if (capturedUserId) updateCachedPreferences(capturedUserId, result.preferences);
      setDraft(null);
      setStatus("saved");
    } catch {
      if (ownsAction()) setStatus("error");
    } finally {
      if (currentCachedUserId() === capturedUserId) setSaving(false);
    }
  }

  return (
    <section className="mt-6 rounded-xl border border-border bg-surface p-4">
      <label className="block text-sm font-medium">
        {messages.language.timeZone}
        <select
          value={zone}
          disabled={saving}
          onChange={(event) => {
            setDraft(event.target.value);
            setStatus("idle");
          }}
          aria-label={messages.language.timeZone}
          className="mt-1 min-h-11 w-full rounded-lg border border-border bg-surface-2 px-3 py-2 text-foreground disabled:opacity-60"
        >
          {timeZoneChoices(zone).map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <p className="mt-1 text-xs text-muted">{messages.language.timeZoneHint}</p>
      <div className="mt-3 flex items-center gap-3">
        <button
          onClick={() => void save()}
          disabled={saving}
          className="min-h-11 rounded-full border border-border px-4 py-2 text-sm disabled:opacity-50"
        >
          {messages.language.timeZoneSave}
        </button>
        {status === "saved" && (
          <span role="status" className="text-sm text-accent">
            {messages.language.timeZoneSaved}
          </span>
        )}
        {status === "error" && (
          <span role="alert" className="text-sm text-red-400">
            {messages.language.timeZoneError}
          </span>
        )}
      </div>
    </section>
  );
}
