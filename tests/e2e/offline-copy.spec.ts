// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — The copy of the application for use without a connection, against a real server and Cache Storage

import { expect, test, type Page } from "@playwright/test";
import { OfflineSite, PAGES, SHARED_FILES } from "./offline-site";

let site: OfflineSite;

test.beforeEach(() => {
  site = new OfflineSite();
});

test.afterEach(async () => {
  await site.end();
});

/** The paths that each copy in the browser holds, by the name of the copy. */
async function copies(page: Page): Promise<Record<string, string[]>> {
  return page.evaluate(async () => {
    const found: Record<string, string[]> = {};
    for (const name of await caches.keys()) {
      const requests = await (await caches.open(name)).keys();
      found[name] = requests.map((request) => new URL(request.url).pathname);
    }
    return found;
  });
}

/** Wait until the browser holds exactly one copy with every file. */
async function wholeCopy(page: Page): Promise<string[]> {
  await expect.poll(async () => Object.values(await copies(page)).map((paths) => paths.includes("/"))).toEqual([true]);
  return Object.values(await copies(page))[0];
}

/** The versions that a page shows: of its document and of its script. */
async function versions(page: Page): Promise<(string | null)[]> {
  return [await page.locator("body").getAttribute("data-build"), await page.locator("main").textContent()];
}

test("nothing is asked for before the page has loaded, then small groups arrive", async ({ page }) => {
  await site.start({ version: "one" });
  // The page needs this image, so it has not loaded before the image is there.
  const release = site.hold("/icon-192.png");
  await page.goto(`${site.origin}/session`, { waitUntil: "domcontentloaded" });
  await expect(page.locator("main")).toHaveText("script one");
  // A window of observation: the former worker began right here.
  await page.waitForTimeout(1_500);
  expect(site.requests).toEqual([
    "/session", "/ui-init.js", "/_next/static/chunks/words-one.js", "/_next/static/chunks/page.js", "/icon-192.png",
  ]);

  site.forget();
  const first = site.hold(SHARED_FILES[0]);
  release();
  // One file of the first group is late, so the second group waits: six files, one of them known from the page.
  await expect.poll(() => site.requests).toContain(SHARED_FILES[4]);
  await page.waitForTimeout(1_500);
  expect(site.requests.filter((path) => SHARED_FILES.includes(path)).toSorted()).toEqual(SHARED_FILES.slice(0, 5));
  first();
  const paths = await wholeCopy(page);
  expect(paths.toSorted()).toEqual([
    ...SHARED_FILES, "/_next/static/chunks/page.js", "/_next/static/chunks/words-one.js",
    ...PAGES, "/about.txt", "/index.txt", "/session.txt", "/icon-192.png", "/icon-fluctara.svg", "/offline.html", "/ui-init.js",
  ].toSorted());
  expect(site.requests.slice(0, 3).toSorted()).toEqual(["/icon-fluctara.svg", "/offline.html", "/sw.js"]);
  // The start page is stored last and proves that the copy is whole.
  expect(site.requests.at(-1)).toBe("/");
  // The browser has these files from the page and does not load them again.
  expect(site.requests).not.toContain("/_next/static/chunks/words-one.js");
  expect(site.requests).not.toContain("/icon-192.png");
  expect(site.requests.length).toBe(new Set(site.requests).size);
});

test("every page opens without a connection once the copy is whole", async ({ page }) => {
  await site.start({ version: "one" });
  await page.goto(`${site.origin}/session`);
  await wholeCopy(page);
  await site.disconnect();

  for (const path of ["/", "/about", "/session/", "/session?from=home"]) {
    await page.goto(site.origin + path);
    expect(await versions(page)).toEqual(["one", "script one"]);
  }
  expect(await page.evaluate(async () => (await fetch("/about.txt?_rsc=1")).text())).toBe("route data one");
  expect(await page.evaluate(async () => (await fetch("/icon-192.png")).text())).toBe("icon one");
  await page.goto(`${site.origin}/not-a-page`);
  await expect(page.getByRole("heading", { name: "Fluctara is offline" })).toBeVisible();
  expect(await page.locator("img").evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  // What is not in the list stays a failure, as without a worker.
  expect(await page.evaluate(() => fetch("/api/v1/auth/me").then(() => "answer", () => "no connection"))).toBe("no connection");
  expect(await page.evaluate(() => fetch("/_next/static/chunks/unknown.js").then(() => "answer", () => "no connection"))).toBe("no connection");
});

test("a file that fails does not lose the rest, and the next visit asks only for it", async ({ page }) => {
  await site.start({ version: "one" });
  site.broken.add(SHARED_FILES[3]);
  await page.goto(`${site.origin}/session`);
  // The file is tried twice: from what the browser holds, then from the network. The rest arrives all the same.
  await expect.poll(async () => Object.values(await copies(page)).flat().length).toBe(SHARED_FILES.length + 2 + PAGES.length * 2 + 4 - 2);
  const [paths] = Object.values(await copies(page));
  expect(paths).not.toContain(SHARED_FILES[3]);
  expect(paths).not.toContain("/");
  await site.disconnect();
  await page.goto(`${site.origin}/about`);
  expect(await versions(page)).toEqual(["one", "script one"]);

  await site.connect();
  site.broken.clear();
  site.forget();
  await page.goto(`${site.origin}/session`);
  await wholeCopy(page);
  expect(site.requests.filter((path) => path.startsWith("/_next/"))).toEqual([SHARED_FILES[3]]);
});

test("an interrupted download goes on with the next visit and with the returned connection", async ({ page, context }) => {
  await site.start({ version: "one" });
  const release = site.hold(SHARED_FILES[8]);
  await page.goto(`${site.origin}/session`);
  await expect.poll(() => site.requests).toContain(SHARED_FILES[8]);
  const before = site.requests.filter((path) => SHARED_FILES.includes(path));
  await page.goto("about:blank");
  release();
  await site.disconnect();
  await site.connect();

  site.forget();
  const second = site.hold(SHARED_FILES[15]);
  await page.goto(`${site.origin}/about`);
  await expect.poll(() => site.requests).toContain(SHARED_FILES[15]);
  // What had arrived is not asked for again.
  expect(site.requests).not.toContain(SHARED_FILES[0]);
  expect(before).toContain(SHARED_FILES[0]);

  await context.setOffline(true);
  second();
  await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(false);
  site.forget();
  await context.setOffline(false);
  await wholeCopy(page);
  expect(site.requests).not.toContain(SHARED_FILES[0]);
});

for (const former of [false, true]) {
  test(`an update from ${former ? "release 0.4.1" : "the present worker"} never mixes two builds`, async ({ page }) => {
    await site.start({ version: "one", former }, { version: "two" });
    await page.goto(`${site.origin}/session`);
    await wholeCopy(page);

    await site.deploy("two");
    site.forget();
    const release = site.hold("/about.txt");
    await page.goto(`${site.origin}/session`);
    // The page of the new build gets its own files from the first moment on.
    expect(await versions(page)).toEqual(["two", "script two"]);
    await expect.poll(() => site.requests).toContain("/about.txt");
    expect(Object.keys(await copies(page))).toHaveLength(2);
    // Files that did not change come from the former copy.
    expect(site.requests).not.toContain(SHARED_FILES[0]);

    // Until the new copy is whole, the former one answers, and it answers alone.
    await site.disconnect();
    release();
    for (const path of ["/about", "/session", "/"]) {
      await page.goto(site.origin + path);
      expect(await versions(page)).toEqual(["one", "script one"]);
      expect(await page.evaluate(async () => (await fetch("/about.txt")).text())).toBe("route data one");
      expect(await page.evaluate(async () => (await fetch("/icon-192.png")).text())).toBe("icon one");
    }

    await site.connect();
    await page.goto(`${site.origin}/session`);
    expect(await versions(page)).toEqual(["two", "script two"]);
    await wholeCopy(page);
    await site.disconnect();
    for (const path of ["/about", "/session", "/"]) {
      await page.goto(site.origin + path);
      expect(await versions(page)).toEqual(["two", "script two"]);
      expect(await page.evaluate(async () => (await fetch("/about.txt")).text())).toBe("route data two");
      // The browser still holds the icon of the former build for an hour; the copy has the new one.
      expect(await page.evaluate(async () => (await caches.match("/icon-192.png"))?.text())).toBe("icon two");
    }
  });
}

test("a deployment during the download brings no file of the other build into the copy", async ({ page }) => {
  await site.start({ version: "one" }, { version: "two" });
  const release = site.hold(SHARED_FILES[19]);
  await page.goto(`${site.origin}/session`);
  await expect.poll(() => site.requests).toContain(SHARED_FILES[19]);
  // The pages are those of the second build, the worker is still that of the first.
  await site.deploy("two", "one");
  release();
  await expect.poll(() => site.requests.filter((path) => path === "/session.txt")).toHaveLength(2);
  await expect.poll(async () => Object.values(await copies(page))[0]).toContain("/ui-init.js");
  const kept = await page.evaluate(async () => {
    const [name] = await caches.keys();
    const copy = await caches.open(name);
    const requests = await copy.keys();
    return Promise.all(requests.map(async (request) => (await (await copy.match(request))!.text())));
  });
  expect(kept.filter((text) => /\btwo\b/.test(text))).toEqual([]);
  expect(Object.values(await copies(page))[0]).not.toContain("/");
});

test("a data saver stores only the offline page and keeps the former copy", async ({ page, context }) => {
  await site.start({ version: "one" }, { version: "two" });
  const saver = await context.newCDPSession(page);
  await saver.send("Emulation.setDataSaverOverride", { dataSaverEnabled: true });
  await page.goto(`${site.origin}/session`);
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.state)).toBe("activated");
  await page.waitForTimeout(1_500);
  expect(Object.values(await copies(page)).map((paths) => paths.toSorted())).toEqual([["/icon-fluctara.svg", "/offline.html"]]);

  await saver.send("Emulation.setDataSaverOverride", { dataSaverEnabled: false });
  await page.reload();
  await wholeCopy(page);
  await site.deploy("two");
  await saver.send("Emulation.setDataSaverOverride", { dataSaverEnabled: true });
  await page.goto(`${site.origin}/session`);
  await expect.poll(async () => Object.keys(await copies(page))).toHaveLength(2);
  await page.waitForTimeout(1_500);
  await site.disconnect();
  await page.goto(`${site.origin}/about`);
  expect(await versions(page)).toEqual(["one", "script one"]);
});

test("a cleared copy does not come back before the next visit", async ({ page }) => {
  await site.start({ version: "one" });
  const release = site.hold(SHARED_FILES[8]);
  await page.goto(`${site.origin}/session`);
  await expect.poll(() => site.requests).toContain(SHARED_FILES[8]);
  await page.evaluate(async () => {
    for (const name of await caches.keys()) await caches.delete(name);
    for (const registration of await navigator.serviceWorker.getRegistrations()) await registration.unregister();
  });
  release();
  await page.waitForTimeout(1_500);
  expect(await copies(page)).toEqual({});
  await page.goto(`${site.origin}/session`);
  await wholeCopy(page);
});
