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
const WORKFLOWS = join(ROOT, ".github", "workflows");
const BLOB = "https://github.com/anulum/fluctara.com/blob/main/";
const RAW = "https://raw.githubusercontent.com/anulum/fluctara.com/main/";
const URL_RE = /^https?:\/\/\S+$/;
const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
const STATUSES = new Set(["active", "abandoned", "concept", "inactive", "moved", "suspended", "unsupported", "WIP"]);
const TOOL_TYPES = new Set(["fuzzing", "container", "secret", "SCA", "SAST", "other"]);

const PUBLIC_ONLY = "toJSON(github.event.repository.private) == 'false'";
const COMMANDS = {
  "pnpm audit": ["dependency-audit", "audit"],
  "pip-audit": ["dependency-audit", "audit:python"],
  Gitleaks: ["secret-scan", "secret-scan"],
  "OSV-Scanner": ["osv-scan", "osv-scan"],
  Semgrep: ["semgrep", "semgrep-scan"],
  Bandit: ["supply-chain", "lint:python-security"],
};
const PUBLIC_JOBS = { CodeQL: "codeql", "GitHub Dependency Review": "dependency-review" };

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
  const [archive] = citation.identifiers;
  assert.equal(archive.type, "doi");
  assert.equal(codemeta.identifier, `https://doi.org/${archive.value}`);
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

/**
 * Match each unique record to the job that runs the scanner.
 *
 * @param {Array<Record<string, any>>} records Security Insights tools.
 * @param {Record<string, any>} jobs Parsed CI security jobs.
 */
function verifyInventory(records, jobs) {
  const names = records.map((tool) => tool.name);
  assert.equal(new Set(names).size, names.length, "duplicate tool");
  assert.deepEqual(names.sort(), Object.keys({ ...COMMANDS, ...PUBLIC_JOBS }).sort(), "tool inventory");
  const expectedJobs = new Set([...Object.values(COMMANDS).map(([job]) => job), ...Object.values(PUBLIC_JOBS)]);
  assert.deepEqual(new Set(Object.keys(jobs)), expectedJobs, "unaccounted security job");
  for (const tool of records) {
    if (tool.name === "GitHub Dependency Review") {
      assert.deepEqual(tool.rulesets, ["runtime", "development", "unknown"]);
    }
    const name = tool.name;
    const restricted = Object.hasOwn(PUBLIC_JOBS, name);
    const job = jobs[restricted ? PUBLIC_JOBS[name] : COMMANDS[name][0]];
    assert.equal(job.if, restricted ? PUBLIC_ONLY : undefined, name);
    assert.equal(tool.comment.startsWith("Public repositories only."), restricted, name);
    assert.deepEqual(tool.integration, { ci: true, adhoc: false, release: false }, name);
    if (!restricted) {
      const command = "pnpm " + COMMANDS[name][1];
      assert.ok(job.steps.some((step) => step.run === command && !("if" in step)), name);
    }
  }
}

test("security claims match executable CI steps and the public repository conditions", () => {
  const ci = parse(text(".github/workflows/ci.yml"));
  assert.deepEqual(Object.keys(ci.on).sort(), ["pull_request", "push"]);
  assert.equal(ci.jobs.security.uses, "./.github/workflows/ci-security.yml");
  assert.equal(ci.jobs.security.if, undefined);
  const callers = execFileSync("git", ["ls-files", ".github/workflows/*.yml"], { cwd: ROOT })
    .toString("utf8")
    .trim()
    .split("\n")
    .filter((path) => Object.values(parse(text(path)).jobs).some((job) => job.uses === ci.jobs.security.uses));
  assert.deepEqual(callers, [".github/workflows/ci.yml"]);
  const security = parse(text(".github/workflows/ci-security.yml"));
  assert.deepEqual(Object.keys(security.on), ["workflow_call"]);
  const jobs = security.jobs;
  verifyInventory(insights.repository.security.tools, jobs);
  assert.equal(pkg.scripts["lint:python-security"], "git ls-files -z '*.py' | xargs -0 bandit -q --severity-level medium");
  assert.match(pkg.scripts["audit:python"], /^pip-audit --disable-pip --no-deps --require-hashes /);
  assert.match(pkg.scripts["secret-scan"], /^gitleaks git /);
  assert.match(pkg.scripts["osv-scan"], /^osv-scanner scan source --config osv-scanner\.toml /);
  assert.match(pkg.scripts["semgrep-scan"], / --config p\/default .* && node scripts\/check-semgrep\.mjs output\/semgrep\.json$/);
  const languages = jobs.codeql.strategy.matrix.include.map((entry) => entry.language);
  assert.deepEqual(languages.sort(), ["actions", "javascript-typescript", "python"]);
  const actions = jobs.codeql.steps.filter((step) => step.uses && !("if" in step));
  const init = actions.find((step) => step.uses.startsWith("github/codeql-action/init@"));
  assert.equal(init.with.languages, "${{ matrix.language }}");
  assert.ok(actions.some((step) => step.uses.startsWith("github/codeql-action/analyze@")));
  const reviews = jobs["dependency-review"].steps.filter((step) =>
    step.uses?.startsWith("actions/dependency-review-action@"),
  );
  assert.deepEqual(reviews.map((step) => step.if).sort(), [
    "github.event_name == 'pull_request'",
    "github.event_name == 'push' && github.event.created == false",
  ]);
  for (const step of reviews) {
    assert.equal(step.with["fail-on-scopes"], "runtime, development, unknown");
    if (step.if.includes("'push'")) {
      assert.equal(step.with["base-ref"], "${{ github.event.before }}");
      assert.equal(step.with["head-ref"], "${{ github.sha }}");
    }
  }
});

test("inventory refuses a missing, invented or duplicate tool and disabled workflow checks", () => {
  const tools = insights.repository.security.tools;
  const { jobs } = parse(text(".github/workflows/ci-security.yml"));
  assert.throws(() => verifyInventory(tools.filter((tool) => tool.name !== "Bandit"), jobs), /tool inventory/);
  assert.throws(() => verifyInventory([...tools, { name: "invented" }], jobs), /tool inventory/);
  assert.throws(() => verifyInventory([...tools, tools[0]], jobs), /duplicate tool/);
  assert.throws(() => verifyInventory(tools, { ...jobs, extra: {} }), /unaccounted security job/);
  const unrestricted = structuredClone(jobs);
  delete unrestricted.codeql.if;
  assert.throws(() => verifyInventory(tools, unrestricted), /CodeQL/);
  jobs["supply-chain"].steps = [{ run: "# pnpm lint:python-security" }];
  assert.throws(() => verifyInventory(tools, jobs), /Bandit/);
});

test("NOTICE.md credits exactly the files that REUSE.toml places under the licences of others", () => {
  const own = new Set(["AGPL-3.0-or-later", "LicenseRef-Owner-Supplied-Emblem"]);
  // A page can adapt two works under the same licence, each with a row of its own.
  const add = (map, path, licence) => map.set(path, [...new Set([...(map.get(path) ?? []), licence])].sort());
  const credited = new Map();
  for (const line of text("NOTICE.md").split("\n")) {
    const row = /^\| [^|]+ \| [^|]+ \| ([\w.-]+) \| (`[^|]+`) \|$/.exec(line);
    for (const [, path] of row?.[2].matchAll(/`([^`]+)`/g) ?? []) add(credited, path, row[1]);
  }
  const declared = new Map();
  for (const table of text("REUSE.toml").split("[[annotations]]").slice(1)) {
    const licences = /^SPDX-License-Identifier = "(.+)"$/m.exec(table)[1].split(" AND ").filter((id) => !own.has(id));
    for (const [, path] of /^path = (.+?)(?=^\w|^#)/ms.exec(table)[1].matchAll(/"([^"]+)"/g)) {
      for (const licence of licences) add(declared, path, licence);
    }
  }
  const sidecars = execFileSync("git", ["ls-files", "tests/fixtures/*.license"], { cwd: ROOT }).toString("utf8").trim().split("\n");
  for (const path of sidecars) {
    for (const licence of new RegExp("SPDX-" + "License-Identifier: (.+)").exec(text(path))[1].split(" AND ")) {
      if (!own.has(licence)) add(declared, path.replace(/\.license$/, ""), licence);
    }
  }
  assert.ok(credited.size > 0);
  assert.deepEqual([...credited].sort(), [...declared].sort());
  for (const [path, licences] of credited) {
    assert.ok(existsSync(join(ROOT, path)), path);
    for (const licence of licences) assert.ok(existsSync(join(ROOT, "LICENSES", `${licence}.txt`)), licence);
  }
});

test("every atlas page that embeds adapted data is credited with its sources", () => {
  const notice = text("NOTICE.md");
  const pages = execFileSync("git", ["ls-files", "public/human-holonomic-atlas"], { cwd: ROOT }).toString("utf8").trim().split("\n");
  const adapted = pages.filter((path) => /(?:adapted|Data) under CC BY|Reference sections adapted from/.test(text(path)));
  assert.ok(adapted.length > 0);
  for (const path of adapted) {
    assert.ok(notice.includes(`\`${path}\``), path);
    const header = text(path).slice(0, 1200);
    for (const [doi] of header.matchAll(/\b10\.\d{4,}\/[\w./-]*\w/g)) assert.ok(notice.includes(doi), `${path} ${doi}`);
  }
});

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

/**
 * Return the anchors that GitHub gives the headings of a Markdown file.
 *
 * @param {string} name Path relative to the repository root.
 * @returns {Set<string>} One anchor per heading; a repeated heading gets a number.
 */
function anchors(name) {
  const found = new Map();
  const headings = text(name).replace(/^```[\s\S]*?^```/gm, "").matchAll(/^#{1,6} +(.+?) *$/gm);
  return new Set([...headings].map(([, heading]) => {
    const words = heading.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").toLowerCase();
    const anchor = words.replace(/[^\p{L}\p{N}\p{M}_ -]/gu, "").replaceAll(" ", "-");
    const seen = found.get(anchor) ?? 0;
    found.set(anchor, seen + 1);
    return seen ? `${anchor}-${seen}` : anchor;
  }));
}

test("every link inside the repository's own documents leads to a file and a heading that exist", () => {
  const documents = execFileSync("git", ["ls-files", "*.md"], { cwd: ROOT }).toString("utf8").trim().split("\n");
  assert.ok(documents.includes("ARCHITECTURE.md") && documents.includes("docs/fair4rs.md"));
  const broken = [];
  let checked = 0;
  for (const document of documents.filter((name) => existsSync(join(ROOT, name)))) {
    const prose = text(document).replace(/^```[\s\S]*?^```/gm, "").replace(/`[^`\n]*`/g, "");
    for (const [, target] of prose.matchAll(/\]\(([^)\s]+)[^)]*\)/g)) {
      if (/^[a-z][a-z+.-]*:/i.test(target)) continue;
      const [path, heading] = decodeURIComponent(target).split("#");
      const file = path ? join(dirname(document), path) : document;
      checked += 1;
      if (!existsSync(join(ROOT, file))) broken.push(`${document}: ${target}`);
      else if (heading && file.endsWith(".md") && !anchors(file).has(heading)) broken.push(`${document}: ${target}`);
    }
  }
  assert.ok(checked > 0);
  assert.deepEqual(broken, []);
});

test("repository-domain.json and its schema match the package, metadata and ledgers", () => {
  const domain = closed(json("repository-domain.json"), "repository-domain.json", [
    "$schema",
    "boundary",
    "category",
    "consumed_api_ledger",
    "lifecycle",
    "owned_schema_ids",
    "owner_group",
    "personal_data_outbound",
    "public_remote",
    "repository_name",
    "schema",
    "server_credentials_held",
    "sources",
    "tooling_node",
    "wasm_provenance",
  ]);
  const schema = closed(json("repository-domain.schema.json"), "repository-domain.schema.json", [
    "$id",
    "$schema",
    "additionalProperties",
    "description",
    "properties",
    "required",
    "title",
    "type",
  ]);
  assert.equal(schema.$schema, "https://json-schema.org/draft/2020-12/schema");
  assert.equal(schema.$id, "urn:fluctara:fluctara-app:repository-domain:v1");
  assert.equal(schema.additionalProperties, false);
  assert.deepEqual(schema.required, Object.keys(domain).sort());
  assert.equal(domain.$schema, "./repository-domain.schema.json");
  assert.equal(domain.schema, "fluctara.repository-domain.v1");
  assert.equal(domain.owner_group, "Fluctara");
  assert.equal(domain.repository_name, pkg.name);
  assert.equal(domain.public_remote, codemeta.codeRepository);
  assert.equal(domain.boundary, codemeta.description);
  assert.equal(domain.personal_data_outbound, "first_party_api_only");
  assert.equal(domain.server_credentials_held, "none");
  const architectureProse = readFileSync(join(ROOT, domain.sources.architecture), "utf8")
    .replace(/\s+/g, " ")
    .trim();
  assert.ok(
    architectureProse.includes(
      "all data and computation behind the backend API (the separate `fluctara` repository)",
    ),
  );
  assert.ok(architectureProse.includes("it holds no server credentials"));
  assert.deepEqual(domain.tooling_node, {
    package_manager: pkg.packageManager,
    supported_range: pkg.engines.node,
  });
  const provenance = json(domain.wasm_provenance);
  assert.ok(domain.owned_schema_ids.includes(provenance.schema));
  assert.ok(domain.owned_schema_ids.includes("fluctara.offline-vault.v1"));
  assert.ok(Array.isArray(json(domain.consumed_api_ledger).operations));
  for (const rel of Object.values(domain.sources)) {
    assert.ok(existsSync(join(ROOT, rel)), `missing source ${rel}`);
  }
});
