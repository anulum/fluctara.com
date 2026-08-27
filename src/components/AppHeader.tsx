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
import { useCallback, useEffect, useRef } from "react";
import { useAuth } from "@/lib/auth";
import { useMessages } from "@/lib/i18n";
import { ThemeToggle } from "@/components/ThemeToggle";

const NAV = [
  { href: "/onboarding", key: "setup" },
  { href: "/discover", key: "discover" },
  { href: "/session", key: "session" },
  { href: "/experiments", key: "experiments" },
  { href: "/studio", key: "studio" },
  { href: "/mixer", key: "mixer" },
  { href: "/plans", key: "plans" },
  // Keep the translation key and legacy route stable while navigation moves to
  // the unambiguous user-facing name.
  { href: "/sound-presets", key: "profiles", aliases: ["/profiles"] },
  { href: "/closedloop", key: "biofeedback" },
  { href: "/devices", key: "devices" },
  { href: "/membership", key: "membership" },
  { href: "/library", key: "library" },
  { href: "/rewards", key: "rewards" },
  { href: "/therapy", key: "therapy" },
  { href: "/mood", key: "mood" },
  { href: "/breathe", key: "breathe" },
  { href: "/generator", key: "generate" },
  { href: "/gamma", key: "gamma" },
  { href: "/spaceweather", key: "space" },
  { href: "/cosmos", key: "cosmos" },
  { href: "/language", key: "language" },
  { href: "/security", key: "security" },
  { href: "/mail/preferences", key: "mail" },
  { href: "/privacy", key: "privacy" },
] as const;

export function AppHeader() {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const messages = useMessages();
  const navRef = useRef<HTMLElement | null>(null);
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

  const scrollNav = useCallback((direction: -1 | 1) => {
    const reduceMotion =
      document.documentElement.dataset.reduceMotion === "true" ||
      (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
    navRef.current?.scrollBy({
      left: direction * 280,
      behavior: reduceMotion ? "auto" : "smooth",
    });
  }, []);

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
            className="inline-flex min-h-11 shrink-0 items-center text-lg font-semibold tracking-tight bg-gradient-to-r from-accent to-accent-2 bg-clip-text text-transparent"
          >
            {messages.app.brand}
          </Link>
          <div className="ml-auto flex min-w-0 max-w-full flex-wrap items-center justify-end gap-2 text-sm text-muted">
            {user && <span className="hidden min-w-0 truncate sm:inline">{user.display_name}</span>}
            <ThemeToggle />
            <button
              type="button"
              onClick={logout}
              className="min-h-11 shrink-0 px-2 hover:text-foreground transition-colors"
            >
              {messages.app.signOut}
            </button>
          </div>
        </div>
        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={() => scrollNav(-1)}
            aria-label={messages.app.scrollNavLeft}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-border bg-surface text-muted transition-colors hover:text-foreground"
          >
            ‹
          </button>
          <nav
            ref={navRef}
            aria-label="Primary"
            className="app-header-nav min-w-0 flex-1 overflow-x-auto pb-1 text-sm"
          >
            <div className="flex w-max gap-1">
              {NAV.map((n) => {
                const active =
                  pathname === n.href ||
                  ("aliases" in n && n.aliases.some((alias) => alias === pathname));
                const label = messages.app.nav[n.key];
                return (
                  <Link
                    key={n.href}
                    href={n.href}
                    aria-current={active ? "page" : undefined}
                    className={`inline-flex min-h-11 shrink-0 items-center rounded-md px-3 py-1.5 transition-colors ${
                      active
                        ? "bg-surface-2 text-foreground"
                        : "text-muted hover:text-foreground"
                    }`}
                  >
                    {label}
                  </Link>
                );
              })}
            </div>
          </nav>
          <button
            type="button"
            onClick={() => scrollNav(1)}
            aria-label={messages.app.scrollNavRight}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-border bg-surface text-muted transition-colors hover:text-foreground"
          >
            ›
          </button>
        </div>
      </header>
    </>
  );
}
