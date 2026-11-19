// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Link the passport to an instrument-measured display profile
"use client";

import { profileExpired, type DisplayProfileOption } from "@/lib/calibration-displays";
import type { DisplayComponent } from "@/lib/calibration-passport-contracts";
import type { CalibrationMessages } from "@/lib/calibration-messages";

/** Lists the account's display profiles and links or unlinks one. */
export function DisplayLink({ options, checkedAt, failed, linked, messages, busy, onLink, onUnlink }: {
  /** The account's profiles, or ``null`` while they load. */ options: readonly DisplayProfileOption[] | null;
  /** When the list was read (ms since the epoch); expiry is judged at this instant. */ checkedAt: number;
  /** Whether reading the profiles failed. */ failed: boolean;
  /** The passport's current display link. */ linked: DisplayComponent | null;
  /** Interface messages. */ messages: CalibrationMessages;
  /** Whether a request is in flight. */ busy: boolean;
  /** Links a profile. */ onLink: (option: DisplayProfileOption) => void;
  /** Removes the link. */ onUnlink: () => void;
}) {
  const linkedId = linked?.visual_calibration_profile_id ?? null;
  const missingId = linkedId !== null && options !== null && !options.some((option) => option.profileId === linkedId) ? linkedId : null;
  return (
    <section aria-labelledby="display-link" className="rounded-xl border border-border bg-surface p-5">
      <h2 id="display-link" className="text-lg font-semibold">{messages.displayTitle}</h2>
      <p className="mt-2 text-sm text-muted">{messages.displayHint}</p>
      {failed ? <p role="alert" className="mt-3 text-sm">{messages.displayFailed}</p>
        : options === null ? <p role="status" className="mt-3 text-sm">{messages.loading}</p>
        : options.length === 0 ? <p className="mt-3 text-sm text-muted">{messages.displayNone}</p>
        : (
          <ul className="mt-3 space-y-2 text-sm">
            {options.map((option) => (
              <li key={option.profileId} className="flex flex-wrap items-center gap-3">
                <span>{messages.displayOption(option.displayId, option.instrumentId, option.measuredAt.slice(0, 10))}</span>
                {option.profileId === linkedId ? <strong>{messages.displayLinked}</strong>
                  : profileExpired(option, checkedAt) ? <span className="text-muted">{messages.displayExpired}</span>
                  : <button type="button" disabled={busy} className="min-h-11 rounded-lg border border-border px-4 disabled:opacity-50" onClick={() => onLink(option)}>{messages.displayLink}</button>}
              </li>
            ))}
          </ul>
        )}
      {missingId !== null ? <p className="mt-3 text-sm text-muted">{messages.displayMissing(missingId)}</p> : null}
      {linkedId !== null ? (
        <button type="button" disabled={busy} className="mt-3 min-h-11 rounded-lg px-4 text-sm text-accent underline disabled:opacity-50" onClick={onUnlink}>{messages.displayUnlink}</button>
      ) : null}
    </section>
  );
}
