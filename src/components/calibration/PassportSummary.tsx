// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Calibration passport summary with provenance
"use client";

import type { CalibrationPassport, PassportComponents } from "@/lib/calibration-passport-contracts";
import type { CalibrationMessages } from "@/lib/calibration-messages";

type ComponentKey = keyof PassportComponents;
const ORDER: readonly ComponentKey[] = ["iaf", "breath_resonance", "hearing", "headphones", "tinnitus", "display", "audio_loopback"];

/** Short value text for one stored component. */
export function componentValue(key: ComponentKey, components: PassportComponents): string {
  switch (key) {
    case "iaf": return components.iaf ? `${components.iaf.iaf_hz.toFixed(2)} Hz` : "";
    case "breath_resonance": return components.breath_resonance ? `${(components.breath_resonance.frequency_hz * 60).toFixed(1)} /min` : "";
    case "hearing": return components.hearing ? `${components.hearing.output_device_label} · ${components.hearing.thresholds.length}` : "";
    case "headphones": return components.headphones
      ? [components.headphones.left_channel_heard, components.headphones.right_channel_heard, components.headphones.phase_check_passed].map((ok) => (ok ? "✓" : "✗")).join(" ")
      : "";
    case "tinnitus": return components.tinnitus ? `${components.tinnitus.matched_frequency_hz} Hz` : "";
    case "display": return components.display ? components.display.visual_calibration_profile_id : "";
    default: return components.audio_loopback
      ? `${components.audio_loopback.output_device_label} · ${components.audio_loopback.round_trip_latency_ms.toFixed(1)} ms (${components.audio_loopback.upper_bound_admitted ? "< 40 ms" : "refused"})`
      : "";
  }
}

/** Lists the stored components with their provenance and the measured-anchor state. */
export function PassportSummary({ passport, messages, busy, onRemove }: {
  /** Current passport, or ``null`` before the first revision. */ passport: CalibrationPassport | null;
  /** Interface messages. */ messages: CalibrationMessages;
  /** Whether a request is in flight. */ busy: boolean;
  /** Deletes the passport. */ onRemove: () => void;
}) {
  return (
    <section aria-labelledby="passport-summary" className="rounded-xl border border-border bg-surface p-5">
      <h2 id="passport-summary" className="text-lg font-semibold">{messages.summaryTitle}</h2>
      {!passport ? <p className="mt-2 text-sm text-muted">{messages.empty}</p> : (
        <>
          <p className="mt-2 text-sm">
            {messages.revision(passport.revision)} · <strong>{passport.calibrated_anchors ? messages.calibrated : messages.notCalibrated}</strong>
          </p>
          <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
            {ORDER.flatMap((key) => {
              const component = passport.components[key];
              return component ? [(
                <div key={key}>
                  <dt className="font-medium">{messages.components[key]}</dt>
                  <dd className="text-muted">{componentValue(key, passport.components)} — {messages.provenance[component.provenance]}</dd>
                </div>
              )] : [];
            })}
          </dl>
          <button type="button" disabled={busy} className="mt-4 min-h-11 rounded-lg border border-red-500/50 px-4 text-sm text-red-400 disabled:opacity-50" onClick={onRemove}>{messages.remove}</button>
        </>
      )}
      <p lang="en" translate="no" className="mt-3 text-xs text-muted">{messages.anchorsHint}</p>
    </section>
  );
}
