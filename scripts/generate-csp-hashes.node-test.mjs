// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Complete behavioural coverage for build-time CSP SHA-256 hashing.

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { CSP_PARSER_CORPUS } from "../tests/csp-parser-corpus.mjs";
import {
  CSP_CADDY_FILE,
  CSP_MANIFEST_FILE,
  buildStrictCspHeader,
  extractInlineScriptBodies,
  generateCspArtifacts,
  hashInlineScript,
  loadBaselineConfig,
  parseCspDirectives,
  qualifyLegacyRelease,
  stripTrustedTypesDirectives,
  renderCaddyCspSnippet,
  routePatternsForHtmlFile,
  scriptSrcAllowsUnsafeInline,
  shipsTrustedTypesPolicy,
  TRUSTED_TYPES_POLICY_MARKER,
  validateLiveCspHeader,
  verifyCspArtifacts,
} from "./generate-csp-hashes.mjs";

const BASE_CONFIG = loadBaselineConfig();
const BASE_CSP = BASE_CONFIG.securityHeaders["Content-Security-Policy"];

for (const { name, html, bodies } of CSP_PARSER_CORPUS) {
  test(`build-time script extraction: ${name}`, () => {
    assert.deepEqual(extractInlineScriptBodies(html), bodies);
  });
}

test("live headers require exactly the current document's inline hashes", () => {
  const html = "<script>run()</script><script>run()</script>";
  const current = hashInlineScript("run()");
  const stale = hashInlineScript("previousRelease()");
  assert.deepEqual(validateLiveCspHeader(buildStrictCspHeader(BASE_CSP, [current]), BASE_CSP, html), []);
  assert.ok(validateLiveCspHeader(buildStrictCspHeader(BASE_CSP, [current, stale]), BASE_CSP, html)
    .some((error) => error.includes("unreferenced inline script hash")));
  assert.ok(validateLiveCspHeader(buildStrictCspHeader(BASE_CSP, [stale]), BASE_CSP, html)
    .some((error) => error.includes("missing inline script hash")));
  assert.ok(validateLiveCspHeader(buildStrictCspHeader(BASE_CSP, [stale]), BASE_CSP, "<main>no scripts</main>")
    .some((error) => error.includes("unreferenced inline script hash")));
  assert.deepEqual(validateLiveCspHeader(buildStrictCspHeader(BASE_CSP, [stale]), BASE_CSP), []);
});

function tempExport(t) {
  const dir = mkdtempSync(join(tmpdir(), "fluctara-csp-hash-"));
  mkdirSync(join(dir, "account"), { recursive: true });
  writeFileSync(
    join(dir, "index.html"),
    '<!doctype html><script src="/ui-init.js"></script><script type="application/ld+json">{"a":1}</script><script>self.__next_f.push([0])</script><script>self.__next_f.push([0])</script>',
  );
  writeFileSync(
    join(dir, "404.html"),
    "<!doctype html><script>self.__next_f.push([404])</script>",
  );
  writeFileSync(
    join(dir, "offline.html"),
    "<!doctype html><main>Offline</main>",
  );
  writeFileSync(
    join(dir, "account", "email-change.html"),
    "<!doctype html><script>self.__next_f.push([1])</script>",
  );
  writeFileSync(join(dir, "sw.js"), "// worker");
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("parameterised script type data is absent from the generated hash manifest", (t) => {
  const fixture = CSP_PARSER_CORPUS.find(({ name }) => name === "JavaScript parameter is a data block");
  assert.ok(fixture);
  const dir = tempExport(t);
  writeFileSync(join(dir, "index.html"), fixture.html);
  generateCspArtifacts(dir, BASE_CONFIG);
  const manifest = JSON.parse(readFileSync(join(dir, CSP_MANIFEST_FILE), "utf8"));
  assert.deepEqual(manifest.routes["index.html"].hashes, []);
  assert.deepEqual(validateLiveCspHeader(manifest.routes["index.html"].header, BASE_CSP, fixture.html), []);
});

test("extracts every inline script Chromium checks against script-src and ignores external and data blocks", () => {
  const html = [
    '<script src="/_next/static/app.js"></script>',
    '<script type="application/json">{"x":1}</script>',
    '<script type="application/ld+json">{"@type":"WebSite"}</script>',
    "<script type='importmap'>{}</script>",
    "<script>console.log(1)</script>",
    '<script type="text/javascript">console.log(2)</script>',
  ].join("");
  assert.deepEqual(extractInlineScriptBodies(html), ["{}", "console.log(1)", "console.log(2)"]);
  assert.match(hashInlineScript("console.log(1)"), /^'sha256-[A-Za-z0-9+/]+={0,2}'$/);
});

test("parses CSP directives, detects script-src unsafe-inline, and rejects weakened base policies", () => {
  const parsed = parseCspDirectives("default-src 'self'; ; upgrade-insecure-requests");
  assert.deepEqual(parsed.get("default-src"), ["'self'"]);
  assert.deepEqual(parsed.get("upgrade-insecure-requests"), []);
  assert.equal(scriptSrcAllowsUnsafeInline("default-src 'self'"), false);
  assert.equal(scriptSrcAllowsUnsafeInline("script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'"), true);
  assert.equal(scriptSrcAllowsUnsafeInline("script-src 'self'; style-src 'self' 'unsafe-inline'"), false);

  assert.throws(() => buildStrictCspHeader("default-src 'self'"), /missing script-src/);
  assert.throws(
    () => buildStrictCspHeader("script-src 'self' 'unsafe-inline'"),
    /must not permit unsafe-inline/,
  );
  assert.throws(
    () => buildStrictCspHeader("script-src 'self' 'unsafe-eval'"),
    /must not permit unsafe-eval/,
  );
  assert.throws(
    () => buildStrictCspHeader(BASE_CSP, ["'unsafe-inline'"]),
    /invalid CSP script hash token/,
  );
  const hash = hashInlineScript("self.__next_f.push([0])");
  const built = buildStrictCspHeader(BASE_CSP, [hash, hash]);
  assert.ok(built.includes(`script-src 'self' 'wasm-unsafe-eval' ${hash}`));
  assert.ok(!scriptSrcAllowsUnsafeInline(built));
  assert.equal(buildStrictCspHeader(BASE_CSP), BASE_CSP);
});

test("maps exported HTML files to Caddy route patterns deterministically", () => {
  assert.deepEqual(routePatternsForHtmlFile("index.html"), ["/", "/index.html"]);
  assert.deepEqual(routePatternsForHtmlFile("404.html"), ["/404", "/404.html", "/404/"]);
  assert.deepEqual(routePatternsForHtmlFile("offline.html"), ["/offline", "/offline.html", "/offline/"]);
  assert.deepEqual(routePatternsForHtmlFile("account/email-change.html"), [
    "/account/email-change",
    "/account/email-change.html",
    "/account/email-change/",
  ]);
});

test("generates and verifies per-route CSP manifest and Caddy snippet, failing closed on any drift", (t) => {
  const root = tempExport(t);
  assert.match(verifyCspArtifacts(root, BASE_CONFIG)[0], /missing build-time CSP manifest/);
  writeFileSync(join(root, CSP_MANIFEST_FILE), "{}");
  assert.match(verifyCspArtifacts(root, BASE_CONFIG)[0], /missing build-time Caddy CSP snippet/);

  const summary = generateCspArtifacts(root, BASE_CONFIG);
  assert.equal(summary.htmlFiles, 4);
  assert.equal(summary.inlineScriptCount, 4);
  assert.equal(summary.uniqueHashes, 3);
  assert.deepEqual(verifyCspArtifacts(root, BASE_CONFIG), []);

  // Unhashed injected inline script fails verification immediately.
  writeFileSync(
    join(root, "offline.html"),
    "<!doctype html><script>window.__injected = 1</script>",
  );
  const injectedErrors = verifyCspArtifacts(root, BASE_CONFIG);
  assert.ok(injectedErrors.some((e) => e.includes("inline script is missing a SHA-256 hash in offline.html")));

  // Re-generate cleanly, then exercise every corruption path.
  writeFileSync(join(root, "offline.html"), "<!doctype html><main>Offline</main>");
  generateCspArtifacts(root, BASE_CONFIG);

  // Corrupt JSON manifest (both Error and non-Error fallback covered via unreadable JSON)
  writeFileSync(join(root, CSP_MANIFEST_FILE), "{broken");
  assert.match(verifyCspArtifacts(root, BASE_CONFIG)[0], /unreadable CSP manifest/);

  // Schema / basePolicy / missing route / unsafe-inline / stale hash / header drift / absent HTML / Caddy drift
  generateCspArtifacts(root, BASE_CONFIG);
  const manifest = JSON.parse(readFileSync(join(root, CSP_MANIFEST_FILE), "utf8"));
  manifest.schema = "wrong";
  manifest.basePolicy = "default-src 'none'";
  manifest.routes["ghost.html"] = { paths: ["/ghost"], hashes: [], header: BASE_CSP };
  delete manifest.routes["404.html"];
  manifest.routes["index.html"].header = "script-src 'self' 'unsafe-inline'";
  manifest.routes["index.html"].hashes = ["'sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='"];
  manifest.routes["offline.html"].hashes = null;
  writeFileSync(join(root, CSP_MANIFEST_FILE), JSON.stringify(manifest));
  writeFileSync(join(root, CSP_CADDY_FILE), "# stale");
  const allErrors = verifyCspArtifacts(root, BASE_CONFIG);
  assert.ok(allErrors.some((e) => e.includes("unexpected CSP manifest schema")));
  assert.ok(allErrors.some((e) => e.includes("basePolicy differs")));
  assert.ok(allErrors.some((e) => e.includes("missing exported HTML route: 404.html")));
  assert.ok(allErrors.some((e) => e.includes("permits unsafe-inline in script-src: index.html")));
  assert.ok(allErrors.some((e) => e.includes("stale unused hash in index.html")));
  assert.ok(allErrors.some((e) => e.includes("differs from computed strict policy in index.html")));
  assert.ok(allErrors.some((e) => e.includes("absent HTML file: ghost.html")));
  assert.ok(allErrors.some((e) => e.includes("Caddy CSP snippet differs")));

  // Non-object routes field and empty securityHeaders fallback
  writeFileSync(join(root, CSP_MANIFEST_FILE), JSON.stringify({ schema: "fluctara.csp-manifest.v1", basePolicy: "", routes: null }));
  writeFileSync(join(root, CSP_CADDY_FILE), renderCaddyCspSnippet({}));
  assert.ok(verifyCspArtifacts(root, {}).some((e) => e.includes("missing exported HTML route")));
  assert.throws(() => generateCspArtifacts(root, {}), /missing script-src/);

  // Missing header field on a route entry
  generateCspArtifacts(root, BASE_CONFIG);
  const m2 = JSON.parse(readFileSync(join(root, CSP_MANIFEST_FILE), "utf8"));
  delete m2.routes["offline.html"].header;
  writeFileSync(join(root, CSP_MANIFEST_FILE), JSON.stringify(m2));
  assert.ok(verifyCspArtifacts(root, BASE_CONFIG).some((e) => e.includes("differs from computed strict policy in offline.html")));

  // Remove HTML file and confirm default parameter call path works
  unlinkSync(join(root, "offline.html"));
  assert.ok(verifyCspArtifacts(root, BASE_CONFIG).some((e) => e.includes("absent HTML file: offline.html")));
});

test("validates live Content-Security-Policy headers against base policy and HTML inline scripts", () => {
  const hash = hashInlineScript("self.__next_f.push([0])");
  const html = "<script>self.__next_f.push([0])</script>";
  const strict = buildStrictCspHeader(BASE_CSP, [hash]);
  assert.deepEqual(validateLiveCspHeader(strict, BASE_CSP, html), []);
  assert.deepEqual(validateLiveCspHeader(BASE_CSP, BASE_CSP), []);

  assert.deepEqual(validateLiveCspHeader(null, BASE_CSP), ["Content-Security-Policy header is missing"]);
  assert.ok(
    validateLiveCspHeader(BASE_CSP.replace("'wasm-unsafe-eval'", "'unsafe-inline' 'wasm-unsafe-eval'"), BASE_CSP)
      .some((e) => e.includes("must not permit unsafe-inline")),
  );
  assert.ok(
    validateLiveCspHeader(`${BASE_CSP.replace("'wasm-unsafe-eval'", "'wasm-unsafe-eval' 'unsafe-eval'")}`, BASE_CSP)
      .some((e) => e.includes("must not permit unsafe-eval")),
  );
  assert.ok(
    validateLiveCspHeader("default-src 'self'", BASE_CSP).some((e) => e.includes("missing directive script-src")),
  );
  assert.ok(
    validateLiveCspHeader(BASE_CSP.replace("object-src 'none'", "object-src 'self'"), BASE_CSP)
      .some((e) => e.includes("directive object-src differs")),
  );
  assert.ok(
    validateLiveCspHeader(BASE_CSP.replace("script-src 'self' 'wasm-unsafe-eval'", "script-src 'none' 'wasm-unsafe-eval'"), BASE_CSP)
      .some((e) => e.includes("script-src base tokens differ")),
  );
  assert.ok(
    validateLiveCspHeader(BASE_CSP.replace("script-src 'self' 'wasm-unsafe-eval'", "script-src 'self' 'wasm-unsafe-eval' https://evil.example"), BASE_CSP)
      .some((e) => e.includes("non-hash source https://evil.example")),
  );
  assert.ok(
    validateLiveCspHeader(BASE_CSP, BASE_CSP, html).some((e) => e.includes(`missing inline script hash ${hash}`)),
  );
});

test("parseCspDirectives and validateLiveCspHeader reject duplicate CSP directive names", () => {
  const dup = `${BASE_CSP}; script-src 'self' 'unsafe-inline'`;
  assert.throws(() => parseCspDirectives(dup), /duplicate CSP directive: script-src/);
  const issues = validateLiveCspHeader(dup, BASE_CSP);
  assert.ok(issues.some((m) => /duplicate CSP directive: script-src/.test(m)));
});

test("verifyCspArtifacts rejects tampered route path lists in .csp-manifest.json", (t) => {
  const dir = tempExport(t);
  generateCspArtifacts(dir, BASE_CONFIG);
  const manifestPath = join(dir, CSP_MANIFEST_FILE);
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  manifest.routes["offline.html"].paths = ["/offline.html"];
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  const errors = verifyCspArtifacts(dir, BASE_CONFIG);
  assert.ok(errors.some((e) => /paths differ from computed routes in offline\.html/.test(e)));
});

test("qualifyLegacyRelease hashes pre-Trusted-Types retained HTML while default verification still enforces Trusted Types", (t) => {
  const emptyDir = mkdtempSync(join(tmpdir(), "fluctara-csp-empty-"));
  t.after(() => rmSync(emptyDir, { recursive: true, force: true }));
  assert.throws(() => qualifyLegacyRelease(emptyDir, BASE_CONFIG), /no HTML files found/);

  const legacyDir = tempExport(t);
  const summary = qualifyLegacyRelease(legacyDir, BASE_CONFIG);
  assert.equal(summary.legacyTrustedTypesFallback, true);
  assert.equal(summary.htmlFiles, 4);

  // Explicit legacy verification passes.
  assert.deepEqual(
    verifyCspArtifacts(legacyDir, BASE_CONFIG, { allowLegacyTrustedTypesFallback: true }),
    [],
  );
  // Default build-time verification STILL rejects legacyTrustedTypesFallback!
  const strictErrors = verifyCspArtifacts(legacyDir, BASE_CONFIG);
  assert.ok(strictErrors.some((e) => e.includes("basePolicy differs")));

  // Stripping Trusted Types keeps every other directive intact and keeps hash-only script-src.
  const stripped = stripTrustedTypesDirectives(BASE_CSP);
  assert.equal(stripped.includes("trusted-types"), false);
  assert.equal(stripped.includes("require-trusted-types-for"), false);
  assert.equal(stripped.includes("upgrade-insecure-requests"), true);

  // A release whose ui-init.js already ships the policy keeps full Trusted Types even under qualifyLegacyRelease.
  writeFileSync(join(legacyDir, "ui-init.js"), `// ${TRUSTED_TYPES_POLICY_MARKER}\n`);
  const fullSummary = qualifyLegacyRelease(legacyDir, BASE_CONFIG);
  assert.equal(fullSummary.legacyTrustedTypesFallback, false);
  assert.deepEqual(verifyCspArtifacts(legacyDir, BASE_CONFIG), []);

  // Invalid config inside qualifyLegacyRelease throws cleanly.
  assert.throws(
    () => qualifyLegacyRelease(legacyDir, { securityHeaders: { "Content-Security-Policy": "default-src 'self'" } }),
    /missing script-src/,
  );
});


test("verifyCspArtifacts refuses empty HTML dir and refuses legacy Trusted Types downgrade when the policy is shipped", () => {
  const dir = mkdtempSync(join(tmpdir(), "fluctara-csp-empty-"));
  try {
    writeFileSync(join(dir, ".csp-manifest.json"), JSON.stringify({
      schema: "fluctara.csp-manifest.v1",
      basePolicy: loadBaselineConfig().securityHeaders["Content-Security-Policy"],
      routes: {},
    }));
    writeFileSync(join(dir, ".csp-headers.caddy"), "# empty\n");
    const errs = verifyCspArtifacts(dir);
    assert.ok(errs.some((e) => e.includes("no HTML files found")));

    // Ship the policy in ui-init.js + legacyTrustedTypesFallback manifest -> must reject downgrade!
    writeFileSync(join(dir, "index.html"), "<!doctype html><script>window.__x=1;</script>");
    qualifyLegacyRelease(dir);
    writeFileSync(join(dir, "ui-init.js"), `// ${TRUSTED_TYPES_POLICY_MARKER}\n`);
    const downgradeErrs = verifyCspArtifacts(dir, loadBaselineConfig(), {
      allowLegacyTrustedTypesFallback: true,
    });
    assert.ok(downgradeErrs.some((e) => e.includes("basePolicy differs")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("shipsTrustedTypesPolicy reads the policy marker from the release's ui-init.js", () => {
  const dir = mkdtempSync(join(tmpdir(), "fluctara-csp-tt-"));
  try {
    assert.equal(shipsTrustedTypesPolicy(dir), false);
    writeFileSync(join(dir, "ui-init.js"), "// Fluctara — Appearance before first paint\n");
    assert.equal(shipsTrustedTypesPolicy(dir), false);
    writeFileSync(join(dir, "ui-init.js"), `// ${TRUSTED_TYPES_POLICY_MARKER}\n`);
    assert.equal(shipsTrustedTypesPolicy(dir), true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the shipped ui-init.js carries the marker on a real default-policy registration", () => {
  const shipped = readFileSync(new URL("../public/ui-init.js", import.meta.url), "utf8");
  const marker = shipped.indexOf(TRUSTED_TYPES_POLICY_MARKER);
  const registration = shipped.indexOf('createPolicy("default"');
  const appearance = shipped.indexOf("function initializeUi");
  assert.ok(marker >= 0, "ui-init.js lost the Trusted Types marker");
  assert.ok(registration > marker, "the marker must precede the default policy registration");
  assert.ok(appearance > registration, "the policy must be registered before the appearance code runs");
});
