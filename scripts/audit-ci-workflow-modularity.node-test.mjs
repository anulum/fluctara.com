// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Calibration of the CI workflow modularity audit
//
// Each case copies the repository's real workflows and inventory into a temporary
// root, breaks exactly one contract and requires the audit to name it. The unmodified
// copy must pass, so a clean run of the real repository is evidence rather than silence.

import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { auditWorkflows, loadInventory, main } from "./audit-ci-workflow-modularity.mjs";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Copy the real workflows and inventory into a temporary repository root. */
function candidate() {
  const root = mkdtempSync(join(tmpdir(), "fluctara-ci-modularity-"));
  mkdirSync(join(root, "config"));
  cpSync(join(projectRoot, ".github/workflows"), join(root, ".github/workflows"), { recursive: true });
  cpSync(join(projectRoot, "config/ci-workflow-inventory.json"), join(root, "config/ci-workflow-inventory.json"));
  return root;
}

/** Replace text in one copied file, requiring exactly one match. */
function edit(root, path, before, after) {
  const file = join(root, path);
  const text = readFileSync(file, "utf8");
  assert.equal(text.split(before).length - 1, 1, `${path} must contain the edited text exactly once`);
  writeFileSync(file, text.replace(before, after));
}

/** Rewrite the copied inventory through a mutation callback. */
function inventoryEdit(root, mutate) {
  const file = join(root, "config/ci-workflow-inventory.json");
  const inventory = JSON.parse(readFileSync(file, "utf8"));
  mutate(inventory);
  writeFileSync(file, JSON.stringify(inventory));
}

/** Run the audit on a broken copy and require one expected message among its errors. */
function expectViolation(breakCopy, expected) {
  const root = candidate();
  try {
    breakCopy(root);
    const errors = auditWorkflows(root);
    assert.ok(errors.some((error) => expected.test(error)), `expected ${expected} in ${JSON.stringify(errors)}`);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const CI = ".github/workflows/ci.yml";
const STATIC = ".github/workflows/ci-static-analysis.yml";
const UNIT = ".github/workflows/ci-unit-quality.yml";
const PRODUCT = ".github/workflows/ci-product-validation.yml";

test("all locked dependencies receive an unconditional blocking audit in CI and preflight", () => {
  const security = parse(readFileSync(join(projectRoot, ".github/workflows/ci-security.yml"), "utf8"));
  const job = security.jobs["dependency-audit"];
  assert.equal(Object.hasOwn(job, "if"), false);
  assert.equal(Object.hasOwn(job, "continue-on-error"), false);
  const steps = job.steps.filter((step) => step.name === "Audit all locked dependencies");
  assert.deepEqual(steps, [{ name: "Audit all locked dependencies", run: "pnpm audit" }]);
  assert.deepEqual(job.steps.filter((step) => step.name === "Audit the committed Python dependency locks"),
    [{ name: "Audit the committed Python dependency locks", run: "pnpm audit:python" }]);
  assert.deepEqual(job.steps.filter((step) => /auditor/.test(step.name)).map((step) => step.run),
    ["python -m pip install --require-hashes -r requirements-ci-audit.txt"]);
  const manifest = JSON.parse(readFileSync(join(projectRoot, "package.json"), "utf8"));
  assert.equal(manifest.scripts["audit:python"], "pip-audit --disable-pip --no-deps --require-hashes -r requirements-ci-licence.txt -r requirements-ci-audit.txt -r requirements-ci-lint.txt && pip-audit --disable-pip --no-deps --require-hashes -r requirements-ci-bandit.txt");
  assert.deepEqual(manifest.scripts.preflight.split(" && ").slice(0, 2), ["pnpm audit", "pnpm audit:python"]);
  assert.ok(readFileSync(join(projectRoot, "pnpm-lock.yaml"), "utf8").length > 0);
  assert.deepEqual(auditWorkflows(), []);
});

test("hosted code scanning and dependency review run only on public events", () => {
  const coordinator = parse(readFileSync(join(projectRoot, CI), "utf8"));
  const security = parse(readFileSync(join(projectRoot, ".github/workflows/ci-security.yml"), "utf8"));
  const permissions = { contents: "read", "security-events": "write" };
  assert.deepEqual(coordinator.jobs.security.permissions, permissions);
  for (const name of ["codeql", "dependency-review"]) {
    assert.equal(security.jobs[name].if, "toJSON(github.event.repository.private) == 'false'");
    assert.equal(Object.hasOwn(security.jobs[name], "continue-on-error"), false);
  }
  assert.deepEqual(security.jobs.codeql.permissions, permissions);
  assert.deepEqual(security.jobs["dependency-review"].permissions, { contents: "read" });
  assert.deepEqual(security.jobs.codeql.strategy.matrix.include, [
    { language: "javascript-typescript", "source-root": "." },
    { language: "python", "source-root": "." },
    { language: "actions", "source-root": "." },
  ]);
  const [, reviewPullRequest, reviewPush] = security.jobs["dependency-review"].steps;
  assert.equal(reviewPullRequest.if, "github.event_name == 'pull_request'");
  assert.equal(reviewPush.with["base-ref"], "${{ github.event.before }}");
  assert.equal(reviewPush.with["head-ref"], "${{ github.sha }}");
});

test("the unpatched advisory exceptions are specific, dated and removed when withdrawn or fixed", () => {
  const source = readFileSync(join(projectRoot, "pnpm-workspace.yaml"), "utf8");
  const policy = parse(source);
  assert.deepEqual(policy.audit, { level: "low", ignore: ["GHSA-g3hv-75wg-m249", "GHSA-c859-jr93-m5j4"] });
  assert.equal(Object.hasOwn(policy, "auditConfig"), false);
  assert.doesNotMatch(source, /GHSA-vfj7-8cjw-p6xm/, "the braces advisory was withdrawn on 2026-10-23; its exception must not return");
  assert.doesNotMatch(source, /GHSA-fc5q-39xc-vjpf/, "the picomatch advisory was withdrawn on 2026-11-18; its exception must not return");
  assert.ok(Date.now() < Date.UTC(2027, 1, 1), "the advisory dispositions need a fresh upstream review");
  assert.match(source, /minimatch >=7\.0\.0 <11\.0\.1, GHSA-g3hv-75wg-m249: fixed only in minimatch 11/);
  assert.match(source, /minimatch >=7\.4\.0 <=11\.0\.7, GHSA-c859-jr93-m5j4 \(published 2026-12-01\)/);
  assert.match(source, /typedoc 0\.28\.20 never calls minimatch\.escape\(\)/);
  assert.equal(source.match(/Review by 2027-01-31; remove immediately when a typedoc release accepts minimatch 11/g)?.length, 1);
  assert.match(source, /review by 2027-01-31; remove\n\s*# immediately when a typedoc release accepts minimatch 11/);
  assert.equal(policy.overrides["@typescript-eslint/typescript-estree>minimatch"], "11.0.31");
  assert.equal(Object.hasOwn(policy.overrides, "typedoc>minimatch"), false, "typedoc fails with minimatch 11");
});

test("static release policy rejects changed ownership, triggers, elevated builds and signing without comparison", () => {
  const builder = ".github/workflows/static-release.yml";
  const caller = ".github/workflows/static-provenance.yml";
  const signer = ".github/workflows/static-signatures.yml";
  expectViolation((root) => inventoryEdit(root, (policy) => policy.standalone_workflows.reverse()), /release ownership/);
  expectViolation((root) => inventoryEdit(root, (policy) => { policy.limits.reusable_max_lines = 100; }), /release workflow size/);
  expectViolation((root) => inventoryEdit(root, (policy) => { policy.limits.reusable_max_bytes = 1024; }), /release workflow size/);
  expectViolation((root) => edit(root, caller, "  push:", "  pull_request:"), /unexpected release triggers/);
  expectViolation((root) => edit(root, builder, "jobs:", "disabled:"), /unexpected release triggers or jobs/);
  expectViolation((root) => edit(root, builder, "permissions:\n  contents: read", "permissions:\n  contents: write"), /release permission default/);
  for (const job of ["  static-provenance:\n", "    needs: static-provenance\n"]) {
    const guard = `${job}    if: >-\n      github.event_name == 'push' && github.ref_type == `;
    expectViolation((root) => edit(root, caller, `${guard}'tag'`, `${guard}'branch'`), /only public version tags/);
  }
  expectViolation((root) => edit(root, builder, "    needs: static-export", "    permissions: write-all\n    needs: static-export"), /two read-only builds/);
  expectViolation((root) => edit(root, builder, "    needs: compare-static", "    needs: static-export"), /attestation must require/);
  expectViolation((root) => edit(root, builder, "actions/attest@", "actions/checkout@"), /attestation job has unexpected actions/);
  expectViolation((root) => edit(root, builder, "      attestations: write\n    outputs:", "      attestations: write\n      actions: write\n    outputs:"), /attestation must require/);
  expectViolation((root) => edit(root, caller, "    needs: static-provenance\n", ""), /only public version tags/);
  expectViolation((root) => edit(root, signer, "      id-token: write\n", "      id-token: write\n      attestations: write\n"), /no permission to attest/);
  expectViolation((root) => edit(root, signer, "sigstore/gh-action-sigstore-python@", "actions/checkout@"), /signing job has unexpected actions/);
  expectViolation((root) => edit(root, signer, "    steps:", "    disabled:"), /signing job has unexpected actions/);
});

test("nightly smoke keeps its own schedule, read-only job and browser pair", () => {
  const path = ".github/workflows/nightly-browsers.yml";
  expectViolation((root) => edit(root, path, "    steps:", "    permissions: write-all\n    steps:"), /nightly browsers/);
  expectViolation((root) => edit(root, path, "    steps:", "    if: false\n    steps:"), /nightly browsers/);
  expectViolation((root) => edit(root, path, "sha512sum", "echo"), /nightly browsers/);
  expectViolation((root) => edit(root, ".github/workflows/static-release.yml", "Install the pinned Linux pnpm executable", "No bootstrap"), /nightly browsers/);
  expectViolation((root) => edit(root, path, "firefox webkit", "firefox"), /nightly browsers/);
  expectViolation((root) => edit(root, path, "    steps:", "    disabled:"), /nightly browsers/);
  expectViolation((root) => {
    edit(root, path, "  browser-smoke:", "  replacement:");
    inventoryEdit(root, (policy) => { policy.standalone_workflows[3].jobs = ["replacement"]; });
  }, /nightly browsers/);
  expectViolation((root) => {
    edit(root, path, "27 3 * * *", "27 3 * * 1");
    inventoryEdit(root, (policy) => { policy.standalone_workflows[3].triggers.schedule[0].cron = "27 3 * * 1"; });
  }, /nightly browsers/);
});

test("weekly quality jobs keep their schedule and never gain permissions or hide a failure", () => {
  const path = ".github/workflows/weekly-quality.yml";
  for (const line of ["permissions: write-all", "if: false", "continue-on-error: true"]) {
    expectViolation((root) => edit(root, path, "    timeout-minutes: 30\n", `    timeout-minutes: 30\n    ${line}\n`), /weekly quality job mutation-ratchet must not set/);
  }
  expectViolation((root) => edit(root, path, "43 4 * * 3", "43 4 * * 4"), /unexpected release triggers or jobs/);
});

test("the scorecard job holds only its own permissions, runs no shell and always publishes", () => {
  const path = ".github/workflows/scorecard.yml";
  expectViolation((root) => edit(root, path, "      contents: read\n", "      contents: write\n"), /exactly the permissions/);
  expectViolation((root) => edit(root, path, "      # A rejected", "      - run: echo\n      # A rejected"), /unexpected steps/);
  expectViolation((root) => edit(root, path, "ossf/scorecard-action@", "ossf/other-action@"), /must publish its result/);
  for (const key of ["publish_results", "fail_on_publish_error"]) {
    expectViolation((root) => edit(root, path, `${key}: true`, `${key}: false`), /must publish its result/);
  }
  expectViolation((root) => edit(root, path, "53 5 * * 1", "53 5 1 * *"), /unexpected release triggers or jobs/);
});

/** Read one release workflow of the project. */
function releaseWorkflow(name) {
  return parse(readFileSync(join(projectRoot, ".github/workflows", name), "utf8"));
}

/** Return the inputs of each action in a job, keyed by the action without its version. */
function actionInputs(job) {
  return Object.fromEntries(job.steps.filter((step) => step.uses).map((step) => [step.uses.split("@")[0], step.with]));
}

test("the attested files are the compared ones and the signer signs exactly what was attested", () => {
  const workflow = releaseWorkflow("static-release.yml");
  const attested = actionInputs(workflow.jobs["attest-static"]);
  assert.equal(attested["actions/download-artifact"]["artifact-ids"], "${{ needs.compare-static.outputs.artifact-id }}");
  const signed = actionInputs(releaseWorkflow("static-signatures.yml").jobs["sign-static"]);
  assert.equal(signed["actions/download-artifact"]["artifact-ids"], "${{ inputs.artifact-id }}");
  const signing = signed["sigstore/gh-action-sigstore-python"];
  assert.equal(signing["verify-cert-identity"], "https://github.com/anulum/fluctara.com/.github/workflows/static-signatures.yml@${{ github.ref }}");
  assert.equal(signing["verify-oidc-issuer"], "https://token.actions.githubusercontent.com");
  assert.equal(signing.verify, true);
  assert.equal(signing["release-signing-artifacts"], false);
  const binding = workflow.jobs["compare-static"].steps.at(-2).run;
  assert.ok(binding.includes('test "$(git rev-parse HEAD)" = "$GITHUB_SHA"'));
  assert.ok(binding.includes("sha256sum -- config/runtime-sbom.cdx.json > release/SBOM.sha256"));
  assert.ok(binding.includes("sha256sum -- SBOM.sha256 >> SHA256SUMS"));
  const subjects = ["release/fluctara-app-static.tar.gz", "release/SBOM.sha256", "release/SHA256SUMS"];
  assert.deepEqual(signing.inputs.split(" "), subjects);
  assert.deepEqual(attested["actions/attest"]["subject-path"].trim().split("\n"), subjects);
});

test("the repository and an unmodified copy satisfy the contract", () => {
  assert.deepEqual(auditWorkflows(), []);
  assert.equal(main(), 0);
  const root = candidate();
  try {
    assert.deepEqual(auditWorkflows(root), []);
    const lines = [];
    assert.equal(main(root, (line) => lines.push(line)), 0);
    assert.match(lines[0], /5 reusable categories, 15 exclusively owned jobs, stable required gate "build"/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the runner audit guard is required on the first step of executable jobs", () => {
  const root = candidate();
  try {
    edit(root, CI, "        if: toJSON(github.event.repository.private) == 'false'\n", "");
    assert.ok(auditWorkflows(root).some((error) =>
      error.includes("job required-gate must start with public-only runner egress auditing")));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the former single-job workflow is rejected", () => {
  const root = mkdtempSync(join(tmpdir(), "fluctara-ci-monolith-"));
  try {
    mkdirSync(join(root, ".github/workflows"), { recursive: true });
    mkdirSync(join(root, "config"));
    cpSync(join(projectRoot, "config/ci-workflow-inventory.json"), join(root, "config/ci-workflow-inventory.json"));
    const monolith = execFileSync("git", ["show", "c25d0aadcd8258f63fe8264d7340af128da8543d:.github/workflows/ci.yml"], { cwd: projectRoot, encoding: "utf8" });
    writeFileSync(join(root, CI), monolith);
    assert.deepEqual(auditWorkflows(root), ["physical workflows do not match the versioned inventory"]);
    const lines = [];
    assert.equal(main(root, (line) => lines.push(line)), 1);
    assert.deepEqual(lines, ["physical workflows do not match the versioned inventory"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("inventory schema, limits, identifiers and taxonomy are enforced", () => {
  expectViolation((root) => inventoryEdit(root, (value) => { value.schema_version = 2; }), /schema is unsupported/);
  expectViolation((root) => inventoryEdit(root, (value) => { value.limits.max_reusable_workflows = 4; }), /reusable workflow count exceeds/);
  expectViolation((root) => inventoryEdit(root, (value) => { value.categories[1].id = "security"; }), /identifiers must be unique/);
  expectViolation((root) => inventoryEdit(root, (value) => { value.categories[0].taxonomy_category = 12; }), /invalid taxonomy category/);
  expectViolation((root) => inventoryEdit(root, (value) => { value.categories[0].taxonomy_category = 0; }), /invalid taxonomy category/);
  expectViolation((root) => inventoryEdit(root, (value) => { value.categories[0].taxonomy_category = 2.5; }), /invalid taxonomy category/);
  expectViolation((root) => inventoryEdit(root, (value) => { value.job_order.pop(); }), /job inventory is incomplete or duplicated/);
  expectViolation((root) => inventoryEdit(root, (value) => { value.job_order.push("unit-coverage"); }), /job inventory is incomplete or duplicated/);
});

test("workflow files must match the inventory exactly", () => {
  expectViolation((root) => writeFileSync(join(root, ".github/workflows/deploy.yml"), "name: Deploy\n"), /physical workflows do not match/);
  expectViolation((root) => rmSync(join(root, STATIC)), /physical workflows do not match/);
});

test("the coordinator stays a caller with limits, triggers and read-only permission", () => {
  expectViolation((root) => inventoryEdit(root, (value) => { value.limits.coordinator_max_lines = 10; }), /coordinator line limit/);
  expectViolation((root) => inventoryEdit(root, (value) => { value.limits.coordinator_max_bytes = 100; }), /coordinator byte limit/);
  expectViolation((root) => edit(root, CI, "permissions:\n  contents: read\n", "permissions:\n  contents: write\n"), /coordinator must keep read-only/);
  expectViolation((root) => edit(root, CI, "name: CI\n", "name: CI\nenv:\n  MODE: ci\n"), /policy outside its allowed surface/);
  expectViolation((root) => edit(root, CI, "  pull_request:\n    branches: [main]\n", ""), /coordinator triggers differ/);
  expectViolation((root) => edit(root, CI, "on:\n  push:\n    branches: [main]\n  pull_request:\n    branches: [main]\n", ""), /coordinator triggers differ/);
  expectViolation((root) => edit(root, CI, "  security:\n    uses: ./.github/workflows/ci-security.yml\n", "  audit:\n    uses: ./.github/workflows/ci-security.yml\n"), /coordinator jobs differ/);
  expectViolation((root) => edit(root, CI, "  security:\n    uses: ./.github/workflows/ci-security.yml\n    permissions:\n      contents: read\n      security-events: write\n", ""), /missing the call for security/);
  expectViolation((root) => edit(root, CI, "    uses: ./.github/workflows/ci-security.yml\n", "    uses: ./.github/workflows/ci-security.yml\n    runs-on: ubuntu-latest\n"), /call security contains executable steps/);
  expectViolation((root) => edit(root, CI, "    uses: ./.github/workflows/ci-security.yml\n", "    uses: ./.github/workflows/ci-unit-quality.yml\n"), /call security targets another workflow/);
  expectViolation((root) => edit(root, CI, "    uses: ./.github/workflows/ci-security.yml\n", "    needs: static-analysis\n    uses: ./.github/workflows/ci-security.yml\n"), /call security has incorrect dependencies/);
  expectViolation((root) => edit(root, CI, "    uses: ./.github/workflows/ci-security.yml\n", "    uses: ./actions/local-security\n"), /invalid local reference/);
});

test("the coordinator without jobs is rejected", () => {
  expectViolation((root) => {
    const text = readFileSync(join(root, CI), "utf8");
    writeFileSync(join(root, CI), text.slice(0, text.indexOf("jobs:")));
  }, /coordinator is missing the required gate/);
});

test("reusable workflows expose only their call surface and own their jobs", () => {
  expectViolation((root) => inventoryEdit(root, (value) => { value.limits.reusable_max_lines = 10; }), /line limit exceeded/);
  expectViolation((root) => inventoryEdit(root, (value) => { value.limits.reusable_max_bytes = 100; }), /byte limit exceeded/);
  expectViolation((root) => edit(root, STATIC, "on:\n  workflow_call:\n", "on:\n  workflow_call:\n  push:\n"), /expose only workflow_call/);
  expectViolation((root) => edit(root, STATIC, "on:\n  workflow_call:\n\n", ""), /expose only workflow_call/);
  expectViolation((root) => edit(root, STATIC, "permissions:\n  contents: read\n", "permissions:\n  contents: write\n"), /must keep read-only contents permission/);
  expectViolation((root) => edit(root, STATIC, "  static-analysis:\n    name: static-analysis\n", "  lint:\n    name: lint\n"), /job order or ownership differs/);
  expectViolation((root) => edit(root, STATIC, "  static-analysis:\n    name: static-analysis\n", "  unit-coverage:\n    name: unit-coverage\n"), /owned by more than one workflow/);
  expectViolation((root) => edit(root, PRODUCT, "  web-export:\n", "  web-export:\n    needs: unit-coverage\n"), /depends across categories on unit-coverage/);
  expectViolation((root) => edit(root, PRODUCT, "  web-export:\n", "  web-export:\n    needs: [unit-coverage]\n"), /depends across categories on unit-coverage/);
  expectViolation((root) => {
    const text = readFileSync(join(root, STATIC), "utf8");
    writeFileSync(join(root, STATIC), text.slice(0, text.indexOf("jobs:")));
  }, /job order or ownership differs/);
  expectViolation((root) => {
    const text = readFileSync(join(root, STATIC), "utf8");
    const pin = text.match(/uses: actions\/setup-node@[0-9a-f]{40}\b/)?.[0];
    assert.ok(pin, "The static workflow must use an immutable setup-node pin");
    edit(root, STATIC, pin, "uses: actions/setup-node@v4");
  }, /unpinned action actions\/setup-node@v4/);
});

test("substituting a reusable call cannot hide the owned executable steps", () => {
  const root = candidate();
  try {
    edit(root, STATIC, "    runs-on: ubuntu-26.04\n    timeout-minutes: 60\n    steps:\n", "    uses: ./.github/workflows/ci-security.yml\n    with:\n      inherited: true\n    steps-disabled:\n");
    const errors = auditWorkflows(root);
    assert.ok(errors.some((error) => error.includes("static-analysis/static-analysis: step ownership")));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the required gate aggregates every category and fails closed under a stable name", () => {
  expectViolation((root) => edit(root, CI, "      - product-validation\n    runs-on", "    runs-on"), /does not aggregate every category/);
  expectViolation((root) => edit(root, CI, "    if: always()\n", ""), /must run with if: always\(\)/);
  expectViolation((root) => edit(root, CI, "    name: build\n", "    name: required\n"), /check name changed/);
  expectViolation((root) => edit(root, CI, 'value["result"] != "success"', 'value["result"] == "failure"'), /does not fail closed/);
  expectViolation((root) => edit(root, CI, "Object.keys(needs).length === 5", "Object.keys(needs).length >= 1"), /does not fail closed/);
  expectViolation((root) => edit(root, CI, "        env:\n          NEEDS: ${{ toJSON(needs) }}\n", ""), /does not fail closed/);
  expectViolation((root) => {
    const text = readFileSync(join(root, CI), "utf8");
    writeFileSync(join(root, CI), text.slice(0, text.indexOf("    steps:\n", text.indexOf("required-gate:"))));
  }, /does not fail closed/);
});

test("a gate that also checks out code still has its fail-closed step recognised", () => {
  const root = candidate();
  try {
    edit(root, CI, "      - name: Require every CI category to succeed\n",
      "      - name: Checkout\n        uses: actions/checkout@9c091bb21b7c1c1d1991bb908d89e4e9dddfe3e0\n      - name: Require every CI category to succeed\n");
    assert.deepEqual(auditWorkflows(root), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the specialised shard and preflight exercise the Python lock refresh once", () => {
  const { scripts } = JSON.parse(readFileSync(join(projectRoot, "package.json"), "utf8"));
  const command = "pnpm test:python-locks";
  assert.equal(scripts["test:python-locks"], "python tests/test_refresh_python_locks.py");
  assert.equal(scripts.preflight.split(" && ").filter((part) => part === command).length, 1);

  const unit = parse(readFileSync(join(projectRoot, UNIT), "utf8"));
  const { steps } = unit.jobs["unit-coverage"];
  const setups = steps.filter((step) => step.uses?.startsWith("astral-sh/setup-uv@"));
  const checks = steps.filter((step) => step.run?.includes(command));
  assert.equal(setups.length, 1);
  assert.equal(checks.length, 1);
  const python = steps.findIndex((step) => step.uses?.startsWith("actions/setup-python@"));
  assert.ok(python >= 0 && python < steps.indexOf(setups[0]));
  assert.ok(steps.indexOf(setups[0]) < steps.indexOf(checks[0]));
  assert.match(setups[0].with.version, /^\d+\.\d+\.\d+$/);
  assert.equal(setups[0].if, "matrix.shard == 'specialised'");
  assert.equal(checks[0].if, setups[0].if);
  assert.equal(checks[0].run.trim(), command);
  expectViolation((root) => edit(root, UNIT, "run: pnpm test:python-locks", "run: uv --version"),
    /unit-quality\/unit-coverage: step ownership differs from category 4/);
});

test("the specialised shard checks frontend Python against the installed backend exactly once", () => {
  const unit = parse(readFileSync(join(projectRoot, UNIT), "utf8"));
  const { steps } = unit.jobs["unit-coverage"];
  const install = steps.findIndex((step) => step.run?.includes("pip install -e backend --no-deps"));
  const checks = steps.filter((step) => step.run?.includes("pnpm test:python-types"));
  assert.equal(checks.length, 1);
  assert.ok(install >= 0 && steps.indexOf(checks[0]) > install);
  assert.equal(checks[0].if, "matrix.shard == 'specialised'");
  assert.equal(checks[0].env.FLUCTARA_E2E_BACKEND_ROOT, "${{ github.workspace }}/backend");
  assert.equal(checks[0].run.trim(), "pnpm test:python-types\npnpm test:python-types:control");
  assert.equal(Object.hasOwn(checks[0], "continue-on-error"), false);
  expectViolation((root) => edit(root, UNIT, "          pnpm test:python-types:control\n", ""),
    /unit-quality\/unit-coverage: step ownership differs from category 4/);
});

test("backend qualification pins one commit SHA, excludes Dependabot from real suites, and routes fork and Dependabot pull requests to fallback", () => {
  const unitText = readFileSync(join(projectRoot, UNIT), "utf8");
  const pinnedRef = unitText.match(/repository: anulum\/fluctara\n\s+ref: ([0-9a-f]{40})\n/)?.[1];
  assert.ok(pinnedRef, "ci-unit-quality.yml must pin a full 40-character backend commit SHA");
  expectViolation((root) => {
    for (const file of [UNIT, PRODUCT]) {
      const full = join(root, file);
      writeFileSync(full, readFileSync(full, "utf8").replaceAll("repository: anulum/fluctara", "repository: anulum/other"));
    }
  }, /share one full 40-character commit SHA/);
  expectViolation((root) => edit(root, UNIT, `ref: ${pinnedRef}\n`, "ref: main\n"), /share one full 40-character commit SHA/);
  expectViolation(
    (root) => edit(root, UNIT, `ref: ${pinnedRef}\n`, `ref: ${"0".repeat(40)}\n`),
    /share one full 40-character commit SHA/,
  );
  expectViolation(
    (root) => edit(root, PRODUCT, "run: pnpm test:e2e --grep-invert 'real EDF replay remains explicitly synthetic'\n", "run: pnpm test:e2e\n"),
    /only on fork and Dependabot pull requests/,
  );
  expectViolation(
    (root) => edit(
      root,
      PRODUCT,
      "        if: github.event_name == 'pull_request' &&\n          (github.event.pull_request.head.repo.full_name != github.repository || github.actor == 'dependabot[bot]')\n",
      "        if: github.event_name == 'pull_request' && github.event.pull_request.head.repo.full_name != github.repository\n",
    ),
    /only on fork and Dependabot pull requests/,
  );
  expectViolation(
    (root) => edit(
      root,
      PRODUCT,
      "    if: github.event_name == 'push' ||\n      (github.event.pull_request.head.repo.full_name == github.repository && github.actor != 'dependabot[bot]')\n",
      "    if: github.event_name == 'push' || github.event.pull_request.head.repo.full_name == github.repository\n",
    ),
    /non-Dependabot same-repository pull requests/,
  );
  expectViolation(
    (root) => edit(root, PRODUCT, "        if: github.event_name == 'push' ||\n          (github.event.pull_request.head.repo.full_name == github.repository && github.actor != 'dependabot[bot]')\n        env:",
      "        if: github.event_name == 'push'\n        env:"),
    /non-Dependabot same-repository pull requests/,
  );
});

test("the inventory loader reads the committed inventory", () => {
  const inventory = loadInventory();
  assert.equal(inventory.required_gate_check_name, "build");
  assert.deepEqual(inventory.categories.map((category) => category.id), [
    "security", "static-analysis", "documentation", "unit-quality", "product-validation",
  ]);
});

test("the CLI entry point audits the repository workflows and stays silent on import", () => {
  const script = join(projectRoot, "scripts/audit-ci-workflow-modularity.mjs");
  const run = spawnSync(process.execPath, [script], { cwd: projectRoot, encoding: "utf8", timeout: 600_000 });
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /CI workflow modularity passed:/);

  const imported = spawnSync(process.execPath, ["--input-type=module", "-e", `await import(${JSON.stringify(script)});`], {
    cwd: projectRoot,
    encoding: "utf8",
    timeout: 600_000,
  });
  assert.equal(imported.status, 0, imported.stderr);
  assert.equal(imported.stdout, "");
});

test("shard assignments reject omission, duplication, skipped tests and unchecked artifacts", () => {
  for (const [file, before, after, message] of [
    [UNIT, "[main, specialised]", "[main, main]", /shard matrix/],
    [PRODUCT, "fail-fast: false", "fail-fast: true", /shard matrix/],
    [UNIT, "FLUCTARA_COVERAGE_SHARD: ${{ matrix.shard }}", "FLUCTARA_COVERAGE_SHARD: main", /coverage shard/],
    [UNIT, "run: xvfb-run --auto-servernum pnpm test:cov", "run: echo omitted", /coverage shard/],
    [UNIT, "      - name: Test and measure branch coverage", "      - name: Test and measure branch coverage\n        if: false", /coverage shard/],
    [UNIT, "  unit-coverage:\n", "  unit-coverage:\n    if: false\n", /coverage shard/],
    [PRODUCT, "artifact-ids:", "name:", /gated export/],
    [PRODUCT, "sha256sum --check --strict", "echo", /gated export/],
    [PRODUCT, "  browser-native:\n    needs: web-export", "  browser-native:", /gated export/],
    [PRODUCT, "pnpm test:e2e:audio-real", "pnpm test:e2e:learn-real", /native suite inventory/],
    [PRODUCT, "pnpm test:e2e:chains-real", "echo missing", /native suite inventory/],
  ]) {
    expectViolation((root) => edit(root, file, before, after), message);
  }
});

test("checks cannot move between categories even with unchanged display names and global command counts", () => {
  const security = ".github/workflows/ci-security.yml";
  const documentation = ".github/workflows/ci-documentation.yml";
  for (const [file, command] of [[security, "runtime-sbom"], [documentation, "test:licence"]]) {
    expectViolation((root) => {
      edit(root, STATIC, "run: pnpm lint\n", `run: pnpm ${command}\n`);
      edit(root, file, `run: pnpm ${command}\n`, "run: pnpm lint\n");
    }, /static-analysis\/static-analysis: step ownership/);
  }
  expectViolation((root) => edit(root, STATIC, "          pnpm lint:toml", "          pnpm lint:toml\n          pnpm reuse:lint"), /step ownership/);
  expectViolation((root) => inventoryEdit(root, (value) => { delete value.step_owners; }), /step inventory/);
  expectViolation((root) => inventoryEdit(root, (value) => { value.step_owners[8].retired = []; }), /step inventory/);
  expectViolation((root) => inventoryEdit(root, (value) => { value.categories[1].taxonomy_category = 8; }), /step ownership/);
});
