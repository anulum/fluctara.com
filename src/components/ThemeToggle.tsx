// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Colour-theme toggle button (sun in dark mode, moon in light)
"use client";

import { useMessages } from "@/lib/i18n";
import { toggleTheme, useTheme } from "@/lib/theme";

/** Render the localized control that switches the active colour theme. */
export function ThemeToggle() {
  const theme = useTheme();
  const messages = useMessages();
  return (
    <button
      type="button"
      onClick={() => toggleTheme()}
      aria-label={theme === "light" ? messages.app.themeDark : messages.app.themeLight}
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md hover:bg-surface-2 hover:text-foreground transition-colors"
    >
      <span aria-hidden="true">{theme === "light" ? "☾" : "☀"}</span>
    </button>
  );
}
