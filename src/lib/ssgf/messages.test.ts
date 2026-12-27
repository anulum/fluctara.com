// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Geometry interface language selection
import { expect, it } from "vitest";
import { ssgfMessages } from "./messages";

it("provides both complete interfaces and the English first-edition fallback", () => {
  const en = ssgfMessages("en"), sk = ssgfMessages("sk");
  expect(sk.title).toBe("SSGF geometrické laboratórium");
  expect(en.title).toBe("SSGF geometry workbench");
  expect(Object.keys(sk)).toEqual(Object.keys(en));
  expect(Object.keys(sk.notices)).toEqual(Object.keys(en.notices));
  expect(ssgfMessages("de")).toBe(en);
  // A safety note without a reviewed translation stays in English.
  expect(sk.limits).toBe(en.limits);
  expect(en.limits).toContain("does not produce sound");
});
