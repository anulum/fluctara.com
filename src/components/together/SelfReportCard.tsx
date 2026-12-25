// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Consent-first self-report (calm/alert 1–5) and check-in note card
"use client";

import { useState, type FormEvent } from "react";
import type { TogetherRoomStatus } from "@/lib/together/clock";
import type { RoomCheckInInput } from "@/lib/together/client";
import type { TogetherMessages } from "@/lib/together/messages";
import { SHARE_SCOPES, type ShareScope } from "./ParticipantsCard";

/** Discrete whole-number self-report scale accepted by the server (`1` to `5`). */
export const FEELING_SCALE = [1, 2, 3, 4, 5] as const;

/** Maximum trimmed check-in note length accepted by the server. */
export const MAX_CHECKIN_NOTE_LENGTH = 280;

/** Props for the self-report sharing, calm/alert scale and post-session check-in card. */
export interface SelfReportCardProps {
  /** Signed-in participant's active self-report sharing scope (`none` by default). */
  selfReportShare: ShareScope;
  /** Signed-in participant's latest calm rating (1–5), or `null`. */
  myCalm: number | null;
  /** Signed-in participant's latest alert rating (1–5), or `null`. */
  myAlert: number | null;
  /** Signed-in participant's stored check-in note, or `null`. */
  myNote: string | null;
  /** Released 0.5-point room calm band visible to this viewer, or `null`. */
  groupCalm: number | null;
  /** Released 0.5-point room alert band visible to this viewer, or `null`. */
  groupAlert: number | null;
  /** Current room lifecycle state. */
  roomStatus: TogetherRoomStatus;
  /** True while `/ws/group` is connected (enables live `feeling` updates before end). */
  connected: boolean;
  /** Change the signed-in participant's `self_report_share` scope. */
  onChangeSelfReportShare: (scope: ShareScope) => void;
  /** Send an in-session live `feeling` update (`calm` and/or `alert`, 1–5) over `/ws/group`. */
  onSendFeeling: (calm: number | null, alert: number | null) => void;
  /** Submit a REST check-in (`active`, `paused`, or `ended`). */
  onSubmitCheckIn: (input: RoomCheckInInput) => Promise<boolean>;
  /** Localised UI strings. */
  messages: TogetherMessages;
}

function scopeLabel(scope: ShareScope, m: TogetherMessages): string {
  if (scope === "aggregate") return m.scopeAggregateLabel;
  if (scope === "host") return m.scopeHostLabel;
  if (scope === "room") return m.scopeRoomLabel;
  return m.scopeNoneLabel;
}

function formatHalfBand(value: number | null): string {
  return value !== null ? `${value.toFixed(1)} / 5` : "—";
}

/**
 * Render independent self-report sharing controls (no biometric choice required),
 * discrete 1–5 calm/alert selectors, released 0.5-point room feeling bands, and
 * the active/paused/post-session check-in form with a host-only note (max 280 chars).
 *
 * @param props Current self-report values, room bands, lifecycle status and callbacks.
 * @returns The self-report and check-in section.
 */
export function SelfReportCard({
  selfReportShare,
  myCalm,
  myAlert,
  myNote,
  groupCalm,
  groupAlert,
  roomStatus,
  connected,
  onChangeSelfReportShare,
  onSendFeeling,
  onSubmitCheckIn,
  messages: m,
}: SelfReportCardProps) {
  const [draftCalm, setDraftCalm] = useState<number | null>(null);
  const [draftAlert, setDraftAlert] = useState<number | null>(null);
  const [noteDraft, setNoteDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const effectiveCalm = draftCalm ?? myCalm;
  const effectiveAlert = draftAlert ?? myAlert;
  const effectiveNote = noteDraft ?? myNote ?? "";
  const canLiveFeeling = connected && roomStatus !== "ended";
  const canCheckIn = roomStatus !== "waiting";

  const pickCalm = (value: number) => {
    setDraftCalm(value);
    setSaved(false);
    if (canLiveFeeling) {
      onSendFeeling(value, null);
    }
  };

  const pickAlert = (value: number) => {
    setDraftAlert(value);
    setSaved(false);
    if (canLiveFeeling) {
      onSendFeeling(null, value);
    }
  };

  const handleCheckIn = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const payload: { calm?: number; alert?: number; note?: string } = {};
    if (effectiveCalm !== null) payload.calm = effectiveCalm;
    if (effectiveAlert !== null) payload.alert = effectiveAlert;
    if (noteDraft !== null || effectiveNote.trim().length > 0) {
      payload.note = effectiveNote.trim();
    }
    if (payload.calm === undefined && payload.alert === undefined && payload.note === undefined) {
      return;
    }
    setSaving(true);
    setSaved(false);
    void onSubmitCheckIn(payload)
      .then((ok) => {
        if (ok) {
          setSaved(true);
          setDraftCalm(null);
          setDraftAlert(null);
          setNoteDraft(null);
        }
      })
      .finally(() => {
        setSaving(false);
      });
  };

  return (
    <section
      aria-label={m.selfReportHeading}
      className="rounded-xl border border-border bg-surface p-4 space-y-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
          {m.selfReportHeading}
        </h3>
        <div className="flex flex-wrap gap-4 text-xs text-muted">
          <span>
            {m.roomCalmBandLabel}:{" "}
            <span data-testid="together-calm-band" className="font-mono text-sm font-semibold text-foreground">
              {formatHalfBand(groupCalm)}
            </span>
          </span>
          <span>
            {m.roomAlertBandLabel}:{" "}
            <span data-testid="together-alert-band" className="font-mono text-sm font-semibold text-foreground">
              {formatHalfBand(groupAlert)}
            </span>
          </span>
        </div>
      </div>

      <p className="text-xs text-muted"><span lang="en" translate="no">{m.selfReportPolicyNote}</span></p>

      <fieldset className="space-y-2">
        <legend className="text-xs font-medium text-muted">{m.selfReportShareLabel}</legend>
        <div className="flex flex-wrap gap-2">
          {SHARE_SCOPES.map((scope) => {
            const selected = selfReportShare === scope;
            return (
              <label
                key={scope}
                className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-sm ${
                  selected ? "border-accent bg-background" : "border-border/70"
                }`}
              >
                <input
                  type="radio"
                  name="together-self-report-share"
                  value={scope}
                  checked={selected}
                  onChange={() => onChangeSelfReportShare(scope)}
                />
                <span>{scopeLabel(scope, m)}</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted">{m.calmLabel}</p>
          <div className="flex gap-1.5" role="group" aria-label={m.calmLabel}>
            {FEELING_SCALE.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={effectiveCalm === value}
                onClick={() => pickCalm(value)}
                className={`min-h-10 min-w-10 rounded-lg border text-sm font-mono ${
                  effectiveCalm === value
                    ? "border-accent bg-accent text-background font-semibold"
                    : "border-border hover:border-accent"
                }`}
              >
                {value}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted">{m.alertLabel}</p>
          <div className="flex gap-1.5" role="group" aria-label={m.alertLabel}>
            {FEELING_SCALE.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={effectiveAlert === value}
                onClick={() => pickAlert(value)}
                className={`min-h-10 min-w-10 rounded-lg border text-sm font-mono ${
                  effectiveAlert === value
                    ? "border-accent bg-accent text-background font-semibold"
                    : "border-border hover:border-accent"
                }`}
              >
                {value}
              </button>
            ))}
          </div>
        </div>
      </div>

      {canCheckIn && (
        <form onSubmit={handleCheckIn} className="space-y-2 border-t border-border/60 pt-3">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-muted">
            {m.checkInHeading}
          </h4>
          <div className="flex items-baseline justify-between gap-2">
            <label htmlFor="together-checkin-note" className="text-xs font-medium text-muted">
              {m.checkInNoteLabel}
            </label>
            <span className="font-mono text-xs text-muted">
              {effectiveNote.trim().length} / {MAX_CHECKIN_NOTE_LENGTH}
            </span>
          </div>
          <textarea
            id="together-checkin-note"
            value={effectiveNote}
            onChange={(event) => {
              setNoteDraft(event.target.value);
              setSaved(false);
            }}
            placeholder={m.checkInNotePlaceholder}
            maxLength={MAX_CHECKIN_NOTE_LENGTH}
            rows={2}
            className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
          />
          <p className="text-xs text-muted"><span lang="en" translate="no">{m.checkInNotePrivacyHint}</span></p>
          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={saving}
              className="min-h-11 rounded-lg bg-accent px-4 text-sm font-medium text-background disabled:opacity-50"
            >
              {m.checkInSaveButton}
            </button>
            {saved && (
              <span role="status" className="text-xs text-accent">
                {m.checkInSavedNotice}
              </span>
            )}
          </div>
        </form>
      )}
    </section>
  );
}
