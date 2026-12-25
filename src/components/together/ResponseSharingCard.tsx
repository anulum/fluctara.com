// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Consent-first response sharing selector and released room EVS band card
"use client";

import Link from "next/link";
import type { TogetherMessages } from "@/lib/together/messages";
import { SHARE_SCOPES, type ShareScope } from "./ParticipantsCard";

/** Props for the room response-sharing selector and released EVS/synchrony band readout. */
export interface ResponseSharingCardProps {
  /** Signed-in participant's active EVS sharing scope (`none` by default). */
  evsShare: ShareScope;
  /** Released 5-point room EVS band visible to the signed-in viewer, or `null` when withheld. */
  groupAvg: number | null;
  /** Released 0.1-point room synchrony band (−1 to 1) visible to the viewer, or `null`. */
  groupSync?: number | null;
  /** True when the server refused EVS sharing because `PUR-BIOMETRIC` is not granted. */
  biometricChoiceNeeded: boolean;
  /** Change the participant's EVS sharing scope (socket primary, REST fallback offline/ended). */
  onChangeEvsShare: (scope: ShareScope) => void;
  /** Localised UI strings. */
  messages: TogetherMessages;
}

/**
 * Format a released room synchrony band (−1 to 1 in tenths) without emitting `-0.0`.
 *
 * @param value Released synchrony band or `null`.
 * @returns Signed tenth string (e.g. `+0.8`, `0.0`, `-0.3`) or `—`.
 */
export function formatSyncBand(value: number | null): string {
  if (value === null) return "—";
  const normalised = Math.abs(value) < 0.05 ? 0 : value;
  return normalised > 0 ? `+${normalised.toFixed(1)}` : normalised.toFixed(1);
}

function scopeCopy(scope: ShareScope, m: TogetherMessages): { label: string; hint: string } {
  if (scope === "aggregate") return { label: m.scopeAggregateLabel, hint: m.scopeAggregateHint };
  if (scope === "host") return { label: m.scopeHostLabel, hint: m.scopeHostHint };
  if (scope === "room") return { label: m.scopeRoomLabel, hint: m.scopeRoomHint };
  return { label: m.scopeNoneLabel, hint: m.scopeNoneHint };
}

/**
 * Render consent-first EVS sharing controls (default `none`, one-sentence explanation
 * per scope), the inline `/privacy` link on `PUR-BIOMETRIC` refusal, and the server's
 * released 5-point room EVS band and 0.1-point synchrony band.
 *
 * @param props Active sharing scope, released room bands, consent refusal flag and callback.
 * @returns The response sharing and room band card.
 */
export function ResponseSharingCard({
  evsShare,
  groupAvg,
  groupSync = null,
  biometricChoiceNeeded,
  onChangeEvsShare,
  messages: m,
}: ResponseSharingCardProps) {
  return (
    <section
      aria-label={m.sharingHeading}
      className="rounded-xl border border-border bg-surface p-4 space-y-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
          {m.sharingHeading}
        </h3>
        <div className="flex flex-wrap items-baseline gap-4 text-right">
          <span>
            <span className="text-xs text-muted">{m.roomBandLabel}: </span>
            <span data-testid="together-room-band" className="font-mono text-sm font-semibold">
              {groupAvg !== null ? `${Math.round(groupAvg)} / 100` : "—"}
            </span>
          </span>
          <span>
            <span className="text-xs text-muted">{m.roomSyncBandLabel}: </span>
            <span data-testid="together-room-sync" className="font-mono text-sm font-semibold">
              {formatSyncBand(groupSync)}
            </span>
          </span>
        </div>
      </div>

      <p className="text-xs text-muted">
        {groupAvg !== null ? <span lang="en" translate="no">{m.roomBandPolicyNote}</span> : m.roomBandHidden} {m.roomSyncBandHint}
      </p>

      {biometricChoiceNeeded && (
        <p role="alert" className="rounded-lg border border-border bg-background p-3 text-sm">
          <span lang="en" translate="no">{m.biometricChoiceNotice}</span>{" "}
          <Link href="/privacy" className="text-accent underline">
            {m.privacyLinkLabel}
          </Link>
        </p>
      )}

      <fieldset className="space-y-2">
        <legend className="text-xs font-medium text-muted">{m.evsShareLabel}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {SHARE_SCOPES.map((scope) => {
            const copy = scopeCopy(scope, m);
            const selected = evsShare === scope;
            return (
              <label
                key={scope}
                className={`flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 text-sm ${
                  selected ? "border-accent bg-background" : "border-border/70"
                }`}
              >
                <input
                  type="radio"
                  name="together-evs-share"
                  value={scope}
                  checked={selected}
                  onChange={() => onChangeEvsShare(scope)}
                  className="mt-1"
                />
                <span>
                  <span className="block font-medium">{copy.label}</span>
                  <span lang="en" translate="no" className="block text-xs text-muted">{copy.hint}</span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
    </section>
  );
}
