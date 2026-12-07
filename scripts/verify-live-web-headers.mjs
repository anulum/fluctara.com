// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Public-origin security, cache, and content-type verifier.

import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { validateLiveCspHeader } from "./generate-csp-hashes.mjs";
import { loadConfig } from "./web-baseline-gate.mjs";

const ROUTES = [
  { label: "login", path: "/login", statuses: [200], cache: "html", type: "text/html" },
  { label: "offline clean", path: "/offline", statuses: [200], cache: "html", type: "text/html" },
  { label: "offline", path: "/offline.html", statuses: [200], cache: "html", type: "text/html" },
  {
    label: "service worker",
    path: "/sw.js",
    statuses: [200],
    cache: "serviceWorker",
    type: "javascript",
    workerScope: "/",
  },
  {
    label: "manifest",
    path: "/manifest.webmanifest",
    statuses: [200],
    cache: "otherAssets",
    type: "application/manifest+json",
  },
  {
    label: "runtime module manifest",
    path: "/runtime-module-integrity.json",
    statuses: [200],
    cache: "html",
    type: "application/json",
  },
  { label: "missing route", path: "/__fluctara_header_probe_missing__", statuses: [404], cache: "html" },
  { label: "API health boundary", path: "/api/v1/health", statuses: [200, 401], type: "application/json" },
];

/** Return the origin of an HTTP(S) URL that carries no credentials, path, query or fragment; refuse anything else. */
export function normalizeOrigin(value) {
  const url = new URL(value);
  if (!/^https?:$/.test(url.protocol)) throw new Error("origin must use HTTP or HTTPS");
  if (url.username || url.password) throw new Error("origin must not contain credentials");
  if (url.pathname !== "/" || url.search || url.hash) throw new Error("origin must not contain a path, query, or fragment");
  return url.origin;
}

/** Return the first hashed Next.js JavaScript asset the root document references; fail closed when there is none. */
export function findHashedJavascript(html) {
  const asset = html.match(/\/_next\/static\/[^"'\s]+\.js/)?.[0];
  if (!asset) throw new Error("root document does not reference a hashed Next.js JavaScript asset");
  return asset;
}

/** List every way one live response differs from its expected status and the governed headers. */
export function inspectResponse(label, response, expectation, config, htmlBody = null) {
  const errors = [];
  if (!expectation.statuses.includes(response.status)) {
    errors.push(`${label}: status ${response.status}, expected ${expectation.statuses.join(" or ")}`);
  }
  for (const [name, expected] of Object.entries(config.securityHeaders)) {
    const actual = response.headers.get(name);
    if (name === "Content-Security-Policy") {
      for (const issue of validateLiveCspHeader(actual, expected, htmlBody)) {
        errors.push(`${label}: ${issue}`);
      }
    } else if (actual !== expected) {
      errors.push(`${label}: ${name} differs from policy`);
    }
  }
  if (expectation.cache) {
    const expected = config.cacheControl[expectation.cache];
    const actual = response.headers.get("Cache-Control");
    if (actual !== expected) errors.push(`${label}: Cache-Control is ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
  }
  if (expectation.type) {
    const actual = response.headers.get("Content-Type") ?? "";
    if (!actual.toLowerCase().includes(expectation.type)) {
      errors.push(`${label}: Content-Type is ${JSON.stringify(actual)}, expected ${JSON.stringify(expectation.type)}`);
    }
  }
  if (expectation.workerScope) {
    const actual = response.headers.get("Service-Worker-Allowed");
    if (actual !== expectation.workerScope) {
      errors.push(`${label}: Service-Worker-Allowed is ${JSON.stringify(actual)}, expected ${JSON.stringify(expectation.workerScope)}`);
    }
  }
  return errors;
}

async function getResponse(origin, route, fetcher) {
  try {
    return await fetcher(`${origin}${route}`);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`request failed for ${route}: ${detail}`);
  }
}

/** Fetch the governed responses of one live origin and report each difference from the header contract. */
export async function verifyOrigin(originValue, fetcher, config) {
  const origin = normalizeOrigin(originValue);
  const rootResponse = await getResponse(origin, "/", fetcher);
  const rootHtml = await rootResponse.text();
  const assetPath = findHashedJavascript(rootHtml);
  const checks = [
    {
      label: "root",
      response: rootResponse,
      expectation: { statuses: [200], cache: "html", type: "text/html" },
      htmlBody: rootHtml,
    },
    ...await Promise.all(
      [...ROUTES, {
        label: "hashed Next.js asset",
        path: assetPath,
        statuses: [200],
        cache: "immutableAssets",
        type: "javascript",
      }].map(async ({ label, path, ...expectation }) => {
        const response = await getResponse(origin, path, fetcher);
        const ct = (response.headers.get("Content-Type") ?? "").toLowerCase();
        const htmlBody = ct.includes("text/html") ? await response.text() : null;
        return { label, expectation, response, htmlBody };
      }),
    ),
  ];
  const errors = checks.flatMap(({ label, response, expectation, htmlBody }) =>
    inspectResponse(label, response, expectation, config, htmlBody ?? null),
  );
  if (errors.length) throw new Error(errors.join("\n"));
  return {
    /** Canonicalised HTTP(S) origin that passed all governed header checks. */
    origin,
    /** Per-probe status summaries across the root document, static routes and hashed bundle. */
    checks: checks.map(({ label, response }) => ({
      /** Human-readable probe identifier for the verified route or asset. */
      label,
      /** Observed HTTP status code matching the route's allowed status set. */
      status: response.status,
    })),
  };
}

/** Verify the single origin argument and print the verified result as JSON. */
export async function main(argv, fetcher, config) {
  if (argv.length !== 1) throw new Error("usage: node scripts/verify-live-web-headers.mjs <origin>");
  const result = await verifyOrigin(argv[0], fetcher, config);
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main(process.argv.slice(2), fetch, loadConfig()).catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}
