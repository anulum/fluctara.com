// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Owned real HTTP runtime for browser source qualification
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createWriteStream, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { BrowserCommandContext, TestProject } from "vitest/node";
import type {} from "@vitest/browser-playwright";
import type { Route } from "@playwright/test";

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

/** Inject only a transport failure, leaving every successful response on the actual backend. */
async function failCymaticsSpectrum({ page }: BrowserCommandContext, fail: boolean): Promise<void> {
  const route = "**/api/v1/cymatics/spectrum";
  await page.unroute(route);
  if (fail) await page.route(route, (request) => request.abort("failed"));
}

/** Fail only the actual saved-state read; writes and all successful responses stay real. */
async function failCymaticsWorkspaceRead({ page }: BrowserCommandContext, fail: boolean): Promise<void> {
  const route = "**/api/v1/cymatics/workspace";
  await page.unroute(route);
  if (fail) await page.route(route, (request) => request.request().method() === "GET" ? request.abort("failed") : request.continue());
}

interface ResponseHold {
  route: string; started: boolean; released: boolean; status: number | null; delivered: boolean;
  release: () => void; ready: Promise<number>; completed: Promise<void>;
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

/** Delay one unchanged, actual backend response to exercise native in-flight cancellation. */
async function holdCymaticsResponse({ page }: BrowserCommandContext, stage: "spectrum" | "images" | "activation" | "stream" | "experience-auth" | "experience-capabilities" | "experience-import" | "experience-export" | "experience-references", id = "default"): Promise<void> {
  const holds = responseHolds.get(page) ?? new Map<string, ResponseHold>();
  if (holds.has(id)) throw new Error("This browser already owns this in-flight response hold");
  await reapReleasedResponse(page, id);
  let release!: () => void;
  let ready!: (status: number) => void;
  let refused!: (error: unknown) => void;
  let completed!: () => void;
  const released = new Promise<void>((done) => { release = done; });
  const hold: ResponseHold = {
    route: stage === "experience-auth" ? "**/api/v1/auth/me" : stage === "experience-capabilities" ? "**/api/v1/studio/experience-bundles/capabilities" : stage === "experience-import" ? "**/api/v1/studio/experience-bundles/import" : stage === "experience-export" ? "**/api/v1/studio/experience-bundles/export" : stage === "experience-references" ? "**/api/v1/studio/experience-bundles/references*" : stage === "activation" ? "**/api/v1/stream/activate" : stage === "stream" ? "**/api/v1/stream/audio?*" : `**/api/v1/cymatics/${stage}`, started: false, released: false, status: null, delivered: false, release,
    ready: new Promise<number>((done, failed) => { ready = done; refused = failed; }),
    completed: new Promise<void>((done) => { completed = done; }),
    deadline: setTimeout(release, 10_000),
    handle: async (route) => {
      if (hold.started || hold.released) { await route.fallback(); return; }
      hold.started = true;
      try {
        const response = await route.fetch({ timeout: 5000 });
        hold.status = response.status(); ready(hold.status);
        await released;
        await route.fulfill({ response });
        hold.delivered = true;
      } catch (error) {
        if (hold.status === null) refused(error);
      } finally { completed(); }
    },
  };
  holds.set(id, hold); responseHolds.set(page, holds);
  await page.route(hold.route, hold.handle);
}

/** Fail only unstarted cancellation transport, preserving the browser runner's real connection. */
async function failCymaticsCancellation({ page }: BrowserCommandContext, fail: boolean): Promise<void> {
  const route = "**/api/v1/membership/listening/admissions/*/cancel";
  await page.unroute(route);
  if (fail) await page.route(route, (request) => request.abort("failed"));
}

/** Prove that the held request reached the real backend before changing public playback state. */
async function waitCymaticsResponse({ page }: BrowserCommandContext, id = "default"): Promise<number> {
  const hold = responseHolds.get(page)?.get(id);
  if (!hold) throw new Error("This browser has no owned response hold");
  let deadline: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([hold.ready, new Promise<never>((_, refuse) => {
      deadline = setTimeout(() => refuse(new Error("The actual cymatics response did not arrive")), 5000);
    })]);
  } finally { clearTimeout(deadline); }
}

/** Release the actual response; a subsequent cleanup call reaps its pass-through route. */
async function releaseCymaticsResponse({ page }: BrowserCommandContext, id = "default"): Promise<{ status: number | null; delivered: boolean } | null> {
  const holds = responseHolds.get(page);
  const hold = holds?.get(id);
  if (!hold) { await reapReleasedResponse(page, id); return null; }
  clearTimeout(hold.deadline); hold.released = true; hold.release();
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
export const cymaticsBrowserCommands = { selectCymaticsAccount, failCymaticsSpectrum, failCymaticsWorkspaceRead, holdCymaticsResponse, waitCymaticsResponse, releaseCymaticsResponse, failCymaticsCancellation, recordCymaticsTimings };

/** Start and reap one actual backend for the native browser project, with a bounded lifetime. */
export default async function setup(project: TestProject, port = 8817): Promise<() => Promise<void>> {
  const backend = resolve(process.env.FLUCTARA_E2E_BACKEND_ROOT ?? "../FLUCTARA");
  const state = resolve(`output/playwright/cymatics-browser-${randomUUID()}.json`);
  mkdirSync(dirname(state), { recursive: true, mode: 0o700 });
  project.provide("cymaticsBrowserState", state);
  const child = spawn(resolve(backend, ".venv/bin/python"), [resolve(backend, "tests/e2e/serve_lif_runtime.py"), "--state", state, "--port", String(port)], {
    detached: true, stdio: ["ignore", "pipe", "pipe"],
  });
  const log = createWriteStream(`${state}.log`, { mode: 0o600 });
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
      }, 5000);
      await closed; clearTimeout(deadline);
    } else await closed;
  };
  const lifetime = setTimeout(() => void stop(), 10 * 60_000);
  try {
    const deadline = Date.now() + 90_000;
    while (Date.now() < deadline && !launchError && child.exitCode === null && child.signalCode === null) {
      try {
        const response = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(1000) });
        if (response.ok) {
          const [account] = JSON.parse(readFileSync(state, "utf8")) as LocalSession[];
          const identity = await fetch(`http://127.0.0.1:${port}/api/v1/auth/me`, {
            headers: { Cookie: `fl_access=${account.token}; fl_csrf=${account.csrf}` }, signal: AbortSignal.timeout(1000),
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
    holdCymaticsResponse(stage: "spectrum" | "images" | "activation" | "stream" | "experience-auth" | "experience-capabilities" | "experience-import" | "experience-export" | "experience-references", id?: string): Promise<void>;
    waitCymaticsResponse(id?: string): Promise<number>;
    releaseCymaticsResponse(id?: string): Promise<{ status: number | null; delivered: boolean } | null>;
    failCymaticsCancellation(fail: boolean): Promise<void>;
    recordCymaticsTimings(value: CymaticsTimingRecord): Promise<void>;
  }
}

declare module "vitest" {
  interface ProvidedContext {
    cymaticsBrowserState: string;
  }
}
