// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Security: enrol / manage TOTP two-factor authentication.
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth";
import { api, type MFAEnroll } from "@/lib/api";
import { AppHeader } from "@/components/AppHeader";
import { PasskeyControls } from "@/components/PasskeyControls";

type Stage = "idle" | "confirm-password" | "enrolling" | "recovery";

const PENDING_ENROLLMENT_PREFIX = "fluctara.mfa-pending-enrollment.v1:";
const POST_LOGIN_RETURN_KEY = "fluctara.post-login-return.v1";

function readPendingEnrollmentId(userId: string): string | null {
  try {
    return window.sessionStorage.getItem(`${PENDING_ENROLLMENT_PREFIX}${userId}`);
  } catch {
    return null;
  }
}

function writePendingEnrollmentId(userId: string, enrollmentId: string | null): void {
  try {
    const key = `${PENDING_ENROLLMENT_PREFIX}${userId}`;
    if (enrollmentId) window.sessionStorage.setItem(key, enrollmentId);
    else window.sessionStorage.removeItem(key);
  } catch {
    /* sessionStorage unavailable */
  }
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

/** Manage the signed-in account's two-factor authentication, passkeys, email, and sessions. */
export default function SecurityPage() {
  const { user, hydrated, logoutAll } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  if (!hydrated || !user) {
    return (
      <div className="flex-1 flex items-center justify-center text-muted">Loading…</div>
    );
  }

  return (
    <SecurityContent
      key={user.id}
      userId={user.id}
      logoutAll={logoutAll}
      hasPassword={user.has_password !== false}
    />
  );
}

function SecurityContent({
  userId,
  logoutAll,
  hasPassword,
}: {
  userId: string;
  logoutAll: () => Promise<void>;
  hasPassword: boolean;
}) {
  const router = useRouter();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [stage, setStage] = useState<Stage>("idle");
  const [enroll, setEnroll] = useState<MFAEnroll | null>(null);
  const [enrollPassword, setEnrollPassword] = useState("");
  const [pendingEnrollmentId, setPendingEnrollmentId] = useState<string | null>(() =>
    readPendingEnrollmentId(userId),
  );
  const [setupInterrupted, setSetupInterrupted] = useState(false);
  const [recoverCode, setRecoverCode] = useState("");
  const [showRegenerate, setShowRegenerate] = useState(false);
  const [regenPassword, setRegenPassword] = useState("");
  const [regenCode, setRegenCode] = useState("");
  const [code, setCode] = useState("");
  const primaryBtn =
    "rounded-full bg-gradient-to-r from-accent to-accent-2 px-5 py-2 text-sm font-medium text-white disabled:opacity-60";
  const fieldCls =
    "w-full rounded-lg border border-border bg-surface-2 px-4 py-3 outline-none focus:border-accent";
  const [recovery, setRecovery] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const activeRef = useRef(true);

  useEffect(() => {
    activeRef.current = true;
    return () => {
      activeRef.current = false;
    };
  }, []);

  const refreshStatus = useCallback(async () => {
    try {
      const status = await api.mfaStatus();
      if (activeRef.current) setEnabled(status.enabled);
    } catch (e) {
      if (activeRef.current) setError(errorMessage(e, "Could not read status"));
    }
  }, []);

  useEffect(() => {
    let active = true;
    api
      .mfaStatus()
      .then((s) => {
        if (active) setEnabled(s.enabled);
      })
      .catch((e) => {
        if (active) setError(errorMessage(e, "Could not read status"));
      });
    return () => {
      active = false;
    };
  }, []);

  const startEnroll = async () => {
    setError(null);
    setBusy(true);
    try {
      const next = await api.mfaEnroll(enrollPassword);
      if (!activeRef.current) return;
      setEnroll(next);
      setSetupInterrupted(false);
      if (next.enrollment_id) {
        writePendingEnrollmentId(userId, next.enrollment_id);
        setPendingEnrollmentId(next.enrollment_id);
      }
      setStage("enrolling");
    } catch (e) {
      if (activeRef.current) setError(errorMessage(e, "Enrollment failed"));
    } finally {
      if (activeRef.current) {
        setEnrollPassword("");
        setBusy(false);
      }
    }
  };

  const confirmEnable = async () => {
    setError(null);
    setNotice(null);
    setSetupInterrupted(false);
    setBusy(true);
    const enrollmentId = enroll?.enrollment_id ?? pendingEnrollmentId ?? undefined;
    try {
      const res = enrollmentId
        ? await api.mfaEnable(code.trim(), enrollmentId)
        : await api.mfaEnable(code.trim());
      if (!activeRef.current) return;
      writePendingEnrollmentId(userId, null);
      setPendingEnrollmentId(null);
      setEnroll(null);
      setRecovery(res.recovery_codes);
      setNotice(
        res.security_notice_status === "queued" || res.notification_queued === false
          ? "Two-factor enabled. Security notice email queued for retry."
          : null,
      );
      setStage("recovery");
      setCode("");
      await refreshStatus();
    } catch (e) {
      if (activeRef.current) {
        const msg = errorMessage(e, "Could not confirm setup");
        const likelyInterrupted =
          Boolean(enrollmentId) && !/invalid.*code|wrong.*code/i.test(msg);
        setSetupInterrupted(likelyInterrupted);
        setError(
          likelyInterrupted
            ? `${msg}. If two-factor setup completed before the response arrived, sign in again with your password and a fresh authenticator code, then return to Security to recover or regenerate your recovery codes.`
            : msg,
        );
      }
    } finally {
      if (activeRef.current) setBusy(false);
    }
  };

  const continueToReauth = () => {
    try {
      window.sessionStorage.setItem(POST_LOGIN_RETURN_KEY, "/security");
    } catch {
      /* sessionStorage unavailable */
    }
    router.replace("/login");
  };

  const recoverRecentSetupCodes = async () => {
    if (!pendingEnrollmentId) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await api.mfaEnable(recoverCode.trim(), pendingEnrollmentId);
      if (!activeRef.current) return;
      writePendingEnrollmentId(userId, null);
      setPendingEnrollmentId(null);
      setRecoverCode("");
      setRecovery(res.recovery_codes);
      setNotice(
        res.security_notice_status === "queued" || res.notification_queued === false
          ? "Two-factor recovery codes restored. Security notice email queued for retry."
          : "Two-factor recovery codes restored from your recent setup.",
      );
      setStage("recovery");
    } catch (e) {
      if (activeRef.current) {
        const msg = errorMessage(e, "Could not recover setup codes");
        if (/already enabled|expired|409/i.test(msg)) {
          writePendingEnrollmentId(userId, null);
          setPendingEnrollmentId(null);
          setShowRegenerate(true);
          setError(
            "The recent setup recovery window has expired. Regenerate a fresh set of recovery codes below using your password and authenticator code.",
          );
        } else {
          setError(msg);
        }
      }
    } finally {
      if (activeRef.current) setBusy(false);
    }
  };

  const regenerateCodes = async () => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await api.mfaRegenerateRecoveryCodes(regenPassword, regenCode.trim());
      if (!activeRef.current) return;
      writePendingEnrollmentId(userId, null);
      setPendingEnrollmentId(null);
      setRegenPassword("");
      setRegenCode("");
      setShowRegenerate(false);
      setRecovery(res.recovery_codes);
      setNotice(
        res.security_notice_status === "queued" || res.notification_queued === false
          ? "Recovery codes regenerated. Security notice email queued for retry."
          : "New recovery codes generated. Previous codes are no longer valid.",
      );
      setStage("recovery");
      await refreshStatus();
    } catch (e) {
      if (activeRef.current) setError(errorMessage(e, "Could not regenerate recovery codes"));
    } finally {
      if (activeRef.current) setBusy(false);
    }
  };

  const disable = async () => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await api.mfaDisable(code.trim());
      if (!activeRef.current) return;
      setNotice(
        res.security_notice_status === "queued" || res.notification_queued === false
          ? "Two-factor disabled. Security notice email queued for retry."
          : null,
      );
      setCode("");
      setStage("idle");
      await refreshStatus();
    } catch (e) {
      if (activeRef.current) setError(errorMessage(e, "Invalid code"));
    } finally {
      if (activeRef.current) setBusy(false);
    }
  };

  const signOutAllDevices = async () => {
    setError(null);
    setBusy(true);
    try {
      await logoutAll();
      if (!activeRef.current) return;
      router.replace("/login");
    } catch (e) {
      if (activeRef.current) setError(errorMessage(e, "Could not sign out all devices"));
    } finally {
      if (activeRef.current) setBusy(false);
    }
  };

  const codeInput = (
    <input
      className={`${fieldCls} text-center font-mono tracking-widest`}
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

        {notice && (
          <p
            role="status"
            className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-sm text-amber-200"
          >
            {notice}
          </p>
        )}
        {error && (
          <p role="alert" className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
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
              type="button"
              onClick={() => {
                setError(null);
                setEnrollPassword("");
                setStage("confirm-password");
              }}
              disabled={busy}
              className={`mt-4 ${primaryBtn}`}
            >
              Enable two-factor
            </button>
          )}

          {/* Confirm password before issuing a new TOTP secret */}
          {enabled === false && stage === "confirm-password" && (
            <div className="mt-4 space-y-3">
              <label
                className="block text-xs uppercase tracking-wide text-muted"
                htmlFor="mfa-enroll-password"
              >
                Confirm your password
              </label>
              <input
                id="mfa-enroll-password"
                type="password"
                autoComplete="current-password"
                className={fieldCls}
                value={enrollPassword}
                onChange={(e) => setEnrollPassword(e.target.value)}
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void startEnroll()}
                  disabled={busy || enrollPassword.length < 8}
                  className={primaryBtn}
                >
                  {busy ? "…" : "Continue"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEnrollPassword("");
                    setError(null);
                    setStage("idle");
                  }}
                  className="rounded-full border border-border px-5 py-2 text-sm"
                >
                  Cancel
                </button>
              </div>
            </div>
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
                className={`w-full ${primaryBtn}`}
              >
                {busy ? "…" : "Verify & enable"}
              </button>
              {setupInterrupted && (
                <div className="rounded-lg border border-amber-500/40 bg-amber-950/30 p-3 text-sm text-amber-100">
                  <p>
                    Your previous session may have been replaced when setup finished. Sign in again
                    with your password and authenticator code to recover your recovery codes.
                  </p>
                  <button
                    type="button"
                    onClick={continueToReauth}
                    className="mt-2 rounded-full border border-amber-300/60 px-4 py-1.5 text-sm text-amber-100"
                  >
                    Sign in again
                  </button>
                </div>
              )}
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
                onClick={() => {
                  setRecovery([]);
                  setStage("idle");
                }}
                className="rounded-full border border-border px-5 py-2 text-sm"
              >
                Done — I saved them
              </button>
            </div>
          )}

          {/* Enabled → offer recovery-code handoff, regeneration, or disable */}
          {enabled === true && stage === "idle" && (
            <div className="mt-4 space-y-4">
              {pendingEnrollmentId && (
                <div className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-950/30 p-3">
                  <p className="text-sm text-amber-100">
                    Your recent two-factor setup finished before recovery codes were shown. Enter a
                    current authenticator code to retrieve them.
                  </p>
                  <input
                    className={`${fieldCls} text-center font-mono tracking-widest`}
                    inputMode="numeric"
                    placeholder="123456"
                    value={recoverCode}
                    onChange={(e) => setRecoverCode(e.target.value)}
                    aria-label="Recovery handoff authentication code"
                  />
                  <button
                    type="button"
                    onClick={() => void recoverRecentSetupCodes()}
                    disabled={busy || recoverCode.trim().length < 6}
                    className={primaryBtn}
                  >
                    {busy ? "…" : "Recover setup codes"}
                  </button>
                </div>
              )}

              <div className="space-y-3 rounded-lg border border-border bg-surface-2/60 p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm text-muted">
                    Need new one-time recovery codes? Generating a new set invalidates earlier codes.
                  </p>
                  {!showRegenerate && (
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setShowRegenerate(true);
                      }}
                      disabled={busy}
                      className="shrink-0 rounded-full border border-border px-4 py-1.5 text-sm disabled:opacity-60"
                    >
                      Regenerate recovery codes
                    </button>
                  )}
                </div>
                {showRegenerate && (
                  <div className="space-y-2">
                    <input
                      type="password"
                      className={fieldCls}
                      placeholder="Current password"
                      value={regenPassword}
                      onChange={(e) => setRegenPassword(e.target.value)}
                      aria-label="Current password to regenerate recovery codes"
                      autoComplete="current-password"
                    />
                    <input
                      className={`${fieldCls} text-center font-mono tracking-widest`}
                      inputMode="numeric"
                      placeholder="123456"
                      value={regenCode}
                      onChange={(e) => setRegenCode(e.target.value)}
                      aria-label="Authenticator code to regenerate recovery codes"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void regenerateCodes()}
                        disabled={busy || !regenPassword || regenCode.trim().length < 6}
                        className={primaryBtn}
                      >
                        {busy ? "…" : "Confirm regeneration"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowRegenerate(false);
                          setRegenPassword("");
                          setRegenCode("");
                        }}
                        className="rounded-full border border-border px-4 py-2 text-sm"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-3">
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
            </div>
          )}
        </section>

        <PasskeyControls hasPassword={hasPassword} />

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
