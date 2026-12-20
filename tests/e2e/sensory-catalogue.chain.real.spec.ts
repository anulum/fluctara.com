// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Public sensory directory and live catalogue agreement
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { landmark } from "../../src/components/devices/sensory-density";
import type { DeviceCatalogEntry } from "../../src/lib/api";
import { FEEDBACK_LOOP_SPECS, SENSORY_SITE_SPECS } from "../../src/lib/sensory-body-map-data";

interface Directory {
  schema: string;
  interfaces: { id: string; direction: string }[];
  loops: { id: string; from: string; to: string; secondary_from?: string; secondary_to?: string }[];
  guide: {
    device_directory: {
      device_type: string;
      display_name: string;
      integration: string;
      primary_site_id: string;
      site_ids: string[];
    }[];
  };
}

// Read the generated payload without evaluating JavaScript from the other checkout.
function publicDirectory(): Directory {
  const root = process.env.FLUCTARA_E2E_BACKEND_ROOT ?? "../FLUCTARA";
  const source = readFileSync(resolve(root, "docs/site/js/sensory-data.js"), "utf8");
  const marker = "window.FLUCTARA_BODY_MAP = Object.freeze(";
  const start = source.indexOf(marker);
  const end = source.lastIndexOf("});");
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  const snapshot: Directory = JSON.parse(source.slice(start + marker.length, end + 1));
  expect(snapshot.schema).toBe("fluctara.body-map.v1");
  return snapshot;
}

test("all directory sites and feedback endpoints resolve to the same anatomy", () => {
  const directory = publicDirectory();
  const sites = new Map<string, string>();
  for (const item of directory.interfaces) {
    const point = landmark(item.id);
    expect(point, item.id).toBeDefined();
    const matches = SENSORY_SITE_SPECS.filter(site => landmark(site.id) === point);
    expect(matches, item.id).toHaveLength(1);
    expect(matches[0].direction).toBe(item.direction);
    sites.set(matches[0].id, item.id);
  }
  expect(sites.size).toBe(directory.interfaces.length);
  expect(sites.size).toBe(SENSORY_SITE_SPECS.length);

  const routes = FEEDBACK_LOOP_SPECS.map(loop => {
    const companion = SENSORY_SITE_SPECS.find(site => site.id === loop.companionSiteId);
    if (loop.companionSiteId) expect(companion).toBeDefined();
    return {
      id: loop.id === "theta-gamma-pac" ? "theta-gamma" : loop.id,
      from: sites.get(loop.sourceSiteId),
      to: sites.get(loop.targetSiteId),
      secondary_from: companion?.direction === "measures" ? sites.get(companion.id) : undefined,
      secondary_to: companion?.direction === "acts" ? sites.get(companion.id) : undefined,
    };
  });
  const expected = directory.loops.map(({ id, from, to, secondary_from, secondary_to }) =>
    ({ id, from, to, secondary_from, secondary_to }));
  expect(routes.sort((a, b) => a.id.localeCompare(b.id))).toEqual(
    expected.sort((a, b) => a.id.localeCompare(b.id)),
  );

  const pairs = SENSORY_SITE_SPECS.flatMap(site =>
    site.catalogueDeviceTypes.map(type => [type, sites.get(site.id)]));
  const published = directory.guide.device_directory.flatMap(device =>
    device.site_ids.map(id => [device.device_type, id]));
  expect(pairs.sort()).toEqual(published.sort());
});

test("open every published location from its real catalogue card without connecting", async ({ page }) => {
  const { operator, app_origin } = JSON.parse(readFileSync("output/playwright/chains-c1-state.json", "utf8"));
  await page.context().addCookies([
    { name: "fl_access", value: operator.token, url: app_origin },
    { name: "fl_csrf", value: operator.csrf, url: app_origin },
  ]);
  const writes: string[] = [];
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/api/v1/devices/") && !["GET", "OPTIONS"].includes(request.method())) {
      writes.push(path);
    }
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const response = page.waitForResponse("**/api/v1/devices/catalog");
  await page.goto("/devices/");
  const catalogue = await response;
  expect(catalogue.status()).toBe(200);
  const { devices }: { devices: DeviceCatalogEntry[] } = await catalogue.json();
  const entries = publicDirectory().guide.device_directory;
  expect(entries.length).toBeGreaterThan(0);
  expect(devices.map(d => d.device_type).sort()).toEqual(entries.map(d => d.device_type).sort());
  const map = page.getByRole("region", { name: "Sensory body map" });
  for (const device of entries) {
    const { device_type, display_name, integration, primary_site_id, site_ids } = device;
    expect(devices.find(d => d.device_type === device_type)).toMatchObject({
      device_type, display_name, integration,
    });
    expect(site_ids.length, device_type).toBeGreaterThan(0);
    expect(site_ids[0]).toBe(primary_site_id);
    const card = page.getByRole("group", { name: `Map sites for ${display_name}`, exact: true });
    const buttons = card.getByRole("button");
    await expect(buttons).toHaveCount(site_ids.length);
    for (const [index, id] of site_ids.entries()) {
      const site = SENSORY_SITE_SPECS.find(s => landmark(s.id) === landmark(id))!;
      const origin = buttons.nth(index);
      await expect(origin).toHaveText(site.label);
      await origin.click();
      const preview = map.getByRole("group", { name: `Explore ${display_name}`, exact: true });
      await expect(preview).toBeFocused();
      await expect(map.locator("g[data-site-id][aria-pressed=true]")).toHaveAttribute("data-site-id", site.id);
      await preview.getByRole("button", { name: "Back to device" }).click();
      await expect(origin).toBeFocused();
    }
  }
  expect(writes).toEqual([]);
});
