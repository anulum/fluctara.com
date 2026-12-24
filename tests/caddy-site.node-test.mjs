// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — The production Caddy site serves the real export and the real API

// Runs the Caddy release of the production host (FLUCTARA_CADDY names its program) with
// operations/caddy/fluctara.caddy, the export in out/ activated by the release script, and the
// backend named by FLUCTARA_E2E_BACKEND_ROOT. Only addresses and folders of the host are replaced.

import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, before, test } from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import { verifyOrigin } from "../scripts/verify-live-web-headers.mjs";
import { loadConfig } from "../scripts/web-baseline-gate.mjs";

const root = resolve(import.meta.dirname, "..");
const backend = resolve(process.env.FLUCTARA_E2E_BACKEND_ROOT ?? join(root, "../FLUCTARA"));
const python = resolve(backend, process.env.FLUCTARA_TEST_RUNTIME_PYTHON ?? ".venv/bin/python");
const config = loadConfig();
const folder = mkdtempSync(join(tmpdir(), "caddy-site-"));
const release = join(folder, "releases/20260101T000000Z");
const running = [];
let app;
let api;

/** Reserve a free loopback port. */
async function freePort() {
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  server.close();
  await once(server, "close");
  return port;
}

/** Start a program and wait until its address answers. */
async function start(command, args, address, options = {}) {
  const child = spawn(command, args, { stdio: ["ignore", "inherit", "inherit"], ...options });
  running.push(child);
  for (;;) {
    assert.equal(child.exitCode, null, `${command} ended before it answered`);
    const answer = await fetch(address).catch(() => null);
    if (answer?.ok) return;
    await pause(200);
  }
}

/** Send one request without any correction of its path and return status, headers and body. */
async function get(origin, path, headers = {}) {
  const { hostname, port } = new URL(origin);
  const call = request({ hostname, port, path, headers });
  call.end();
  const [answer] = await Promise.race([once(call, "response"), once(call, "upgrade")]);
  if (answer.statusCode === 101) {
    call.destroy();
    return { status: 101, headers: answer.headers };
  }
  const body = Buffer.concat(await answer.toArray());
  return { status: answer.statusCode, headers: answer.headers, body };
}

before(async () => {
  cpSync(join(root, "out"), release, { recursive: true });
  const active = join(folder, "active.caddy");
  execFileSync("bash", [join(root, "scripts/activate-static-release.sh"), "activate", join(folder, "current"), release], {
    env: { ...process.env, RELEASE_ROOT: join(folder, "releases"), ACTIVE_RELEASE_CADDY: active, CADDY_RELOAD_CMD: "none" },
  });
  mkdirSync(join(folder, "media/preview"), { recursive: true });
  writeFileSync(join(folder, "media/preview/sample.m4a"), "preview");

  const [appPort, apiPort, backendPort] = [await freePort(), await freePort(), await freePort()];
  app = `http://127.0.0.1:${appPort}`;
  api = `http://127.0.0.1:${apiPort}`;
  let site = readFileSync(join(root, "operations/caddy/fluctara.caddy"), "utf8");
  for (const [name, value, count] of [
    ["/srv/fluctara-app/.active-release.caddy", active, 1],
    ["/opt/fluctara-media", join(folder, "media"), 1],
    ["127.0.0.1:8000", `127.0.0.1:${backendPort}`, 2],
    ["\napp.fluctara.com {", `\n${app} {`, 1],
    ["\napi.fluctara.com {", `\n${api} {`, 1],
  ]) {
    assert.equal(site.split(name).length - 1, count, name);
    site = site.replaceAll(name, value);
  }
  const caddyfile = join(folder, "Caddyfile");
  writeFileSync(caddyfile, `{\n\tadmin off\n\tstorage file_system ${join(folder, "storage")}\n}\n${site}`);
  await Promise.all([
    start(
      python,
      ["tests/e2e/serve_learn_runtime.py", "--port", String(backendPort), "--state", join(folder, "state/session.json")],
      `http://127.0.0.1:${backendPort}/live`,
      { cwd: backend },
    ),
    start(process.env.FLUCTARA_CADDY ?? "caddy", ["run", "--adapter", "caddyfile", "--config", caddyfile], `${app}/`, {
      env: { ...process.env, XDG_CONFIG_HOME: folder, XDG_DATA_HOME: folder },
    }),
  ]);
}, { timeout: 120_000 });

after(async () => {
  for (const child of running.filter(({ exitCode }) => exitCode === null)) {
    child.kill("SIGTERM");
    await once(child, "exit");
  }
  rmSync(folder, { recursive: true, force: true });
});

test("the served headers are those the live origin is checked against", async () => {
  const result = await verifyOrigin(app, fetch, config);
  assert.equal(result.checks.length, 10);
});

test("every exported page answers at its address, with a final slash after one step", async () => {
  const pages = readdirSync(release, { recursive: true }).filter((name) => name.endsWith(".html") && name !== "404.html");
  assert.ok(pages.length > 50, `${pages.length} pages`);
  for (const page of pages) {
    const path = page === "index.html" ? "/" : `/${page.slice(0, -5)}`;
    const answer = await get(app, path);
    assert.equal(answer.status, 200, path);
    assert.deepEqual(answer.body, readFileSync(join(release, page)), path);
    if (path === "/") continue;
    const slash = await get(app, `${path}/?from=mail`);
    assert.equal(slash.status, 308, path);
    assert.equal(slash.headers.location, `${path}?from=mail`);
  }
});

test("an address without a page shows the not-found page and leads nowhere else", async () => {
  const missing = readFileSync(join(release, "404.html"));
  for (const path of ["/no-such-page", "/no-such-page/", "//example.org/", "/library/no-such-page/"]) {
    const answer = await get(app, path);
    assert.equal(answer.status, 404, path);
    assert.deepEqual(answer.body, missing, path);
    assert.equal(answer.headers["x-frame-options"], "DENY", path);
    assert.equal(answer.headers["cache-control"], config.cacheControl.html, path);
  }
  for (const path of ["/.csp-manifest.json", "/.csp-headers.caddy", "/metrics", "/metrics/", "/runtime-wasm-current/x.wasm"]) {
    assert.equal((await get(app, path)).status, 404, path);
  }
});

test("the engine and the previews carry their own caching and origin rules", async () => {
  const engine = await get(app, "/fluctara_wasm_bg.wasm");
  assert.equal(engine.status, 200);
  assert.equal(engine.headers["content-type"], "application/wasm");
  assert.equal(engine.headers["cache-control"], "no-cache, must-revalidate");
  assert.deepEqual([...engine.body.subarray(0, 4)], [0, 0x61, 0x73, 0x6d]);
  const preview = await get(app, "/media/preview/sample.m4a");
  assert.equal(preview.status, 200);
  assert.equal(preview.headers["access-control-allow-origin"], "https://fluctara.com");
  assert.equal(preview.headers["cross-origin-resource-policy"], "cross-origin");
  assert.equal(preview.headers["cache-control"], "public, max-age=86400");
});

test("the API answers through both sites, uncompressed and never cached for an account", async () => {
  const { token } = JSON.parse(readFileSync(join(folder, "state/session.json"), "utf8"));
  const headers = { Authorization: `Bearer ${token}`, "Accept-Encoding": "gzip, zstd" };
  for (const origin of [app, api]) {
    const profile = await get(origin, "/api/v1/auth/me", headers);
    assert.equal(profile.status, 200, origin);
    assert.equal(JSON.parse(profile.body).email, "learn-real@fluctara.test");
    assert.equal(profile.headers["cache-control"], "private, no-store");
    assert.equal(profile.headers["content-encoding"], undefined);
    assert.equal((await get(origin, "/metrics")).status, 404);
  }
  const answer = await get(api, "/live");
  assert.equal(answer.status, 200);
  assert.equal(answer.headers.server, undefined);
  for (const [name, value] of Object.entries(config.apiSecurityHeaders)) {
    assert.equal(answer.headers[name.toLowerCase()], value, name);
  }
});

test("a WebSocket opens for the session cookie and for nobody else", async () => {
  const { token } = JSON.parse(readFileSync(join(folder, "state/session.json"), "utf8"));
  const headers = {
    Connection: "Upgrade",
    Upgrade: "websocket",
    "Sec-WebSocket-Version": "13",
    "Sec-WebSocket-Key": Buffer.alloc(16).toString("base64"),
  };
  assert.equal((await get(app, "/ws/cymatics", { ...headers, Cookie: `fl_access=${token}` })).status, 101);
  assert.equal((await get(app, "/ws/cymatics", headers)).status, 403);
});
