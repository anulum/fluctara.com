// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Login / register screen
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";

export default function LoginPage() {
  const { login, register, verifyMfa } = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register" | "mfa">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === "mfa") {
        await verifyMfa(code.trim());
        router.replace("/session");
      } else if (mode === "login") {
        const { mfaRequired } = await login(email, password);
        if (mfaRequired) {
          setMode("mfa");
          return;
        }
        router.replace("/session");
      } else {
        await register(email, password, displayName);
        router.replace("/session");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  const inputClass =
    "w-full rounded-lg border border-border bg-surface-2 px-4 py-3 text-foreground placeholder:text-muted outline-none focus:border-accent transition-colors";

  return (
    <div className="flex-1 flex items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <h1 className="text-3xl font-semibold tracking-tight bg-gradient-to-r from-accent to-accent-2 bg-clip-text text-transparent">
            Fluctara
          </h1>
          <p className="mt-2 text-sm text-muted">Adaptive audio entrainment instrument</p>
        </div>

        <form onSubmit={submit} className="space-y-4 rounded-2xl border border-border bg-surface/70 p-6 backdrop-blur">
          {mode === "mfa" ? (
            <>
              <p className="text-sm text-muted">
                Enter the 6-digit code from your authenticator app (or a recovery code).
              </p>
              <input
                className={`${inputClass} text-center font-mono tracking-widest`}
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="123456"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                aria-label="Authentication code"
                autoFocus
                required
              />
            </>
          ) : (
            <>
              {mode === "register" && (
                <input
                  className={inputClass}
                  placeholder="Display name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  required
                />
              )}
              <input
                className={inputClass}
                type="email"
                placeholder="Email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
              <input
                className={inputClass}
                type="password"
                placeholder="Password (min 8 characters)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={8}
                required
              />
            </>
          )}

          {error && <p className="text-sm text-red-400">{error}</p>}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-gradient-to-r from-accent to-accent-2 px-4 py-3 font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {busy
              ? "Please wait…"
              : mode === "login"
                ? "Sign in"
                : mode === "register"
                  ? "Create account"
                  : "Verify"}
          </button>

          {mode === "mfa" ? (
            <p className="text-center text-sm text-muted">
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setCode("");
                  setError(null);
                }}
                className="text-accent hover:underline"
              >
                Back to sign in
              </button>
            </p>
          ) : (
            <p className="text-center text-sm text-muted">
              {mode === "login" ? "No account yet?" : "Already have an account?"}{" "}
              <button
                type="button"
                onClick={() => {
                  setMode(mode === "login" ? "register" : "login");
                  setError(null);
                }}
                className="text-accent hover:underline"
              >
                {mode === "login" ? "Create one" : "Sign in"}
              </button>
            </p>
          )}
        </form>
      </div>
    </div>
  );
}
