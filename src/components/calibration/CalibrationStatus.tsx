// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Compact calibration passport state for playback pages
"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { calibrationPassportApi } from "@/lib/calibration-passport-api";
import type { CalibrationPassport } from "@/lib/calibration-passport-contracts";

/** Reads the signed-in account's passport; a module-level function so effects see one identity. */
function readOwnPassport(signal: AbortSignal): Promise<CalibrationPassport | null> {
  return calibrationPassportApi.read(signal);
}

/** Default for ``onPassport``: a module-level constant so the reading effect runs once. */
function ignorePassport(): void {}

type Loaded = { kind: "loading" } | { kind: "none" } | { kind: "failed" } | { kind: "ready"; passport: CalibrationPassport };

/** One line per measured part of the passport, in plain English. */
export function calibrationSummary(passport: CalibrationPassport): string[] {
  const { hearing, headphones, breath_resonance: breath, display, audio_loopback: loopback } = passport.components;
  const lines = [
    passport.calibrated_anchors ? "Measured alpha frequency and breathing rate on file." : "Measured anchors: not yet (alpha frequency and breathing rate).",
    hearing ? `Hearing thresholds: ${hearing.thresholds.length} tones on ${hearing.output_device_label}.` : "Hearing thresholds: not measured.",
  ];
  if (headphones) lines.push(headphones.mono_downmix_detected ? "Headphone check: mono downmix found — binaural layers cannot work." : "Headphone check: both channels and phase heard.");
  if (breath) lines.push(`Resonance breathing: ${(breath.frequency_hz * 60).toFixed(1)} breaths per minute.`);
  if (display) lines.push("Display profile linked.");
  if (loopback) lines.push(loopback.upper_bound_admitted
    ? `Audio loopback: ${loopback.round_trip_latency_ms.toFixed(1)} ms round-trip upper bound on ${loopback.output_device_label}.`
    : `Audio loopback: ${loopback.output_device_label} did not qualify under 40 ms (${loopback.refusal_reason}).`);
  return lines;
}

/** Reads the account's calibration passport once and shows what it holds, with a link to change it. */
export function CalibrationStatus({ read = readOwnPassport, onPassport = ignorePassport }: {
  /** Passport reader, replaceable in tests. */ read?: (signal: AbortSignal) => Promise<CalibrationPassport | null>;
  /** Told the passport once it is read (``null`` when none exists); must be a stable function. */
  onPassport?: (passport: CalibrationPassport | null) => void;
}) {
  const [loaded, setLoaded] = useState<Loaded>({ kind: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    read(controller.signal).then(
      (passport) => {
        if (controller.signal.aborted) return;
        setLoaded(passport ? { kind: "ready", passport } : { kind: "none" });
        onPassport(passport);
      },
      () => {
        if (!controller.signal.aborted) setLoaded({ kind: "failed" });
      },
    );
    return () => controller.abort();
  }, [read, onPassport]);

  return (
    <section aria-labelledby="calibration-status" className="mt-4 rounded-xl border border-border bg-surface p-4 text-sm">
      <h3 id="calibration-status" className="font-medium">Calibration passport</h3>
      {loaded.kind === "loading" ? <p role="status" className="mt-1 text-muted">Reading your calibration…</p>
        : loaded.kind === "failed" ? <p className="mt-1 text-muted">Your calibration passport cannot be read right now.</p>
        : loaded.kind === "none" ? <p className="mt-1 text-muted">Not started: check your headphones and measure your hearing before binaural sessions.</p>
        : (
          <ul className="mt-1 space-y-0.5 text-muted">
            {calibrationSummary(loaded.passport).map((line) => <li key={line}>{line}</li>)}
          </ul>
        )}
      <Link href="/calibration" className="mt-2 inline-flex min-h-11 items-center text-accent underline">Open the calibration passport</Link>
    </section>
  );
}
