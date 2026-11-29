// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Cross-repository shared seven-class evidence contract verifier

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const DEFAULT_APP_ROOT = resolve(HERE, "..");
const DEFAULT_BACKEND_ROOT = resolve(DEFAULT_APP_ROOT, "..", "FLUCTARA");

/** Pinned canonical SHA-256 digest of the shared seven-class evidence contract. */
export const CANONICAL_EVIDENCE_CONTRACT_SHA256 =
  "6ec8f2c8de703665884f959b41b510f788bcff433414939cfa9c0e67e0158f4a";

function canonicaliseValue(value) {
  if (Array.isArray(value)) {
    return value.map(canonicaliseValue);
  }
  if (value !== null && typeof value === "object") {
    const sorted = {};
    for (const key of Object.keys(value).sort()) {
      sorted[key] = canonicaliseValue(value[key]);
    }
    return sorted;
  }
  return value;
}

/** Compute the canonical sorted-key JSON SHA-256 digest matching Python json.dumps(..., sort_keys=True). */
export function canonicalContractSha256(contract) {
  const payload = JSON.stringify(canonicaliseValue(contract));
  return createHash("sha256").update(payload, "utf8").digest("hex");
}

/** Invoke the sibling backend cross-repository evidence contract verifier when present. */
export function runBackendEvidenceVerifier(backendVerifier, backendRoot, appRoot) {
  return spawnSync(
    process.env.PYTHON || "python3",
    [backendVerifier, "--app", appRoot, "--require-app"],
    { cwd: backendRoot, encoding: "utf8" },
  );
}

/** Verify app evidence contract JSON against pinned canonical digest, EvidencePill, and sibling backend. */
export function verifyAppEvidenceContract(options = {}) {
  const appRoot = options.appRoot ?? DEFAULT_APP_ROOT;
  const backendRoot = options.backendRoot ?? DEFAULT_BACKEND_ROOT;
  const runBackendVerifier = options.runBackendVerifier ?? runBackendEvidenceVerifier;
  const errors = [];

  const contractPath = join(appRoot, "config", "evidence-contract.json");
  if (!existsSync(contractPath)) {
    return [`Missing app evidence contract: ${contractPath}`];
  }
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(contractPath, "utf8"));
  } catch (err) {
    return [`Invalid JSON in ${contractPath}: ${String(err)}`];
  }
  if (
    typeof parsed !== "object" ||
    parsed === null ||
    parsed.schema !== "fluctara.evidence-contract.v1" ||
    !Array.isArray(parsed.classes) ||
    parsed.classes.length !== 7 ||
    typeof parsed.labels !== "object" ||
    parsed.labels === null
  ) {
    errors.push(`${contractPath} must declare schema fluctara.evidence-contract.v1 and 7 classes`);
  } else {
    for (const cls of parsed.classes) {
      if (typeof parsed.labels[cls] !== "string" || parsed.labels[cls].trim().length === 0) {
        errors.push(`${contractPath} is missing a display label for class ${cls}`);
      }
    }
    const digest = canonicalContractSha256(parsed);
    if (digest !== CANONICAL_EVIDENCE_CONTRACT_SHA256) {
      errors.push(
        `${contractPath} canonical contract digest mismatch (got ${digest}, pinned ${CANONICAL_EVIDENCE_CONTRACT_SHA256})`,
      );
    }
  }

  const pillPath = join(appRoot, "src", "components", "EvidencePill.tsx");
  if (!existsSync(pillPath)) {
    errors.push(`Missing EvidencePill component: ${pillPath}`);
  } else {
    const pillSrc = readFileSync(pillPath, "utf8");
    if (!pillSrc.includes("evidence-contract.json")) {
      errors.push(`${pillPath} must import config/evidence-contract.json directly`);
    }
  }

  const backendVerifier = join(backendRoot, "tools", "check_evidence_contract.py");
  if (existsSync(backendVerifier)) {
    const res = runBackendVerifier(backendVerifier, backendRoot, appRoot);
    if (res.status !== 0) {
      errors.push(
        `Backend cross-repository contract check failed: ${(res.stderr || res.stdout || "non-zero exit").trim()}`,
      );
    }
  }
  return errors;
}

/** CLI entry point printing verification status and returning an exit code. */
export function main(options = {}, io = { log: console.log, error: console.error }) {
  const errors = verifyAppEvidenceContract(options);
  if (errors.length > 0) {
    for (const err of errors) io.error(`ERROR: ${err}`);
    return 1;
  }
  io.log("PASS: app seven-class evidence contract and EvidencePill binding verified");
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main();
}
