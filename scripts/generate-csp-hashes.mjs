// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Build-time SHA-256 inline-script CSP hash generator and verifier.

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Schema identifier for the build-time per-route CSP hash manifest. */
export const CSP_MANIFEST_SCHEMA = "fluctara.csp-manifest.v1";

/** Internal build-time CSP manifest filename written inside the export directory. */
export const CSP_MANIFEST_FILE = ".csp-manifest.json";

/** Internal Caddy per-route CSP header snippet generated beside the manifest. */
export const CSP_CADDY_FILE = ".csp-headers.caddy";

/** Internal build-time CSP artefacts excluded from public precache and serving. */
export const INTERNAL_CSP_FILES = new Set([CSP_MANIFEST_FILE, CSP_CADDY_FILE]);

const JAVASCRIPT_MIME =
  /^(?:(?:application|text)\/(?:x-)?(?:java|ecma)script|text\/(?:javascript1\.[0-5]|jscript|livescript))$/;
const SCRIPT_TYPE_ENTITIES = { sol: "/", period: ".", Tab: "\t", NewLine: "\n" };
// Chromium checks module scripts, import maps and speculation rules against script-src, as it does
// classic scripts. It matches these types case-insensitively but untrimmed.
const CSP_CHECKED_TYPES = new Set(["module", "importmap", "speculationrules"]);

const SHA256_SOURCE = /^'sha256-[A-Za-z0-9+/]+={0,2}'$/;

function walkHtml(root, current = root) {
  return readdirSync(current, { withFileTypes: true }).flatMap((entry) => {
    const full = join(current, entry.name);
    if (entry.isDirectory()) return walkHtml(root, full);
    return extname(entry.name) === ".html" ? [full] : [];
  });
}

/** Extract nonempty executable inline script bodies, respecting complete attribute names. */
export function extractInlineScriptBodies(html) {
  const bodies = [];
  const pattern = /<script(?=[\t\n\f\r />])((?:[^"'<>]|"[^"]*"|'[^']*')*)>([\s\S]*?)<\/script[\t\n\f\r ]*>/gi;
  for (const match of html.matchAll(pattern)) {
    const attrs = new Map();
    const attribute = /([^\t\n\f\r "'<>/=]+)(?:[\t\n\f\r ]*=[\t\n\f\r ]*(?:"([^"]*)"|'([^']*)'|([^\t\n\f\r "'=<>`]+)))?/g;
    for (const attr of match[1].matchAll(attribute)) {
      const name = attr[1].toLowerCase();
      if (!attrs.has(name)) attrs.set(name, attr[2] ?? attr[3] ?? attr[4] ?? "");
    }
    if (attrs.has("src")) continue;
    // Only ASCII references can produce a member of the script-type allowlist.
    const type = (attrs.get("type") ?? "").replace(
      /&#(?:[xX]([0-9a-fA-F]+)|([0-9]+));?|&(sol|period|Tab|NewLine);/g,
      (reference, hex, decimal, named) => {
        if (named) return SCRIPT_TYPE_ENTITIES[named];
        const code = Number.parseInt(hex ?? decimal, hex === undefined ? 10 : 16);
        return code < 128 ? String.fromCharCode(code) : reference;
      },
    ).toLowerCase();
    // https://html.spec.whatwg.org/multipage/scripting.html#prepare-the-script-element
    const classicType = type.replace(/^[\t\n\f\r ]+|[\t\n\f\r ]+$/g, "");
    if (type && !CSP_CHECKED_TYPES.has(type) && !JAVASCRIPT_MIME.test(classicType)) continue;
    if (match[2].length > 0) bodies.push(match[2]);
  }
  return bodies;
}

/** Compute the CSP Level 3 `'sha256-...'` source token for one inline script body. */
export function hashInlineScript(body) {
  const digest = createHash("sha256").update(body, "utf8").digest("base64");
  return `'sha256-${digest}'`;
}

/** Parse a Content-Security-Policy header into an ordered Map of directive -> tokens, rejecting duplicates. */
export function parseCspDirectives(csp) {
  const map = new Map();
  for (const part of csp.split(";")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const tokens = trimmed.split(/\s+/);
    const name = tokens[0].toLowerCase();
    if (map.has(name)) {
      throw new Error(`duplicate CSP directive: ${name}`);
    }
    map.set(name, tokens.slice(1));
  }
  return map;
}

/** True when a Content-Security-Policy string allows `'unsafe-inline'` in `script-src`. */
export function scriptSrcAllowsUnsafeInline(csp) {
  const directives = parseCspDirectives(csp);
  const tokens = directives.get("script-src") ?? [];
  return tokens.includes("'unsafe-inline'");
}

/** The marker `public/ui-init.js` carries because its first statement registers the default Trusted Types policy. */
export const TRUSTED_TYPES_POLICY_MARKER = "fluctara-trusted-types-default-policy";

/** Whether the release in `root` ships the default Trusted Types policy in `ui-init.js`, the parser-blocking script at the top of each page's body. */
export function shipsTrustedTypesPolicy(root) {
  const entry = join(root, "ui-init.js");
  return existsSync(entry) && readFileSync(entry, "utf8").includes(TRUSTED_TYPES_POLICY_MARKER);
}

/** Remove Trusted Types directives when qualifying a pre-Trusted-Types retained release for rollback. */
export function stripTrustedTypesDirectives(policy) {
  const directives = parseCspDirectives(policy);
  const parts = [];
  for (const [name, tokens] of directives.entries()) {
    if (name === "trusted-types" || name === "require-trusted-types-for") continue;
    parts.push(tokens.length ? `${name} ${tokens.join(" ")}` : name);
  }
  return parts.join("; ");
}

/** Build a strict per-route Content-Security-Policy header by adding exact SHA-256 hashes to `script-src`. */
export function buildStrictCspHeader(basePolicy, hashes = []) {
  const directives = parseCspDirectives(basePolicy);
  const scriptTokens = directives.get("script-src");
  if (!scriptTokens) throw new Error("base CSP is missing script-src");
  if (scriptTokens.includes("'unsafe-inline'")) {
    throw new Error("base CSP script-src must not permit unsafe-inline");
  }
  if (basePolicy.includes("'unsafe-eval'")) {
    throw new Error("base CSP must not permit unsafe-eval");
  }
  const uniqueHashes = [...new Set(hashes)].sort();
  for (const token of uniqueHashes) {
    if (!SHA256_SOURCE.test(token)) throw new Error(`invalid CSP script hash token: ${token}`);
  }
  const parts = [];
  for (const [name, tokens] of directives.entries()) {
    const merged = name === "script-src" ? [...tokens, ...uniqueHashes] : tokens;
    parts.push(merged.length ? `${name} ${merged.join(" ")}` : name);
  }
  return parts.join("; ");
}

/** List every public or resolved path Caddy or the static server may resolve to `relativeHtmlPath`. */
export function routePatternsForHtmlFile(relativeHtmlPath) {
  const posix = relativeHtmlPath.split(sep).join("/");
  if (posix === "index.html") return ["/", "/index.html"];
  const stem = posix.slice(0, -5);
  return [`/${stem}`, `/${posix}`, `/${stem}/`];
}

/** Render a deterministic Caddy v2 snippet setting the exact hashed CSP per HTML route. */
export function renderCaddyCspSnippet(routes) {
  const lines = [
    "# Auto-generated at static export build time by scripts/generate-csp-hashes.mjs.",
    "# Imported by operations/caddy/fluctara.caddy to serve per-route SHA-256 script hashes.",
  ];
  const keys = Object.keys(routes).sort();
  keys.forEach((key, index) => {
    const entry = routes[key];
    const matcher = `@csp_route_${index}`;
    lines.push(`${matcher} path ${entry.paths.join(" ")}`);
    lines.push(`header ${matcher} Content-Security-Policy ${JSON.stringify(entry.header)}`);
  });
  return `${lines.join("\n")}\n`;
}

/** Load the committed web baseline configuration. */
export function loadBaselineConfig(configPath = join(projectRoot, "config", "web-baseline.json")) {
  return JSON.parse(readFileSync(configPath, "utf8"));
}

/**
 * @typedef {object} CspArtifactSummary What one CSP artefact generation found.
 * @property {number} htmlFiles Exported HTML files scanned.
 * @property {number} inlineScriptCount Inline scripts found across those files.
 * @property {number} uniqueHashes Distinct SHA-256 hashes the inline scripts need.
 * @property {boolean} legacyTrustedTypesFallback True when a retained release without the
 *   Trusted Types policy was qualified with the Trusted Types directives left out.
 */

/**
 * Scan `root` for exported HTML files and emit `.csp-manifest.json` and `.csp-headers.caddy`.
 * @returns {CspArtifactSummary} What the scan found.
 */
export function generateCspArtifacts(
  root = join(projectRoot, "out"),
  config = loadBaselineConfig(),
  options = {},
) {
  const legacyMode = Boolean(options.qualifyLegacy);
  const configuredPolicy = config.securityHeaders?.["Content-Security-Policy"] ?? "";
  const legacyTrustedTypesFallback =
    legacyMode && !shipsTrustedTypesPolicy(root);
  const basePolicy = legacyTrustedTypesFallback
    ? stripTrustedTypesDirectives(configuredPolicy)
    : configuredPolicy;
  const htmlFiles = walkHtml(root).sort();
  const routes = {};
  const allHashes = new Set();
  let inlineScriptCount = 0;

  for (const file of htmlFiles) {
    const rel = relative(root, file).split(sep).join("/");
    const html = readFileSync(file, "utf8");
    const bodies = extractInlineScriptBodies(html);
    inlineScriptCount += bodies.length;
    const hashes = [...new Set(bodies.map(hashInlineScript))].sort();
    for (const hash of hashes) allHashes.add(hash);
    routes[rel] = {
      paths: routePatternsForHtmlFile(rel),
      hashes,
      header: buildStrictCspHeader(basePolicy, hashes),
    };
  }

  const manifest = {
    schema: CSP_MANIFEST_SCHEMA,
    basePolicy,
    ...(legacyTrustedTypesFallback ? { legacyTrustedTypesFallback: true } : {}),
    htmlFiles: htmlFiles.length,
    inlineScriptCount,
    uniqueHashes: allHashes.size,
    routes,
  };
  writeFileSync(join(root, CSP_MANIFEST_FILE), `${JSON.stringify(manifest, null, 2)}\n`);
  writeFileSync(join(root, CSP_CADDY_FILE), renderCaddyCspSnippet(routes));
  return {
    htmlFiles: htmlFiles.length,
    inlineScriptCount,
    uniqueHashes: allHashes.size,
    legacyTrustedTypesFallback,
  };
}

/** Verify every inline `<script>` in `root` is hashed in `.csp-manifest.json` and `.csp-headers.caddy`. */
export function verifyCspArtifacts(
  root = join(projectRoot, "out"),
  config = loadBaselineConfig(),
  options = {},
) {
  const errors = [];
  const manifestPath = join(root, CSP_MANIFEST_FILE);
  const caddyPath = join(root, CSP_CADDY_FILE);
  if (!existsSync(manifestPath)) {
    return [`missing build-time CSP manifest: ${CSP_MANIFEST_FILE}`];
  }
  if (!existsSync(caddyPath)) {
    return [`missing build-time Caddy CSP snippet: ${CSP_CADDY_FILE}`];
  }
  const configuredPolicy = config.securityHeaders?.["Content-Security-Policy"] ?? "";
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  } catch (error) {
    return [`unreadable CSP manifest: ${error.message}`];
  }
  const hasTrustedTypesAsset = shipsTrustedTypesPolicy(root);
  const allowLegacyFallback =
    Boolean(options.allowLegacyTrustedTypesFallback) &&
    manifest.legacyTrustedTypesFallback === true &&
    !hasTrustedTypesAsset;
  const basePolicy = allowLegacyFallback
    ? stripTrustedTypesDirectives(configuredPolicy)
    : configuredPolicy;
  if (manifest.schema !== CSP_MANIFEST_SCHEMA) {
    errors.push(`unexpected CSP manifest schema: ${String(manifest.schema)}`);
  }
  if (manifest.basePolicy !== basePolicy) {
    errors.push("CSP manifest basePolicy differs from web-baseline.json");
  }
  const routes = manifest.routes && typeof manifest.routes === "object" ? manifest.routes : {};
  const htmlFiles = walkHtml(root).sort();
  if (htmlFiles.length === 0) {
    errors.push("cannot verify CSP artefacts: no HTML files found");
  }
  const seen = new Set();
  const expectedRoutes = {};

  for (const file of htmlFiles) {
    const rel = relative(root, file).split(sep).join("/");
    seen.add(rel);
    const html = readFileSync(file, "utf8");
    const requiredHashes = [...new Set(extractInlineScriptBodies(html).map(hashInlineScript))].sort();
    const expectedPaths = routePatternsForHtmlFile(rel);
    let expectedHeader = null;
    try {
      expectedHeader = buildStrictCspHeader(basePolicy, requiredHashes);
    } catch (err) {
      errors.push(
        `base CSP invalid for ${rel}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    expectedRoutes[rel] = {
      paths: expectedPaths,
      hashes: requiredHashes,
      header: expectedHeader ?? "",
    };

    const entry = routes[rel];
    if (!entry) {
      errors.push(`CSP manifest missing exported HTML route: ${rel}`);
      continue;
    }
    try {
      if (scriptSrcAllowsUnsafeInline(entry.header ?? "")) {
        errors.push(`route CSP permits unsafe-inline in script-src: ${rel}`);
      }
    } catch (err) {
      errors.push(`route CSP syntax invalid in ${rel}: ${err instanceof Error ? err.message : String(err)}`);
    }
    const manifestPaths = Array.isArray(entry.paths) ? entry.paths : [];
    if (JSON.stringify(manifestPaths) !== JSON.stringify(expectedPaths)) {
      errors.push(`CSP manifest paths differ from computed routes in ${rel}`);
    }
    const manifestHashes = Array.isArray(entry.hashes) ? entry.hashes : [];
    const manifestSet = new Set(manifestHashes);
    for (const hash of requiredHashes) {
      if (!manifestSet.has(hash)) {
        errors.push(`inline script is missing a SHA-256 hash in ${rel}: ${hash}`);
      }
    }
    for (const hash of manifestHashes) {
      if (!requiredHashes.includes(hash)) {
        errors.push(`CSP manifest carries stale unused hash in ${rel}: ${hash}`);
      }
    }
    if (expectedHeader !== null && entry.header !== expectedHeader) {
      errors.push(`CSP manifest header differs from computed strict policy in ${rel}`);
    }
  }

  for (const key of Object.keys(routes)) {
    if (!seen.has(key)) errors.push(`CSP manifest references absent HTML file: ${key}`);
  }

  const expectedCaddy = renderCaddyCspSnippet(expectedRoutes);
  const actualCaddy = readFileSync(caddyPath, "utf8");
  if (actualCaddy !== expectedCaddy) {
    errors.push("Caddy CSP snippet differs from build-time CSP manifest");
  }
  return errors;
}

/** Check whether an actual live `Content-Security-Policy` header matches `basePolicy` with optional SHA-256 script hashes. */
export function validateLiveCspHeader(actualCsp, basePolicy, htmlBody = null) {
  const errors = [];
  if (!actualCsp) return ["Content-Security-Policy header is missing"];
  let actualMap;
  try {
    actualMap = parseCspDirectives(actualCsp);
  } catch (err) {
    return [
      `Content-Security-Policy syntax invalid: ${err instanceof Error ? err.message : String(err)}`,
    ];
  }
  if ((actualMap.get("script-src") ?? []).includes("'unsafe-inline'")) {
    errors.push("Content-Security-Policy script-src must not permit unsafe-inline");
  }
  if (actualCsp.includes("'unsafe-eval'")) {
    errors.push("Content-Security-Policy must not permit unsafe-eval");
  }
  const baseMap = parseCspDirectives(basePolicy);
  if (actualMap.size !== baseMap.size) {
    errors.push("Content-Security-Policy directive set differs from policy");
  }
  for (const [name, expectedTokens] of baseMap.entries()) {
    const actualTokens = actualMap.get(name);
    if (!actualTokens) {
      errors.push(`Content-Security-Policy missing directive ${name}`);
      continue;
    }
    if (name === "script-src") {
      const basePrefix = actualTokens.slice(0, expectedTokens.length);
      const extra = actualTokens.slice(expectedTokens.length);
      if (basePrefix.join(" ") !== expectedTokens.join(" ")) {
        errors.push("Content-Security-Policy script-src base tokens differ from policy");
      }
      for (const token of extra) {
        if (!SHA256_SOURCE.test(token)) {
          errors.push(`Content-Security-Policy script-src contains non-hash source ${token}`);
        }
      }
      if (htmlBody !== null) {
        const present = new Set(extra);
        const required = new Set(extractInlineScriptBodies(htmlBody).map(hashInlineScript));
        for (const hash of required) {
          if (!present.has(hash)) {
            errors.push(`Content-Security-Policy missing inline script hash ${hash}`);
          }
        }
        for (const hash of present) {
          if (!required.has(hash)) {
            errors.push(`Content-Security-Policy unreferenced inline script hash ${hash}`);
          }
        }
      }
    } else if (actualTokens.join(" ") !== expectedTokens.join(" ")) {
      errors.push(`Content-Security-Policy directive ${name} differs from policy`);
    }
  }
  return errors;
}

/**
 * Qualify an exported or retained static release with verified per-route SHA-256 CSP artefacts.
 * @returns {CspArtifactSummary} What the qualifying scan found.
 */
export function qualifyLegacyRelease(
  root,
  config = loadBaselineConfig(),
) {
  const htmlFiles = walkHtml(root).sort();
  if (htmlFiles.length === 0) {
    throw new Error("cannot qualify release: no HTML files found");
  }
  const summary = generateCspArtifacts(root, config, { qualifyLegacy: true });
  const errors = verifyCspArtifacts(root, config, {
    allowLegacyTrustedTypesFallback: true,
  });
  if (errors.length > 0) {
    throw new Error(`qualified release failed CSP verification: ${errors.join("; ")}`);
  }
  return summary;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const qualifyLegacy = args.includes("--qualify-legacy");
  const verifyRelease = args.includes("--verify-release");
  let explicitBasePolicy = process.env.EXPECTED_BASE_CSP || "";
  const positional = [];
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === "--qualify-legacy" || arg === "--verify-release") continue;
    if (arg === "--base-policy") {
      if (i + 1 >= args.length || !args[i + 1]) {
        process.stderr.write("CSP release verification failed: --base-policy requires a value\n");
        process.exit(1);
      }
      explicitBasePolicy = args[i + 1];
      i += 1;
      continue;
    }
    positional.push(arg);
  }
  const root = positional[0] ? resolve(positional[0]) : join(projectRoot, "out");
  if (verifyRelease) {
    const baseCfg = loadBaselineConfig();
    const effectiveCfg = explicitBasePolicy
      ? {
          ...baseCfg,
          securityHeaders: {
            ...(baseCfg.securityHeaders ?? {}),
            "Content-Security-Policy": explicitBasePolicy,
          },
        }
      : baseCfg;
    const errors = verifyCspArtifacts(root, effectiveCfg, {
      allowLegacyTrustedTypesFallback: true,
    });
    if (errors.length > 0) {
      process.stderr.write(`CSP release verification failed:\n${errors.map((e) => `- ${e}`).join("\n")}\n`);
      process.exit(1);
    }
    process.stdout.write(`${JSON.stringify({ verified: true, root }, null, 2)}\n`);
  } else {
    const result = qualifyLegacy ? qualifyLegacyRelease(root) : generateCspArtifacts(root);
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  }
}
