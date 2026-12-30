// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Public sensory directory and live catalogue agreement
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { landmark } from "../../src/components/devices/sensory-density";
import type { DeviceCatalog, DeviceCatalogEntry } from "../../src/lib/api";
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

async function checkBrowserControls(page: Page, devices: DeviceCatalogEntry[]) {
  const catalogue = page.getByRole("heading", { name: "Catalogue", exact: true }).locator("..");
  const cards = catalogue.locator("button[aria-pressed]");
  const sensorBus = page.getByRole("region", { name: "Browser sensor bus" });
  const opened: string[] = [];
  page.on("websocket", socket => {
    const path = new URL(socket.url()).pathname;
    if (path.endsWith("/ws/devices")) opened.push(path);
  });
  const formats = sensorBus.getByText("Interfaces and signal formats", { exact: true });
  await formats.press("Enter");
  const rates = sensorBus.getByRole("listitem").filter({ hasText: "Polar H10" });
  await expect(rates).toBeVisible();
  await expect(rates).toContainText("ECG at 130 Hz and acceleration at 200 Hz");
  await formats.press("Enter");
  await expect(rates).toHaveCount(0);
  const targets: Record<string, RegExp[]> = {
    generic_ble_hr: [/^BLE Heart Rate/],
    generic_ble_plx: [/^BLE Pulse Oximeter/],
    generic_ble_thermometer: [/^BLE Health Thermometer/],
    polar_h10: [/^Polar H10 PMD/],
    polar_verity: [/^Polar Verity Sense PMD/],
    muse_2: [/^Muse 2 \/ S/],
    muse_s: [/^Muse 2 \/ S/],
    openbci_cyton: [/^OpenBCI Cyton 8-ch \(WebSerial/, /^OpenBCI Cyton 8-ch \(WebUSB/],
    openbci_cyton_daisy: [/^OpenBCI Cyton\+Daisy 16-ch \(WebSerial/, /^OpenBCI Cyton\+Daisy 16-ch \(WebUSB/],
    openbci_ganglion: [/^OpenBCI Ganglion/],
    movesense_hr2: [],
    movesense_flash: [],
  };
  for (const [type, expected] of Object.entries(targets)) {
    const index = devices.findIndex(model => model.device_type === type);
    expect(index, type).toBeGreaterThanOrEqual(0);
    await cards.nth(index).press("Enter");
    const name = devices[index].display_name;
    const detail = catalogue.getByRole("region", { name: "Details for " + name, exact: true });
    const links = detail.getByRole("link", { name: /^Show pairing controls for/ });
    await expect(links).toHaveCount(expected.length);
    await expect(detail).not.toContainText("cannot be connected from this app");
    if (!expected.length) await expect(detail).toContainText("FLUCTARA can decode " + name + " frames.");
    for (const [i, label] of expected.entries()) {
      const target = sensorBus.getByRole("group", { name: label });
      await links.nth(i).press("Enter");
      await expect(target).toBeFocused();
      await expect(target.getByRole("button", { name: /^Pair / })).toBeVisible();
    }
  }
  expect(opened).toEqual([]);
}

test("read device requirements and replay-only layouts without connecting", async ({ page }) => {
  const session = JSON.parse(readFileSync("output/playwright/chains-c1-state.json", "utf8"));
  await page.context().addCookies([
    { name: "fl_access", value: session.operator.token, url: session.app_origin },
    { name: "fl_csrf", value: session.operator.csrf, url: session.app_origin },
  ]);
  const writes: string[] = [];
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/api/v1/devices/") && !["GET", "OPTIONS"].includes(request.method())) {
      writes.push(path);
    }
  });
  await page.setViewportSize({ width: 320, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const response = page.waitForResponse("**/api/v1/devices/catalog");
  await page.goto("/devices/");
  const catalogue = await response;
  expect(catalogue.status()).toBe(200);
  const { devices, reference }: DeviceCatalog = await catalogue.json();
  expect(reference?.schema).toBe("fluctara.device-reference.v1");
  if (!reference) throw new Error("The test server must supply the dated device reference");
  const { profiles, brainflow } = reference;
  expect(profiles.flatMap(p => p.devices).sort()).toEqual(devices.map(d => d.device_type).sort());
  const published = publicDirectory().guide.device_directory;
  expect(published.map(d => d.device_type).sort()).toEqual(devices.map(d => d.device_type).sort());
  const search = page.getByRole("searchbox", { name: "Search devices or board IDs" });
  const filter = page.getByRole("combobox", { name: "BrainFlow support" });
  await expect(search).toBeVisible();
  const directory = page.getByRole("heading", { name: "Catalogue", exact: true }).locator("..");
  const cards = directory.locator("button[aria-pressed]");
  await expect(cards).toHaveCount(devices.length);
  const seen = await cards.allTextContents();
  for (const [model, label] of [
    ["polar_h10", "Nominal ECG sampling 130 Hz"],
    ["polar_verity", "Nominal PPG sampling 55 Hz"],
    ["movesense_hr2", "Nominal ECG sampling 250 Hz"],
    ["movesense_flash", "Nominal ECG sampling 250 Hz"],
  ]) {
    const index = devices.findIndex(device => device.device_type === model);
    expect(seen[index], model).toContain(label);
  }
  const statuses = {
    simulated_unqualified: "Simulated",
    adapter_implemented_unqualified: "Adapter ready · hardware unverified",
    operator_access_required: "Needs operator access",
    not_integrated: "Not integrated",
  };
  for (const [index, device] of devices.entries()) {
    if (!device.integration) throw new Error(`Missing integration status for ${device.device_type}`);
    expect(seen[index]).toContain(device.display_name);
    expect(seen[index], device.device_type).toContain(statuses[device.integration]);
  }
  const extra = page.getByRole("region", { name: "Other board layouts" });
  const layouts = extra.getByRole("listitem");
  const unmapped = brainflow.boards.filter(board => board.device_type === null);
  await expect(layouts).toHaveCount(unmapped.length);
  await expect(extra.getByRole("button")).toHaveCount(0);
  const rows = await layouts.allTextContents();
  for (const board of brainflow.boards) {
    const label = board.local_adapter ? "Local adapter and file replay"
      : board.file_replay ? "File replay only" : "No local adapter or file replay";
    const note = `ID ${board.board_id} ${label}`;
    if (board.device_type === null) {
      const row = rows[unmapped.indexOf(board)];
      expect(row).toContain(board.display_name);
      expect(row).toContain(note);
    } else {
      const index = devices.findIndex(model => model.device_type === board.device_type);
      expect(index).toBeGreaterThanOrEqual(0);
      expect(seen[index], board.display_name).toContain(note);
    }
  }
  for (const query of ["Polar H10", "H10 chest ECG", "R-R H10", "H10 Browser Bluetooth"]) {
    await search.fill(query);
    await expect(cards).toHaveCount(1);
    await expect(cards).toContainText("Polar H10");
    await expect(directory.getByRole("button", { name: "Chest ECG & R–R" })).toBeVisible();
  }
  await search.fill("Verity PPG");
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText("Polar Verity Sense");
  await search.fill("H10 Scalp EEG");
  await expect(cards).toHaveCount(0);
  await search.clear();
  await filter.selectOption("neither");
  await expect(layouts).toHaveCount(unmapped.filter(b => !b.local_adapter && !b.file_replay).length);
  await expect(cards).toHaveCount(brainflow.boards.filter(
    b => !b.local_adapter && !b.file_replay && b.device_type !== null,
  ).length);
  await filter.selectOption("adapter");
  await expect(extra).toHaveCount(0);
  await expect(cards).toHaveCount(brainflow.boards.filter(b => b.local_adapter).length);
  await filter.selectOption("file");
  await expect(layouts).toHaveCount(unmapped.filter(b => b.file_replay && !b.local_adapter).length);
  await expect(cards).toHaveCount(brainflow.boards.filter(
    b => !b.local_adapter && b.file_replay && b.device_type !== null,
  ).length);
  await search.fill("ID 47");
  await expect(cards).toHaveCount(1);
  await cards.press("Enter");
  const detail = page.getByRole("region", { name: "Details for EmotiBit" });
  const profile = profiles.find(p => p.devices.includes("emotibit"))!;
  for (const text of [profile.protocol, profile.account, profile.terms, profile.availability,
    profile.regions, reference.checked_on]) {
    await expect(detail).toContainText(text);
  }
  for (const [name, url] of Object.entries(profile.sources)) {
    const link = detail.getByRole("link", { name: name + " (opens in a new tab)", exact: true });
    await expect(link).toHaveAttribute("href", new URL(url).href);
  }
  await expect(detail.getByRole("button", { name: /^Connect/ })).toHaveCount(0);
  for (const width of [320, 390, 768, 1360]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await directory.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
  }
  await search.fill("#67");
  await expect(detail).toHaveCount(0);
  await expect(cards).toHaveCount(0);
  await expect(extra).toContainText("MuseAthena");
  await expect(extra).toContainText("File replay only");
  await expect(extra.getByRole("button")).toHaveCount(0);
  const map = page.getByRole("region", { name: "Sensory body map" });
  await map.getByRole("button", { name: /^Scalp EEG — Measures/ }).click();
  await map.getByRole("button", { name: "Focus muse_2 in catalogue" }).click();
  await expect(search).toHaveValue("");
  await expect(filter).toHaveValue("");
  await expect(directory.getByRole("button", { name: /^Muse 2 eeg/i })).toBeFocused();
  await checkBrowserControls(page, devices);
  expect(writes).toEqual([]);
});

// Separate the three disjoint placement groups so a growing catalogue does not
// put all round trips under one timeout. Each run checks the entire API inventory.
for (const group of ["multiple sites", "scalp only", "other single sites"]) {
  test(`open every published location from its real catalogue card without connecting: ${group}`, async ({ page }) => {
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
    const types = new Set(devices.map(device => device.device_type));
    for (const site of SENSORY_SITE_SPECS) {
      for (const type of [...site.connectionDeviceTypes, ...site.catalogueDeviceTypes]) {
        expect(types.has(type), site.id + " references an unknown device: " + type).toBe(true);
      }
    }
    const entries = publicDirectory().guide.device_directory;
    expect(entries.length).toBeGreaterThan(0);
    expect(devices.map(d => d.device_type).sort()).toEqual(entries.map(d => d.device_type).sort());
    const map = page.getByRole("region", { name: "Sensory body map" });
    let visited = 0;
    for (const device of entries) {
      const { device_type, display_name, integration, primary_site_id, site_ids } = device;
      expect(devices.find(d => d.device_type === device_type)).toMatchObject({
        device_type, display_name, integration,
      });
      expect(site_ids.length, device_type).toBeGreaterThan(0);
      expect(site_ids[0]).toBe(primary_site_id);
      const placement = site_ids.length > 1 ? "multiple sites"
        : primary_site_id === "scalp-eeg" ? "scalp only" : "other single sites";
      if (placement !== group) continue;
      visited++;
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
    expect(visited).toBeGreaterThan(0);
    expect(writes).toEqual([]);
  });
}

test("Enophone, BrainBit and Muse send distinct connection settings and respect device qualification", async ({ page }) => {
  const { operator, app_origin } = JSON.parse(readFileSync("output/playwright/chains-c1-state.json", "utf8"));
  const register = await localRegistration(page, operator.token);
  const boards = [
    {
      type: "enophone", name: "Enophone", label: "Paired Bluetooth MAC address",
      invalid: "02:1B:2C:3D:4E:5G", key: "mac_address", value: "02:1B:2C:3D:4E:5F",
    },
    {
      type: "brainbit_bled", name: "BrainBit via BLED112", label: "BLED112 serial port",
      invalid: "   ", key: "serial_port", value: "COM3",
    },
    {
      type: "muse_s_bled", name: "Muse S via BLED112", label: "BLED112 serial port",
      invalid: "   ", key: "serial_port", value: "/dev/ttyACM0",
    },
    {
      type: "muse_2_bled", name: "Muse 2 via BLED112", label: "BLED112 serial port",
      invalid: "   ", key: "serial_port", value: "COM7",
    },
  ];
  // Leave the descriptors unqualified so the real route stops before opening an adapter.
  for (const { type, name } of boards) {
    await register(type, name);
  }
  await page.context().addCookies([
    { name: "fl_access", value: operator.token, url: app_origin },
    { name: "fl_csrf", value: operator.csrf, url: app_origin },
  ]);
  await checkLocalSources(page, boards);
});

test("Knight, Shimmer and LSL keep their local inputs separate and respect device qualification", async ({ page }) => {
  const { operator, app_origin } = JSON.parse(readFileSync("output/playwright/chains-c1-state.json", "utf8"));
  const register = await localRegistration(page, operator.token);
  const boards = [
    {
      type: "neuropawn_knight", name: "NeuroPawn Knight", label: "Knight USB serial port",
      invalid: "   ", key: "serial_port", value: "COM9",
    },
    {
      type: "neuropawn_knight_imu", name: "NeuroPawn Knight IMU", label: "Knight USB serial port",
      invalid: "   ", key: "serial_port", value: "/dev/ttyACM1",
    },
    {
      type: "shimmer3_gsr_plus", name: "Shimmer3 GSR+", label: "Shimmer3 Bluetooth serial port",
      invalid: "   ", key: "serial_port", value: "/dev/rfcomm0",
    },
    {
      type: "lsl_stream", name: "Lab Streaming Layer (LSL) Stream", label: "EEG stream name (optional)",
      invalid: "   ", key: "lsl_stream_name", value: "Lab EEG A",
    },
  ];
  for (const { type, name } of boards) {
    await register(type, name);
  }
  await page.context().addCookies([
    { name: "fl_access", value: operator.token, url: app_origin },
    { name: "fl_csrf", value: operator.csrf, url: app_origin },
  ]);
  await checkLocalSources(page, boards);
});

test("Mentalab sends only the selected electrode and paired address before qualification", async ({ page }) => {
  const { operator, app_origin } = JSON.parse(readFileSync("output/playwright/chains-c1-state.json", "utf8"));
  const register = await localRegistration(page, operator.token);
  const boards = [
    { type: "mentalab_explore_4", name: "Mentalab Explore 4", lastRow: 4 },
    { type: "mentalab_explore_8", name: "Mentalab Explore 8", lastRow: 8 },
    { type: "mentalab_explore_plus_8", name: "Mentalab Explore+ 8", lastRow: 8 },
    { type: "mentalab_explore_plus_32", name: "Mentalab Explore+ 32", lastRow: 32 },
  ].map(model => ({
    ...model, label: "Paired Bluetooth MAC address", key: "mac_address",
    invalid: "02:1B:2C:3D:4E:5G", value: "02:1B:2C:3D:4E:5F",
  }));
  for (const { type, name } of boards) await register(type, name);
  await page.context().addCookies([
    { name: "fl_access", value: operator.token, url: app_origin },
    { name: "fl_csrf", value: operator.csrf, url: app_origin },
  ]);
  await checkLocalSources(page, boards);
});

test("OpenBCI sends the selected port or native BLE address with a physical EOG row", async ({ page }) => {
  const { operator, app_origin } = JSON.parse(readFileSync("output/playwright/chains-c1-state.json", "utf8"));
  const register = await localRegistration(page, operator.token);
  const boards = [
    { type: "openbci_cyton", name: "OpenBCI Cyton", lastRow: 8 },
    { type: "openbci_cyton_daisy", name: "OpenBCI Cyton+Daisy", lastRow: 16 },
    { type: "openbci_ganglion", name: "OpenBCI Ganglion", lastRow: 4 },
  ].map(model => ({
    ...model, label: "Local serial port", key: "serial_port", invalid: " ", value: "COM6",
  }));
  boards.push({
    type: "openbci_ganglion_native", name: "OpenBCI Ganglion (native BLE)", lastRow: 4,
    label: "Ganglion BLE MAC address", key: "mac_address",
    invalid: "02:1B:2C:3D:4E:5G", value: "02:1b:2C:3d:4E:5f",
  });
  for (const { type, name } of boards) await register(type, name);
  await page.context().addCookies([
    { name: "fl_access", value: operator.token, url: app_origin },
    { name: "fl_csrf", value: operator.csrf, url: app_origin },
  ]);
  await checkLocalSources(page, boards);
});

async function localRegistration(page: Page, token: string) {
  const headers = { Authorization: `Bearer ${token}` };
  const consent = await page.request.post("/api/v1/privacy/consent", {
    headers,
    data: { purpose: "PUR-DEVICE", granted: true },
  });
  expect(consent.status()).toBe(200);

  const root = process.env.FLUCTARA_E2E_BACKEND_ROOT ?? "../FLUCTARA";
  const fixture = resolve(root, "tests/fixtures/capability_descriptor_v1_examples.json");
  const { unknown } = JSON.parse(readFileSync(fixture, "utf8"));
  return async (type: string, name: string) => {
    const id = `catalogue_${type}`;
    const registered = await page.request.post("/api/v1/capabilities/devices", {
      headers,
      data: {
        ...unknown,
        descriptor_id: id,
        identity: { ...unknown.identity, runtime_device_id: id, model_name: name, catalogue_type: type },
      },
    });
    expect(registered.status()).toBe(200);
  };
}

async function checkLocalSources(page: Page, boards: {
  type: string; name: string; label: string; invalid: string; key: string; value: string; lastRow?: number;
}[]) {
  const catalogue = page.waitForResponse("**/api/v1/devices/catalog");
  await page.goto("/devices/");
  const response = await catalogue;
  expect(response.status()).toBe(200);
  const { devices }: { devices: DeviceCatalogEntry[] } = await response.json();
  for (const { type, name, label, invalid, key, value, lastRow } of boards) {
    expect(devices.find(d => d.device_type === type)).toMatchObject({ display_name: name, server_connectable: true });
    await page.getByRole("button").filter({ has: page.getByText(name, { exact: true }) }).click();
    const field = page.getByLabel(label, { exact: true });
    await expect(field).toHaveValue("");
    const connect = page.getByRole("button", { name: `Connect ${name}`, exact: true });
    if (type.startsWith("muse_")) {
      await expect(field).toHaveValue("");
      await expect(page.getByLabel("Paired Bluetooth MAC address")).toHaveCount(0);
    }
    const signal = type.startsWith("openbci_") ? "eog" : "emg";
    await field.fill(invalid);
    if (type === "lsl_stream") await expect(connect).toBeEnabled();
    else await expect(connect).toBeDisabled();
    await field.fill(` ${value} `);
    if (lastRow !== undefined) {
      await expect(page.getByLabel("Physical row 1")).toHaveCount(0);
      await page.getByRole("button", { name: "Add montage row" }).click();
      await page.getByLabel("Modality 1").selectOption(signal);
      const row = page.getByLabel("Physical row 1");
      await row.fill(String(lastRow + 1));
      await expect(connect).toBeDisabled();
      await row.fill(String(lastRow));
      await expect(connect).toBeEnabled();
    }
    const pending = page.waitForResponse("**/api/v1/devices/connect");
    await connect.click();
    const refused = await pending;
    expect(refused.request().method()).toBe("POST");
    expect(refused.request().postDataJSON()).toEqual({
      device_type: type, discovery_device_id: `catalogue_${type}`, allow_unqualified_device: false, [key]: value,
      ...(lastRow !== undefined && { brainflow_exg_montage: [{ preset: 0, row: lastRow, modality: signal }] }),
    });
    expect(refused.status()).toBe(409);
    const detail = "unknown device requires explicit allow_unqualified_device";
    expect(await refused.json()).toMatchObject({ detail });
    await expect(page.getByRole("alert").filter({ hasText: detail })).toBeVisible();
  }
}

test("a sign-in in another tab retires the expanded anatomy and catalogue inspection", async ({ page }) => {
  const { operator, bystander, app_origin } = JSON.parse(
    readFileSync("output/playwright/chains-c1-state.json", "utf8"),
  );
  const context = page.context();
  await context.addCookies([
    { name: "fl_access", value: operator.token, url: app_origin },
    { name: "fl_csrf", value: operator.csrf, url: app_origin },
  ]);
  const writes: string[] = [];
  context.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/api/v1/devices/") && !["GET", "OPTIONS"].includes(request.method())) {
      writes.push(path);
    }
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const accountRead = () => page.waitForResponse(
    response => new URL(response.url()).pathname === "/api/v1/auth/me" &&
      response.request().method() === "GET" && response.ok(),
  );
  const firstRead = accountRead();
  await page.goto("/devices/");
  expect((await (await firstRead).json()).id).toBe(operator.user.id);
  const map = page.getByRole("region", { name: "Sensory body map" });
  const synthetic = page.getByRole("button", { name: /^Synthetic Heart Rate/ }).first();
  const rate = page.getByLabel("Heart rate", { exact: true });
  await synthetic.click();
  const defaultRate = await rate.inputValue();
  const editedRate = defaultRate === "83" ? "87" : "83";
  await rate.fill(editedRate);
  const device = publicDirectory().guide.device_directory.find(d => d.device_type === "muse_2")!;
  const sites = page.getByRole("group", { name: "Map sites for " + device.display_name, exact: true });
  await sites.getByRole("button").first().click();
  const preview = map.getByRole("group", { name: "Explore " + device.display_name, exact: true });
  await expect(preview).toBeFocused();
  await expect(rate).toHaveValue(editedRate);
  await map.getByRole("button", { name: "3D volume" }).click();
  // The CI backend pinned before the atlas release must explicitly refuse
  // the missing pack. A checkout shipping the atlas must deliver its real mesh.
  const backend = process.env.FLUCTARA_E2E_BACKEND_ROOT ?? "../FLUCTARA";
  const shipsAtlas = existsSync(resolve(backend, "src/fluctara/sensory_atlas.py")) ||
    existsSync(resolve(backend, "docs/site/js/sensory-female-data.js"));
  const pack = page.waitForResponse(response =>
    new URL(response.url()).pathname === "/api/v1/catalogue/anatomy/female" &&
    response.request().method() === "GET");
  const reference = map.getByLabel("Reference anatomy", { exact: true });
  await reference.selectOption("female");
  expect((await pack).status()).toBe(shipsAtlas ? 200 : 404);
  // Response headers arrive before the mesh is decoded and uploaded.
  // Both a successful mount and a refused pack re-enable the selector.
  await expect(reference).toBeEnabled();
  const expand = map.getByRole("button", { name: "Expand 3D" });
  const dialog = page.getByRole("dialog", { name: "Expanded anatomy" });
  if (shipsAtlas) {
    await expect(reference).toHaveValue("female");
  } else {
    await expect(map.getByText("Reference anatomy unavailable. The illustrative volume is active.")).toBeVisible();
    await expect(reference).toHaveValue("");
  }
  await expand.click();
  await expect(dialog.getByText(shipsAtlas ? "Female · Human Reference Atlas" : "Illustrative volume")).toBeVisible();
  await dialog.getByRole("button", { name: "Close view" }).click();

  // A synthetic surface with twelve vertical bands exercises local file
  // retirement on every backend, without a participant or a scan upload.
  const rows: string[] = [];
  for (let i = 0; i <= 12; i++) {
    const j = i * 2 + 1;
    rows.push(`v -200 ${i * 140} -110`, `v 200 ${i * 140} 110`);
    if (i) rows.push(`f ${j - 2} ${j - 1} ${j}`, `f ${j} ${j - 1} ${j + 1}`);
  }
  await map.getByLabel("Body scan OBJ").setInputFiles({
    name: "session-surface.obj", mimeType: "text/plain", buffer: Buffer.from(rows.join("\n")),
  });
  await expect(map.getByLabel("Reference anatomy")).toHaveValue("scan");
  await expand.click();
  await expect(dialog.getByText("My scan")).toBeVisible();
  const previousScene = await dialog.locator("canvas").first().elementHandle();
  const login = await context.newPage();
  try {
    await login.goto("/login/");
    await login.getByPlaceholder("Email", { exact: true }).fill(bystander.user.email);
    await login.getByPlaceholder("Password (min 8 characters)", { exact: true }).fill(bystander.password);
    const secondRead = accountRead();
    await login.getByRole("button", { name: "Sign in", exact: true }).click();
    expect((await (await secondRead).json()).id).toBe(bystander.user.id);
    await expect(sites).toBeVisible();
    await expect(dialog).toHaveCount(0);
    await expect(preview).toHaveCount(0);
    await expect(rate).toHaveCount(0);
    await synthetic.click();
    await expect(rate).toHaveValue(defaultRate);
    await expect(page.locator(".volume-scene")).toHaveCount(0);
    expect(await previousScene.evaluate(canvas => canvas.isConnected)).toBe(false);
    await map.getByRole("button", { name: "3D volume" }).click();
    await expect(map.getByLabel("Reference anatomy")).toHaveValue("");
    await expect(map.getByLabel("Volume framing")).toHaveValue("full");
    expect(writes).toEqual([]);
  } finally {
    await login.close();
  }
});

test("3D annotations follow display density while the viewer stays open", async ({ page }) => {
  const { operator, app_origin } = JSON.parse(
    readFileSync("output/playwright/chains-c1-state.json", "utf8"),
  );
  await page.context().addCookies([
    { name: "fl_access", value: operator.token, url: app_origin },
    { name: "fl_csrf", value: operator.csrf, url: app_origin },
  ]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/devices/");
  const map = page.getByRole("region", { name: "Sensory body map" });
  await map.getByRole("button", { name: "3D volume" }).click();
  const overlay = map.locator(".volume-scene canvas[tabindex]");
  await expect(overlay).toBeVisible();
  const size = page.viewportSize()!;
  const session = await page.context().newCDPSession(page);
  try {
    for (const scale of [2, 1.5, 3, 1]) {
      await session.send("Emulation.setDeviceMetricsOverride", {
        ...size, deviceScaleFactor: scale, mobile: false,
      });
      // Let Chromium deliver pending media query changes without resizing the page.
      await page.emulateMedia({ colorScheme: scale >= 2 ? "dark" : "light" });
      // The CDP command can finish before Chromium applies the new density.
      // Start the overlay assertion only when the page sees the requested scale.
      await page.waitForFunction(ratio => window.devicePixelRatio === ratio, scale);
      await expect.poll(() => overlay.evaluate((canvas: HTMLCanvasElement, ratio) =>
        devicePixelRatio === ratio && canvas.clientWidth > 0 && canvas.clientHeight > 0 &&
        canvas.width === Math.round(canvas.clientWidth * Math.min(2, ratio)) &&
        canvas.height === Math.round(canvas.clientHeight * Math.min(2, ratio)), scale,
      )).toBe(true);
    }
  } finally {
    await session.send("Emulation.clearDeviceMetricsOverride");
    await session.detach();
  }
  await map.getByRole("button", { name: "2D atlas" }).click();
  await expect(overlay).toHaveCount(0);
});

test("compare female and male anatomy from the real catalogue in the same chest view", async ({ page }) => {
  const { operator, app_origin } = JSON.parse(readFileSync("output/playwright/chains-c1-state.json", "utf8"));
  await page.context().addCookies([
    { name: "fl_access", value: operator.token, url: app_origin },
    { name: "fl_csrf", value: operator.csrf, url: app_origin },
  ]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/devices/");
  const map = page.getByRole("region", { name: "Sensory body map" });
  await map.getByRole("button", { name: "3D volume" }).click();
  const reference = map.getByLabel("Reference anatomy", { exact: true });
  const region = map.getByLabel("Atlas region", { exact: true });
  const scene = map.locator(".volume-scene");
  await scene.scrollIntoViewIfNeeded();
  for (const variant of ["female", "male"]) {
    const response = page.waitForResponse(res =>
      new URL(res.url()).pathname === `/api/v1/catalogue/anatomy/${variant}`);
    if (variant === "female") await reference.selectOption(variant);
    else await map.getByRole("button", { name: "Compare male" }).click();
    const pack = await response;
    expect(pack.status()).toBe(200);
    expect(pack.headers()["content-type"]).toContain("application/octet-stream");
    await expect(reference).toBeEnabled();
    await expect(reference).toHaveValue(variant);
    await expect(map.getByRole("button", { name: "Body atlas", exact: true })).toHaveAttribute("aria-pressed", "true");
    if (variant === "female") await region.selectOption("chest");
    await expect(region).toHaveValue("chest");
    await expect.poll(() => scene.locator("canvas").first().evaluate((canvas: HTMLCanvasElement) => {
      const gl = canvas.getContext("webgl2");
      return Boolean(gl && !gl.isContextLost() && gl.getParameter(gl.CURRENT_PROGRAM));
    })).toBe(true);
  }
  await map.getByRole("button", { name: "Compare female" }).click();
  await expect(reference).toHaveValue("female");
  await expect(region).toHaveValue("chest");
  await map.getByRole("button", { name: "2D atlas" }).click();
  await expect(scene).toHaveCount(0);
});
