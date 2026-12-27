// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Signed Cymatic Resonance Card generator & privacy-preserving sharing controls
"use client";

import { failureText } from "@/lib/failure-text";
import { useEffect, useRef, useState } from "react";
import type { Palette, Study } from "@/lib/cymatics/contracts";
import {
  MAX_CARD_NOTE_UTF8_BYTES,
  MAX_CARD_TITLE_UTF8_BYTES,
  RESONANCE_CARD_SCHEMA_V1,
  encodedCardFieldBytes,
  mintResonanceCard,
  scanPrivateFields,
  type EvidenceTier,
  type ResonanceCardResponse,
} from "@/lib/cymatics/resonance-card";

const EVIDENCE_OPTIONS: readonly { value: EvidenceTier; label: string }[] = [
  { value: "artistic", label: "Artistic" },
  { value: "exploratory", label: "Exploratory" },
  { value: "preliminary", label: "Preliminary" },
  { value: "established", label: "Established" },
];

/** Render signed Cymatic Resonance Card export controls with client-side PII/biometric screening. */
export function ShareResonanceCard({
  study,
  colourScheme,
  defaultTitle = "Cymatic Resonance Study",
}: {
  /** Active mathematical cymatic study to render into the signed card. */
  study: Study;
  /** Active palette name. */
  colourScheme: Palette;
  /** Default non-PHI card title. */
  defaultTitle?: string;
}) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(defaultTitle);
  const [tier, setTier] = useState<EvidenceTier>("artistic");
  const [durationMinutes, setDurationMinutes] = useState(15);
  const [summary, setSummary] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [card, setCard] = useState<ResonanceCardResponse | null>(null);
  const [pngUrl, setPngUrl] = useState<string | null>(null);
  const pngUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (pngUrlRef.current) {
        URL.revokeObjectURL(pngUrlRef.current);
        pngUrlRef.current = null;
      }
    };
  }, []);

  const privacyWarnings = scanPrivateFields({ programme_title: title, summary });
  const titleBytes = encodedCardFieldBytes(title);
  const noteBytes = encodedCardFieldBytes(summary);
  const titleTooLarge = titleBytes > MAX_CARD_TITLE_UTF8_BYTES;
  const noteTooLarge = noteBytes > MAX_CARD_NOTE_UTF8_BYTES;
  const byteBudgetError = titleTooLarge
    ? `Programme title exceeds the ${MAX_CARD_TITLE_UTF8_BYTES}-byte UTF-8 QR limit (${titleBytes} bytes).`
    : noteTooLarge
      ? `Note exceeds the ${MAX_CARD_NOTE_UTF8_BYTES}-byte UTF-8 QR limit (${noteBytes} bytes).`
      : null;

  async function handleGenerate() {
    setError(null);
    setBusy(true);
    try {
      const minted = await mintResonanceCard({
        schema_version: RESONANCE_CARD_SCHEMA_V1,
        programme_title: title.trim(),
        evidence_tier: tier,
        duration_seconds: Math.max(60, Math.min(86_400, Math.round(durationMinutes * 60))),
        study,
        colour_scheme: colourScheme,
        summary: summary.trim() || undefined,
      });
      if (pngUrlRef.current) {
        URL.revokeObjectURL(pngUrlRef.current);
      }
      const raw = Uint8Array.from(atob(minted.image_base64), (ch) => ch.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([raw], { type: "image/png" }));
      pngUrlRef.current = url;
      setPngUrl(url);
      setCard(minted);
    } catch (err) {
      setError(failureText(err, "Could not sign resonance card"));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        lang="en"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-11 items-center rounded-lg border border-border px-4 text-sm"
      >
        Create Resonance Card
      </button>
    );
  }

  return (
    <div lang="en" className="space-y-3 rounded-xl border border-border bg-surface-2 p-4 text-sm">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">Signed Cymatic Resonance Card</h3>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="min-h-11 px-2 text-xs text-muted underline"
        >
          Close
        </button>
      </div>
      <p className="text-xs text-muted">
        Embeds an Ed25519 signature in both the PNG metadata chunks and a re-encode-surviving footer
        QR code alongside visible programme title, duration, and readable verification code. Account
        IDs, emails, HRV, EEG, and biometric values are strictly excluded.
      </p>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-xs text-muted">
          Programme title ({titleBytes}/{MAX_CARD_TITLE_UTF8_BYTES} UTF-8 bytes)
          <input
            value={title}
            maxLength={64}
            onChange={(e) => setTitle(e.target.value)}
            aria-label="Programme title"
            className="mt-1 block min-h-11 w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground"
          />
        </label>
        <label className="block text-xs text-muted">
          Evidence label
          <select
            value={tier}
            onChange={(e) => setTier(e.target.value as EvidenceTier)}
            aria-label="Evidence label"
            className="mt-1 block min-h-11 w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground"
          >
            {EVIDENCE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-xs text-muted">
          Duration (minutes)
          <input
            type="number"
            min={1}
            max={1440}
            value={durationMinutes}
            onChange={(e) => setDurationMinutes(Number(e.target.value))}
            aria-label="Duration (minutes)"
            className="mt-1 block min-h-11 w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground"
          />
        </label>
        <label className="block text-xs text-muted">
          Optional non-private note ({noteBytes}/{MAX_CARD_NOTE_UTF8_BYTES} UTF-8 bytes)
          <input
            value={summary}
            maxLength={80}
            onChange={(e) => setSummary(e.target.value)}
            aria-label="Optional non-private note"
            className="mt-1 block min-h-11 w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground"
          />
        </label>
      </div>

      {privacyWarnings.length > 0 && (
        <p role="alert" className="text-xs text-amber-400">
          Remove private or biometric content before signing: {privacyWarnings[0]}
        </p>
      )}
      {byteBudgetError && (
        <p role="alert" className="text-xs text-amber-400">
          {byteBudgetError}
        </p>
      )}
      {error && (
        <p role="alert" className="text-xs text-red-400">
          {error}
        </p>
      )}

      <button
        type="button"
        disabled={
          busy || title.trim().length === 0 || privacyWarnings.length > 0 || byteBudgetError !== null
        }
        onClick={() => void handleGenerate()}
        className="min-h-11 rounded-lg bg-accent px-4 font-medium text-accent-foreground disabled:opacity-50"
      >
        {busy ? "Signing card..." : "Sign & render PNG card"}
      </button>

      {card && pngUrl && (
        <div className="space-y-2 border-t border-border pt-3 text-xs">
          <div className="flex flex-wrap gap-3">
            <a
              href={pngUrl}
              download={`fluctara-card-${card.card_id}.png`}
              className="inline-flex min-h-11 items-center rounded-lg border border-accent px-3 font-medium"
            >
              Download signed PNG
            </a>
            <a
              href={`/verify/card#c=${card.verification_token}`}
              className="inline-flex min-h-11 items-center rounded-lg border border-border px-3"
            >
              Open verifier
            </a>
          </div>
          <p className="font-mono break-all text-muted" data-testid="card-verification-token">
            {card.verification_token}
          </p>
        </div>
      )}
    </div>
  );
}
