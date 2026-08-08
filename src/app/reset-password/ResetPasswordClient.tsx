// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Password reset client flow
"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api";

type ResetState = "request" | "confirm" | "complete";

interface ResetPasswordClientProps {
  initialEmail: string;
  initialToken: string;
}

export default function ResetPasswordClient({
  initialEmail,
  initialToken,
}: ResetPasswordClientProps) {
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [state, setState] = useState<ResetState>(
    initialEmail && initialToken ? "confirm" : "request",
  );
  const [message, setMessage] = useState<string | null>(
    initialToken && !initialEmail ? "Request a new reset link." : null,
  );
  const [busy, setBusy] = useState(false);

  const requestReset = async () => {
    setMessage(null);
    setBusy(true);
    try {
      await api.requestPasswordReset(email.trim());
      setMessage("If this account can be reset, a reset email has been sent.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not request a reset email");
    } finally {
      setBusy(false);
    }
  };

  const confirmReset = async () => {
    setMessage(null);
    setBusy(true);
    try {
      await api.confirmPasswordReset(email.trim(), initialToken, password);
      setPassword("");
      setState("complete");
      setMessage("Your password has been reset.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not reset password");
    } finally {
      setBusy(false);
    }
  };

  const heading = state === "complete" ? "Password reset" : "Reset password";

  return (
    <main className="relative flex min-h-full flex-1 overflow-hidden px-4 py-8 sm:px-6 lg:px-10">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(900px_520px_at_18%_16%,rgba(91,140,255,0.18),transparent),radial-gradient(760px_460px_at_84%_22%,rgba(157,123,255,0.14),transparent),linear-gradient(180deg,rgba(10,14,26,0.42),var(--background)_88%)]" />
      <section
        aria-label="Password reset"
        className="relative z-10 mx-auto flex w-full max-w-xl flex-col justify-center"
      >
        <Link href="/login" className="mb-8 inline-flex text-sm font-medium text-accent">
          Back to sign in
        </Link>
        <h1 className="text-4xl font-semibold tracking-tight text-foreground">{heading}</h1>
        <p className="mt-4 text-base leading-7 text-muted">
          Reset links are single-use and sent only to verified account email addresses.
        </p>

        <div className="mt-8 space-y-5 rounded-2xl border border-border bg-surface/82 p-6 shadow-2xl shadow-black/30 backdrop-blur-md">
          {state === "complete" ? (
            <>
              {message && <p className="text-sm text-accent">{message}</p>}
              <Link
                href="/login"
                className="inline-flex w-full justify-center rounded-lg bg-gradient-to-r from-accent to-accent-2 px-4 py-3 font-medium text-white"
              >
                Sign in
              </Link>
            </>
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

              {state === "confirm" && (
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

              {message && <p className="text-sm text-muted">{message}</p>}

              <button
                type="button"
                disabled={
                  busy ||
                  email.trim().length === 0 ||
                  (state === "confirm" && password.length < 8)
                }
                onClick={state === "confirm" ? confirmReset : requestReset}
                className="w-full rounded-lg bg-gradient-to-r from-accent to-accent-2 px-4 py-3 font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {busy
                  ? "Please wait..."
                  : state === "confirm"
                    ? "Reset password"
                    : "Send reset email"}
              </button>
            </>
          )}
        </div>
      </section>
    </main>
  );
}
