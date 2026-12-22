// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — the colour theme of a page that the server renders
// @vitest-environment node
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ThemeToggle } from "../components/ThemeToggle";
import { currentTheme } from "./theme";

describe("theme without a document", () => {
  it("is the dark default, in the function and in the rendered control", () => {
    expect(typeof document).toBe("undefined");
    expect(currentTheme()).toBe("dark");
    expect(renderToString(<ThemeToggle />)).toContain("Switch to light theme");
  });
});
