// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — CI workflow modularity audit

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { parse } from "yaml";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PINNED_ACTION = /^[^@\s]+@[0-9a-f]{40}$/;
const COMMIT_SHA = /^[0-9a-f]{40}$/;
const RUNNER_AUDIT = "step-security/harden-runner@";
const PUBLIC_EVENT = "toJSON(github.event.repository.private) == 'false'";
const AUTHORISED_BACKEND_EVENT =
  "github.event_name == 'push' || " +
  "(github.event.pull_request.head.repo.full_name == github.repository && github.actor != 'dependabot[bot]')";
const UNAUTHORISED_PULL_REQUEST_EVENT =
  "github.event_name == 'pull_request' && " +
  "(github.event.pull_request.head.repo.full_name != github.repository || github.actor == 'dependabot[bot]')";
const NATIVE_SUITES = {
  sessions: ["neuron-model", "ssgf", "ssgf", "cymatics", "arsis", "progress", "findings", "sleep", "sleep", "chains"],
  signals: ["signal-visuals", "signal-routing"],
  studio: ["studio-timeline", "studio-exports", "experience-bundles"],
  playback: ["audio", "learn", "visual"],
};
/** Condition and permissions of the two jobs that hold an identity token. */
const PUBLIC_TAG = "github.event_name == 'push' && github.ref_type == 'tag' && " +
  "github.repository == 'anulum/fluctara.com' && github.event.repository.visibility == 'public'";
const SIGNING = { contents: "read", "id-token": "write" };
const ATTESTING = { ...SIGNING, attestations: "write" };
/** The only actions scorecard.dev accepts in a job that publishes a result; a shell step is refused. */
const SCORECARD_STEPS = [
  "step-security/harden-runner", "actions/checkout", "ossf/scorecard-action", "github/codeql-action/upload-sarif",
];
const COORDINATOR_KEYS = new Set(["name", "on", "permissions", "concurrency", "jobs"]);
const CALLER_KEYS = new Set(["uses", "needs", "with", "secrets", "if", "permissions"]);

/**
 * Read the versioned workflow ownership inventory.
 *
 * @param root Repository root containing `config/ci-workflow-inventory.json`.
 * @returns The parsed inventory object.
 */
export function loadInventory(root = projectRoot) {
  return JSON.parse(readFileSync(join(root, "config/ci-workflow-inventory.json"), "utf8"));
}

/** Parse one workflow file, keeping `on` as a mapping key rather than a boolean. */
function readWorkflow(root, path) {
  const text = readFileSync(join(root, path), "utf8");
  return { text, workflow: parse(text, { version: "1.2" }) };
}

/** Normalise a scalar or list `needs` value. */
function needsOf(job) {
  if (job.needs === undefined) return [];
  return typeof job.needs === "string" ? [job.needs] : job.needs;
}

/** Identify action families independently of their pinned versions and bind shell steps to their package commands. */
function stepKey(step) {
  if (step.uses) return step.uses.split("@")[0];
  const commands = [...step.run.matchAll(/\bpnpm[ \t]+(.+)/g)].map(([, command]) => command);
  if (commands.length) return "pnpm " + commands.join(" + ");
  return step.run.trim().includes("\n") ? "shell " + step.name : step.run.trim();
}

/** Compare all runner steps with the reviewed ownership map, including missing or retired jobs. */
function checkStepOwnership(inventory, workflows, errors) {
  const actual = {};
  for (const category of inventory.categories) {
    const jobs = workflows.get(category.workflow).jobs;
    const owners = actual[category.taxonomy_category] ??= {};
    for (const [name, job] of Object.entries(jobs)) {
      owners[name] = (job.steps ?? []).map(stepKey);
      if (!isDeepStrictEqual(owners[name], inventory.step_owners?.[category.taxonomy_category]?.[name])) {
        errors.push(`${category.id}/${name}: step ownership differs from category ${category.taxonomy_category}`);
      }
    }
  }
  if (!isDeepStrictEqual(actual, inventory.step_owners)) errors.push("step inventory is incomplete or stale");
}

/** Require public egress auditing and full commit SHAs for external actions. */
function checkPins(path, workflow, errors) {
  for (const [jobId, job] of Object.entries(workflow.jobs ?? {})) {
    const steps = job.steps ?? [];
    if (job["runs-on"] !== undefined) {
      const first = steps[0];
      if (
        typeof first?.uses !== "string" ||
        !first.uses.startsWith(RUNNER_AUDIT) ||
        first.if !== PUBLIC_EVENT ||
        JSON.stringify(first.with) !== JSON.stringify({ "egress-policy": "audit" }) ||
        Object.hasOwn(first, "continue-on-error")
      ) {
        errors.push(`${path}: job ${jobId} must start with public-only runner egress auditing`);
      }
    }
    const references = [job.uses, ...steps.map((step) => step.uses)].filter((value) => typeof value === "string");
    for (const reference of references) {
      if (reference.startsWith("./")) {
        if (!reference.startsWith("./.github/workflows/")) errors.push(`${path}: job ${jobId} has invalid local reference ${reference}`);
      } else if (!PINNED_ACTION.test(reference)) {
        errors.push(`${path}: job ${jobId} has unpinned action ${reference}`);
      }
    }
  }
}

/** Require every weekly job to run read-only, unconditionally and without hiding a failure. */
function checkWeeklyQuality(workflow, errors) {
  const forbidden = ["permissions", "if", "continue-on-error"];
  for (const [jobId, job] of Object.entries(workflow.jobs)) {
    const key = forbidden.find((name) => Object.hasOwn(job, name));
    if (key) errors.push(`weekly quality job ${jobId} must not set ${key}`);
  }
}

/** Require the one job that may sign a rating to run approved actions only and to publish what it found. */
function checkScorecard(workflow, errors) {
  const { permissions, steps } = workflow.jobs.scorecard;
  if (!isDeepStrictEqual(permissions, { contents: "read", "security-events": "write", "id-token": "write" })) {
    errors.push("scorecard job must hold exactly the permissions to rate, sign and upload");
  }
  if (!isDeepStrictEqual(steps.map(stepKey), SCORECARD_STEPS)) errors.push("scorecard job has unexpected steps");
  const rating = steps.find((step) => step.uses?.startsWith("ossf/scorecard-action@"));
  if (rating?.with?.publish_results !== true || rating.with.fail_on_publish_error !== true) {
    errors.push("scorecard must publish its result and fail when the publication is refused");
  }
}

/** Keep browser scheduling independent of the release builds, signer and tag caller. */
function checkStandaloneWorkflows(root, inventory, errors) {
  const workflows = new Map();
  const nightly = ".github/workflows/nightly-browsers.yml";
  const weekly = ".github/workflows/weekly-quality.yml";
  const scorecard = ".github/workflows/scorecard.yml";
  const expected = [
    ".github/workflows/static-release.yml", ".github/workflows/static-provenance.yml", ".github/workflows/static-signatures.yml",
    nightly, weekly, scorecard,
  ];
  if (!isDeepStrictEqual(inventory.standalone_workflows.map((item) => item.workflow), expected)) {
    errors.push("static release ownership is incomplete");
    return;
  }
  for (const owner of inventory.standalone_workflows) {
    const { text, workflow } = readWorkflow(root, owner.workflow);
    checkPins(owner.workflow, workflow, errors);
    if (text.split("\n").length > inventory.limits.reusable_max_lines || Buffer.byteLength(text) > inventory.limits.reusable_max_bytes) {
      errors.push(`${owner.workflow}: release workflow size limit exceeded`);
    }
    if (!isDeepStrictEqual(workflow.on, owner.triggers) || !isDeepStrictEqual(Object.keys(workflow.jobs ?? {}), owner.jobs)) {
      errors.push(`${owner.workflow}: unexpected release triggers or jobs`);
      return;
    }
    if (!isDeepStrictEqual(workflow.permissions, { contents: "read" })) errors.push(`${owner.workflow}: release permission default must be read only`);
    workflows.set(owner.workflow, workflow);
  }
  const builder = workflows.get(expected[0]);
  const bootstrap = builder.jobs["static-export"].steps?.find((step) => step.name === "Install the pinned Linux pnpm executable");
  const smoke = workflows.get(nightly);
  const browser = smoke.jobs["browser-smoke"];
  if (!isDeepStrictEqual(smoke.on, { schedule: [{ cron: "27 3 * * *" }], workflow_dispatch: null }) ||
      !browser || Object.hasOwn(browser, "permissions") || Object.hasOwn(browser, "if") || !isDeepStrictEqual((browser.steps ?? []).map((step) => step.run).filter(Boolean), [
        bootstrap?.run, "pnpm install --frozen-lockfile", "pnpm build",
        "pnpm exec playwright install --with-deps firefox webkit", "pnpm test:e2e:nightly",
      ])) {
    errors.push("nightly browsers require a read-only scheduled build and both engines");
  }
  checkWeeklyQuality(workflows.get(weekly), errors);
  checkScorecard(workflows.get(scorecard), errors);
  checkStaticRelease(expected, workflows, errors);
}

/** Require a caller that starts the builder and then the signer for public version tags only. */
function checkReleaseCaller(caller, builderPath, signerPath, errors) {
  if (!isDeepStrictEqual(caller.on, { push: { tags: ["v*.*.*"] } }) || !isDeepStrictEqual(caller.jobs, {
    "static-provenance": { if: PUBLIC_TAG, permissions: ATTESTING, uses: `./${builderPath}` },
    "static-signatures": {
      needs: "static-provenance", if: PUBLIC_TAG, permissions: SIGNING, uses: `./${signerPath}`,
      with: { "artifact-id": "${{ needs.static-provenance.outputs.artifact-id }}" },
    },
  })) {
    errors.push("only public version tags may call the static release signer");
  }
}

/** Require two builds without a permission of their own and the comparison that names the kept archive. */
function checkComparedBuilds({ "static-export": build, "compare-static": compare }, errors) {
  if (!isDeepStrictEqual(build?.strategy?.matrix, { build: ["candidate", "rebuild"] }) ||
      [build, compare].some((job) => Object.hasOwn(job, "permissions")) ||
      compare.needs !== "static-export" || compare.outputs?.["artifact-id"] !== "${{ steps.verified.outputs.artifact-id }}") {
    errors.push("static releases require two read-only builds followed by comparison");
  }
}

/** Require two compared builds, one job that only attests them and a separate workflow for the signatures. */
function checkStaticRelease([builderPath, callerPath, signerPath], workflows, errors) {
  checkReleaseCaller(workflows.get(callerPath), builderPath, signerPath, errors);
  const jobs = workflows.get(builderPath).jobs;
  checkComparedBuilds(jobs, errors);
  const attest = jobs["attest-static"];
  if (attest.needs !== "compare-static" || attest.if !== PUBLIC_TAG || !isDeepStrictEqual(attest.permissions, ATTESTING)) {
    errors.push("static attestation must require a successful comparison and public version tag");
  }
  const sign = workflows.get(signerPath).jobs["sign-static"];
  if (sign.if !== PUBLIC_TAG || !isDeepStrictEqual(sign.permissions, SIGNING)) {
    errors.push("static signing must require a public version tag and no permission to attest");
  }
  checkSigningActions("attestation", attest, "actions/attest", errors);
  checkSigningActions("signing", sign, "sigstore/gh-action-sigstore-python", errors);
}

/** Allow a job with an identity token its one signing action between the download and the upload. */
function checkSigningActions(name, job, action, errors) {
  const actions = (job.steps ?? []).filter((step) => step.uses).map((step) => step.uses.split("@")[0]);
  if (!isDeepStrictEqual(actions, ["step-security/harden-runner", "actions/download-artifact", action, "actions/upload-artifact"])) {
    errors.push(`static ${name} job has unexpected actions`);
  }
}

/** Require one pinned backend SHA, real-backend runs on non-Dependabot same-repo PRs, and fallback on fork/Dependabot PRs. */
function checkBackendQualification(categoryWorkflows, errors) {
  const unit = categoryWorkflows.get(".github/workflows/ci-unit-quality.yml").jobs["unit-coverage"];
  const product = categoryWorkflows.get(".github/workflows/ci-product-validation.yml").jobs;
  const regression = product["browser-regression"];
  const native = product["browser-native"];
  checkShards(unit, product, errors);
  const unitSteps = unit.steps;
  const productSteps = [...regression.steps, ...native.steps];
  const refs = [...unitSteps, ...productSteps]
    .filter((step) => step.with !== undefined && step.with.repository === "anulum/fluctara")
    .map((step) => String(step.with.ref));
  if (refs.length !== 3 || refs.some((ref) => !COMMIT_SHA.test(ref)) || new Set(refs).size !== 1) {
    errors.push("backend qualification checkouts must share one full 40-character commit SHA");
  }
  const fallback = productSteps.find((step) => typeof step.run === "string" && step.run.includes("--grep-invert"));
  if (!fallback || fallback.if !== UNAUTHORISED_PULL_REQUEST_EVENT) {
    errors.push(".github/workflows/ci-product-validation.yml: pull-request fallback must run only on fork and Dependabot pull requests");
  }
  const firstBackend = regression.steps.findIndex((step) => step.with?.repository === "anulum/fluctara");
  const realSteps = regression.steps.slice(firstBackend).filter((step) => step !== fallback);
  if (native.if !== AUTHORISED_BACKEND_EVENT || realSteps.some((step) => step.if !== AUTHORISED_BACKEND_EVENT)) {
    errors.push("real-backend browser steps must run on push and non-Dependabot same-repository pull requests");
  }
}

/** Validate the two independent partitions and the single gated export used by both browser jobs. */
function checkShards(unit, product, errors) {
  const native = product["browser-native"];
  for (const [job, shard] of [[unit, ["main", "specialised"]], [native, Object.keys(NATIVE_SUITES)]]) {
    if (!isDeepStrictEqual(job.strategy, { "fail-fast": false, matrix: { shard } })) {
      errors.push("shard matrix must preserve every runner and collect every failure");
    }
  }
  const coverage = unit.steps.filter((step) => step.run === "xvfb-run --auto-servernum pnpm test:cov");
  if (coverage.length !== 1 || coverage[0].env.FLUCTARA_COVERAGE_SHARD !== "${{ matrix.shard }}" ||
      coverage[0].if !== undefined || unit.if !== undefined) {
    errors.push("coverage shard must run unconditionally with its matrix selection");
  }
  for (const job of [product["browser-regression"], native]) {
    const download = job.steps.findIndex((step) => step.with?.["artifact-ids"] === "${{ needs.web-export.outputs.archive }}");
    const verify = job.steps.findIndex((step) => step.env?.DIGEST === "${{ needs.web-export.outputs.digest }}" &&
      step.run.includes("sha256sum --check --strict"));
    if (job.needs !== "web-export" || download < 0 || verify <= download) {
      errors.push("browser runners must download and verify the gated export");
    }
  }
  const actual = native.steps.flatMap((step) =>
    [...String(step.run).matchAll(/pnpm (test:e2e:[\w-]+|bench:[\w-]+)/g)].map(([, command]) => [command, step.if]));
  const expected = Object.entries(NATIVE_SUITES).flatMap(([name, suites]) =>
    suites.map((suite) => [`test:e2e:${suite}-real`, `matrix.shard == '${name}'`]));
  for (const measure of ["signal-visuals", "signal-routing"]) {
    expected.push([`bench:${measure}`, "matrix.shard == 'signals' && github.event_name == 'push'"]);
  }
  if (!isDeepStrictEqual(actual.sort(), expected.sort())) {
    errors.push("native suite inventory must match the assigned shards and push-only benchmarks");
  }
}

/**
 * Check the distributed CI workflows against the versioned inventory.
 *
 * Proves that the coordinator only calls reusable workflows and holds one required
 * gate that fails closed over every category; that every executable job is owned by
 * exactly one reusable workflow with no cross-category dependency; that reusable
 * workflows expose only `workflow_call` with read-only permission; that actions are
 * pinned to full commit SHAs; and that file sizes stay within the recorded limits.
 *
 * @param root Repository root to audit.
 * @param inventory Ownership inventory; read from the repository when omitted.
 * @returns Deterministic violation messages; empty when the contract holds.
 */
export function auditWorkflows(root = projectRoot, inventory = loadInventory(root)) {
  const errors = [];
  if (inventory.schema !== "fluctara-app.ci-workflow-inventory.v1" || inventory.schema_version !== 1) {
    errors.push("CI workflow inventory schema is unsupported");
    return errors;
  }
  const { limits, categories } = inventory;
  if (categories.length > limits.max_reusable_workflows) errors.push("reusable workflow count exceeds the inventory limit");
  const categoryIds = categories.map((category) => category.id);
  if (new Set(categoryIds).size !== categoryIds.length) errors.push("category identifiers must be unique");
  for (const category of categories) {
    if (!Number.isInteger(category.taxonomy_category) || category.taxonomy_category < 1 || category.taxonomy_category > 11) {
      errors.push(`category ${category.id} has an invalid taxonomy category`);
    }
  }

  const expectedFiles = new Set([inventory.coordinator, ...categories.map((category) => category.workflow),
    ...inventory.standalone_workflows.map((owner) => owner.workflow)]);
  const physicalFiles = new Set(
    readdirSync(join(root, ".github/workflows")).filter((name) => /\.ya?ml$/.test(name)).map((name) => `.github/workflows/${name}`),
  );
  if (expectedFiles.size !== physicalFiles.size || [...expectedFiles].some((path) => !physicalFiles.has(path))) {
    errors.push("physical workflows do not match the versioned inventory");
    return errors;
  }

  checkStandaloneWorkflows(root, inventory, errors);
  const coordinatorFile = readWorkflow(root, inventory.coordinator);
  const coordinator = coordinatorFile.workflow;
  if (coordinatorFile.text.split("\n").length > limits.coordinator_max_lines) errors.push("coordinator line limit exceeded");
  if (Buffer.byteLength(coordinatorFile.text) > limits.coordinator_max_bytes) errors.push("coordinator byte limit exceeded");
  if (Object.keys(coordinator).some((key) => !COORDINATOR_KEYS.has(key))) errors.push("coordinator contains policy outside its allowed surface");
  if (JSON.stringify(coordinator.permissions) !== JSON.stringify({ contents: "read" })) errors.push("coordinator must keep read-only contents permission");
  if (JSON.stringify(Object.keys(coordinator.on ?? {})) !== JSON.stringify(inventory.coordinator_triggers)) {
    errors.push("coordinator triggers differ from the inventory");
  }
  const coordinatorJobs = coordinator.jobs ?? {};
  const expectedCoordinatorJobs = [...categoryIds, inventory.required_gate].sort();
  if (JSON.stringify(Object.keys(coordinatorJobs).sort()) !== JSON.stringify(expectedCoordinatorJobs)) {
    errors.push("coordinator jobs differ from the category calls plus the required gate");
  }
  checkPins(inventory.coordinator, coordinator, errors);

  const owners = new Map();
  const categoryWorkflows = new Map();
  for (const category of categories) {
    const { text, workflow } = readWorkflow(root, category.workflow);
    categoryWorkflows.set(category.workflow, workflow);
    if (text.split("\n").length > limits.reusable_max_lines) errors.push(`${category.workflow}: line limit exceeded`);
    if (Buffer.byteLength(text) > limits.reusable_max_bytes) errors.push(`${category.workflow}: byte limit exceeded`);
    if (JSON.stringify(Object.keys(workflow.on ?? {})) !== JSON.stringify(["workflow_call"])) {
      errors.push(`${category.workflow}: reusable workflow must expose only workflow_call`);
    }
    if (JSON.stringify(workflow.permissions) !== JSON.stringify({ contents: "read" })) {
      errors.push(`${category.workflow}: reusable workflow must keep read-only contents permission`);
    }
    const jobs = workflow.jobs ?? {};
    if (JSON.stringify(Object.keys(jobs)) !== JSON.stringify(category.jobs)) {
      errors.push(`${category.workflow}: job order or ownership differs from the inventory`);
    }
    for (const [jobId, job] of Object.entries(jobs)) {
      if (owners.has(jobId)) errors.push(`job ${jobId} is owned by more than one workflow`);
      owners.set(jobId, category.id);
      const external = needsOf(job).filter((name) => !category.jobs.includes(name));
      if (external.length) errors.push(`${category.workflow}: job ${jobId} depends across categories on ${external.join(", ")}`);
    }
    const caller = coordinatorJobs[category.id];
    if (!caller) {
      errors.push(`coordinator is missing the call for ${category.id}`);
    } else {
      if (Object.keys(caller).some((key) => !CALLER_KEYS.has(key))) errors.push(`coordinator call ${category.id} contains executable steps`);
      if (caller.uses !== `./${category.workflow}`) errors.push(`coordinator call ${category.id} targets another workflow`);
      if (JSON.stringify(needsOf(caller)) !== JSON.stringify(category.caller_needs)) errors.push(`coordinator call ${category.id} has incorrect dependencies`);
    }
    checkPins(category.workflow, workflow, errors);
  }
  const declared = categories.flatMap((category) => category.jobs);
  if (JSON.stringify([...declared].sort()) !== JSON.stringify([...inventory.job_order].sort()) || declared.length !== inventory.job_order.length) {
    errors.push("distributed job inventory is incomplete or duplicated");
  }

  const gate = coordinatorJobs[inventory.required_gate];
  if (!gate) {
    errors.push("coordinator is missing the required gate");
  } else {
    if (JSON.stringify(needsOf(gate)) !== JSON.stringify(categoryIds)) errors.push("required gate does not aggregate every category exactly once");
    if (gate.if !== "always()") errors.push("required gate must run with if: always()");
    if (gate.name !== inventory.required_gate_check_name) errors.push("required gate check name changed");
    const script = (gate.steps ?? []).map((step) => `${step.run ?? ""} ${JSON.stringify(step.env ?? {})}`).join("\n");
    if (!script.includes("toJSON(needs)") || !script.includes('value["result"] != "success"') || !script.includes(`=== ${categoryIds.length}`)) {
      errors.push("required gate does not fail closed over every category result");
    }
  }
  if (errors.length === 0) {
    checkBackendQualification(categoryWorkflows, errors);
    checkStepOwnership(inventory, categoryWorkflows, errors);
  }
  return errors;
}

/**
 * Run the audit and report the result.
 *
 * @param root Repository root to audit.
 * @param write Receives each output line.
 * @returns Process exit status: 0 when the contract holds, otherwise 1.
 */
export function main(root = projectRoot, write = (line) => console.log(line)) {
  const errors = auditWorkflows(root);
  for (const error of errors) write(error);
  if (errors.length) return 1;
  const inventory = loadInventory(root);
  write(`CI workflow modularity passed: ${inventory.categories.length} reusable categories, ${inventory.job_order.length} exclusively owned jobs, stable required gate "${inventory.required_gate_check_name}"`);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main();
}
