// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Client-side colour-theme store (dark default, explicit light opt-in)
"use client";

import { useSyncExternalStore } from "react";

export const THEME_KEY = "fluctara-theme";
export type Theme = "dark" | "light";

const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function currentTheme(): Theme {
  if (typeof document === "undefined") return "dark";
  return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
}

function getServerSnapshot(): Theme {
  return "dark";
}

export function setTheme(theme: Theme): Theme {
  document.documentElement.setAttribute("data-theme", theme);
  try {
    window.localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Private mode / blocked storage: the in-page choice still applies.
  }
  notify();
  return theme;
}

export function toggleTheme(): Theme {
  return setTheme(currentTheme() === "light" ? "dark" : "light");
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, currentTheme, getServerSnapshot);
}
