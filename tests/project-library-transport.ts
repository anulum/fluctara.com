// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — One project-library route for the whole browser context
//
// Replacing the route on every mode change left an in-flight docs fetch able to
// fulfill HTML after the test had returned to the real backend, and a thrown
// docs fetch left the browser request hanging. One handler reads the current
// mode and always settles the request.
import { HANGING_STEP_MS } from "../config/test/limits";

/** Which negative path, if any, owns project requests in this context. */
export type ProjectTransportMode = "pass" | "abort" | "html";

/** Mutable mode shared by every project request in one worker. */
export interface ProjectTransportGate {
  /** Mode observed by requests that enter the handler, and again before HTML is fulfilled. */
  mode: ProjectTransportMode;
  /** How many requests this gate has aborted. The arming probe waits for this to move. */
  aborted?: number;
}

/**
 * The route operations this handler uses.
 *
 * `Response` is the value `fetch` returns and `fulfill` accepts, so Playwright's
 * `Route` is a `ProjectRoute<APIResponse>` without widening that value to `unknown`.
 */
export interface ProjectRoute<Response = unknown> {
  /** Fail the browser request. */
  abort(errorCode?: string): Promise<void>;
  /** Let the real backend answer. */
  continue(): Promise<void>;
  /** Fetch another URL and return its response. */
  fetch(options: { url: string; method: string; postData: Buffer }): Promise<Response>;
  /** Answer the browser with the response `fetch` returned. */
  fulfill(options: { response: Response }): Promise<void>;
}

/** A page whose context can install one project route. */
export interface ProjectTransportPage<Response = unknown> {
  /** Browser context that owns every frame's project requests. */
  context(): {
    /** Install a route for the context. */
    route(url: RegExp, handler: (route: ProjectRoute<Response>) => Promise<void>): Promise<unknown>;
  };
  /**
   * Run a probe fetch in the page.
   *
   * @param probe Receives the probe path and reports whether that fetch settled.
   * @param path Probe path.
   */
  evaluate(probe: (path: string) => Promise<void>, path: string): Promise<unknown>;
}

/** Match a project collection or one project, and not a longer unrelated path. */
export const PROJECT_TRANSPORT_PATTERN = /\/api\/v1\/studio\/projects(?:[/?]|$)/;

/** Real docs page used as an unchanged HTML body. */
export const PROJECT_TRANSPORT_DOCS = "http://127.0.0.1:8817/docs";

/** One gate for this worker. An in-flight docs fetch must see a later mode change. */
const gate: ProjectTransportGate = { mode: "pass", aborted: 0 };
const armedContexts = new WeakSet<object>();

/** Probe path. It matches the project route and is not a catalogue read. */
const ABORT_PROBE = "/api/v1/studio/projects?transport-probe=1";

/**
 * Wait until this page's next project fetch is actually aborted by the handler.
 *
 * `context.route()` can resolve before Chromium is intercepting (vitest's own
 * probe exists for this, #8339). The generous wait for the catalogue would
 * otherwise cover that gap, or a Node compile still sitting ahead of the route handler.
 *
 * @param page Page that will issue the catalogue request.
 */
async function waitUntilAbortIntercepts<Response>(page: ProjectTransportPage<Response>, probeForMs: number): Promise<void> {
  const before = gate.aborted ?? 0;
  const deadline = Date.now() + probeForMs;
  while (Date.now() < deadline) {
    await page.evaluate(async (path: string) => {
      try {
        await fetch(path, { cache: "no-store", signal: AbortSignal.timeout(10_000) });
      } catch {
        // An abort, or a network failure, both settle the probe.
      }
    }, ABORT_PROBE).catch(() => undefined);
    if ((gate.aborted ?? 0) > before) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error("project transport did not intercept an abort probe");
}

/**
 * Settle one intercepted project request from the gate's current mode.
 *
 * A docs fetch that loses the race with `pass` or `abort` is not fulfilled.
 * A fetch that throws still aborts the browser request, so the caller cannot hang.
 *
 * @param route Intercepted project request.
 * @param gate Mode for this browser context.
 * @param docsUrl Real HTML document to fetch while the mode is `html`.
 */
export async function settleProjectRoute<Response>(
  route: ProjectRoute<Response>,
  gate: ProjectTransportGate,
  docsUrl = PROJECT_TRANSPORT_DOCS,
): Promise<void> {
  try {
    if (gate.mode === "abort") {
      gate.aborted = (gate.aborted ?? 0) + 1;
      await route.abort("failed");
      return;
    }
    if (gate.mode === "pass") {
      await route.continue();
      return;
    }
    const response = await route.fetch({ url: docsUrl, method: "GET", postData: Buffer.alloc(0) });
    if (gate.mode !== "html") {
      await route.abort("failed");
      return;
    }
    await route.fulfill({ response });
  } catch {
    try {
      await route.abort("failed");
    } catch {
      // The request was already settled or the page was closed.
    }
  }
}

/**
 * Point every project request in this page's context at `mode`.
 *
 * The handler is installed once. Later calls only change the mode, so a request
 * cannot fall through a removed route or keep a stale docs response.
 *
 * @param page Page whose context serves the library.
 * @param mode Next transport mode.
 */
export async function applyProjectTransport<Response>(
  page: ProjectTransportPage<Response>,
  mode: ProjectTransportMode,
  probeForMs = HANGING_STEP_MS,
): Promise<void> {
  gate.mode = mode;
  const context = page.context();
  if (!armedContexts.has(context)) {
    await context.route(PROJECT_TRANSPORT_PATTERN, (request) => settleProjectRoute(request, gate));
    armedContexts.add(context);
  }
  if (mode === "abort") await waitUntilAbortIntercepts(page, probeForMs);
}
