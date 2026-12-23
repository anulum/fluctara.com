// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Email verification client flow
"use client";

import { failureText } from "@/lib/failure-text";
import Link from "next/link";
import { useEffect, useState } from "react";
import { PoliteMessage } from "@/components/PoliteMessage";
import { api } from "@/lib/api";

type VerificationState = "checking" | "verified" | "failed" | "invalid";

interface VerifyEmailClientProps {
  initialEmail: string;
  initialToken: string;
}

export default function VerifyEmailClient({
  initialEmail,
  initialToken,
}: VerifyEmailClientProps) {
  const [email, setEmail] = useState(initialEmail);
  const [state, setState] = useState<VerificationState>(
    initialEmail && initialToken ? "checking" : "invalid",
  );
  const [message, setMessage] = useState<string | null>(null);
  const [resending, setResending] = useState(false);

  useEffect(() => {
    if (!initialEmail || !initialToken) return;
    let cancelled = false;
    api
      .verifyEmail(initialEmail, initialToken)
      .then(() => {
        if (!cancelled) {
          setState("verified");
          setMessage("Your email address is verified. You can sign in now.");
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setState("failed");
          setMessage(failureText(err, "Verification failed"));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [initialEmail, initialToken]);

  const resend = async () => {
    setMessage(null);
    setResending(true);
    try {
      await api.resendVerification(email.trim());
      setMessage("If this account needs verification, a new email has been sent.");
    } catch (err) {
      setMessage(failureText(err, "Could not request a new email"));
    } finally {
      setResending(false);
    }
  };

  const heading =
    state === "checking"
      ? "Verifying email"
      : state === "verified"
        ? "Email verified"
        : "Verification needed";

  return (
    <main className="relative flex min-h-full flex-1 overflow-hidden px-4 py-8 sm:px-6 lg:px-10">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(900px_520px_at_18%_16%,rgba(91,140,255,0.18),transparent),radial-gradient(760px_460px_at_84%_22%,rgba(157,123,255,0.14),transparent),linear-gradient(180deg,rgba(10,14,26,0.42),var(--background)_88%)]" />
      <section
        aria-label="Email verification"
        className="relative z-10 mx-auto flex w-full max-w-xl flex-col justify-center"
      >
        <Link href="/login" className="mb-8 inline-flex text-sm font-medium text-accent">
          Back to sign in
        </Link>
        <h1 className="text-4xl font-semibold tracking-tight text-foreground">{heading}</h1>
        <p className="mt-4 text-base leading-7 text-muted">
          Fluctara verifies account email addresses before sign-in so access grants, billing, and
          account recovery remain bound to the right inbox.
        </p>

        <div className="mt-8 space-y-5 rounded-2xl border border-border bg-surface/82 p-6 shadow-2xl shadow-black/30 backdrop-blur-md">
          <div role="status" className="empty:absolute">
            {state === "checking" && (
              <p className="text-sm text-muted">Checking the verification link…</p>
            )}
            {state === "verified" && <p className="text-sm text-accent">{message}</p>}
          </div>

          {state === "verified" && (
            <Link
              href="/login"
              className="inline-flex w-full justify-center rounded-lg bg-gradient-to-r from-accent to-accent-2 px-4 py-3 font-medium text-white"
            >
              Sign in
            </Link>
          )}

          {state !== "checking" && state !== "verified" && (
            <>
              <p className="text-sm text-muted">
                {state === "invalid"
                  ? "This verification link is incomplete."
                  : "This verification link could not be used."}
              </p>
              <label className="block text-sm font-medium text-foreground" htmlFor="verify-email">
                Email
              </label>
              <input
                id="verify-email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="w-full rounded-lg border border-border bg-surface-2 px-4 py-3 text-foreground placeholder:text-muted outline-none transition-colors focus:border-accent"
                placeholder="you@example.com"
                required
              />
              <PoliteMessage message={message} className="text-sm text-muted" />
              <button
                type="button"
                disabled={resending || email.trim().length === 0}
                onClick={resend}
                className="w-full rounded-lg bg-gradient-to-r from-accent to-accent-2 px-4 py-3 font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {resending ? "Sending…" : "Send verification email"}
              </button>
            </>
          )}
        </div>
      </section>
    </main>
  );
}
