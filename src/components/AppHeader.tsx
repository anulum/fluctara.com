// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Shared application header with primary navigation
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/auth";
import { useMessages } from "@/lib/i18n";
import { FeatureAvailability } from "./FeatureAvailability";
import { FEATURES, NAVIGATION } from "@/lib/features";
import { useMembershipAccess } from "./MembershipAccessProvider";
import { ThemeToggle } from "@/components/ThemeToggle";

/** Group existing destinations without treating a menu link as execution admission. */
export function AppHeader() {
  const { user, logout } = useAuth();
  const [logoutPending, setLogoutPending] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const logoutActive = useRef(false);
  const signOut = async () => {
    if (logoutActive.current) return;
    logoutActive.current = true;
    setLogoutPending(true);
    setLogoutError(null);
    try {
      await logout();
    } catch {
      setLogoutError("Sign out could not be confirmed. You may still be signed in. Try again when connected.");
    } finally {
      logoutActive.current = false;
      setLogoutPending(false);
    }
  };
  const pathname = usePathname();
  const messages = useMessages();
  const membership = useMembershipAccess();
  const focusMain = useCallback(() => {
    const main = document.querySelector("main");
    if (!(main instanceof HTMLElement)) return;
    main.id = "main-content";
    main.tabIndex = -1;
    main.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const main = document.querySelector("main");
    if (!(main instanceof HTMLElement)) return;
    main.id = "main-content";
    main.tabIndex = -1;
  }, [pathname]);

  return (
    <>
      <a
        href="#main-content"
        className="skip-link"
        onClick={() => window.requestAnimationFrame(focusMain)}
      >
        Skip to main content
      </a>
      <header className="border-b border-border px-4 py-3 sm:px-6">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
          <Link
            href="/session"
            prefetch={false}
            className="inline-flex min-h-11 shrink-0 items-center text-lg font-semibold tracking-tight bg-gradient-to-r from-accent to-accent-2 bg-clip-text text-transparent"
          >
            {messages.app.brand}
          </Link>
          <div className="ml-auto flex min-w-0 max-w-full flex-wrap items-center justify-end gap-2 text-sm text-muted">
            {user && <span className="hidden min-w-0 truncate sm:inline">{user.display_name}</span>}
            {user ? <Link href="/membership" prefetch={false} className="inline-flex min-h-11 items-center px-2" aria-label="Your membership">
              {messages.app.nav.membership}
            </Link> : <span aria-hidden="true" className="invisible inline-flex min-h-11 items-center px-2">{messages.app.nav.membership}</span>}
            <ThemeToggle />
            <button
              type="button"
              onClick={() => void signOut()}
              disabled={logoutPending}
              className="min-h-11 shrink-0 px-2 hover:text-foreground transition-colors"
            >
              {messages.app.signOut}
            </button>
          </div>
        </div>
        {logoutError && <p role="alert" className="mt-2 text-sm text-red-400">{logoutError}</p>}
        <nav aria-label="Primary" className="mt-3 flex flex-wrap items-start gap-2 text-sm">
          {(["listen", "create", "practice", "account"] as const).map((group) => (
            <details key={group} className="group min-w-0 max-w-full rounded-lg border border-border bg-surface" open={group === "listen" || NAVIGATION.some((item) => item.navGroup === group && (item.href === pathname || item.aliases?.includes(pathname)))}>
              <summary className="min-h-11 cursor-pointer px-3 py-3 font-medium">{messages.app.nav[`group_${group}`]}</summary>
              <div className="flex flex-wrap gap-1 p-2 pt-0">
                {NAVIGATION.filter((item) => item.navGroup === group).map((item) => {
                  const active = pathname === item.href || item.aliases?.includes(pathname);
                  const eligibility = item.membershipFeature ? membership.value?.features[item.membershipFeature] : undefined;
                  return <Link key={item.key} href={item.href!} prefetch={false} aria-current={active ? "page" : undefined}
                    className="nav-link max-w-full flex-wrap">
                    <span className="min-w-0 break-words">{messages.app.nav[item.navKey!]}</span>
                    {item.status === "lab" && <span className="text-[10px] uppercase">Lab</span>}
                    {item.membershipFeature && <span className="inline-flex w-20 max-w-full shrink-0 justify-end text-[10px] uppercase">{eligibility && !eligibility.eligible ? eligibility.minimum_tier : null}</span>}
                  </Link>;
                })}
              </div>
            </details>
          ))}
        </nav>
        {membership.status === "error" && <p role="status" className="mt-2 text-sm text-muted">
          Membership could not be verified. Your library and account remain accessible.{" "}
          <button type="button" onClick={membership.refresh} className="min-h-11 underline">Retry membership</button>
        </p>}
        {FEATURES.filter((item) => item.href === pathname || item.aliases?.includes(pathname)).map((item) =>
          <FeatureAvailability key={item.key} feature={item} />)}
      </header>
    </>
  );
}
