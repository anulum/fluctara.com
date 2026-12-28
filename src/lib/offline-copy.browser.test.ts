// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — When a page asks for the offline copy, with the real service worker in a real browser

import { afterAll, afterEach, expect, it } from "vitest";
import { cdp } from "vitest/browser";
import { keepOfflineCopy } from "./offline-copy";

const workers = navigator.serviceWorker;
let stop = () => {};

afterEach(async () => {
  stop();
  await cdp().send("Emulation.setDataSaverOverride", { dataSaverEnabled: false });
  for (const frame of document.querySelectorAll("iframe[data-offline-copy]")) frame.remove();
  for (const registration of await workers.getRegistrations()) await registration.unregister();
});

// The test page is under the control of the worker, so the same worker comes back in the next test and does not install
// again. Its copy therefore stays until the end.
afterAll(async () => {
  for (const name of await caches.keys()) await caches.delete(name);
});

/** Open a page of this site that goes on loading until `loaded` is called. */
async function loadingPage(): Promise<{ page: Window; loaded: () => void }> {
  for (;;) {
    const frame = document.body.appendChild(document.createElement("iframe"));
    frame.dataset.offlineCopy = "";
    frame.src = "/offline.html";
    while (!frame.contentDocument?.URL.endsWith("/offline.html") || !frame.contentDocument.head) {
      await new Promise((done) => setTimeout(done));
    }
    const page = frame.contentWindow!;
    // An open document inside a page holds back the end of its loading.
    const part = page.document.documentElement.appendChild(page.document.createElement("iframe")).contentDocument!;
    part.open();
    if (page.document.readyState !== "complete") return { page, loaded: () => part.close() };
    // The page was faster; take another one.
    frame.remove();
  }
}

/** Leave time for something that must not happen. */
const observe = () => new Promise((done) => setTimeout(done, 1_000));
const offlinePage = () => caches.match("/offline.html");

/** Wait for the last step of the start. A worker that installs stores the offline page itself, so none may be at it. */
const registered = () => expect.poll(async () => {
  const registration = await workers.getRegistration("/");
  return registration?.active?.state === "activated" && !registration.installing && !registration.waiting;
}).toBe(true);

/** Take the offline page out of the copy, so that the next question of a page brings it back. */
async function loseOfflinePage(): Promise<void> {
  for (const name of await caches.keys()) await (await caches.open(name)).delete("/offline.html");
  expect(await offlinePage()).toBeUndefined();
}

it.each([true, false])("registers the worker once the page has loaded (idle callback: %s)", async (idle) => {
  const { page, loaded } = await loadingPage();
  // Safari has no idle callback.
  if (!idle) Reflect.deleteProperty(page, "requestIdleCallback");
  expect("requestIdleCallback" in page).toBe(idle);
  stop = keepOfflineCopy(page);
  await observe();
  expect(await workers.getRegistrations()).toEqual([]);
  loaded();
  await expect.poll(async () => (await workers.getRegistration("/"))?.active?.state).toBe("activated");
  expect((await workers.getRegistration("/"))?.updateViaCache).toBe("none");
});

it("asks again for a new worker, for the next group and for a returned connection, until it is stopped", async () => {
  stop = keepOfflineCopy();
  await expect.poll(() => workers.controller?.state).toBe("activated");
  const reasons = [
    () => workers.dispatchEvent(new Event("controllerchange")),
    () => workers.dispatchEvent(new MessageEvent("message", { data: { offlineCopy: 0 } })),
    () => window.dispatchEvent(new Event("online")),
  ];
  for (const reason of reasons) {
    await loseOfflinePage();
    reason();
    await expect.poll(offlinePage).toBeDefined();
  }
  await loseOfflinePage();
  // The question that waits for an idle moment is dropped as well.
  reasons[1]();
  stop();
  for (const reason of reasons) reason();
  await observe();
  expect(await offlinePage()).toBeUndefined();
});

it("asks for nothing more with a data saver", async () => {
  // The saver comes first: a question asked before it may bring the page after it was taken out.
  await cdp().send("Emulation.setDataSaverOverride", { dataSaverEnabled: true });
  stop = keepOfflineCopy();
  await registered();
  expect(workers.controller?.state).toBe("activated");
  await loseOfflinePage();
  window.dispatchEvent(new Event("online"));
  await observe();
  expect(await offlinePage()).toBeUndefined();
});

it("leaves the page alone when the browser refuses the worker", async () => {
  const { page, loaded } = await loadingPage();
  page.document.head.insertAdjacentHTML("beforeend", `<meta http-equiv="Content-Security-Policy" content="worker-src 'none'">`);
  const refused = new Promise<string>((done) => {
    page.document.addEventListener("securitypolicyviolation", (event) => done(event.effectiveDirective));
  });
  const unhandled: unknown[] = [];
  page.addEventListener("unhandledrejection", (event) => unhandled.push(event.reason));
  stop = keepOfflineCopy(page);
  loaded();
  expect(await refused).toBe("worker-src");
  await observe();
  expect(unhandled).toEqual([]);
  expect(await workers.getRegistrations()).toEqual([]);
});
