// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Session length and render-quality controls for no-device mode.
"use client";

import type { ConsumerOutputProfile } from "@/lib/api";
import { QUALITY_PRESETS, type Quality } from "@/lib/generators";
import { SESSION_LENGTHS, type SessionLength } from "@/lib/session-projection";

/** Everything the session controls render and report back. */
export interface SessionControlsProps {
  lengthMin: SessionLength;
  onLengthChange: (length: SessionLength) => void;
  quality: Quality;
  onQualityChange: (quality: Quality) => void;
  outputProfile: ConsumerOutputProfile | null;
}

/**
 * Render the session-length and render-quality controls.
 *
 * Quality is locked whenever a measured output profile exists, because the
 * render then follows that profile rather than a manual choice. Either way the
 * note states plainly that physical output and amplifier volume are unverified.
 *
 * @param props The current length, quality, output profile and their setters.
 * @returns The session controls.
 */
export function SessionControls({
  lengthMin,
  onLengthChange,
  quality,
  onQualityChange,
  outputProfile,
}: SessionControlsProps) {
  const lengthClass = (active: boolean) =>
    `min-h-11 px-3 py-1.5 text-sm transition-colors ${
      active ? "bg-accent text-white" : "bg-surface text-muted hover:text-foreground"
    }`;
  return (
    <>
      <div className="flex min-w-0 flex-wrap items-center gap-4">
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm text-muted">
          <span id="session-length-label">Session length</span>
          <span
            role="group"
            aria-labelledby="session-length-label"
            className="flex max-w-full flex-wrap overflow-hidden rounded-lg border border-border"
          >
            {SESSION_LENGTHS.map((minutes) => (
              <button
                key={minutes}
                onClick={() => onLengthChange(minutes)}
                aria-pressed={lengthMin === minutes}
                className={lengthClass(lengthMin === minutes)}
              >
                {minutes} min
              </button>
            ))}
            <button
              onClick={() => onLengthChange("full")}
              aria-pressed={lengthMin === "full"}
              className={lengthClass(lengthMin === "full")}
            >
              Full
            </button>
          </span>
        </div>
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2 text-sm text-muted">
          <label htmlFor="quality-select">Quality</label>
          <select
            id="quality-select"
            value={quality.label}
            disabled={outputProfile !== null}
            onChange={(event) =>
              onQualityChange(
                QUALITY_PRESETS.find((preset) => preset.label === event.target.value) ??
                  QUALITY_PRESETS[0],
              )
            }
            className="min-h-11 min-w-0 max-w-full rounded-lg border border-border bg-surface px-3 py-1.5 text-sm text-foreground disabled:opacity-60"
          >
            {QUALITY_PRESETS.map((preset) => (
              <option key={preset.label} value={preset.label}>
                {preset.label} · {(preset.sample_rate / 1000).toFixed(1)} kHz /{" "}
                {preset.bit_depth}-bit
              </option>
            ))}
          </select>
        </div>
      </div>
      <p className="mt-3 text-xs text-muted">
        {outputProfile
          ? `Output profile ${outputProfile.adaptation_state} · revision ${outputProfile.revision}. Physical output and amplifier volume remain unverified.`
          : "No current output profile. Standard 44.1 kHz / 16-bit conservative rendering is used; retest output on the Devices page."}
      </p>
    </>
  );
}
