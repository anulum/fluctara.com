// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2027 Miroslav Šotek. All rights reserved.
// © Code 2020–2027 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Owned real HTTP runtime for browser source qualification
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createWriteStream, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { BrowserCommandContext, TestProject } from "vitest/node";
import type {} from "@vitest/browser-playwright";
import type { Route, WebSocketRoute } from "@playwright/test";
import { HANGING_STEP_MS, SERVER_LIFETIME_MS, SERVER_START_MS, SERVER_STOP_MS } from "../config/test/limits";

interface LocalSession { token: string; csrf: string; user: { id: string; email: string; display_name: string } }

/** Actual browser stage durations and their sample clock, renderer and workload. */
export interface CymaticsTimingRecord {
  basis: string; unit: "ms"; iterations: number; browser: string; sample_rate: number; frame_size: number;
  dimensions: number[]; implementations: string[];
  observations: { frame: number; spectrum: number; image: number; total: number }[];
}

/** Install only a real disposable account's cookies in the owned browser context. */
async function selectCymaticsAccount({ context, project, page }: BrowserCommandContext, index: number): Promise<LocalSession["user"]> {
  const sessions = JSON.parse(readFileSync(project.getProvidedContext().cymaticsBrowserState, "utf8")) as LocalSession[];
  const account = sessions[index];
  if (!account) throw new Error("The disposable browser account does not exist");
  const domain = new URL(page.url()).hostname;
  await context.addCookies([
    { name: "fl_access", value: account.token, domain, path: "/", httpOnly: true, sameSite: "Strict" },
    { name: "fl_csrf", value: account.csrf, domain, path: "/", sameSite: "Strict" },
  ]);
  return account.user;
}

const interceptedPages = new WeakSet<BrowserCommandContext["page"]>();

/**
 * Install a route, and keep the interception of this page on from the first one.
 *
 * Playwright ends the interception with the last route. When another route followed within
 * milliseconds, Chromium sent the next request past it, and the test waited for a request that
 * had been answered long before. A route that no request matches keeps the interception alive.
 */
export async function routeRequests(page: BrowserCommandContext["page"], url: string, handle: (route: Route) => Promise<void>): Promise<void> {
  if (!interceptedPages.has(page)) {
    await page.route("**/interception-stays-on", (route) => route.fallback());
    interceptedPages.add(page);
  }
  await page.route(url, handle);
}

interface SpectrumSocketFault { mode: "ok" | "fail"; hold: ResponseHold | null; live: Set<WebSocketRoute> }
const spectrumSockets = new WeakMap<BrowserCommandContext["context"], SpectrumSocketFault>();

/** Relay `/ws/cymatics` to the real backend, or fail and hold it with the HTTP route. */
export async function installCymaticsTransport(context: BrowserCommandContext["context"]): Promise<void> {
  if (spectrumSockets.has(context)) return;
  const fault: SpectrumSocketFault = { mode: "ok", hold: null, live: new Set() };
  spectrumSockets.set(context, fault);
  await context.routeWebSocket((url) => url.pathname === "/ws/cymatics", (socket) => {
    if (fault.mode === "fail") { socket.close(); return; }
    fault.live.add(socket);
    socket.onClose(() => { fault.live.delete(socket); });
    const server = socket.connectToServer();
    server.onMessage((message) => {
      const hold = fault.hold;
      if (hold && !hold.started && !hold.released) {
        hold.started = true;
        hold.status = 200;
        hold.accept(200);
        // The socket frame stands in for the HTTP reply: once released it is delivered and the hold
        // completes, exactly as the HTTP path does after route.fulfill, so release never waits forever.
        const deliver = () => {
          hold.flush = null;
          try {
            socket.send(message);
            hold.delivered = true;
          } finally {
            hold.complete();
          }
        };
        hold.flush = deliver;
        return;
      }
      socket.send(message);
    });
    socket.onMessage((message) => server.send(message));
  });
}

/** Inject only a transport failure, leaving every successful response on the actual backend. */
async function failCymaticsSpectrum({ page, context }: BrowserCommandContext, fail: boolean): Promise<void> {
  const fault = spectrumSockets.get(context);
  if (!fault) throw new Error("The cymatics socket was not installed before navigation");
  fault.mode = fail ? "fail" : "ok";
  // A transport fault also severs sockets that are already open, as a dropped network would.
  if (fail) { for (const live of [...fault.live]) { fault.live.delete(live); await live.close(); } }
  const route = "**/api/v1/cymatics/spectrum";
  await page.unroute(route);
  if (fail) await routeRequests(page, route, (request) => request.abort("failed"));
}

/** Fail only the actual saved-state read; writes and all successful responses stay real. */
async function failCymaticsWorkspaceRead({ page }: BrowserCommandContext, fail: boolean): Promise<void> {
  const route = "**/api/v1/cymatics/workspace";
  await page.unroute(route);
  if (fail) await routeRequests(page, route, (request) => request.request().method() === "GET" ? request.abort("failed") : request.continue());
}

interface ResponseHold {
  route: string; started: boolean; released: boolean; status: number | null; delivered: boolean;
  release: () => void; accept: (status: number) => void; flush: (() => void) | null; complete: () => void;
  ready: Promise<number>; completed: Promise<void>;
  deadline: ReturnType<typeof setTimeout>;
  handle: (route: Route) => Promise<void>;
}
const responseHolds = new WeakMap<BrowserCommandContext["page"], Map<string, ResponseHold>>();
const releasedResponses = new WeakMap<BrowserCommandContext["page"], Map<string, ResponseHold>>();

/** Remove a completed pass-through route after its caller's transition has settled. */
async function reapReleasedResponse(page: BrowserCommandContext["page"], id: string): Promise<void> {
  const released = releasedResponses.get(page);
  const hold = released?.get(id);
  if (!hold) return;
  await page.unroute(hold.route, hold.handle);
  released!.delete(id);
  if (released!.size === 0) releasedResponses.delete(page);
}

/** Delay one actual backend response, of audio its beginning, to exercise native in-flight cancellation. */
async function holdCymaticsResponse({ page, context }: BrowserCommandContext, stage: "spectrum" | "images" | "activation" | "stream" | "experience-auth" | "experience-capabilities" | "experience-import" | "experience-export" | "experience-references" | "privacy-check", id = "default"): Promise<void> {
  const holds = responseHolds.get(page) ?? new Map<string, ResponseHold>();
  if (holds.has(id)) throw new Error("This browser already owns this in-flight response hold");
  await reapReleasedResponse(page, id);
  let release!: () => void;
  let ready!: (status: number) => void;
  let refused!: (error: unknown) => void;
  let completed!: () => void;
  const released = new Promise<void>((done) => { release = done; });
  const hold: ResponseHold = {
    route: stage === "experience-auth" ? "**/api/v1/auth/me" : stage === "experience-capabilities" ? "**/api/v1/studio/experience-bundles/capabilities" : stage === "experience-import" ? "**/api/v1/studio/experience-bundles/import" : stage === "experience-export" ? "**/api/v1/studio/experience-bundles/export" : stage === "experience-references" ? "**/api/v1/studio/experience-bundles/references*" : stage === "privacy-check" ? "**/api/v1/privacy/processing/check" : stage === "activation" ? "**/api/v1/stream/activate" : stage === "stream" ? "**/api/v1/stream/audio?*" : `**/api/v1/cymatics/${stage}`, started: false, released: false, status: null, delivered: false, release, accept: (status) => ready(status), flush: null, complete: () => completed(),
    ready: new Promise<number>((done, failed) => { ready = done; refused = failed; }),
    completed: new Promise<void>((done) => { completed = done; }),
    deadline: setTimeout(() => { release(); hold.flush?.(); }, HANGING_STEP_MS),
    handle: async (route) => {
      if (hold.started || hold.released) { await route.fallback(); return; }
      hold.started = true;
      try {
        // A player that is stopped while it prepares has read the beginning only. The held request would read
        // the whole recording at once, and the weekly place counts as used from half of it on.
        const beginning = stage === "stream" ? { headers: { ...route.request().headers(), range: "bytes=0-65535" } } : {};
        const response = await route.fetch({ timeout: HANGING_STEP_MS, ...beginning });
        hold.status = response.status(); hold.accept(hold.status);
        await released;
        await route.fulfill({ response });
        hold.delivered = true;
      } catch (error) {
        if (hold.status === null) refused(error);
      } finally { completed(); }
    },
  };
  holds.set(id, hold); responseHolds.set(page, holds);
  if (stage === "spectrum") {
    const fault = spectrumSockets.get(context);
    if (!fault) throw new Error("The cymatics socket was not installed before navigation");
    fault.hold = hold;
  }
  await routeRequests(page, hold.route, hold.handle);
}

const socketAddresses = new WeakMap<BrowserCommandContext["page"], string[]>();

/** Return the address of every WebSocket that this page has opened since the first call. */
async function openedSockets({ page }: BrowserCommandContext): Promise<string[]> {
  const known = socketAddresses.get(page);
  if (known) return known;
  const addresses: string[] = [];
  socketAddresses.set(page, addresses);
  page.on("websocket", (socket) => addresses.push(socket.url()));
  return addresses;
}

/** Fail only unstarted cancellation transport, preserving the browser runner's real connection. */
async function failCymaticsCancellation({ page }: BrowserCommandContext, fail: boolean): Promise<void> {
  const route = "**/api/v1/membership/listening/admissions/*/cancel";
  await page.unroute(route);
  if (fail) await routeRequests(page, route, (request) => request.abort("failed"));
}

/** Prove that the held request reached the real backend before changing public playback state. */
async function waitCymaticsResponse({ page }: BrowserCommandContext, id = "default"): Promise<number> {
  const hold = responseHolds.get(page)?.get(id);
  if (!hold) throw new Error("This browser has no owned response hold");
  let deadline: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([hold.ready, new Promise<never>((_, refuse) => {
      deadline = setTimeout(() => refuse(new Error("The actual cymatics response did not arrive")), HANGING_STEP_MS);
    })]);
  } finally { clearTimeout(deadline); }
}

/** Release the actual response; a subsequent cleanup call reaps its pass-through route. */
async function releaseCymaticsResponse({ page, context }: BrowserCommandContext, id = "default"): Promise<{ status: number | null; delivered: boolean } | null> {
  const holds = responseHolds.get(page);
  const hold = holds?.get(id);
  if (!hold) { await reapReleasedResponse(page, id); return null; }
  clearTimeout(hold.deadline); hold.released = true; hold.release(); hold.flush?.();
  const fault = spectrumSockets.get(context);
  if (fault?.hold === hold) fault.hold = null;
  if (hold.started) await hold.completed;
  // The delivered response can immediately start a real cancellation request.
  // Keep interception stable until the caller finishes asserting that transition.
  const released = releasedResponses.get(page) ?? new Map<string, ResponseHold>();
  released.set(id, hold); releasedResponses.set(page, released);
  holds!.delete(id);
  if (holds!.size === 0) responseHolds.delete(page);
  return { status: hold.status, delivered: hold.delivered };
}

/** Retain the actual measurement beside this run's private runtime evidence. */
async function recordCymaticsTimings({ project }: BrowserCommandContext, value: CymaticsTimingRecord): Promise<void> {
  const path = `${project.getProvidedContext().cymaticsBrowserState}.timings.json`;
  writeFileSync(path, JSON.stringify(value, null, 2) + "\n", { mode: 0o600, flag: "wx" });
}

/** Node-only commands keep the disposable authentication token out of browser test code. */
export const cymaticsBrowserCommands = { selectCymaticsAccount, failCymaticsSpectrum, failCymaticsWorkspaceRead, holdCymaticsResponse, waitCymaticsResponse, releaseCymaticsResponse, failCymaticsCancellation, recordCymaticsTimings, openedSockets };

/**
 * Start and reap one actual backend for the native browser project, with a bounded lifetime.
 *
 * The backend keeps its databases beside its state file, so `stateFolder` decides their disk.
 * Its log stays in `output/playwright`, where the hosted checks collect it after a failure.
 */
export default async function setup(project: TestProject, port = 8817, stateFolder = "output/playwright"): Promise<() => Promise<void>> {
  const backend = resolve(process.env.FLUCTARA_E2E_BACKEND_ROOT ?? "../FLUCTARA");
  const name = `cymatics-browser-${randomUUID()}.json`, state = resolve(stateFolder, name);
  const logFile = resolve("output/playwright", `${name}.log`);
  for (const file of [state, logFile]) mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  project.provide("cymaticsBrowserState", state);
  const child = spawn(resolve(backend, ".venv/bin/python"), [resolve(backend, "tests/e2e/serve_lif_runtime.py"), "--state", state, "--port", String(port)], {
    detached: true, stdio: ["ignore", "pipe", "pipe"],
    // One address asks for all suites of the browser. The ten sign-in requests that the server allows
    // it in five minutes would end in the middle of them.
    env: { ...process.env, FLUCTARA_AUTH_RATE_LIMIT_REQUESTS: "100" },
  });
  const log = createWriteStream(logFile, { mode: 0o600 });
  child.stdout.pipe(log, { end: false }); child.stderr.pipe(log, { end: false });
  child.once("close", () => log.end());
  let launchError = false;
  child.once("error", () => { launchError = true; });
  const closed = new Promise<void>((done) => child.once("close", () => done()));
  const stop = async () => {
    if (child.pid && child.exitCode === null && child.signalCode === null) {
      process.kill(-child.pid, "SIGTERM");
      const deadline = setTimeout(() => {
        if (child.pid && child.exitCode === null && child.signalCode === null) process.kill(-child.pid, "SIGKILL");
      }, SERVER_STOP_MS);
      await closed; clearTimeout(deadline);
    } else await closed;
  };
  const lifetime = setTimeout(() => void stop(), SERVER_LIFETIME_MS);
  try {
    const deadline = Date.now() + SERVER_START_MS;
    while (Date.now() < deadline && !launchError && child.exitCode === null && child.signalCode === null) {
      try {
        const response = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(HANGING_STEP_MS) });
        if (response.ok) {
          const [account] = JSON.parse(readFileSync(state, "utf8")) as LocalSession[];
          const identity = await fetch(`http://127.0.0.1:${port}/api/v1/auth/me`, {
            headers: { Cookie: `fl_access=${account.token}; fl_csrf=${account.csrf}` }, signal: AbortSignal.timeout(HANGING_STEP_MS),
          });
          if (identity.ok && (await identity.json()).id === account.user.id) return async () => { clearTimeout(lifetime); await stop(); };
        }
      } catch { /* The owned application is still registering its routes. */ }
      await new Promise((done) => setTimeout(done, 250));
    }
    throw new Error("The owned cymatics browser backend did not become ready");
  } catch (error) {
    clearTimeout(lifetime); await stop(); throw error;
  }
}

declare module "vitest/browser" {
  interface BrowserCommands {
    selectCymaticsAccount(index: number): Promise<LocalSession["user"]>;
    failCymaticsSpectrum(fail: boolean): Promise<void>;
    failCymaticsWorkspaceRead(fail: boolean): Promise<void>;
    holdCymaticsResponse(stage: "spectrum" | "images" | "activation" | "stream" | "experience-auth" | "experience-capabilities" | "experience-import" | "experience-export" | "experience-references" | "privacy-check", id?: string): Promise<void>;
    waitCymaticsResponse(id?: string): Promise<number>;
    releaseCymaticsResponse(id?: string): Promise<{ status: number | null; delivered: boolean } | null>;
    failCymaticsCancellation(fail: boolean): Promise<void>;
    recordCymaticsTimings(value: CymaticsTimingRecord): Promise<void>;
    openedSockets(): Promise<string[]>;
  }
}

declare module "vitest" {
  interface ProvidedContext {
    cymaticsBrowserState: string;
  }
}
