// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Verified email-change journey
"use client";

import { failureText } from "@/lib/failure-text";
import Link from "next/link";
import { type FormEvent, useEffect, useState } from "react";
import { AppHeader } from "@/components/AppHeader";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface EmailChangeClientProps {
  initialEmail: string;
  initialToken: string;
}

type ChangeState = "idle" | "requested" | "confirmed";

/** Render the verified email-change request and confirmation journey. */
export default function EmailChangeClient({ initialEmail, initialToken }: EmailChangeClientProps) {
  const { user, hydrated } = useAuth();
  const [newEmail, setNewEmail] = useState(initialEmail);
  const [proof, setProof] = useState(initialToken);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<ChangeState>("idle");
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (initialToken && typeof window !== "undefined") {
      window.history.replaceState(null, "", "/account/email-change");
    }
  }, [initialToken]);

  const requestChange = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      await api.requestEmailChange(newEmail.trim(), password);
      setState("requested");
      setMessage("If the address is available, a confirmation link has been sent. Check the old inbox for a security notice too.");
    } catch (error) {
      setMessage(failureText(error, "The request could not be completed."));
    } finally {
      setPassword("");
      setBusy(false);
    }
  };

  const confirmChange = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await api.confirmEmailChange(newEmail, proof);
      setProof("");
      setState("confirmed");
      setMessage("Your email is verified and your previous sessions are closed. Sign in with the new address. Any lifetime grant and operator role remain paused until separately approved.");
    } catch (error) {
      setMessage(failureText(error, "The confirmation link could not be used."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-xl px-6 py-8">
        <h1 className="text-2xl font-semibold text-foreground">Change account email</h1>
        <p className="mt-3 text-sm leading-6 text-muted">
          Confirm your new inbox before your account address changes. The change closes all existing
          sessions. Lifetime product grants and operator access do not move automatically: each
          requires separate approval by another operator.
        </p>

        {!hydrated && <p role="status" className="mt-6 text-muted">Checking your session…</p>}
        {hydrated && !user && state !== "confirmed" && (
          <div className="mt-6 rounded-xl border border-border bg-surface p-5">
            <p className="text-sm text-muted">
              Sign in to the account that requested this change, then reopen the confirmation link
              if it was in your email.
            </p>
            <Link href="/login" className="mt-4 inline-block text-sm font-medium text-accent">
              Sign in
            </Link>
          </div>
        )}

        {hydrated && user && state !== "confirmed" && (
          <section className="mt-6 rounded-xl border border-border bg-surface p-5">
            {proof ? (
              <>
                <h2 className="text-base font-semibold">Confirm your new address</h2>
                <p className="mt-2 text-sm text-muted">New address: {newEmail}</p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void confirmChange()}
                  className="mt-5 rounded-full bg-gradient-to-r from-accent to-accent-2 px-5 py-2 text-sm font-medium text-white disabled:opacity-60"
                >
                  {busy ? "Confirming…" : "Confirm email change"}
                </button>
              </>
            ) : (
              <form onSubmit={(event) => void requestChange(event)} className="space-y-4">
                <h2 className="text-base font-semibold">Request a new-address link</h2>
                <label className="block text-sm" htmlFor="new-account-email">New email</label>
                <input id="new-account-email" type="email" required autoComplete="email"
                  value={newEmail} onChange={(event) => setNewEmail(event.target.value)}
                  className="w-full rounded-lg border border-border bg-surface-2 px-4 py-3 text-foreground outline-none focus:border-accent" />
                <label className="block text-sm" htmlFor="current-account-password">Current password</label>
                <input id="current-account-password" type="password" required autoComplete="current-password"
                  value={password} onChange={(event) => setPassword(event.target.value)}
                  className="w-full rounded-lg border border-border bg-surface-2 px-4 py-3 text-foreground outline-none focus:border-accent" />
                <button type="submit" disabled={busy}
                  className="rounded-full bg-gradient-to-r from-accent to-accent-2 px-5 py-2 text-sm font-medium text-white disabled:opacity-60">
                  {busy ? "Sending…" : "Send confirmation link"}
                </button>
              </form>
            )}
          </section>
        )}

        {message && <p role="status" className="mt-5 text-sm text-muted">{message}</p>}
        {state === "confirmed" && (
          <Link href="/login" className="mt-5 inline-block text-sm font-medium text-accent">
            Sign in with your new email
          </Link>
        )}
      </main>
    </div>
  );
}
