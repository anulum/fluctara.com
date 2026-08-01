// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the feature registry
import { describe, expect, it } from "vitest";
import {
  COMING_SOON_COUNT,
  FEATURES,
  LIVE_COUNT,
  featuresByCategory,
} from "./features";

describe("feature registry", () => {
  it("gives every live feature a route and no coming-soon feature one", () => {
    for (const f of FEATURES) {
      if (f.status === "live") {
        expect(f.href, `${f.key} live must have href`).toBeTruthy();
      } else {
        expect(f.href, `${f.key} coming-soon must not have href`).toBeUndefined();
      }
    }
  });

  it("never shows placeholder data: coming-soon features explain what they need", () => {
    for (const f of FEATURES.filter((x) => x.status === "coming_soon")) {
      expect(f.blockedOn, `${f.key} should state its blocker`).toBeTruthy();
    }
  });

  it("uses stable unique keys", () => {
    const keys = FEATURES.map((f) => f.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("counts live and coming-soon consistently", () => {
    expect(LIVE_COUNT + COMING_SOON_COUNT).toBe(FEATURES.length);
    expect(LIVE_COUNT).toBeGreaterThan(0);
    expect(COMING_SOON_COUNT).toBeGreaterThan(0);
  });

  it("groups by category preserving first-seen order", () => {
    const groups = featuresByCategory();
    expect(groups[0].category).toBe("Practice");
    // Every feature appears exactly once across the groups.
    const flat = groups.flatMap((g) => g.items);
    expect(flat).toHaveLength(FEATURES.length);
    // No category repeats.
    const cats = groups.map((g) => g.category);
    expect(new Set(cats).size).toBe(cats.length);
  });

  it("keeps each live href pointing at an in-app route", () => {
    for (const f of FEATURES.filter((x) => x.status === "live")) {
      expect(f.href!.startsWith("/")).toBe(true);
    }
  });

  it("uses the canonical sound-presets term without changing its stable key", () => {
    expect(FEATURES.find((feature) => feature.key === "profiles")).toMatchObject({
      key: "profiles",
      label: "Sound presets",
      href: "/sound-presets",
    });
  });

  it("registers the live privacy centre as an account surface", () => {
    expect(FEATURES.find((feature) => feature.key === "privacy")).toMatchObject({
      label: "Privacy & data",
      category: "Account",
      status: "live",
      href: "/privacy",
    });
  });
});
