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
import { useAuth } from "@/lib/auth";

const NAV = [
  { href: "/onboarding", label: "Setup" },
  { href: "/discover", label: "Discover" },
  { href: "/session", label: "Session" },
  { href: "/studio", label: "Studio" },
  { href: "/mixer", label: "Mixer" },
  { href: "/plans", label: "Plans" },
  { href: "/profiles", label: "Profiles" },
  { href: "/closedloop", label: "Biofeedback" },
  { href: "/devices", label: "Devices" },
  { href: "/membership", label: "Membership" },
  { href: "/rewards", label: "Rewards" },
  { href: "/therapy", label: "Therapy" },
  { href: "/mood", label: "Mood" },
  { href: "/breathe", label: "Breathe" },
  { href: "/generator", label: "Generate" },
  { href: "/gamma", label: "Gamma" },
  { href: "/spaceweather", label: "Space" },
  { href: "/language", label: "Language" },
] as const;

export function AppHeader() {
  const { user, logout } = useAuth();
  const pathname = usePathname();

  return (
    <header className="flex items-center justify-between border-b border-border px-6 py-4">
      <div className="flex items-center gap-6">
        <span className="text-lg font-semibold tracking-tight bg-gradient-to-r from-accent to-accent-2 bg-clip-text text-transparent">
          Fluctara
        </span>
        <nav className="flex items-center gap-1 text-sm">
          {NAV.map((n) => {
            const active = pathname === n.href;
            return (
              <Link
                key={n.href}
                href={n.href}
                aria-current={active ? "page" : undefined}
                className={`rounded-md px-3 py-1.5 transition-colors ${
                  active
                    ? "bg-surface-2 text-foreground"
                    : "text-muted hover:text-foreground"
                }`}
              >
                {n.label}
              </Link>
            );
          })}
        </nav>
      </div>
      <div className="flex items-center gap-4 text-sm text-muted">
        {user && <span>{user.display_name}</span>}
        <button onClick={logout} className="hover:text-foreground transition-colors">
          Sign out
        </button>
      </div>
    </header>
  );
}
