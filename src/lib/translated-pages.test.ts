// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — The list of translated pages against the pages themselves
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isTranslatedPage } from "./translated-pages";

const APP = join(process.cwd(), "src/app");
const pages = readdirSync(APP, { recursive: true, encoding: "utf8" })
  .filter((file) => file === "page.tsx" || file.endsWith("/page.tsx"));

describe("pages that follow the interface language", () => {
  it("are exactly the pages that read their text in it", () => {
    expect(pages.length).toBeGreaterThan(50);
    for (const file of pages) {
      const readsMessages = /Messages\((?:language|useInterfaceLanguage\(\))?\)/.test(readFileSync(join(APP, file), "utf8"));
      expect([file, isTranslatedPage(`/${file.slice(0, -"/page.tsx".length)}`)]).toEqual([file, readsMessages]);
    }
  });

  it("are found with a slash at the end, and an unknown path is English", () => {
    expect(isTranslatedPage("/sleep/")).toBe(true);
    expect(isTranslatedPage("/session/together/")).toBe(true);
    expect(isTranslatedPage("/session")).toBe(false);
    expect(isTranslatedPage("/")).toBe(false);
    expect(isTranslatedPage(null)).toBe(false);
  });
});
