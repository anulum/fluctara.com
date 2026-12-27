// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual HTTP runtime for single-neuron client and component tests

import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createWriteStream, mkdirSync, readFileSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, resolve } from "node:path";
import { configure, getConfig } from "@testing-library/react";
import { HANGING_STEP_MS, SERVER_START_MS } from "../config/test/limits";

interface Session { token: string; csrf: string; password?: string; user: { id: string; email: string; display_name: string } }
const originalFetch = globalThis.fetch.bind(globalThis);
const defaultWait = getConfig().asyncUtilTimeout;
/** How long a page may wait for an answer: a real server on a busy host needs more than the default second. */
const pendingResponses = new Set<Promise<void>>();
let origin = "";
let processHandle: ChildProcess | null = null;
let sessions: Session[] = [];
let selected: Session | null = null;
let cookieJar: Map<string, string> | null = null;

/** Select a real disposable account; null sends an anonymous actual request. */
export function selectAccount(index: number | null): void {
  selected = index === null ? null : sessions[index];
  if (selected) document.cookie = `fl_csrf=${selected.csrf}; path=/`;
  else document.cookie = "fl_csrf=; max-age=0; path=/";
  if (cookieJar) cookieJar = sessionCookies();
}

/** The cookies of the selected account as its fixture issued them. */
function sessionCookies(): Map<string, string> {
  return new Map(selected ? [["fl_access", selected.token], ["fl_csrf", selected.csrf]] : []);
}

/** The generated password of the selected account, for the fixtures that write one. */
export function accountPassword(): string {
  if (!selected?.password) throw new Error("The selected fixture account has no known password");
  return selected.password;
}

/** From now on keep every cookie that an answer sets or deletes, as a browser does. */
export function keepIssuedCookies(): void { cookieJar = sessionCookies(); }

/** Take the cookies of one answer over; the page itself can read only the CSRF cookie. */
function storeIssuedCookies(jar: Map<string, string>, response: Response): void {
  for (const cookie of response.headers.getSetCookie()) {
    const [pair, ...attributes] = cookie.split(";").map((part) => part.trim());
    const [name, value] = [pair.slice(0, pair.indexOf("=")), pair.slice(pair.indexOf("=") + 1)];
    if (attributes.some((attribute) => attribute.toLowerCase() === "max-age=0")) jar.delete(name);
    else jar.set(name, value);
  }
  const csrf = jar.get("fl_csrf");
  document.cookie = csrf ? `fl_csrf=${csrf}; path=/` : "fl_csrf=; max-age=0; path=/";
}

/** Route API calls to the owned loopback fixture and forward its real cookies. */
export async function runtimeFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  if (!origin) throw new Error("The actual model test application is not running");
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, origin);
  if (!url.pathname.startsWith("/api/")) throw new Error("The model fixture only accepts API requests");
  const target = new URL(`${url.pathname}${url.search}`, origin);
  const request = new Request(input instanceof Request ? input : target, init);
  const headers = new Headers(request.headers);
  const jar = cookieJar;
  const cookies = [...(jar ?? sessionCookies())].map(([name, value]) => `${name}=${value}`).join("; ");
  if (cookies) headers.set("Cookie", cookies);
  const response = (async () => {
    const answer = await originalFetch(target, {
      method: request.method, headers, signal: request.signal, redirect: request.redirect,
      body: request.body === null ? undefined : await request.arrayBuffer(),
    });
    if (jar) storeIssuedCookies(jar, answer);
    return answer;
  })();
  const completed = response.then(async value => { await value.clone().arrayBuffer(); }).catch(() => {});
  pendingResponses.add(completed);
  void completed.then(() => pendingResponses.delete(completed));
  return response;
}

/** Await issued real fixture responses before asserting the resulting DOM.
 * Responses and failures still reach their original callers unchanged. The
 * native test deadline and subsequent DOM polling deadline remain separate.
 */
export async function waitForRuntimeRequests(): Promise<void> {
  // Mounted workspaces issue their initial reads from an effect microtask.
  await Promise.resolve();
  while (pendingResponses.size) await Promise.all(pendingResponses);
}

/** Let the operating system select an unused loopback port for this test file. */
async function availablePort(): Promise<number> {
  const server = createServer();
  return new Promise((done, refuse) => {
    server.once("error", refuse);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close(); refuse(new Error("A loopback test port could not be allocated")); return;
      }
      server.close((error) => error ? refuse(error) : done(address.port));
    });
  });
}

/** Start a separate real application and verify the generated account's identity.
 * @param runtimeScript Actual repository-owned backend fixture script; defaults to the model fixture.
 * The test-only FLUCTARA_TEST_RUNTIME_PYTHON environment setting selects a
 * distinct installed Python environment; ordinary callers retain the default.
 */
export async function startRuntime(runtimeScript = "tests/e2e/serve_lif_runtime.py"): Promise<void> {
  if (processHandle) throw new Error("This test file already owns a model runtime");
  const port = await availablePort();
  origin = `http://127.0.0.1:${port}`;
  const backend = resolve(process.env.FLUCTARA_E2E_BACKEND_ROOT ?? "../FLUCTARA");
  const runtimePython = process.env.FLUCTARA_TEST_RUNTIME_PYTHON ?? ".venv/bin/python";
  const state = `output/playwright/neuron-model-unit-${randomUUID()}.json`;
  mkdirSync(dirname(state), { recursive: true, mode: 0o700 });
  const child = spawn(resolve(backend, runtimePython), [resolve(backend, runtimeScript), "--state", state, "--port", String(port)], { stdio: ["ignore", "pipe", "pipe"] });
  processHandle = child;
  let launchFailed = false;
  child.once("error", () => { launchFailed = true; });
  const log = createWriteStream(`${state}.log`, { mode: 0o600 });
  log.write(`Owned runtime pid=${child.pid ?? "unavailable"} origin=${origin} backend=${backend}\n`);
  child.stdout!.pipe(log, { end: false }); child.stderr!.pipe(log, { end: false });
  child.once("close", () => log.end());
  const deadline = Date.now() + SERVER_START_MS;
  while (Date.now() < deadline && !launchFailed && child.exitCode === null && child.signalCode === null) {
    try {
      const health = await originalFetch(`${origin}/health`, { signal: AbortSignal.timeout(HANGING_STEP_MS) });
      if (health.ok) {
        const accounts = JSON.parse(readFileSync(state, "utf8")) as Session[] | { listener: Session; bystander: Session };
        sessions = Array.isArray(accounts) ? accounts : [accounts.listener, accounts.bystander];
        selectAccount(0);
        const identity = await runtimeFetch("/api/v1/auth/me", { signal: AbortSignal.timeout(HANGING_STEP_MS) });
        const user = await identity.json() as { id?: string };
        if (identity.ok && user.id === selected!.user.id) {
          globalThis.fetch = runtimeFetch; configure({ asyncUtilTimeout: HANGING_STEP_MS });
          return;
        }
      }
    } catch { /* Owned server registration is still running. */ }
    await new Promise((done) => setTimeout(done, 250));
  }
  await stopRuntime();
  throw new Error("The actual model test application did not become ready");
}

/** Stop only the subprocess this module started and restore the original transport. */
export async function stopRuntime(): Promise<void> {
  globalThis.fetch = originalFetch; configure({ asyncUtilTimeout: defaultWait });
  selectAccount(null); sessions = []; origin = ""; cookieJar = null;
  const child = processHandle; processHandle = null;
  if (!child || child.pid === undefined || child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise<void>((done) => child.once("exit", () => done()));
  child.kill("SIGTERM"); await exited;
}

/** Read an actual model response for negative contract fault injection. */
export async function actualJson(path: string, body?: string): Promise<unknown> {
  const response = await runtimeFetch(path, body === undefined ? {} : {
    method: "POST", body, headers: { "Content-Type": "application/json", "X-CSRF-Token": selected!.csrf },
  });
  if (!response.ok) throw new Error("Actual model fixture request was refused");
  return response.json();
}
