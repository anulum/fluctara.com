// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — "Play N dB above my threshold" for a tonal render, from the passport's hearing thresholds
"use client";

import { useId, useState } from "react";
import type { HearingComponent } from "@/lib/calibration-passport-contracts";
import {
  LEVEL_TARGETS_DB_SL,
  levelTargetGain,
  worseEarThresholdDbfs,
  type CarrierLevel,
  type LevelTargetDbSl,
} from "@/lib/level-targeting";

/** Properties of {@link LevelTargetControl}. */
export interface LevelTargetControlProps {
  /** What the render named about its carrier, or ``null`` when it named nothing. */
  carrier: CarrierLevel | null;
  /** The passport's hearing thresholds, or ``null`` without a hearing check. */
  hearing: HearingComponent | null;
  /** Whether the personalisation choice is granted (``null`` while unknown). */
  personalise: boolean | null;
  /** Receives the output gain ceiling to apply: below 1 for a reachable target, 1 otherwise. */
  onCeiling: (ceiling: number) => void;
}

function formatDb(value: number): string {
  return value.toFixed(1).replace("-", "−");
}

/**
 * Offer to play the render a chosen number of decibels above the listener's threshold.
 *
 * Shown only for a render that names a carrier level and a passport whose hearing check covers
 * both ears. The listener first confirms the output device the thresholds were measured on; the
 * target then caps the player's output (it never boosts). Remount it (``key``) for a new render.
 */
export function LevelTargetControl({ carrier, hearing, personalise, onCeiling }: LevelTargetControlProps) {
  const [confirmed, setConfirmed] = useState(false);
  const [target, setTarget] = useState<LevelTargetDbSl | null>(null);
  const group = useId();
  if (carrier === null || carrier.levelDbfs === null || hearing === null) return null;
  const threshold = worseEarThresholdDbfs(hearing, carrier.carrierHz);
  if (threshold === null) return null;
  if (personalise !== true) {
    return personalise === false ? (
      <p className="mt-3 text-xs text-muted">
        Your hearing check could set this render a chosen level above your threshold; that needs the personalisation choice
        under Privacy and data.
      </p>
    ) : null;
  }
  const level = carrier.levelDbfs;
  const choose = (nextConfirmed: boolean, nextTarget: LevelTargetDbSl | null) => {
    setConfirmed(nextConfirmed);
    setTarget(nextTarget);
    onCeiling(nextConfirmed && nextTarget !== null ? levelTargetGain(threshold, nextTarget, level).gain : 1);
  };
  const outcome = confirmed && target !== null ? { target, ...levelTargetGain(threshold, target, level) } : null;
  return (
    <fieldset className="mt-3 rounded-lg border border-border px-3 py-2 text-sm">
      <legend className="px-1 font-medium">Play above my hearing threshold</legend>
      <label className="flex items-start gap-3">
        <input type="checkbox" checked={confirmed} onChange={(event) => choose(event.target.checked, target)} />
        <span>
          I am listening on {hearing.output_device_label}
          <span className="block text-xs text-muted">
            The thresholds hold only for the headphones and system volume of your hearing check; use the same ones.
          </span>
        </span>
      </label>
      <div className="mt-2 flex flex-wrap gap-3">
        <label className="flex items-center gap-2">
          <input type="radio" name={group} checked={target === null} disabled={!confirmed} onChange={() => choose(confirmed, null)} />
          Off
        </label>
        {LEVEL_TARGETS_DB_SL.map((value) => (
          <label key={value} className="flex items-center gap-2">
            <input type="radio" name={group} checked={target === value} disabled={!confirmed} onChange={() => choose(confirmed, value)} />
            {value} dB
          </label>
        ))}
      </div>
      {outcome && (
        <p role="status" className="mt-2 text-xs text-muted">
          {outcome.reachable
            ? `Plays ${outcome.target} dB above your threshold (${formatDb(threshold)} dBFS at ${carrier.carrierHz} Hz, render ${formatDb(level)} dBFS). The volume slider can only lower it.`
            : `This render is quieter than ${outcome.target} dB above your threshold; it plays unchanged.`}
        </p>
      )}
    </fieldset>
  );
}
