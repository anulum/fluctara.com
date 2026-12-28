// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — The copy of the application that opens without a connection.

/** Start of the name of every copy that this application stores. */
const CACHE_PREFIX = "fluctara-shell-";
/** Name of the copy of this build. The build writes its own name here. */
const CACHE_NAME = "fluctara-shell-build-placeholder";
/** Addresses of the copy in the order in which they are stored, written by the build. */
const PRECACHE_ASSETS = ["/offline.html"];
/** Six characters of the SHA-256 of each address, one after another, written by the build. */
const PRECACHE_DIGESTS = "";
/** Place of each address in the list. */
const PLACES = new Map(PRECACHE_ASSETS.map((asset, place) => [asset, place]));
/** Page that answers when a page is not in the copy. */
const OFFLINE_URL = "/offline.html";
/** Start page and end of the list. It is stored only when nothing else is missing. */
const START_URL = "/";
/** Files that are brought at the same time. */
const GROUP_SIZE = 6;
/** End of the work on the copy so far; the next group waits for it. */
let turn = Promise.resolve();

/** Say whether a response has the bytes of this build: no file of another build gets in. */
async function belongs(asset, response) {
  const digest = await crypto.subtle.digest("SHA-256", await response.clone().arrayBuffer());
  const at = PLACES.get(asset) * 6;
  return btoa(String.fromCharCode(...new Uint8Array(digest))).startsWith(PRECACHE_DIGESTS.slice(at, at + 6));
}

/** Store one file and say whether it arrived. Only a full storage is an error. */
async function bring(cache, asset) {
  // First a former copy, then what the browser kept for the pages, and the network when both are out of date.
  const load = (mode) => fetch(new Request(asset, { cache: mode, priority: "low" }));
  for (const source of [() => caches.match(asset), () => load("default"), () => load("reload")]) {
    const response = await source().catch(() => null);
    if (response?.ok && (await belongs(asset, response))) {
      await cache.put(asset, response);
      return true;
    }
  }
  return false;
}

/** List the names of all stored copies, the oldest first. */
async function copyNames() {
  return (await caches.keys()).filter((name) => name.startsWith(CACHE_PREFIX));
}

/** Choose this build's copy when it is whole, else the newest whole one of a former build, else what there is of it. */
async function copyInUse() {
  for (const cacheName of [CACHE_NAME, ...(await copyNames()).reverse()]) {
    if (await caches.match(START_URL, { cacheName })) return cacheName;
  }
  return CACHE_NAME;
}

/** Delete every copy but the one of this build and the one in use. */
async function removeOtherCopies() {
  const kept = [CACHE_NAME, await copyInUse()];
  await Promise.all((await copyNames()).map((name) => kept.includes(name) || caches.delete(name)));
}

/** Store the next few missing files and say where to go on, or nothing at the end. */
async function bringGroup(from) {
  // Whoever clears the copy does not get it back before the next visit.
  if (!(await caches.has(CACHE_NAME))) return undefined;
  const cache = await caches.open(CACHE_NAME);
  const held = new Set((await cache.keys()).map((request) => new URL(request.url).pathname));
  const last = PRECACHE_ASSETS.length - 1;
  const end = held.size < last ? last : last + 1;
  const group = [];
  let next = from;
  for (; next < end && group.length < GROUP_SIZE; next += 1) {
    if (!held.has(PRECACHE_ASSETS[next])) group.push(PRECACHE_ASSETS[next]);
  }
  await Promise.all(group.map((asset) => bring(cache, asset)));
  if (next > last) await removeOtherCopies();
  return next > from ? next : undefined;
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => Promise.all([OFFLINE_URL, "/icon-fluctara.svg"].map((asset) => bring(cache, asset))))
      .then((arrived) => {
        if (arrived.includes(false)) throw new Error("The offline page did not arrive.");
        return self.skipWaiting();
      }),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(removeOtherCopies().then(() => self.clients.claim()));
});

// A page that is ready asks for one group after another (src/lib/offline-copy.ts).
self.addEventListener("message", (event) => {
  turn = turn
    .then(() => bringGroup(event.data.offlineCopy))
    .then((next) => next && event.source.postMessage({ offlineCopy: next }))
    .catch(() => undefined);
  event.waitUntil(turn);
});

/** Answer a page from the network, without a connection from the copy, else with the offline page. */
async function answerPage(request, path) {
  try {
    return await fetch(request);
  } catch {
    const route = path.length > 1 ? path.replace(/\/+$/, "") : START_URL;
    const kept = await caches.match(route, { cacheName: await copyInUse(), ignoreSearch: true });
    return kept || caches.match(OFFLINE_URL);
  }
}

/**
 * Answer a file of the application. A page from the network gets the files of its own build; the copy stands in without
 * a connection. Route data comes from this build's copy at once: it names its build, and the application loads the page
 * anew when that is another one.
 */
async function answerFile(request, isRouteData) {
  const cacheName = await copyInUse();
  const kept = await caches.match(request, { cacheName, ignoreSearch: true });
  if (kept && isRouteData && cacheName === CACHE_NAME) return kept;
  return fetch(request).catch((error) => kept || Promise.reject(error));
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(answerPage(request, url.pathname));
  } else if (url.pathname.startsWith("/_next/static/")) {
    // These names hold the digest of their content, so the copy of any build has the right file.
    event.respondWith(caches.match(request, { ignoreSearch: true }).then((kept) => kept || fetch(request)));
  } else if (PLACES.has(url.pathname)) {
    event.respondWith(answerFile(request, url.pathname.endsWith(".txt")));
  }
});
