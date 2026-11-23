// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the feature registry
import { existsSync } from "node:fs";
import { messagesFor } from "./i18n";
import { describe, expect, it } from "vitest";
import {
  UNAVAILABLE_COUNT,
  FEATURES,
  NAVIGATION,
  featuresByCategory,
} from "./features";

describe("feature registry", () => {
  it("discovers the complete reported journal in Practice without claiming detected sleep", () => {
    const feature = FEATURES.find((row) => row.key === "sleep");
    expect(feature).toMatchObject({ navGroup: "practice", status: "preview", href: "/sleep", navKey: "sleep", capabilityKey: "practice.sleep.journal" });
    expect(NAVIGATION).toContain(feature);
    expect(messagesFor("en").app.nav.sleep).toBe("Sleep journal");
    expect(messagesFor("sk").app.nav.sleep).toBe("Spánkový denník");
  });
  it("discovers the authenticated experimental geometry lab with its registered capability", () => {
    const feature = FEATURES.find((entry) => entry.key === "ssgf");
    expect(feature).toMatchObject({ navGroup: "practice", status: "lab", href: "/ssgf",
      capabilityKey: "practice.ssgf.workspace", navKey: "ssgf" });
    expect(NAVIGATION).toContain(feature);
    expect(existsSync("src/app/ssgf/page.tsx")).toBe(true);
    expect(messagesFor("en").app.nav.ssgf).toBe("Geometry lab");
    expect(messagesFor("sk").app.nav.ssgf).toBe("Geometrické laboratórium");
  });
  it("gives every live feature a route and no coming-soon feature one", () => {
    for (const f of FEATURES) {
      if (f.status !== "unavailable") {
        expect(f.href, `${f.key} live must have href`).toBeTruthy();
      } else {
        expect(f.href, `${f.key} coming-soon must not have href`).toBeUndefined();
      }
    }
  });

  it("never shows placeholder data: coming-soon features explain what they need", () => {
    for (const f of FEATURES.filter((x) => x.status === "unavailable")) {
      expect(f.blockedOn, `${f.key} should state its blocker`).toBeTruthy();
    }
  });

  it("uses stable unique keys", () => {
    const keys = FEATURES.map((f) => f.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("counts live and coming-soon consistently", () => {
    expect(FEATURES.filter((f) => f.status !== "unavailable").length + UNAVAILABLE_COUNT).toBe(FEATURES.length);
    expect(NAVIGATION.length).toBeGreaterThan(0);
    expect(UNAVAILABLE_COUNT).toBeGreaterThan(0);
  });

  it("groups by category preserving first-seen order", () => {
    const groups = featuresByCategory();
    expect(groups[0].category).toBe(FEATURES[0].category);
    // Every feature appears exactly once across the groups.
    const flat = groups.flatMap((g) => g.items);
    expect(flat).toHaveLength(FEATURES.length);
    // No category repeats.
    const cats = groups.map((g) => g.category);
    expect(new Set(cats).size).toBe(cats.length);
  });

  it("keeps each live href pointing at an in-app route", () => {
    for (const f of FEATURES.filter((x) => x.status !== "unavailable")) {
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
      status: "available",
      href: "/privacy",
    });
  });

  it("discovers the account-backed numerical model through the real Create route", () => {
    expect(FEATURES.find((feature) => feature.key === "neuron_model")).toMatchObject({
      navGroup: "create", category: "Insight", status: "lab", href: "/neuron-model",
      capabilityKey: "model.lif.workspace", navKey: "neuron_model",
    });
    expect(messagesFor("en").app.nav.neuron_model).toBe("Neuron model");
    expect(messagesFor("sk").app.nav.neuron_model).toBe("Model neurónu");
  });

  it("registers the calibration passport under Account with an existing page and both shell languages", () => {
    const feature = FEATURES.find((entry) => entry.key === "calibration");
    expect(feature).toMatchObject({ navGroup: "account", category: "Account", status: "lab", href: "/calibration", navKey: "calibration" });
    expect(NAVIGATION).toContain(feature);
    expect(existsSync("src/app/calibration/page.tsx")).toBe(true);
    expect(messagesFor("en").app.nav.calibration).toBe("Calibration passport");
    expect(messagesFor("sk").app.nav.calibration).toBe("Kalibračný pas");
  });

  it("registers Cymatics in Create with an existing page and both shell languages", () => {
    const feature = FEATURES.find((entry) => entry.key === "cymatics");
    expect(feature).toMatchObject({ navGroup: "create", status: "lab", href: "/cymatics", navKey: "cymatics" });
    expect(NAVIGATION).toContain(feature);
    expect(existsSync("src/app/cymatics/page.tsx")).toBe(true);
    expect(messagesFor("en").app.nav.cymatics).toBe("Cymatics");
    expect(messagesFor("sk").app.nav.cymatics).toBe("Kymatika");
  });

  it("registers the actual editorial listening workspace in both navigation languages", () => {
    const feature = FEATURES.find((entry) => entry.key === "arsis");
    expect(feature).toMatchObject({ navGroup: "listen", status: "preview", href: "/arsis", navKey: "arsis", capabilityKey: "practice.arsis.workspace" });
    expect(NAVIGATION).toContain(feature);
    expect(existsSync("src/app/arsis/page.tsx")).toBe(true);
    expect(messagesFor("en").app.nav.arsis).toBe("ARSIS suggestions");
    expect(messagesFor("sk").app.nav.arsis).toBe("Návrhy ARSIS");
  });

  it("registers Listen together in Listen with an existing page and both shell languages", () => {
    const feature = FEATURES.find((entry) => entry.key === "together");
    expect(feature).toMatchObject({ navGroup: "listen", status: "preview", href: "/session/together", navKey: "together" });
    expect(NAVIGATION).toContain(feature);
    expect(existsSync("src/app/session/together/page.tsx")).toBe(true);
    expect(messagesFor("en").app.nav.together).toBe("Listen together");
    expect(messagesFor("sk").app.nav.together).toBe("Spoločné sedenie");
  });
});


describe("navigation route parity", () => {
  it("resolves every advertised route and compatibility alias to a real page", () => {
    for (const feature of FEATURES) {
      for (const route of [feature.href, ...(feature.aliases ?? [])]) {
        if (route) expect(existsSync(`src/app${route}/page.tsx`), route).toBe(true);
      }
    }
    expect(new Set(NAVIGATION.map((entry) => entry.navKey)).size).toBe(NAVIGATION.length);
    for (const entry of NAVIGATION) {
      expect(["listen", "create", "practice", "account"]).toContain(entry.navGroup);
      for (const language of ["en", "sk"]) expect(messagesFor(language).app.nav[entry.navKey!]).toBeTruthy();
    }
  });
});
