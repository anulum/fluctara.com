// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Security: enrol / manage TOTP two-factor authentication.
"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth";
import { api, type MFAEnroll } from "@/lib/api";
import { AppHeader } from "@/components/AppHeader";
import { PasskeyControls } from "@/components/PasskeyControls";

type Stage = "idle" | "enrolling" | "recovery";

export default function SecurityPage() {
  const { user, hydrated, logoutAll } = useAuth();
  const router = useRouter();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [stage, setStage] = useState<Stage>("idle");
  const [enroll, setEnroll] = useState<MFAEnroll | null>(null);
  const [code, setCode] = useState("");
  const [recovery, setRecovery] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  const refreshStatus = useCallback(async () => {
    try {
      setEnabled((await api.mfaStatus()).enabled);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read status");
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    let active = true;
    api
      .mfaStatus()
      .then((s) => {
        if (active) setEnabled(s.enabled);
      })
      .catch((e) => {
        if (active) setError(e instanceof Error ? e.message : "Could not read status");
      });
    return () => {
      active = false;
    };
  }, [user]);

  const startEnroll = async () => {
    setError(null);
    setBusy(true);
    try {
      setEnroll(await api.mfaEnroll());
      setStage("enrolling");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Enrollment failed");
    } finally {
      setBusy(false);
    }
  };

  const confirmEnable = async () => {
    setError(null);
    setBusy(true);
    try {
      const res = await api.mfaEnable(code.trim());
      setRecovery(res.recovery_codes);
      setStage("recovery");
      setCode("");
      await refreshStatus();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Invalid code");
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setError(null);
    setBusy(true);
    try {
      await api.mfaDisable(code.trim());
      setCode("");
      setStage("idle");
      await refreshStatus();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Invalid code");
    } finally {
      setBusy(false);
    }
  };

  const signOutAllDevices = async () => {
    setError(null);
    setBusy(true);
    try {
      await logoutAll();
      router.replace("/login");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not sign out all devices");
    } finally {
      setBusy(false);
    }
  };

  if (!hydrated || !user) {
    return (
      <div className="flex-1 flex items-center justify-center text-muted">Loading…</div>
    );
  }

  const codeInput = (
    <input
      className="w-full rounded-lg border border-border bg-surface-2 px-4 py-3 text-center font-mono tracking-widest outline-none focus:border-accent"
      inputMode="numeric"
      placeholder="123456"
      value={code}
      onChange={(e) => setCode(e.target.value)}
      aria-label="Authentication code"
    />
  );

  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-xl px-6 py-8">
        <h2 className="text-xl font-semibold">Security</h2>
        <p className="mt-1 text-sm text-muted">
          A passkey replaces your password with your device&apos;s own unlock.
          Two-factor authentication adds a one-time code on top of a password.
        </p>

        {error && (
          <p className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
            {error}
          </p>
        )}

        <section className="mt-6 rounded-xl border border-border bg-surface p-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Two-factor authentication (TOTP)</h3>
            <span
              className={`rounded-full px-2 py-0.5 text-xs ${
                enabled ? "bg-emerald-500/15 text-emerald-400" : "bg-border text-muted"
              }`}
            >
              {enabled == null ? "…" : enabled ? "On" : "Off"}
            </span>
          </div>

          {/* Not enabled → offer to enrol */}
          {enabled === false && stage === "idle" && (
            <button
              onClick={() => void startEnroll()}
              disabled={busy}
              className="mt-4 rounded-full bg-gradient-to-r from-accent to-accent-2 px-5 py-2 text-sm font-medium text-white disabled:opacity-60"
            >
              {busy ? "…" : "Enable two-factor"}
            </button>
          )}

          {/* Enrolling → show the secret + confirm with a code */}
          {stage === "enrolling" && enroll && (
            <div className="mt-4 space-y-3">
              <p className="text-sm text-muted">
                Add this key to your authenticator app (tap the link on mobile, or
                enter the key manually), then enter the 6-digit code it shows.
              </p>
              <a
                href={enroll.provisioning_uri}
                className="block break-all rounded-lg border border-accent/40 bg-accent/10 px-3 py-2 text-center text-sm text-accent"
              >
                Open in authenticator app
              </a>
              <div className="rounded-lg border border-border bg-surface-2 px-3 py-2">
                <p className="text-[10px] uppercase tracking-wide text-muted">Setup key</p>
                <p className="break-all font-mono text-sm">{enroll.secret}</p>
              </div>
              {codeInput}
              <button
                onClick={() => void confirmEnable()}
                disabled={busy || code.length < 6}
                className="w-full rounded-full bg-gradient-to-r from-accent to-accent-2 px-5 py-2 text-sm font-medium text-white disabled:opacity-60"
              >
                {busy ? "…" : "Verify & enable"}
              </button>
            </div>
          )}

          {/* Just enabled → show one-time recovery codes */}
          {stage === "recovery" && (
            <div className="mt-4 space-y-3">
              <p className="text-sm text-emerald-400">
                Two-factor is on. Save these one-time recovery codes somewhere safe —
                they are shown only once and each works if you lose your device.
              </p>
              <ul className="grid grid-cols-2 gap-2 rounded-lg border border-border bg-surface-2 p-3 font-mono text-sm">
                {recovery.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
              <button
                onClick={() => setStage("idle")}
                className="rounded-full border border-border px-5 py-2 text-sm"
              >
                Done — I saved them
              </button>
            </div>
          )}

          {/* Enabled → offer to disable */}
          {enabled === true && stage === "idle" && (
            <div className="mt-4 space-y-3">
              <p className="text-sm text-muted">
                Enter a current code to turn two-factor off.
              </p>
              {codeInput}
              <button
                onClick={() => void disable()}
                disabled={busy || code.length < 6}
                className="rounded-full border border-red-500/40 px-5 py-2 text-sm text-red-400 disabled:opacity-60"
              >
                {busy ? "…" : "Disable two-factor"}
              </button>
            </div>
          )}
        </section>

        <PasskeyControls />

        <section className="mt-4 rounded-xl border border-border bg-surface p-5">
          <h3 className="text-sm font-semibold">Account email</h3>
          <p className="mt-2 text-sm text-muted">
            Change your address with a new-inbox confirmation. Existing sessions end, and direct
            product grants or operator access pause until independently approved.
          </p>
          <Link href="/account/email-change" className="mt-4 inline-block text-sm font-medium text-accent">
            Change email
          </Link>
        </section>

        <section className="mt-4 rounded-xl border border-border bg-surface p-5">
          <h3 className="text-sm font-semibold">Account sessions</h3>
          <p className="mt-2 text-sm text-muted">
            Sign out every browser and device connected to this account.
          </p>
          <button
            type="button"
            onClick={() => void signOutAllDevices()}
            disabled={busy}
            className="mt-4 rounded-full border border-red-500/40 px-5 py-2 text-sm text-red-400 disabled:opacity-60"
          >
            {busy ? "…" : "Sign out all devices"}
          </button>
        </section>
      </main>
    </div>
  );
}
