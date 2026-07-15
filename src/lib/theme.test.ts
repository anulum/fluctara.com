// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the colour-theme store
import { renderHook, act } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { THEME_KEY, currentTheme, setTheme, toggleTheme, useTheme } from "./theme";

afterEach(() => {
  document.documentElement.removeAttribute("data-theme");
  localStorage.clear();
  vi.restoreAllMocks();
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

  it("still applies the theme when storage is blocked (private mode)", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => setTheme("light")).not.toThrow();
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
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
