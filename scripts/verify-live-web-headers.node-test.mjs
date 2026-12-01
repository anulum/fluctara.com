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
    "/runtime-module-integrity.json": [200, "application/json", config.cacheControl.html],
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
  assert.equal(result.checks.length, 9);
  assert.deepEqual(calls, [
    "/",
    "/login",
    "/offline.html",
    "/sw.js",
    "/manifest.webmanifest",
    "/runtime-module-integrity.json",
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

test("the checked-in Caddy site exactly embeds the governed values", () => {
  const site = readFileSync(join(projectRoot, "operations/caddy/fluctara.caddy"), "utf8");
  const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const snippet = site.match(/^\(fluctara_headers\) \{\n\theader \{\n([\s\S]*?)\n\t\}\n\}/m);
  assert.ok(snippet, "the fluctara_headers snippet is present");
  const { "Cross-Origin-Resource-Policy": corp, ...sharedHeaders } = config.securityHeaders;
  for (const [name, value] of Object.entries(sharedHeaders)) {
    assert.match(snippet[1], new RegExp(`^\\t\\t${name} ${escape(JSON.stringify(value))}$`, "m"));
  }
  const app = site.slice(site.indexOf("app.fluctara.com {"), site.indexOf("api.fluctara.com {"));
  assert.match(app, /^\timport fluctara_headers$/m);
  assert.ok(app.includes("@ordinaryResources not path /media/preview/*"));
  assert.ok(app.includes(`header @ordinaryResources Cross-Origin-Resource-Policy ${JSON.stringify(corp)}`));
  assert.match(app, /@compressible not path \/api\/\* \/ws\/\*\n\tencode @compressible zstd gzip/);
  for (const value of Object.values(config.cacheControl)) assert.ok(app.includes(`"${value}"`), value);
  assert.match(app, /header @next Cache-Control "public, max-age=31536000, immutable"/);
  assert.match(app, /header @sw Cache-Control "no-cache, must-revalidate"/);
  assert.match(app, /header @sw Service-Worker-Allowed "\/"/);
  assert.match(app, /header @manifest Content-Type "application\/manifest\+json"/);
  assert.match(app, /handle \/api\/\* \{\n\t\timport fluctara_api_proxy\n\t\}/);
  assert.match(app, /handle \/ws\/\* \{\n\t\treverse_proxy 127\.0\.0\.1:8000\n\t\}/);
  const preview = app.slice(app.indexOf("handle /media/preview/* {"), app.indexOf("\n\thandle {"));
  assert.match(preview, /Access-Control-Allow-Origin "https:\/\/fluctara\.com"/);
  assert.match(preview, /Cross-Origin-Resource-Policy "cross-origin"/);
  assert.match(app, /header @runtimeMutable Cache-Control "no-cache, must-revalidate"/);
  assert.match(app, /handle \/fluctara_wasm_bg\.wasm \{[\s\S]*?try_files \{path\} \/runtime-wasm-current\/fluctara_wasm_bg\.\*\.wasm =404/);
  // The last `header` that sets a field wins, so generic static assets must not reach
  // the hashed Next assets or the service worker, which carry their own Cache-Control.
  assert.match(app, /@static \{\n\t\t\tpath_regexp static [^\n]+\n\t\t\tnot path \/_next\/\* \/sw\.js \/fluctara_wasm_bg\.wasm \/\*-worklet\.js\n\t\t\}/);
  // Error routes drop the primary route's headers, so the 404 page re-applies them.
  assert.match(app, /handle_errors 404 \{\n\t\timport fluctara_headers\n\t\theader Cache-Control "no-cache, must-revalidate"\n/);
  const api = site.slice(site.indexOf("api.fluctara.com {"));
  assert.match(api, new RegExp(`Strict-Transport-Security ${escape(JSON.stringify(config.securityHeaders["Strict-Transport-Security"]))}`));
  assert.match(api, /^\t\timport fluctara_api_proxy$/m);
  assert.doesNotMatch(api, /^\tencode\b/m);
  for (const host of [app, api]) assert.match(host, /^\timport fluctara_internal_metrics$/m);
  assert.match(site, /handle @internal_metrics \{\n\t\theader Cache-Control "no-store"\n\t\trespond 404/);
  const proxy = site.slice(site.indexOf("(fluctara_api_proxy)"), site.indexOf("app.fluctara.com {"));
  assert.match(proxy, /header Set-Cookie \*/);
  assert.match(proxy, /reverse_proxy 127\.0\.0\.1:8000 \{/);
  assert.match(proxy, /header_up -Accept-Encoding/);
  assert.match(proxy, /compression off/);
});
