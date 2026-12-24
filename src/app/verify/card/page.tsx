// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Static client-side Ed25519 Cymatic Resonance Card verifier (/verify/card)
"use client";

import { failureText } from "@/lib/failure-text";
import { useCallback, useEffect, useState, type ChangeEvent } from "react";
import {
  extractTokenFromInput,
  fetchResonanceCardKeys,
  parseResonanceCardKeySet,
  verifyResonanceCardPng,
  verifyResonanceCardToken,
  type CardVerificationResult,
  type ResonanceCardKeySet,
} from "@/lib/cymatics/resonance-card";

const REASON_MESSAGES: Record<string, string> = {
  key_revoked: "Refused: the signing key used for this card has been revoked.",
  unknown_key: "Refused: signing key identifier is not present in the trusted key set.",
  invalid_signature: "Refused: Ed25519 signature verification failed (card may have been tampered with).",
  private_data_rejected: "Refused: payload contained forbidden private or biometric data.",
  malformed_token: "Refused: input is not a valid FLC1 Resonance Card verification token.",
  malformed_payload: "Refused: signed payload JSON could not be validated.",
  corrupt_png: "Refused: PNG file structure or chunk CRC is corrupt.",
  missing_card_metadata: "Refused: PNG has no Resonance Card metadata chunks (use the printed QR or short code after social re-encoding).",
  mismatched_metadata_chunks: "Refused: PNG tEXt and iTXt metadata chunks do not agree.",
  unsupported_schema: "Refused: unsupported Resonance Card schema version.",
  malformed_metadata_chunk: "Refused: PNG metadata chunk is malformed.",
};

/** Public static client-side verifier for Ed25519-signed Cymatic Resonance Cards. */
export default function VerifyResonanceCardPage() {
  const [tokenInput, setTokenInput] = useState("");
  const [keySet, setKeySet] = useState<ResonanceCardKeySet | null>(null);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [manualKeysJson, setManualKeysJson] = useState("");
  const [result, setResult] = useState<CardVerificationResult | null>(null);
  const [verifiedKeySource, setVerifiedKeySource] = useState<"published" | "imported" | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const initialHash = typeof window !== "undefined" ? window.location.hash : "";
    const fromHash = initialHash.includes("#c=") ? extractTokenFromInput(initialHash) : "";

    fetchResonanceCardKeys(controller.signal)
      .then(async (keys) => {
        if (!active) return;
        if (fromHash) setTokenInput(fromHash);
        setKeySet(keys);
        setKeyError(null);
        if (fromHash) {
          const verified = await verifyResonanceCardToken(fromHash, keys);
          if (active) {
            setResult(verified);
            setVerifiedKeySource("published");
          }
        }
      })
      .catch((err) => {
        if (!active) return;
        if (fromHash) setTokenInput(fromHash);
        setKeyError(failureText(err, "Could not load public signing keys"));
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  const resolveKeySet = useCallback((): {
    keys: ResonanceCardKeySet;
    source: "published" | "imported";
  } | null => {
    if (manualKeysJson.trim().length > 0) {
      try {
        const parsed = parseResonanceCardKeySet(JSON.parse(manualKeysJson));
        return parsed ? { keys: parsed, source: "imported" } : null;
      } catch {
        return null;
      }
    }
    return keySet ? { keys: keySet, source: "published" } : null;
  }, [keySet, manualKeysJson]);

  const verifyInput = useCallback(async () => {
    const resolved = resolveKeySet();
    if (!resolved) {
      setKeyError("A valid Resonance Card public key set is required before verifying.");
      return;
    }
    setKeyError(null);
    setBusy(true);
    try {
      setResult(await verifyResonanceCardToken(tokenInput, resolved.keys));
      setVerifiedKeySource(resolved.source);
    } finally {
      setBusy(false);
    }
  }, [resolveKeySet, tokenInput]);

  const verifyPngFile = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      if (!file) return;
      const resolved = resolveKeySet();
      if (!resolved) {
        setKeyError("A valid Resonance Card public key set is required before verifying.");
        return;
      }
      setKeyError(null);
      setBusy(true);
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        setResult(await verifyResonanceCardPng(bytes, resolved.keys));
        setVerifiedKeySource(resolved.source);
      } finally {
        setBusy(false);
      }
    },
    [resolveKeySet],
  );

  return (
    <main className="mx-auto flex-1 max-w-2xl px-6 py-10">
      <h1 className="text-2xl font-semibold">Verify Cymatic Resonance Card</h1>
      <p className="mt-2 text-sm text-muted">
        Local WebCrypto Ed25519 verification: URL fragments (<code>#c=...</code>) are never sent in
        HTTP requests or Referer headers, and the public key-set fetch omits credentials (no
        cookies). Same-origin browser requests for the page document and static assets may still
        carry your existing site session cookies when signed in.
      </p>

      {keyError && (
        <p role="alert" className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-sm text-amber-300">
          {keyError}
        </p>
      )}

      <section className="mt-6 space-y-4 rounded-xl border border-border bg-surface p-5">
        <label className="block text-sm">
          Verification short code or URL (survives social-media JPEG re-encoding)
          <textarea
            rows={3}
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            aria-label="Verification token or URL"
            placeholder="FLC1.<payload>.<signature> or https://app.fluctara.com/verify/card#c=..."
            className="mt-1 block w-full rounded-lg border border-border bg-surface-2 p-3 font-mono text-xs text-foreground"
          />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={busy || tokenInput.trim().length === 0}
            onClick={() => void verifyInput()}
            className="min-h-11 rounded-lg bg-accent px-5 text-sm font-medium text-accent-foreground disabled:opacity-50"
          >
            {busy ? "Verifying..." : "Verify token"}
          </button>
          <label className="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-border px-4 text-sm">
            Verify raw PNG file
            <input
              type="file"
              accept="image/png"
              aria-label="Verify raw PNG file"
              onChange={(e) => void verifyPngFile(e)}
              className="sr-only"
            />
          </label>
        </div>

        <details className="text-xs text-muted">
          <summary className="min-h-11 cursor-pointer py-2">
            Offline verification key set override (optional JSON)
          </summary>
          <textarea
            rows={4}
            value={manualKeysJson}
            onChange={(e) => setManualKeysJson(e.target.value)}
            aria-label="Offline key set JSON"
            placeholder='{"schema_version":"fluctara.resonance-card-keys.v1","keys":[...],"revoked_key_ids":[]}'
            className="mt-1 block w-full rounded-lg border border-border bg-surface-2 p-2 font-mono text-xs text-foreground"
          />
        </details>
      </section>

      {result && (
        <section
          role="status"
          data-testid="card-verification-result"
          data-valid={result.valid ? "true" : "false"}
          className={`mt-6 rounded-xl border p-5 text-sm ${
            result.valid
              ? "border-emerald-500/40 bg-emerald-500/10"
              : "border-red-500/40 bg-red-500/10"
          }`}
        >
          {result.valid && result.payload ? (
            <div className="space-y-2">
              <h2 className="text-lg font-semibold">
                {verifiedKeySource === "imported"
                  ? "Signature Verified Against Imported Key Set (Offline)"
                  : "Signature Verified Against Published Key Set"}
              </h2>
              <p className="text-xs text-muted" data-testid="card-verification-scope">
                {verifiedKeySource === "imported"
                  ? "Key source: manually imported offline JSON key set — current online key revocation status is unavailable."
                  : "Key source: published server key set and revocation list fetched without credentials."}{" "}
                {result.path === "png_chunk"
                  ? "Authenticated scope: Ed25519 signature authenticates the canonical signed card metadata payload bytes only (not the rendered PNG pixels). Structural check: PNG chunk CRC-32 checksums passed independently of the Ed25519 metadata signature."
                  : "Authenticated scope: Ed25519 signature authenticates the canonical signed card metadata payload bytes only."}
              </p>
              <p className="text-base font-medium">{result.payload.p}</p>
              <p className="text-xs text-muted">
                Evidence tier: <span className="font-mono uppercase">{result.payload.ev}</span> ·
                Duration: <span className="font-mono">{result.payload.d < 60 ? `${result.payload.d} s` : `${Math.round(result.payload.d / 60)} min`}</span>{" "}
                · Wavefield: <span className="font-mono">{result.payload.k}</span> · Palette:{" "}
                <span className="font-mono">{result.payload.pal}</span>
              </p>
              {result.payload.note && <p className="text-sm">{result.payload.note}</p>}
              <p className="font-mono text-xs text-muted">
                Card ID: {result.payload.id} · Key ID: {result.payload.kid} · Issued:{" "}
                {result.payload.at} · Path: {result.path}
              </p>
            </div>
          ) : (
            <div className="space-y-1">
              <h2 className="text-lg font-semibold">Verification Failed</h2>
              <p>{REASON_MESSAGES[result.reason ?? ""] ?? `Refused (${result.reason ?? "unknown"}).`}</p>
            </div>
          )}
        </section>
      )}
    </main>
  );
}
