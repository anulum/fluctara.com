// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Calibration of the CI command parity audit
//
// Each case copies the repository's real package.json, workflows, command inventory and
// named test configurations into a temporary root, breaks one rule and requires the audit
// to name it. The unmodified copy must pass, so a clean run of the repository is evidence.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { auditCommands, INVENTORY_PATH, loadInventory, main, preflightCommands, reachedScripts } from "./audit-ci-command-parity.mjs";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DOCUMENTATION = ".github/workflows/ci-documentation.yml";

/** Copy everything the audit reads into a temporary repository root. */
function candidate() {
  const root = mkdtempSync(join(tmpdir(), "fluctara-ci-commands-"));
  mkdirSync(join(root, "config"));
  cpSync(join(projectRoot, "package.json"), join(root, "package.json"));
  cpSync(join(projectRoot, INVENTORY_PATH), join(root, INVENTORY_PATH));
  cpSync(join(projectRoot, ".github/workflows"), join(root, ".github/workflows"), { recursive: true });
  cpSync(join(projectRoot, "config/test"), join(root, "config/test"), { recursive: true });
  for (const directory of ["scripts", "tests"]) {
    for (const name of readdirSync(join(projectRoot, directory), { recursive: true })) {
      if (name.endsWith(".node-test.mjs")) cpSync(join(projectRoot, directory, name), join(root, directory, name));
    }
  }
  return root;
}

/** Replace text in one copied file, requiring exactly one match. */
function edit(root, path, before, after) {
  const file = join(root, path);
  const text = readFileSync(file, "utf8");
  assert.equal(text.split(before).length - 1, 1, `${path} must contain the edited text exactly once`);
  writeFileSync(file, text.replace(before, after));
}

/** Rewrite a copied JSON file through a mutation callback. */
function jsonEdit(root, path, mutate) {
  const file = join(root, path);
  const value = JSON.parse(readFileSync(file, "utf8"));
  mutate(value);
  writeFileSync(file, JSON.stringify(value));
}

/** Run the audit on a broken copy and require every expected message among its errors. */
function expectViolations(breakCopy, ...expected) {
  const root = candidate();
  try {
    breakCopy(root);
    const errors = auditCommands(root);
    for (const message of expected) {
      assert.ok(errors.some((error) => message.test(error)), `expected ${message} in ${JSON.stringify(errors)}`);
    }
    return errors;
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("the repository and an unmodified copy satisfy the contract", (context) => {
  assert.deepEqual(auditCommands(), []);
  const printed = context.mock.method(console, "log", () => undefined);
  assert.equal(main(), 0);
  assert.match(String(printed.mock.calls[0].arguments[0]), /CI command parity passed: preflight's \d+ commands all run in CI/);
  printed.mock.restore();
  const root = candidate();
  try {
    assert.deepEqual(auditCommands(root), []);
    const lines = [];
    assert.equal(main(root, (line) => lines.push(line)), 0);
    assert.equal(lines.length, 1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("preflight runs the gates CI runs that a checkout can run, including the Python tools", () => {
  const { scripts } = JSON.parse(readFileSync(join(projectRoot, "package.json"), "utf8"));
  const preflight = preflightCommands(scripts.preflight);
  for (const command of ["pnpm audit:python", "pnpm reuse:lint", "pnpm ci:commands", "pnpm ci:commands:test", "pnpm suites:test", "pnpm robots:test", "pnpm web:headers:test"]) {
    assert.ok(preflight.includes(command), `${command} must run in preflight`);
  }
  assert.equal(scripts["reuse:lint"], "reuse lint");
  assert.ok(reachedScripts(scripts, ["preflight"]).has("build:config:test"), "test:cov runs the build configuration proof");
  assert.deepEqual(reachedScripts(scripts, ["not-a-script"]), new Set());
});

test("an unsupported inventory schema stops the audit", () => {
  const root = candidate();
  try {
    assert.deepEqual(auditCommands(root, { ...loadInventory(root), schema: "fluctara-app.ci-command-parity.v0" }), [
      "CI command inventory schema is unsupported",
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("every recorded exception carries a reason", () => {
  expectViolations(
    (root) => jsonEdit(root, INVENTORY_PATH, (inventory) => {
      inventory.ci_only["pnpm test:e2e:arsis-real"] = " ";
      inventory.manual.dev = 42;
    }),
    /^CI-only command pnpm test:e2e:arsis-real has no reason$/,
    /^manual script dev has no reason$/,
  );
});

test("a package.json without a preflight script is reported", () => {
  const errors = expectViolations(
    (root) => jsonEdit(root, "package.json", (manifest) => delete manifest.scripts.preflight),
    /^package\.json has no preflight script$/,
  );
  assert.equal(errors.length, 1);
});

test("preflight chains pnpm commands with && alone", () => {
  expectViolations(
    (root) => jsonEdit(root, "package.json", (manifest) => {
      manifest.scripts.preflight = manifest.scripts.preflight.replace("pnpm audit && pnpm audit:python", "pnpm audit; pnpm audit:python");
    }),
    /^preflight must chain pnpm commands with && alone: pnpm audit; pnpm audit:python$/,
  );
  expectViolations(
    (root) => jsonEdit(root, "package.json", (manifest) => {
      manifest.scripts.preflight = `node scripts/run-suites.mjs lint && ${manifest.scripts.preflight}`;
    }),
    /^preflight must chain pnpm commands with && alone: node scripts\/run-suites\.mjs lint$/,
  );
});

test("a preflight command that no CI step runs is reported", () => {
  expectViolations(
    (root) => jsonEdit(root, "package.json", (manifest) => {
      manifest.scripts.preflight += " && pnpm robots:test --test-reporter=dot";
    }),
    /^preflight runs "pnpm robots:test --test-reporter=dot", which no CI step runs$/,
  );
});

test("a CI command that preflight does not run is reported", () => {
  expectViolations(
    (root) => jsonEdit(root, "package.json", (manifest) => {
      manifest.scripts.preflight = manifest.scripts.preflight.replace(" && pnpm suites:test", "");
    }),
    /^CI runs "pnpm suites:test", which pnpm preflight does not run; add it to preflight or record why it is CI-only$/,
  );
  expectViolations(
    (root) => edit(root, DOCUMENTATION, "run: pnpm docs:check --self-test\n", "run: pnpm docs:check --self-test --strict\n"),
    /^CI runs "pnpm docs:check --self-test --strict", which pnpm preflight does not run/,
    /^preflight runs "pnpm docs:check --self-test", which no CI step runs$/,
  );
});

test("a CI command preflight reaches only through another script loses that cover when the path goes", () => {
  expectViolations(
    (root) => jsonEdit(root, "package.json", (manifest) => {
      manifest.scripts["test:cov"] = manifest.scripts["test:cov"].replace(" build:config:test", "");
    }),
    /^CI runs "pnpm build:config:test", which pnpm preflight does not run/,
  );
});

test("stale and contradictory inventory entries are reported", () => {
  expectViolations(
    (root) => jsonEdit(root, INVENTORY_PATH, (inventory) => {
      inventory.setup.push("pnpm install --offline");
      inventory.ci_only["pnpm test:e2e:retired-real"] = "Retired suite.";
      inventory.ci_only["pnpm lint"] = "Recorded by mistake.";
    }),
    /^setup command "pnpm install --offline" is not run by any CI step$/,
    /^CI-only command "pnpm test:e2e:retired-real" is not run by any CI step$/,
    /^CI-only command "pnpm lint" is also run by preflight$/,
  );
});

test("every package script is reached from preflight or CI or recorded as manual", () => {
  expectViolations(
    (root) => {
      jsonEdit(root, "package.json", (manifest) => {
        manifest.scripts["bench:orphan"] = "node benchmarks/orphan.mjs";
      });
      jsonEdit(root, INVENTORY_PATH, (inventory) => {
        inventory.manual["serve:retired"] = "Retired server.";
        inventory.manual.lint = "Recorded by mistake.";
      });
    },
    /^package script bench:orphan runs neither in CI nor in preflight; enrol it or record why it is manual$/,
    /^manual script serve:retired is not a package script$/,
    /^manual script lint is run by CI or preflight$/,
  );
});

test("a named suite must live under config/test and match a package command exactly", () => {
  expectViolations(
    (root) => {
      writeFileSync(join(root, "playwright.extra.config.ts"), "export default {};\n");
      edit(root, "package.json", "config/test/playwright.nightly.config.ts", "playwright.nightly.config.ts");
    },
    /^playwright\.extra\.config\.ts belongs in config\/test$/,
    /^config\/test\/playwright\.nightly\.config\.ts is not the configuration of any package script$/,
    /^package script selects missing suite playwright\.nightly\.config\.ts$/,
  );
});

test("a Node test file that no package script names is reported", () => {
  expectViolations(
    (root) => {
      writeFileSync(join(root, "scripts/orphan.node-test.mjs"), "");
      writeFileSync(join(root, "tests/e2e/orphan.node-test.mjs"), "");
    },
    /^scripts\/orphan\.node-test\.mjs is not run by any package script$/,
    /^tests\/e2e\/orphan\.node-test\.mjs is not run by any package script$/,
  );
});

test("workflow settings that let a failing command pass, and unreadable invocations, are reported", () => {
  const workflow = [
    "name: Masked",
    "on:",
    "  workflow_call: {}",
    "defaults:",
    "  run:",
    "    shell: sh",
    "jobs:",
    "  masked:",
    "    runs-on: ubuntu-latest",
    "    continue-on-error: true",
    "    defaults:",
    "      run:",
    "        shell: sh",
    "    steps:",
    "      - continue-on-error: true",
    "        shell: sh",
    "        run: pnpm lint || true",
    "      - run: set +e",
    "      - run: |",
    "          echo ready",
    "          CI=1 pnpm lint",
    '      - run: "pnpm lint || :"',
    "      - run: pnpm lint | tee lint.log",
    "      - uses: ./.github/workflows/ci.yml",
    "  directed:",
    "    runs-on: ubuntu-latest",
    "    defaults:",
    "      run:",
    "        working-directory: backend",
    "    steps:",
    "      - run: pnpm lint",
    "  empty:",
    "    runs-on: ubuntu-latest",
    "    defaults: {}",
    "",
  ].join("\n");
  const errors = expectViolations(
    (root) => {
      writeFileSync(join(root, ".github/workflows/masked.yml"), workflow);
      writeFileSync(join(root, ".github/workflows/no-jobs.yml"), "name: No jobs\non:\n  workflow_call: {}\n");
    },
    /^\.github\/workflows\/masked\.yml: workflow defaults override the step shell$/,
    /^\.github\/workflows\/masked\.yml: job masked continues on error$/,
    /^\.github\/workflows\/masked\.yml: job masked overrides the step shell$/,
    /^\.github\/workflows\/masked\.yml: job masked step 1 continues on error$/,
    /^\.github\/workflows\/masked\.yml: job masked step 1 overrides the shell$/,
    /^\.github\/workflows\/masked\.yml: job masked step 1 masks a failing command$/,
    /^\.github\/workflows\/masked\.yml: job masked step 2 masks a failing command$/,
    /^\.github\/workflows\/masked\.yml: job masked step 3 invokes pnpm in a form the audit cannot read: CI=1 pnpm lint$/,
    /^\.github\/workflows\/masked\.yml: job masked step 4 masks a failing command$/,
    /^\.github\/workflows\/masked\.yml: job masked step 5 pipes a pnpm command, which hides its exit status without pipefail$/,
  );
  assert.equal(errors.some((error) => / job (?:directed|empty) /.test(error)), false);
});

test("the command reports every violation and fails", () => {
  const root = candidate();
  try {
    jsonEdit(root, "package.json", (manifest) => {
      manifest.scripts["bench:orphan"] = "node benchmarks/orphan.mjs";
    });
    const lines = [];
    assert.equal(main(root, (line) => lines.push(line)), 1);
    assert.deepEqual(lines, ["package script bench:orphan runs neither in CI nor in preflight; enrol it or record why it is manual"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the CLI entry point audits the repository and stays silent on import", () => {
  const script = join(projectRoot, "scripts/audit-ci-command-parity.mjs");
  const run = spawnSync(process.execPath, [script], { cwd: projectRoot, encoding: "utf8", timeout: 600_000 });
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /CI command parity passed:/);

  const imported = spawnSync(process.execPath, ["--input-type=module", "-e", `await import(${JSON.stringify(script)});`], {
    cwd: projectRoot,
    encoding: "utf8",
    timeout: 600_000,
  });
  assert.equal(imported.status, 0, imported.stderr);
  assert.equal(imported.stdout, "");
});
