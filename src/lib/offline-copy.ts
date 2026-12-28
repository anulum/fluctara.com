// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — The page's side of the copy of the application that opens without a connection.

/** The longest that a busy page puts off the next group of files, in milliseconds. */
const LONGEST_WAIT_MS = 5_000;
/** The pause before the next group in a browser that cannot say when a page is idle, in milliseconds. */
const PAUSE_MS = 200;

/**
 * Register the service worker and have it store the application for use without a connection.
 *
 * Nothing starts before the page has loaded and is idle. The worker (`public/sw.js`) then stores one small group of
 * files after another, and the page asks for each of them, so that the work ends with the page. The next page, a new
 * worker and a returned connection go on with what is still missing. With a data saver only the offline page is stored.
 *
 * @param page Window of the page.
 * @returns A function that stops asking.
 */
export function keepOfflineCopy(page: Window = window): () => void {
  const { navigator } = page;
  // Browsers offer no service worker on an insecure origin.
  if (!("serviceWorker" in navigator)) return () => undefined;
  const workers = navigator.serviceWorker;
  const ended = new AbortController();
  const { signal } = ended;

  const whenIdle = (run: () => void) => {
    // Safari has no idle callback.
    if ("requestIdleCallback" in page) page.requestIdleCallback(run, { timeout: LONGEST_WAIT_MS });
    else setTimeout(run, PAUSE_MS);
  };
  const ask = (place: number) => {
    const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
    if (signal.aborted || !navigator.onLine || connection?.saveData) return;
    workers.controller?.postMessage({ offlineCopy: place });
  };
  const begin = () => ask(0);
  const start = () => {
    workers.addEventListener("controllerchange", begin, { signal });
    workers.addEventListener("message", (event) => whenIdle(() => ask(event.data.offlineCopy)), { signal });
    page.addEventListener("online", begin, { signal });
    begin();
    void workers.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => undefined);
  };

  if (page.document.readyState === "complete") whenIdle(start);
  else page.addEventListener("load", () => whenIdle(start), { once: true, signal });
  return () => ended.abort();
}
