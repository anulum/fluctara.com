// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara Frontend — Every repository metadata record agrees with the package and the repository

/**
 * The machine-readable repository records say only what holds.
 *
 * `package.json` is the source of the version that `CITATION.cff`, `.zenodo.json` and
 * `codemeta.json` must name. `codemeta.json` and `.zenodo.json` carry the citation's identity.
 * `SECURITY-INSIGHTS.yml` has the closed OpenSSF Security Insights 2.2.0 form (`spec/schema.cue`
 * of `ossf/security-insights` v2.2.0), every link into the repository names a tracked file, and
 * each tool's integration flags match the workflows that run it. `MAINTAINERS.md` states the
 * bus factor and links only existing files.
 */

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const BLOB = "https://github.com/anulum/fluctara.com/blob/main/";
const RAW = "https://raw.githubusercontent.com/anulum/fluctara.com/main/";
const WORKFLOWS = join(ROOT, ".github", "workflows");
const URL_RE = /^https?:\/\/\S+$/;
const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
const STATUSES = new Set(["active", "abandoned", "concept", "inactive", "moved", "suspended", "unsupported", "WIP"]);
const TOOL_TYPES = new Set(["fuzzing", "container", "secret", "SCA", "SAST", "other"]);

/** Where each listed tool runs: the workflow and the text that shows the invocation. */
const TOOL_EVIDENCE = {
  "pnpm audit": ["ci-security.yml", "run: pnpm audit\n"],
  "pip-audit": ["ci-security.yml", "run: pnpm audit:python"],
  Gitleaks: ["ci-security.yml", "run: pnpm secret-scan\n"],
  "OSV-Scanner": ["ci-security.yml", "run: pnpm osv-scan"],
};

/**
 * Read a repository file as text.
 *
 * @param {string} name Path relative to the repository root.
 * @returns {string} The file's text.
 */
const text = (name) => readFileSync(join(ROOT, name), "utf8");

/**
 * Read a repository JSON file.
 *
 * @param {string} name Path relative to the repository root.
 * @returns {Record<string, any>} The parsed document.
 */
const json = (name) => JSON.parse(text(name));

const pkg = json("package.json");
const citation = parse(text("CITATION.cff"));
const zenodo = json(".zenodo.json");
const codemeta = json("codemeta.json");
const insights = parse(text("SECURITY-INSIGHTS.yml"));
const maintainers = text("MAINTAINERS.md");

/**
 * Check one closed schema object: every required key present and no key the schema lacks.
 *
 * @param {unknown} obj The value to check.
 * @param {string} where Its path in the record.
 * @param {string[]} required Keys the schema requires.
 * @param {string[]} [optional] Keys the schema allows besides the required ones.
 * @returns {Record<string, any>} The checked mapping.
 */
function closed(obj, where, required, optional = []) {
  assert.ok(obj && typeof obj === "object" && !Array.isArray(obj), where);
  const keys = Object.keys(obj);
  assert.deepEqual(required.filter((k) => !keys.includes(k)), [], `${where}: missing keys`);
  const allowed = new Set([...required, ...optional]);
  assert.deepEqual(keys.filter((k) => !allowed.has(k)), [], `${where}: keys the schema lacks`);
  return /** @type {Record<string, any>} */ (obj);
}

/**
 * Check a `#Contact` object.
 *
 * @param {unknown} obj The value.
 * @param {string} where Its path in the record.
 */
function contact(obj, where) {
  const c = closed(obj, where, ["name", "primary"], ["affiliation", "email", "social"]);
  assert.equal(typeof c.name, "string", where);
  assert.equal(typeof c.primary, "boolean", where);
  if ("email" in c) assert.match(c.email, EMAIL_RE, where);
}

/**
 * Check a `#License` object.
 *
 * @param {unknown} obj The value.
 * @param {string} where Its path in the record.
 */
function license(obj, where) {
  const l = closed(obj, where, ["url", "expression"]);
  assert.match(l.url, URL_RE, where);
  assert.equal(typeof l.expression, "string", where);
}

/**
 * Check a documentation object: optional URL fields only.
 *
 * @param {unknown} obj The value.
 * @param {string} where Its path in the record.
 * @param {string[]} keys The URL fields the schema allows.
 */
function documentation(obj, where, keys) {
  for (const [key, value] of Object.entries(closed(obj ?? {}, where, [], keys))) {
    assert.match(value, URL_RE, `${where}.${key}`);
  }
}

/**
 * Return every string in a nested record value that looks like a URL.
 *
 * @param {unknown} value A record value.
 * @returns {string[]} The URLs, in document order.
 */
function urls(value) {
  if (Array.isArray(value)) return value.flatMap(urls);
  if (value && typeof value === "object") return Object.values(value).flatMap(urls);
  return typeof value === "string" && URL_RE.test(value) ? [value] : [];
}

/**
 * Return the events of a workflow that run it outside a pull request.
 *
 * @param {string} name The workflow file name.
 * @returns {Set<string>} The subset of push, schedule and workflow_dispatch it declares.
 */
function triggers(name) {
  const on = parse(readFileSync(join(WORKFLOWS, name), "utf8")).on ?? {};
  return new Set(["push", "schedule", "workflow_dispatch"].filter((event) => event in on));
}

test("every release record names the package.json version", () => {
  assert.deepEqual(
    { citation: String(citation.version), zenodo: zenodo.version, codemeta: codemeta.version },
    { citation: pkg.version, zenodo: pkg.version, codemeta: pkg.version },
  );
});

test("codemeta.json and .zenodo.json carry the citation identity", () => {
  assert.equal(codemeta["@context"], "https://doi.org/10.5063/schema/codemeta-2.0");
  assert.equal(codemeta["@type"], "SoftwareSourceCode");
  assert.equal(codemeta.name, citation.title);
  assert.equal(codemeta.description, citation.abstract);
  assert.equal(codemeta.license, `https://spdx.org/licenses/${citation.license}`);
  assert.equal(codemeta.license, `https://spdx.org/licenses/${pkg.license}`);
  assert.equal(codemeta.codeRepository, citation["repository-code"]);
  assert.equal(codemeta.url, citation.url);
  assert.deepEqual(codemeta.keywords, citation.keywords);
  const [author] = citation.authors;
  const [person] = codemeta.author;
  assert.equal(person["@id"], author.orcid);
  assert.deepEqual([person.givenName, person.familyName], [author["given-names"], author["family-names"]]);
  assert.equal(person.affiliation.name, author.affiliation);
  assert.ok(!("identifier" in codemeta), "No DOI exists for this repository yet; claim none.");
  assert.deepEqual(codemeta.softwareRequirements, [`Node.js ${pkg.engines.node}`]);
  assert.equal(zenodo.title, citation.title);
  assert.equal(zenodo.description, citation.abstract);
  assert.deepEqual(zenodo.keywords, citation.keywords);
  assert.equal(zenodo.license.id, citation.license);
  assert.equal(zenodo.creators[0].orcid, author.orcid.replace("https://orcid.org/", ""));
});

test("SECURITY-INSIGHTS.yml has the closed Security Insights 2.2.0 form", () => {
  const record = closed(insights, "record", ["header"], ["project", "repository"]);
  const header = closed(record.header, "header", ["last-reviewed", "last-updated", "schema-version", "url"], [
    "comment",
    "project-si-source",
  ]);
  assert.equal(header["schema-version"], "2.2.0");
  const today = new Date().toISOString().slice(0, 10);
  for (const key of ["last-reviewed", "last-updated"]) {
    assert.match(header[key], /^\d{4}-\d{2}-\d{2}$/, key);
    assert.ok(header[key] <= today, key);
  }
  const project = closed(record.project, "project", ["name", "administrators", "repositories", "vulnerability-reporting"], [
    "homepage",
    "roadmap",
    "funding",
    "steward",
    "documentation",
  ]);
  project.administrators.forEach((admin, i) => contact(admin, `project.administrators[${i}]`));
  project.repositories.forEach((repo, i) => {
    assert.match(closed(repo, `project.repositories[${i}]`, ["name", "comment", "url"]).url, URL_RE);
  });
  const vuln = closed(project["vulnerability-reporting"], "vulnerability-reporting", ["reports-accepted", "bug-bounty-available"], [
    "bug-bounty-program",
    "contact",
    "comment",
    "policy",
    "pgp-key",
    "in-scope",
    "out-of-scope",
  ]);
  assert.equal(typeof vuln["reports-accepted"], "boolean");
  assert.equal(typeof vuln["bug-bounty-available"], "boolean");
  contact(vuln.contact, "vulnerability-reporting.contact");
  documentation(project.documentation, "project.documentation", [
    "design",
    "detailed-guide",
    "code-of-conduct",
    "quickstart-guide",
    "release-process",
    "support-policy",
    "signature-verification",
  ]);
  const repository = closed(
    record.repository,
    "repository",
    ["status", "url", "accepts-change-request", "accepts-automated-change-request", "core-team", "license", "security"],
    ["bug-fixes-only", "no-third-party-packages", "documentation", "release"],
  );
  assert.ok(STATUSES.has(repository.status));
  repository["core-team"].forEach((member, i) => contact(member, `core-team[${i}]`));
  license(repository.license, "repository.license");
  documentation(repository.documentation, "repository.documentation", [
    "contributing-guide",
    "dependency-management-policy",
    "governance",
    "review-policy",
    "security-policy",
  ]);
  const security = closed(repository.security, "repository.security", ["assessments"], ["champions", "tools"]);
  const assessments = closed(security.assessments, "assessments", ["self"], ["third-party"]);
  closed(assessments.self, "assessments.self", ["comment"], ["name", "evidence", "date"]);
  for (const [i, tool] of security.tools.entries()) {
    const t = closed(tool, `tools[${i}]`, ["name", "type", "rulesets", "integration", "results"], ["version", "comment"]);
    assert.ok(TOOL_TYPES.has(t.type), t.name);
    closed(t.integration, `tools[${i}].integration`, ["adhoc", "ci", "release"]);
    closed(t.results, `tools[${i}].results`, [], ["adhoc", "ci", "release"]);
  }
  const release = closed(repository.release, "repository.release", ["automated-pipeline", "distribution-points"], [
    "changelog",
    "license",
    "attestations",
  ]);
  release["distribution-points"].forEach((point, i) => closed(point, `distribution-points[${i}]`, ["uri", "comment"]));
  license(release.license, "release.license");
});

test("the security record agrees with the package, the citation and the release practice", () => {
  const repository = insights.repository;
  assert.equal(repository.license.expression, pkg.license);
  assert.deepEqual(repository.release.license, repository.license);
  assert.equal(repository.url, citation["repository-code"]);
  assert.equal(insights.project.homepage, citation.url);
  assert.equal(repository.release["automated-pipeline"], false);
  assert.deepEqual(
    repository.release["distribution-points"].map((point) => point.uri),
    ["https://github.com/anulum/fluctara.com/releases"],
  );
  for (const name of ["release.yml", "publish.yml"]) assert.ok(!existsSync(join(WORKFLOWS, name)), name);
});

test("every repository link in the security record names a tracked file", () => {
  const tracked = new Set(execFileSync("git", ["ls-files", "-z"], { cwd: ROOT }).toString("utf8").split("\0"));
  const links = urls(insights).filter((url) => url.startsWith(BLOB) || url.startsWith(RAW));
  assert.ok(links.length > 0);
  for (const url of links) assert.ok(tracked.has(url.replace(BLOB, "").replace(RAW, "")), url);
});

test("each listed tool runs where its integration flags say", () => {
  const tools = Object.fromEntries(insights.repository.security.tools.map((tool) => [tool.name, tool]));
  assert.deepEqual(Object.keys(tools).sort(), Object.keys(TOOL_EVIDENCE).sort());
  const workflows = readdirWorkflows();
  for (const [name, [target, marker]] of Object.entries(TOOL_EVIDENCE)) {
    assert.ok(readFileSync(join(WORKFLOWS, target), "utf8").includes(marker), name);
    const callers = workflows.filter((wf) =>
      readFileSync(join(WORKFLOWS, wf), "utf8").includes(`uses: ./.github/workflows/${target}`),
    );
    if (triggers(target).size) callers.push(target);
    assert.ok(callers.length > 0, name);
    const events = new Set(callers.flatMap((wf) => [...triggers(wf)]));
    const flags = tools[name].integration;
    assert.equal(flags.ci, events.has("push") || events.has("schedule"), name);
    assert.equal(flags.adhoc, events.has("workflow_dispatch"), name);
    assert.equal(flags.release, false, name);
  }
});

/**
 * List the workflow files.
 *
 * @returns {string[]} The `.yml` file names under `.github/workflows`.
 */
function readdirWorkflows() {
  return execFileSync("git", ["ls-files", ".github/workflows/*.yml"], { cwd: ROOT })
    .toString("utf8")
    .split("\n")
    .filter(Boolean)
    .map((path) => path.replace(".github/workflows/", ""));
}

test("MAINTAINERS.md states the bus factor, matches CODEOWNERS and links only existing files", () => {
  const rows = maintainers.split("\n").filter((line) => line.startsWith("| ") && line.includes("ORCID"));
  assert.equal(rows.length, 1);
  assert.ok(maintainers.includes("The bus factor is **1**."));
  const owners = new Set(
    text(".github/CODEOWNERS")
      .split("\n")
      .filter((line) => line.trim() && !line.trim().startsWith("#"))
      .flatMap((line) => line.trim().split(/\s+/).slice(1)),
  );
  assert.deepEqual([...owners], ["@anulum"]);
  const links = [...maintainers.matchAll(/\]\(([^)#:]+)\)/g)].map((m) => m[1]);
  const paths = [...maintainers.matchAll(/`((?:[\w.-]+\/)*[\w.-]+\.(?:json|md|yml|yaml))`/g)].map((m) => m[1]);
  assert.ok(links.length > 0 && paths.length > 0);
  for (const name of [...links, ...paths]) assert.ok(existsSync(join(ROOT, name)), name);
});
