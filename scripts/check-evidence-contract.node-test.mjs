// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for cross-repository evidence contract verifier

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import {
  main,
  runBackendEvidenceVerifier,
  verifyAppEvidenceContract,
} from "./check-evidence-contract.mjs";

const VALID_CONTRACT = {
  schema: "fluctara.evidence-contract.v1",
  classes: [
    "astronomy",
    "mathematics",
    "established_science",
    "history",
    "contested_research",
    "cultural_tradition",
    "esoteric_tradition",
  ],
  labels: {
    astronomy: "Astronomy",
    mathematics: "Mathematics",
    established_science: "Established science",
    history: "History",
    contested_research: "Contested research",
    cultural_tradition: "Cultural tradition",
    esoteric_tradition: "Esoteric tradition",
  },
  stage_mapping: {
    cultural: "cultural_tradition",
    speculative: "contested_research",
    exploratory: "contested_research",
    measured: "contested_research",
    analysed: "contested_research",
    replicated: "established_science",
    product_supported: "established_science",
  },
};

function setupTempApp(contract, pillSource) {
  const dir = mkdtempSync(join(tmpdir(), "ev-contract-"));
  mkdirSync(join(dir, "config"), { recursive: true });
  mkdirSync(join(dir, "src", "components"), { recursive: true });
  if (contract !== null) {
    writeFileSync(
      join(dir, "config", "evidence-contract.json"),
      typeof contract === "string" ? contract : JSON.stringify(contract, null, 2),
    );
  }
  if (pillSource !== null) {
    writeFileSync(join(dir, "src", "components", "EvidencePill.tsx"), pillSource);
  }
  return dir;
}

test("passes on valid contract + EvidencePill import and invokes real backend verifier helper", () => {
  const app = setupTempApp(VALID_CONTRACT, "import c from \"../../config/evidence-contract.json\";");
  const backend = mkdtempSync(join(tmpdir(), "ev-be-"));
  mkdirSync(join(backend, "tools"), { recursive: true });
  const stubScript = join(backend, "tools", "check_evidence_contract.py");
  writeFileSync(stubScript, "import sys; print(\"PASS\"); sys.exit(0)\n");
  try {
    assert.deepEqual(verifyAppEvidenceContract({ appRoot: app, backendRoot: backend }), []);
    const direct = runBackendEvidenceVerifier(stubScript, backend, app);
    assert.equal(direct.status, 0);

    const failErrors = verifyAppEvidenceContract({
      appRoot: app,
      backendRoot: backend,
      runBackendVerifier: () => ({ status: 1, stdout: "", stderr: "drift detected" }),
    });
    assert.equal(failErrors.length, 1);
    assert.match(failErrors[0], /drift detected/);

    const stdoutFail = verifyAppEvidenceContract({
      appRoot: app,
      backendRoot: backend,
      runBackendVerifier: () => ({ status: 1, stdout: "stdout failure", stderr: "" }),
    });
    assert.match(stdoutFail[0], /stdout failure/);

    const fallbackFail = verifyAppEvidenceContract({
      appRoot: app,
      backendRoot: backend,
      runBackendVerifier: () => ({ status: 1, stdout: "", stderr: "" }),
    });
    assert.match(fallbackFail[0], /non-zero exit/);
  } finally {
    rmSync(app, { recursive: true, force: true });
    rmSync(backend, { recursive: true, force: true });
  }
});

test("fails closed on missing/invalid JSON, missing labels, or detached EvidencePill", () => {
  const missing = setupTempApp(null, null);
  const badJson = setupTempApp("{broken", null);
  const badSchema = setupTempApp({ schema: "wrong", classes: [] }, null);
  const missingLabel = setupTempApp(
    { ...VALID_CONTRACT, labels: { ...VALID_CONTRACT.labels, history: " " } },
    "export const X = 1;",
  );
  try {
    assert.match(verifyAppEvidenceContract({ appRoot: missing, backendRoot: "/nonexistent" })[0], /Missing app/);
    assert.match(verifyAppEvidenceContract({ appRoot: badJson, backendRoot: "/nonexistent" })[0], /Invalid JSON/);
    const schemaErrs = verifyAppEvidenceContract({ appRoot: badSchema, backendRoot: "/nonexistent" });
    assert.equal(schemaErrs.length, 2);
    const labelErrs = verifyAppEvidenceContract({ appRoot: missingLabel, backendRoot: "/nonexistent" });
    assert.equal(labelErrs.length, 3);
    assert.match(labelErrs[0], /missing a display label/);
    assert.match(labelErrs[1], /canonical contract digest mismatch/);
    assert.match(labelErrs[2], /must import config\/evidence-contract\.json/);
  } finally {
    rmSync(missing, { recursive: true, force: true });
    rmSync(badJson, { recursive: true, force: true });
    rmSync(badSchema, { recursive: true, force: true });
    rmSync(missingLabel, { recursive: true, force: true });
  }
});

test("CLI main returns 0 on valid repo, 1 on errors, and direct script invocation succeeds", () => {
  const logs = [];
  const errs = [];
  const io = { log: (m) => logs.push(m), error: (m) => errs.push(m) };
  assert.equal(main({ backendRoot: "/nonexistent" }, io), 0);
  assert.equal(logs.length, 1);
  assert.equal(main({ appRoot: "/nonexistent", backendRoot: "/nonexistent" }, io), 1);
  assert.equal(errs.length, 1);

  const cli = spawnSync("node", [resolve("scripts/check-evidence-contract.mjs")], {
    encoding: "utf8",
  });
  assert.equal(cli.status, 0);
});

test("isolated app checkout fails closed on single-label drift without sibling backend", () => {
  const drifted = setupTempApp(
    {
      ...VALID_CONTRACT,
      labels: { ...VALID_CONTRACT.labels, cultural_tradition: "Cultural lore (drifted)" },
    },
    'import c from "../../config/evidence-contract.json";',
  );
  try {
    const errors = verifyAppEvidenceContract({ appRoot: drifted, backendRoot: "/nonexistent" });
    assert.equal(errors.length, 1);
    assert.match(errors[0], /canonical contract digest mismatch/);
    assert.equal(main({ appRoot: drifted, backendRoot: "/nonexistent" }, { log: () => {}, error: () => {} }), 1);
  } finally {
    rmSync(drifted, { recursive: true, force: true });
  }
});
