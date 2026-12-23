// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — CI command parity audit
//
// `pnpm preflight` promises to run what CI runs. This audit proves it from the files:
// every preflight command runs in a CI step; every pnpm command of a CI step is in
// preflight, reached through a script preflight runs, or recorded as setup or as CI-only
// with a reason; every package script is reached from preflight or CI or recorded as
// manual with a reason; every named Playwright and Vitest configuration and every
// `*.node-test.mjs` file belongs to a script; and no workflow lets a failing command pass. Steps without a `shell` run as
// `bash -e`: the first failing command stops the step, but only the last command of a
// pipe decides its status, so a pnpm command is never piped.

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Versioned command inventory, relative to the repository root. */
export const INVENTORY_PATH = "config/ci-command-parity.json";

const SCHEMA = "fluctara-app.ci-command-parity.v1";
const INVOCATION = /(?:^|[\s;&|(])pnpm\s/;
const SCRIPT_CALL = /(?:^|[\s;&|(])pnpm\s+(?:run\s+)?([^\s;&|)]+)/g;
const SUITE_RUNNER = /node\s+scripts\/run-suites\.mjs((?:\s+[^\s;&|]+)+)/g;
const NAMED_CONFIG = /^(?:playwright|vitest)\..+\.config\.(?:ts|mjs|js)$/;
const MASKED_FAILURE = /\|\|\s*(?:true|:)(?=\s|;|$)|\bset\s+\+e\b/m;
const PIPE = /(?:^|[^|])\|(?!\|)/;

/**
 * Read the versioned command inventory.
 *
 * @param root Repository root containing {@link INVENTORY_PATH}.
 * @returns The parsed inventory.
 */
export function loadInventory(root = projectRoot) {
  return JSON.parse(readFileSync(join(root, INVENTORY_PATH), "utf8"));
}

/** Collapse runs of whitespace so the same command always compares equal. */
function normalise(command) {
  return command.trim().replace(/\s+/g, " ");
}

/**
 * Split the `preflight` package script into its commands.
 *
 * @param preflight The script text.
 * @returns Its commands in order, whitespace normalised.
 */
export function preflightCommands(preflight) {
  return preflight.split(" && ").map(normalise);
}

/**
 * Return every package script reached from `roots`: through `pnpm <script>` or
 * `pnpm run <script>` in a script, through the arguments of `scripts/run-suites.mjs`,
 * and through the `pre` and `post` hooks pnpm runs around a script.
 *
 * @param scripts The `scripts` of package.json.
 * @param roots Script names to start from; names that are not scripts are ignored.
 * @returns The reached script names, the roots included.
 */
export function reachedScripts(scripts, roots) {
  const reached = new Set();
  const pending = roots.filter((name) => Object.hasOwn(scripts, name));
  while (pending.length) {
    const name = pending.pop();
    if (reached.has(name)) continue;
    reached.add(name);
    const body = scripts[name];
    const called = [...body.matchAll(SCRIPT_CALL)].map((match) => match[1]);
    for (const match of body.matchAll(SUITE_RUNNER)) called.push(...match[1].trim().split(/\s+/));
    called.push(`pre${name}`, `post${name}`);
    pending.push(...called.filter((next) => Object.hasOwn(scripts, next)));
  }
  return reached;
}

/** Whether a workflow or job sets a default shell, which may not stop at the first failure as the default `bash -e` does. */
function overridesShell(holder) {
  const run = holder.defaults?.run;
  return run !== undefined && Object.hasOwn(run, "shell");
}

/**
 * Read every workflow's pnpm commands and the settings that would let a failure pass.
 *
 * A line counts as a command when it starts with `pnpm`, after one of the inventory's
 * wrappers. A line that invokes pnpm any other way is reported, so no command hides.
 *
 * @param root Repository root.
 * @param wrappers Command prefixes that run the command they precede, e.g. `xvfb-run`.
 * @returns The commands and the violations found while reading.
 */
export function readWorkflows(root, wrappers) {
  const commands = new Set();
  const errors = [];
  const directory = join(root, ".github/workflows");
  for (const file of readdirSync(directory).filter((name) => /\.ya?ml$/.test(name)).sort()) {
    const path = `.github/workflows/${file}`;
    const workflow = parse(readFileSync(join(directory, file), "utf8"), { version: "1.2" });
    if (overridesShell(workflow)) errors.push(`${path}: workflow defaults override the step shell`);
    for (const [jobId, job] of Object.entries(workflow.jobs ?? {})) {
      if (job["continue-on-error"]) errors.push(`${path}: job ${jobId} continues on error`);
      if (overridesShell(job)) errors.push(`${path}: job ${jobId} overrides the step shell`);
      for (const [index, step] of (job.steps ?? []).entries()) {
        const where = `${path}: job ${jobId} step ${index + 1}`;
        if (step["continue-on-error"]) errors.push(`${where} continues on error`);
        if (Object.hasOwn(step, "shell")) errors.push(`${where} overrides the shell`);
        if (typeof step.run !== "string") continue;
        if (MASKED_FAILURE.test(step.run)) errors.push(`${where} masks a failing command`);
        for (const raw of step.run.split("\n")) {
          let line = normalise(raw);
          const wrapper = wrappers.find((prefix) => line.startsWith(`${prefix} `));
          if (wrapper) line = line.slice(wrapper.length + 1);
          if (line.startsWith("pnpm ")) {
            commands.add(line);
            if (PIPE.test(line)) errors.push(`${where} pipes a pnpm command, which hides its exit status without pipefail`);
          } else if (INVOCATION.test(line)) errors.push(`${where} invokes pnpm in a form the audit cannot read: ${line}`);
        }
      }
    }
  }
  return {
    /** Every distinct pnpm command a workflow step runs, wrappers removed. */
    commands,
    /** Violations: unreadable invocations and settings that let a failure pass. */
    errors,
  };
}

/**
 * Find test configurations and Node test files that no package script names.
 *
 * @param root Repository root.
 * @param scripts The `scripts` of package.json.
 * @returns One violation message per file.
 */
function orphanedFiles(root, scripts) {
  const bodies = Object.values(scripts).join("\n");
  const directory = "config/test";
  const configurations = readdirSync(root)
    .filter((name) => NAMED_CONFIG.test(name))
    .map((name) => `${name} belongs in ${directory}`);
  const suites = new Set(readdirSync(join(root, directory))
    .filter((name) => NAMED_CONFIG.test(name))
    .map((name) => `${directory}/${name}`));
  const selected = new Set(Array.from(
    bodies.matchAll(/--config[= ]((?:config\/test\/)?(?:playwright|vitest)\.\S+\.config\.(?:ts|mjs|js))(?=\s|$)/g),
    (match) => match[1],
  ));
  for (const path of suites) {
    if (!selected.has(path)) configurations.push(`${path} is not the configuration of any package script`);
  }
  for (const path of selected) {
    if (!suites.has(path)) configurations.push(`package script selects missing suite ${path}`);
  }
  const tests = ["scripts", "tests"]
    .flatMap((directory) => readdirSync(join(root, directory), { recursive: true }).map((name) => `${directory}/${name}`))
    .filter((name) => name.endsWith(".node-test.mjs") && !bodies.includes(name))
    .map((name) => `${name} is not run by any package script`);
  return [...configurations.sort(), ...tests.sort()];
}

/**
 * Check preflight, CI and the package scripts against the versioned inventory.
 *
 * @param root Repository root to audit.
 * @param inventory Command inventory; read from the repository when omitted.
 * @returns Deterministic violation messages; empty when the contract holds.
 */
export function auditCommands(root = projectRoot, inventory = loadInventory(root)) {
  if (inventory.schema !== SCHEMA) return ["CI command inventory schema is unsupported"];
  const errors = [];
  const { wrappers, setup, ci_only: ciOnly, manual } = inventory;
  for (const [kind, entries] of [["CI-only command", ciOnly], ["manual script", manual]]) {
    for (const [key, reason] of Object.entries(entries)) {
      if (typeof reason !== "string" || reason.trim() === "") errors.push(`${kind} ${key} has no reason`);
    }
  }
  const { scripts } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  if (typeof scripts.preflight !== "string") return [...errors, "package.json has no preflight script"];
  const preflight = preflightCommands(scripts.preflight);
  for (const command of preflight) {
    if (!command.startsWith("pnpm ") || /[;&|`]|\$\(/.test(command)) {
      errors.push(`preflight must chain pnpm commands with && alone: ${command}`);
    }
  }
  const workflows = readWorkflows(root, wrappers);
  errors.push(...workflows.errors);
  const ci = workflows.commands;
  const local = reachedScripts(scripts, ["preflight"]);
  for (const command of preflight) {
    if (!ci.has(command)) errors.push(`preflight runs "${command}", which no CI step runs`);
  }
  for (const command of [...ci].sort()) {
    if (setup.includes(command) || Object.hasOwn(ciOnly, command) || preflight.includes(command)) continue;
    const words = command.split(" ");
    if (words.length === 2 && local.has(words[1])) continue;
    errors.push(`CI runs "${command}", which pnpm preflight does not run; add it to preflight or record why it is CI-only`);
  }
  for (const command of setup) {
    if (!ci.has(command)) errors.push(`setup command "${command}" is not run by any CI step`);
  }
  for (const command of Object.keys(ciOnly)) {
    if (!ci.has(command)) errors.push(`CI-only command "${command}" is not run by any CI step`);
    if (preflight.includes(command)) errors.push(`CI-only command "${command}" is also run by preflight`);
  }
  const reached = reachedScripts(scripts, ["preflight", ...[...ci].map((command) => command.split(" ")[1])]);
  for (const name of Object.keys(scripts)) {
    if (!reached.has(name) && !Object.hasOwn(manual, name)) {
      errors.push(`package script ${name} runs neither in CI nor in preflight; enrol it or record why it is manual`);
    }
  }
  for (const name of Object.keys(manual)) {
    if (!Object.hasOwn(scripts, name)) errors.push(`manual script ${name} is not a package script`);
    else if (reached.has(name)) errors.push(`manual script ${name} is run by CI or preflight`);
  }
  errors.push(...orphanedFiles(root, scripts));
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
  const errors = auditCommands(root);
  for (const error of errors) write(error);
  if (errors.length) return 1;
  const inventory = loadInventory(root);
  const { scripts } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  write(
    `CI command parity passed: preflight's ${preflightCommands(scripts.preflight).length} commands all run in CI; ` +
      `${Object.keys(inventory.ci_only).length} CI-only commands and ${Object.keys(inventory.manual).length} manual scripts carry a reason`,
  );
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main();
}
