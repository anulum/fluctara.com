// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Login / register screen
"use client";

import { structureFragment } from "@/lib/structure-fragment";
import { failureText } from "@/lib/failure-text";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PoliteMessage } from "@/components/PoliteMessage";
import { cancelPendingConditionalSignIn, useAuth } from "@/lib/auth";
import {
  dismissIncompleteCleanupNotice,
  incompleteCleanupNotice,
  subscribeIncompleteCleanupNotice,
} from "@/lib/privacy-controls";
import {
  conditionalMediationSupported,
  PasskeyAbortError,
  passkeysSupported,
} from "@/lib/webauthn";
import styles from "./login.module.css";

function LoginWaveformBackground() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const waves = [
      { freq: 0.008, amp: 0.25, speed: 0.015, alpha: 0.5 },
      { freq: 0.012, amp: 0.18, speed: -0.02, alpha: 0.35 },
      { freq: 0.006, amp: 0.3, speed: 0.01, alpha: 0.25 },
      { freq: 0.015, amp: 0.12, speed: -0.025, alpha: 0.2 },
    ];
    let frame = 0;
    let tick = 0;

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      canvas.width = canvas.offsetWidth * dpr;
      canvas.height = canvas.offsetHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const draw = () => {
      const w = canvas.offsetWidth;
      const h = canvas.offsetHeight;
      ctx.clearRect(0, 0, w, h);
      const accent = getComputedStyle(canvas).getPropertyValue("--accent").trim();
      for (const wave of waves) {
        ctx.beginPath();
        ctx.strokeStyle = accent;
        ctx.globalAlpha = wave.alpha;
        ctx.lineWidth = 1.5;
        for (let x = 0; x <= w; x += 2) {
          const y = h / 2 + Math.sin(x * wave.freq + tick * wave.speed) * h * wave.amp;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      tick += 1;
      if (!reducedMotion) frame = window.requestAnimationFrame(draw);
    };

    resize();
    window.addEventListener("resize", resize);
    draw();

    return () => {
      window.removeEventListener("resize", resize);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full opacity-60"
    />
  );
}

export default function LoginPage() {
  const { login, register, registerWithPasskey, verifyMfa, signInWithPasskey } = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register" | "mfa">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Kept by a sign-out whose browser cleanup was incomplete; the privacy page redirected before it could say so.
  const cleanupNotice = useSyncExternalStore(
    subscribeIncompleteCleanupNotice,
    incompleteCleanupNotice,
    () => null,
  );

  const enterSession = () => {
    dismissIncompleteCleanupNotice();
    const fragment = structureFragment(window.location.hash);
    let target = fragment ? "/devices" + fragment : "/session";
    try {
      const next = window.sessionStorage.getItem("fluctara.post-login-return.v1");
      if (next === "/security") {
        window.sessionStorage.removeItem("fluctara.post-login-return.v1");
        target = "/security";
      }
    } catch {
      /* sessionStorage unavailable */
    }
    router.replace(target);
  };

  const conditionalAbortRef = useRef<AbortController | null>(null);
  const attemptGenRef = useRef(0);

  const abortBackgroundConditional = (): number => {
    attemptGenRef.current += 1;
    conditionalAbortRef.current?.abort();
    conditionalAbortRef.current = null;
    cancelPendingConditionalSignIn();
    return attemptGenRef.current;
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const myGen = abortBackgroundConditional();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      if (mode === "mfa") {
        await verifyMfa(code.trim());
        if (myGen === attemptGenRef.current) enterSession();
      } else if (mode === "login") {
        const { mfaRequired } = await login(email, password);
        if (myGen !== attemptGenRef.current) return;
        if (mfaRequired) {
          setMode("mfa");
          return;
        }
        enterSession();
      } else {
        const result = await register(email, password, displayName);
        if (myGen !== attemptGenRef.current) return;
        if (result.verificationRequired) {
          setNotice("Check your email to verify this account, then sign in.");
          setMode("login");
          setPassword("");
          return;
        }
      }
    } catch (err) {
      if (myGen !== attemptGenRef.current || err instanceof PasskeyAbortError) return;
      setError(failureText(err, "Something went wrong"));
    } finally {
      if (myGen === attemptGenRef.current) setBusy(false);
    }
  };

  const passkeysAvailable = useSyncExternalStore(
    () => () => {},
    passkeysSupported,
    () => false,
  );
  const signInWithPasskeyRef = useRef(signInWithPasskey);
  const enterSessionRef = useRef(enterSession);
  useEffect(() => {
    signInWithPasskeyRef.current = signInWithPasskey;
    enterSessionRef.current = enterSession;
  });

  useEffect(() => {
    if (mode !== "login" || !passkeysAvailable || notice !== null) return;
    let active = true;
    const myGen = attemptGenRef.current;
    const controller = new AbortController();
    conditionalAbortRef.current = controller;
    void conditionalMediationSupported().then(async (supported) => {
      if (!active || !supported || controller.signal.aborted || myGen !== attemptGenRef.current) {
        return;
      }
      try {
        await signInWithPasskeyRef.current(undefined, {
          mediation: "conditional",
          signal: controller.signal,
        });
        if (active && !controller.signal.aborted && myGen === attemptGenRef.current) {
          enterSessionRef.current();
        }
      } catch (err) {
        if (
          !active ||
          controller.signal.aborted ||
          myGen !== attemptGenRef.current ||
          err instanceof PasskeyAbortError
        ) {
          return;
        }
        setError(failureText(err, "Passkey sign-in failed"));
      }
    });
    return () => {
      active = false;
      controller.abort();
      if (conditionalAbortRef.current === controller) conditionalAbortRef.current = null;
    };
  }, [mode, passkeysAvailable, notice]);

  const signInWithAPasskey = async () => {
    const myGen = abortBackgroundConditional();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await signInWithPasskey(email.trim() || undefined);
      if (myGen === attemptGenRef.current) enterSession();
    } catch (err) {
      if (myGen !== attemptGenRef.current || err instanceof PasskeyAbortError) return;
      setError(failureText(err, "Passkey sign-in failed"));
    } finally {
      if (myGen === attemptGenRef.current) setBusy(false);
    }
  };

  const createAccountWithPasskey = async () => {
    abortBackgroundConditional();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const result = await registerWithPasskey(email, displayName);
      if (result.verificationRequired) {
        setNotice("Check your email to verify this account, then sign in with your passkey.");
        setMode("login");
        setPassword("");
      }
    } catch (err) {
      setError(failureText(err, "Passkey signup failed"));
    } finally {
      setBusy(false);
    }
  };

  const inputClass =
    "w-full rounded-lg border border-border bg-surface-2 px-4 py-3 text-foreground placeholder:text-muted outline-none focus:border-accent transition-colors";

  return (
    <div className={`${styles.page} relative flex-1 overflow-hidden`}>
      <LoginWaveformBackground />
      <div className={`${styles.wash} pointer-events-none absolute inset-0`} />

      <div className="relative z-10 flex min-h-full flex-col px-4 py-5 sm:px-6 lg:px-10">
        <header className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3">
          <a
            href="https://fluctara.com/"
            className={`${styles.wordmark} text-base text-foreground`}
          >
            Fluctara
          </a>
          <nav aria-label="Public links" className="flex flex-wrap items-center gap-2 text-sm">
            <a
              className="rounded-full px-3 py-1.5 text-muted hover:text-foreground"
              href="https://fluctara.com/"
            >
              Home
            </a>
            <a
              className="rounded-full px-3 py-1.5 text-muted hover:text-foreground"
              href="https://fluctara.com/#license"
            >
              Pricing
            </a>
            <a
              className="rounded-full px-3 py-1.5 text-muted hover:text-foreground"
              href="https://fluctara.com/#science"
            >
              Safety
            </a>
            <a
              className="rounded-full px-3 py-1.5 text-muted hover:text-foreground"
              href="mailto:protoscience@anulum.li?subject=Fluctara%20support"
            >
              Support
            </a>
          </nav>
        </header>

        <main className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-10 py-10 lg:grid-cols-[minmax(0,1fr)_390px] lg:py-14">
          <section className="max-w-2xl">
            <a
              href="https://fluctara.com/"
              className="inline-flex text-sm font-medium text-accent hover:underline"
            >
              Back to fluctara.com
            </a>
            <h1 className={`${styles.wordmark} mt-8 max-w-xl text-4xl text-foreground sm:text-6xl`}>
              Fluctara
            </h1>
            <p className="mt-4 text-xl text-foreground">Adaptive audio entrainment instrument</p>
            <p className="mt-4 max-w-xl text-base leading-7 text-muted">
              Session planning, generated audio, biofeedback, devices, progress tracking and
              membership management in the current Fluctara app.
            </p>
            <div className="mt-8 grid gap-3 text-sm text-muted sm:grid-cols-3">
              <div className="border-l border-accent/50 pl-3">
                <p className="font-medium text-foreground">Real sessions</p>
                <p className="mt-1">Sign in to start a session or return to a linked structure.</p>
              </div>
              <div className="border-l border-accent/50 pl-3">
                <p className="font-medium text-foreground">Billing ready</p>
                <p className="mt-1">Plans and checkout live under Membership.</p>
              </div>
              <div className="border-l border-accent/50 pl-3">
                <p className="font-medium text-foreground">Installable</p>
                <p className="mt-1">PWA shortcuts start at the session page.</p>
              </div>
            </div>
          </section>

          <section aria-label="Account access" className="w-full">
            <div className="mb-5 text-center lg:text-left">
              <h2 className="text-2xl font-semibold tracking-tight">
                {mode === "register"
                  ? "Create your account"
                  : mode === "mfa"
                    ? "Verify sign-in"
                    : "Sign in"}
              </h2>
              <p className="mt-2 text-sm text-muted">
                Use the same email address that was invited or granted access.
              </p>
            </div>

            <form
              onSubmit={submit}
              className="space-y-4 rounded-2xl border border-border bg-surface/82 p-6 shadow-2xl shadow-black/30 backdrop-blur-md"
            >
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
                      autoComplete="name"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      required
                    />
                  )}
                  <input
                    className={inputClass}
                    type="email"
                    placeholder="Email"
                    autoComplete={mode === "login" ? "username webauthn" : "email"}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                  <input
                    className={inputClass}
                    type="password"
                    placeholder="Password (min 8 characters)"
                    autoComplete={mode === "register" ? "new-password" : "current-password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    minLength={8}
                    required
                  />
                  {mode === "login" && (
                    <div className="flex items-center justify-between gap-3">
                      <Link
                        href="/reset-password?mode=passkey"
                        prefetch={false}
                        className="text-sm text-accent hover:underline"
                      >
                        Recover passkey
                      </Link>
                      <Link href="/reset-password" prefetch={false} className="text-sm text-accent hover:underline">
                        Forgot password?
                      </Link>
                    </div>
                  )}
                </>
              )}

              {cleanupNotice && (
                <div role="status" className="space-y-2 text-sm text-red-400">
                  <p>{cleanupNotice}</p>
                  <button
                    type="button"
                    onClick={dismissIncompleteCleanupNotice}
                    className="text-accent hover:underline"
                  >
                    Dismiss
                  </button>
                </div>
              )}
              <PoliteMessage message={notice} className="text-sm text-accent" />
              {error && <p role="alert" className="text-sm text-red-400">{error}</p>}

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

              {mode === "login" && passkeysAvailable && (
                <>
                  <p className="text-center text-xs uppercase tracking-wide text-muted">or</p>
                  <button
                    type="button"
                    onClick={() => void signInWithAPasskey()}
                    disabled={busy}
                    className="w-full rounded-lg border border-border px-4 py-3 font-medium transition-colors hover:border-accent disabled:opacity-50"
                  >
                    {busy ? "Please wait…" : "Sign in with a passkey"}
                  </button>
                  <p className="text-center text-xs text-muted">
                    Use your device&apos;s unlock — no email or password needed.
                  </p>
                </>
              )}
              {mode === "register" && passkeysAvailable && (
                <>
                  <p className="text-center text-xs uppercase tracking-wide text-muted">or</p>
                  <button
                    type="button"
                    onClick={() => void createAccountWithPasskey()}
                    disabled={busy}
                    className="w-full rounded-lg border border-border px-4 py-3 font-medium transition-colors hover:border-accent disabled:opacity-50"
                  >
                    {busy ? "Please wait…" : "Create account with a passkey"}
                  </button>
                  <p className="text-center text-xs text-muted">
                    Creates a passwordless account protected by your device passkey.
                  </p>
                </>
              )}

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
                      setNotice(null);
                    }}
                    className="text-accent hover:underline"
                  >
                    {mode === "login" ? "Create one" : "Sign in"}
                  </button>
                </p>
              )}
            </form>

            <p className="mt-4 rounded-xl border border-border bg-surface/65 px-4 py-3 text-sm leading-6 text-muted backdrop-blur">
              Invited users keep their granted access when they register with the approved email
              address. New paid accounts can manage membership after sign-in.
            </p>
          </section>
        </main>

        <footer className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 pb-3 text-xs text-muted">
          <span>Fluctara account access</span>
          <nav aria-label="Legal and support links" className="flex flex-wrap gap-4">
            <a className="hover:text-foreground" href="https://fluctara.com/privacy-policy.html">
              Privacy
            </a>
            <a className="hover:text-foreground" href="https://fluctara.com/terms.html">
              Terms
            </a>
            <a
              className="hover:text-foreground"
              href="mailto:protoscience@anulum.li?subject=Fluctara%20support"
            >
              Contact support
            </a>
          </nav>
          <p className="flex w-full flex-wrap items-center gap-2 pt-3 text-[0.65rem] uppercase tracking-[0.08em]">
            <span>Swiss technology</span>{" "}
            <svg
              width="14"
              height="14"
              viewBox="0 0 32 32"
              aria-hidden="true"
              focusable="false"
              className="shrink-0"
            >
              <path fill="#da291c" d="M0 0h32v32H0z" />
              <path fill="#fff" d="M13 6h6v7h7v6h-7v7h-6v-7H6v-6h7z" />
            </svg>{" "}
            <span>Engineered in Switzerland</span>
          </p>
        </footer>
      </div>
    </div>
  );
}
