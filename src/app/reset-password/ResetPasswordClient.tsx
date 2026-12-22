// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Password reset & passkey recovery client flow
"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { PoliteMessage } from "@/components/PoliteMessage";
import { api } from "@/lib/api";
import { createPasskey, passkeysSupported } from "@/lib/webauthn";

type ResetState = "request" | "confirm" | "complete";
type RecoveryMode = "password" | "passkey";

interface ResetPasswordClientProps {
  initialEmail: string;
  initialToken: string;
  initialMode?: RecoveryMode;
}

export default function ResetPasswordClient({
  initialEmail,
  initialToken,
  initialMode = "password",
}: ResetPasswordClientProps) {
  const [mode, setMode] = useState<RecoveryMode>(initialMode);
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [label, setLabel] = useState("");
  const [state, setState] = useState<ResetState>(
    initialEmail && initialToken ? "confirm" : "request",
  );
  const [message, setMessage] = useState<string | null>(
    initialToken && !initialEmail ? "Request a new recovery link." : null,
  );
  const [busy, setBusy] = useState(false);

  const passkeysAvailable = useSyncExternalStore(
    () => () => {},
    passkeysSupported,
    () => false,
  );

  const requestReset = async () => {
    setMessage(null);
    setBusy(true);
    try {
      if (mode === "passkey") {
        await api.passkeyRecoveryRequest(email.trim());
        setMessage("If this account can be recovered, a passkey recovery email has been sent.");
      } else {
        await api.requestPasswordReset(email.trim());
        setMessage("If this account can be reset, a reset email has been sent.");
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not request a recovery email");
    } finally {
      setBusy(false);
    }
  };

  const confirmReset = async () => {
    setMessage(null);
    setBusy(true);
    try {
      if (mode === "passkey") {
        const ceremony = await api.passkeyRecoveryOptions(email.trim(), initialToken);
        const credential = await createPasskey(ceremony.options);
        await api.passkeyRecoveryVerify(
          email.trim(),
          initialToken,
          ceremony.ceremony_token,
          credential,
          label.trim() || "Recovered passkey",
        );
        setState("complete");
        setMessage("Your replacement passkey is ready and earlier sessions were signed out.");
      } else {
        await api.confirmPasswordReset(email.trim(), initialToken, password);
        setPassword("");
        setState("complete");
        setMessage("Your password has been reset.");
      }
    } catch (err) {
      setMessage(
        err instanceof Error
          ? err.message
          : mode === "passkey"
            ? "Could not recover passkey"
            : "Could not reset password",
      );
    } finally {
      setBusy(false);
    }
  };

  const heading =
    state === "complete"
      ? mode === "passkey"
        ? "Passkey recovered"
        : "Password reset"
      : mode === "passkey"
        ? "Recover passkey"
        : "Reset password";

  const confirmDisabled =
    busy
    || email.trim().length === 0
    || (state === "confirm" && mode === "password" && password.length < 8)
    || (state === "confirm" && mode === "passkey" && !passkeysAvailable);

  return (
    <main className="relative flex min-h-full flex-1 overflow-hidden px-4 py-8 sm:px-6 lg:px-10">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(900px_520px_at_18%_16%,rgba(91,140,255,0.18),transparent),radial-gradient(760px_460px_at_84%_22%,rgba(157,123,255,0.14),transparent),linear-gradient(180deg,rgba(10,14,26,0.42),var(--background)_88%)]" />
      <section
        aria-label="Account recovery"
        className="relative z-10 mx-auto flex w-full max-w-xl flex-col justify-center"
      >
        <Link href="/login" className="mb-8 inline-flex text-sm font-medium text-accent">
          Back to sign in
        </Link>
        <h1 className="text-4xl font-semibold tracking-tight text-foreground">{heading}</h1>
        <p className="mt-4 text-base leading-7 text-muted">
          Recovery links are single-use and sent only to verified account email addresses.
        </p>

        {state === "request" && (
          <div className="mt-6 flex gap-2" role="tablist" aria-label="Recovery method">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "password"}
              onClick={() => {
                setMode("password");
                setMessage(null);
              }}
              className={`rounded-full px-4 py-1.5 text-sm ${
                mode === "password"
                  ? "bg-accent text-white"
                  : "border border-border text-muted"
              }`}
            >
              Password reset
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "passkey"}
              onClick={() => {
                setMode("passkey");
                setMessage(null);
              }}
              className={`rounded-full px-4 py-1.5 text-sm ${
                mode === "passkey"
                  ? "bg-accent text-white"
                  : "border border-border text-muted"
              }`}
            >
              Passkey recovery
            </button>
          </div>
        )}

        <div className="mt-6 space-y-5 rounded-2xl border border-border bg-surface/82 p-6 shadow-2xl shadow-black/30 backdrop-blur-md">
          <PoliteMessage message={state === "complete" ? message : null} className="text-sm text-accent" />
          {state === "complete" ? (
            <Link
              href="/login"
              className="inline-flex w-full justify-center rounded-lg bg-gradient-to-r from-accent to-accent-2 px-4 py-3 font-medium text-white"
            >
              Sign in
            </Link>
          ) : (
            <>
              <label className="block text-sm font-medium text-foreground" htmlFor="reset-email">
                Email
              </label>
              <input
                id="reset-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="w-full rounded-lg border border-border bg-surface-2 px-4 py-3 text-foreground placeholder:text-muted outline-none transition-colors focus:border-accent"
                placeholder="you@example.com"
                required
              />

              {state === "confirm" && mode === "password" && (
                <>
                  <label
                    className="block text-sm font-medium text-foreground"
                    htmlFor="reset-password"
                  >
                    New password
                  </label>
                  <input
                    id="reset-password"
                    type="password"
                    autoComplete="new-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    className="w-full rounded-lg border border-border bg-surface-2 px-4 py-3 text-foreground placeholder:text-muted outline-none transition-colors focus:border-accent"
                    placeholder="Minimum 8 characters"
                    minLength={8}
                    required
                  />
                </>
              )}

              {state === "confirm" && mode === "passkey" && (
                <>
                  <label
                    className="block text-sm font-medium text-foreground"
                    htmlFor="recovery-passkey-label"
                  >
                    Name your replacement passkey
                  </label>
                  <input
                    id="recovery-passkey-label"
                    type="text"
                    maxLength={64}
                    value={label}
                    onChange={(event) => setLabel(event.target.value)}
                    className="w-full rounded-lg border border-border bg-surface-2 px-4 py-3 text-foreground placeholder:text-muted outline-none transition-colors focus:border-accent"
                    placeholder="Replacement device"
                  />
                  {!passkeysAvailable && (
                    <p className="text-sm text-red-400">
                      This browser cannot create passkeys. Open this link in a browser that supports passkeys.
                    </p>
                  )}
                </>
              )}

              <PoliteMessage message={message} className="text-sm text-muted" />

              <button
                type="button"
                disabled={confirmDisabled}
                onClick={state === "confirm" ? confirmReset : requestReset}
                className="w-full rounded-lg bg-gradient-to-r from-accent to-accent-2 px-4 py-3 font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {busy
                  ? "Please wait..."
                  : state === "confirm"
                    ? mode === "passkey"
                      ? "Register replacement passkey"
                      : "Reset password"
                    : mode === "passkey"
                      ? "Send recovery email"
                      : "Send reset email"}
              </button>
            </>
          )}
        </div>
      </section>
    </main>
  );
}
