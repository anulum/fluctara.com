// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Complete behavioral coverage for the public-origin verifier.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { findHashedJavascript, inspectResponse, main, normalizeOrigin, verifyOrigin } from "./verify-live-web-headers.mjs";
import { loadConfig } from "./web-baseline-gate.mjs";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const config = loadConfig();
const assetPath = "/_next/static/chunks/example.js";

function response(path, overrides = {}) {
  const security = Object.fromEntries(Object.entries(config.securityHeaders));
  const definitions = {
    "/": [200, "text/html", config.cacheControl.html],
    "/login": [200, "text/html", config.cacheControl.html],
    "/offline.html": [200, "text/html", config.cacheControl.html],
    "/sw.js": [200, "application/javascript", config.cacheControl.serviceWorker],
    "/manifest.webmanifest": [200, "application/manifest+json", config.cacheControl.otherAssets],
    "/__fluctara_header_probe_missing__": [404, "text/html", config.cacheControl.html],
    "/api/v1/health": [401, "application/json", undefined],
    [assetPath]: [200, "application/javascript", config.cacheControl.immutableAssets],
  };
  const [status, type, cache] = definitions[path];
  const headers = { ...security, "Content-Type": type };
  if (cache) headers["Cache-Control"] = cache;
  if (path === "/sw.js") headers["Service-Worker-Allowed"] = "/";
  return new Response(path === "/" ? `<script src="${assetPath}"></script>` : "", {
    status,
    headers: { ...headers, ...overrides },
  });
}

test("normalizes safe origins and rejects unsafe or non-origin values", () => {
  assert.equal(normalizeOrigin("https://app.fluctara.com"), "https://app.fluctara.com");
  assert.equal(normalizeOrigin("http://localhost:3000"), "http://localhost:3000");
  assert.throws(() => normalizeOrigin("ftp://app.fluctara.com"), /HTTP or HTTPS/);
  assert.throws(() => normalizeOrigin("https://user:secret@app.fluctara.com"), /credentials/);
  for (const value of [
    "https://app.fluctara.com/login",
    "https://app.fluctara.com/?probe=1",
    "https://app.fluctara.com/#probe",
  ]) assert.throws(() => normalizeOrigin(value), /path, query, or fragment/);
});

test("finds a hashed asset and fails closed when the root has none", () => {
  assert.equal(findHashedJavascript(`<script src="${assetPath}"></script>`), assetPath);
  assert.throws(() => findHashedJavascript("<main>no script</main>"), /does not reference/);
});

test("reports every governed response mismatch", () => {
  const bad = new Response(null, { status: 503 });
  const errors = inspectResponse(
    "probe",
    bad,
    { statuses: [200, 401], cache: "html", type: "application/json", workerScope: "/" },
    config,
  );
  assert.equal(errors.length, Object.keys(config.securityHeaders).length + 4);
  assert.match(errors.join("\n"), /status 503, expected 200 or 401/);
  assert.match(errors.join("\n"), /Cache-Control/);
  assert.match(errors.join("\n"), /Content-Type/);
  assert.match(errors.join("\n"), /Service-Worker-Allowed/);
});

test("accepts the complete live-origin contract", async () => {
  const calls = [];
  const result = await verifyOrigin("https://app.fluctara.com", async (url) => {
    const path = new URL(url).pathname;
    calls.push(path);
    return response(path);
  }, config);
  assert.equal(result.origin, "https://app.fluctara.com");
  assert.equal(result.checks.length, 8);
  assert.deepEqual(calls, [
    "/",
    "/login",
    "/offline.html",
    "/sw.js",
    "/manifest.webmanifest",
    "/__fluctara_header_probe_missing__",
    "/api/v1/health",
    assetPath,
  ]);
});

test("aggregates contract failures and contextualizes network errors", async () => {
  await assert.rejects(
    verifyOrigin("https://app.fluctara.com", async (url) => {
      const path = new URL(url).pathname;
      return response(path, path === "/login" ? { "Cache-Control": "public" } : {});
    }, config),
    /login: Cache-Control/,
  );
  await assert.rejects(
    verifyOrigin("https://app.fluctara.com", async (url) => {
      const path = new URL(url).pathname;
      if (path === "/") throw "offline";
      return response(path);
    }, config),
    /request failed for \/: offline/,
  );
  await assert.rejects(
    verifyOrigin("https://app.fluctara.com", async (url) => {
      const path = new URL(url).pathname;
      if (path === "/login") throw new Error("connection reset");
      return response(path);
    }, config),
    /request failed for \/login: connection reset/,
  );
});

test("main validates arguments and prints its verified result", async () => {
  await assert.rejects(main([], async () => response("/"), config), /usage:/);
  let output = "";
  const originalWrite = process.stdout.write;
  process.stdout.write = (chunk) => {
    output += chunk;
    return true;
  };
  try {
    await main(["https://app.fluctara.com"], async (url) => response(new URL(url).pathname), config);
  } finally {
    process.stdout.write = originalWrite;
  }
  assert.match(output, /"origin": "https:\/\/app\.fluctara\.com"/);
});

test("the checked-in Nginx policy exactly embeds the governed values", () => {
  const security = readFileSync(join(projectRoot, "operations/nginx/fluctara-security-headers.conf"), "utf8");
  for (const [name, value] of Object.entries(config.securityHeaders)) {
    assert.match(security, new RegExp(`add_header ${name} ${JSON.stringify(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} always;`));
  }
  const site = readFileSync(join(projectRoot, "operations/nginx/app.fluctara.com.conf"), "utf8");
  for (const value of Object.values(config.cacheControl)) assert.ok(site.includes(`"${value}"`));
  assert.match(site, /location = \/sw\.js[\s\S]*Service-Worker-Allowed "\/" always;/);
  assert.match(site, /application\/manifest\+json webmanifest;/);
  assert.match(site, /location \^~ \/api\//);
  assert.match(site, /location \^~ \/ws\//);
});
