// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Landing and app palette contract
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const globals = readFileSync(resolve(process.cwd(), "src/app/globals.css"), "utf8");
const login = readFileSync(resolve(process.cwd(), "src/app/login/login.module.css"), "utf8");

function palette(selector: string): Record<string, string> {
  const block = globals.match(new RegExp(`${selector}\\s*\\{([^}]*)\\}`))?.[1];
  if (!block) throw new Error(`Missing palette selector: ${selector}`);
  return Object.fromEntries(
    [...block.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-f]{6});/g)].map(([, key, value]) => [key, value]),
  );
}

describe("public-site brand palette", () => {
  it("uses the landing-page dark colours throughout the app", () => {
    expect(palette(":root")).toMatchObject({
      background: "#05090b",
      surface: "#0c171c",
      "surface-2": "#091115",
      foreground: "#eef7f5",
      muted: "#91a5a8",
      accent: "#54dcee",
      "accent-2": "#78aeb6",
      "accent-foreground": "#041013",
    });
  });

  it("uses the landing-page light colours throughout the app", () => {
    expect(palette('\\[data-theme="light"\\]')).toMatchObject({
      background: "#eef2ef",
      surface: "#f8faf8",
      "surface-2": "#e1e8e4",
      foreground: "#0b1a1d",
      muted: "#435c60",
      accent: "#006c7b",
      "accent-2": "#567d83",
      "accent-foreground": "#ffffff",
    });
  });

  it("does not keep a separate login-only copy of the palette", () => {
    expect(login).not.toMatch(/--(?:background|surface|accent):/);
  });
});
