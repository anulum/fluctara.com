// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the colour-theme store
import { renderHook, act } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { THEME_KEY, currentTheme, setTheme, toggleTheme, useTheme } from "./theme";

afterEach(() => {
  document.documentElement.removeAttribute("data-theme");
  localStorage.clear();
});

describe("theme store", () => {
  it("defaults to dark when no attribute is set", () => {
    expect(currentTheme()).toBe("dark");
  });

  it("setTheme applies the attribute and persists the choice", () => {
    setTheme("light");
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    expect(localStorage.getItem(THEME_KEY)).toBe("light");
  });

  it("toggleTheme flips dark -> light -> dark", () => {
    expect(toggleTheme()).toBe("light");
    expect(toggleTheme()).toBe("dark");
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(localStorage.getItem(THEME_KEY)).toBe("dark");
  });

  it("still applies the theme when the browser refuses to store it", () => {
    // Fill the storage to its last character, so the browser itself refuses the next entry.
    let size = 1 << 22;
    for (let key = 0; size >= 1; key += 1) {
      try { localStorage.setItem(`filler-${key}`, "x".repeat(size)); } catch { size = Math.floor(size / 2); }
    }
    expect(() => localStorage.setItem(THEME_KEY, "light")).toThrow(/quota/i);
    expect(setTheme("light")).toBe("light");
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    expect(localStorage.getItem(THEME_KEY)).toBeNull();
  });

  it("useTheme tracks store changes", () => {
    const { result } = renderHook(() => useTheme());
    expect(result.current).toBe("dark");
    act(() => {
      setTheme("light");
    });
    expect(result.current).toBe("light");
    act(() => {
      toggleTheme();
    });
    expect(result.current).toBe("dark");
  });

  it("respects a pre-applied attribute (layout init script)", () => {
    document.documentElement.setAttribute("data-theme", "light");
    expect(currentTheme()).toBe("light");
    const { result } = renderHook(() => useTheme());
    expect(result.current).toBe("light");
  });
});
