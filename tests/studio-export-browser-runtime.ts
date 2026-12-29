// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual export source-coverage runtime
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { TestProject } from "vitest/node";
import setup from "./cymatics-browser-runtime";
import { HANGING_STEP_MS } from "../config/test/limits";

// The backend's real-browser harness owns the Studio export checks: its preflight and
// the production storage durability rule. This runtime asks it instead of keeping copies.

/** Result of one backend harness probe. */
export interface BackendProbeResult {
  /** Exit status, or null when the process could not run or was killed. */
  status: number | null;
  /** The probe's answer on success. */
  stdout: string;
  /** The probe's refusal on failure. */
  stderr: string;
  /** Spawn error, when the interpreter could not be started at all. */
  errorMessage?: string;
}

/** Runs one backend harness probe; replaceable for deterministic tests. */
export type BackendProbeRunner = (
  pythonBin: string,
  args: readonly string[],
  env: NodeJS.ProcessEnv,
) => BackendProbeResult;

/** Run one probe synchronously; it builds nothing, and one that hangs is ended after two minutes. */
export function runDefaultBackendProbe(
  pythonBin: string,
  args: readonly string[],
  env: NodeJS.ProcessEnv = process.env,
): BackendProbeResult {
  const result = spawnSync(pythonBin, args, { encoding: "utf8", timeout: HANGING_STEP_MS, env });
  return {
    status: result.status,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
    errorMessage: result.error?.message,
  };
}

/**
 * Ask the backend harness one setup question (`tests/e2e/serve_audio_runtime.py probe ...`)
 * with the backend's own virtual environment, and return its answer.
 */
export function probeBackend(
  backendRoot: string,
  question: readonly string[],
  runProbe: BackendProbeRunner = runDefaultBackendProbe,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const pythonBin = resolve(backendRoot, ".venv/bin/python");
  const harness = resolve(backendRoot, "tests/e2e/serve_audio_runtime.py");
  const result = runProbe(pythonBin, [harness, "probe", ...question], env);
  if (result.status === 0) return result.stdout;
  const detail = result.stderr.trim() || result.errorMessage || `Backend probe exited with status ${String(result.status)}.`;
  throw new Error(detail);
}

/**
 * Verify the backend has the native Studio export streams and the host tools, including
 * the audiovisual ones this runtime enables, by the backend harness's own preflight.
 */
export function preflightStudioExportBackend(
  backendRoot: string,
  runProbe: BackendProbeRunner = runDefaultBackendProbe,
): void {
  probeBackend(backendRoot, ["--preflight"], runProbe, {
    ...process.env,
    FLUCTARA_STUDIO_AUDIOVISUAL_EXPORTS_ENABLED: "true",
  });
}

/** Return the first candidate the backend's production storage durability rule accepts. */
export function selectDurableScratchParent(
  backendRoot: string,
  candidates: readonly string[],
  runProbe: BackendProbeRunner = runDefaultBackendProbe,
): string {
  const chosen = probeBackend(backendRoot, ["--durable-scratch", ...candidates], runProbe).trim();
  if (!candidates.includes(chosen)) {
    throw new Error(`The backend durability probe answered a path that is not a candidate: ${chosen}`);
  }
  return chosen;
}

/** Dependencies injectable into setupStudioExportBrowser for deterministic lifecycle testing. */
export interface StudioExportHarnessDeps {
  /** Scratch selection; the backend's durability probe by default. */
  selectScratch?: (backendRoot: string, candidates: readonly string[]) => string;
  /** Backend readiness check; the backend harness preflight by default. */
  preflight?: (backendRoot: string) => void;
  /** Backend start with its state folder; the shared real-browser runtime by default. */
  startBackend?: (project: TestProject, port: number, stateFolder: string) => Promise<() => Promise<void>>;
}

/** Reuse actual authenticated HTTP ownership with explicitly isolated export storage. */
export default async function setupStudioExportBrowser(
  project: TestProject,
  port = 8817,
  deps: StudioExportHarnessDeps = {},
): Promise<() => Promise<void>> {
  const backendRoot = resolve(process.env.FLUCTARA_E2E_BACKEND_ROOT ?? "../FLUCTARA");
  (deps.preflight ?? preflightStudioExportBackend)(backendRoot);

  const candidates = [
    ...(process.env.FLUCTARA_STUDIO_QUALIFICATION_DIR
      ? [resolve(process.env.FLUCTARA_STUDIO_QUALIFICATION_DIR)]
      : []),
    resolve(tmpdir()),
    resolve(project.config.root, "output/playwright"),
  ];
  const scratchParent = (deps.selectScratch ?? selectDurableScratchParent)(backendRoot, candidates);
  if (!existsSync(scratchParent)) {
    mkdirSync(scratchParent, { recursive: true, mode: 0o700 });
    chmodSync(scratchParent, 0o700);
  }
  const root = mkdtempSync(join(scratchParent, "studio-export-browser-"));
  chmodSync(root, 0o700);

  project.provide("studioExportRuntimeRoot", root);
  project.provide("studioExportLauncherPid", process.pid);
  const overrides: Record<string, string | undefined> = {
    FLUCTARA_STUDIO_WRITES_ENABLED: "true",
    FLUCTARA_STUDIO_EXPORTS_ENABLED: "true",
    FLUCTARA_STUDIO_AUDIOVISUAL_EXPORTS_ENABLED: "true",
    // The terminal-failure test kills one owned child before offering a deliberate retry.
    FLUCTARA_STUDIO_EXPORT_MAX_RELEASES: "0",
    FLUCTARA_STUDIO_EXPORT_ROOT: join(root, "exports"),
    POLAR_ACCESS_TOKEN: undefined,
    STRIPE_SECRET_KEY: undefined,
    FLUCTARA_BILLING_GRANTED_ACCESS: undefined,
    FLUCTARA_BILLING_GRANTED_ACCESS_EMAILS: undefined,
  };
  const previous = Object.fromEntries(Object.keys(overrides).map(key => [key, process.env[key]]));
  let teardownArmed = false;
  try {
    for (const [key, value] of Object.entries(overrides)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    // Exports refuse a payment database on the system disk, and it lies beside the state file.
    const stop = await (deps.startBackend ?? setup)(project, port, root);
    teardownArmed = true;
    return async () => {
      try {
        await stop();
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    };
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    if (!teardownArmed) {
      rmSync(root, { recursive: true, force: true });
    }
  }
}

declare module "vitest" {
  interface ProvidedContext {
    /** Exact private allocation created by this native export fixture. */
    studioExportRuntimeRoot: string;
    /** Actual supervising launcher used to verify process custody. */
    studioExportLauncherPid: number;
  }
}
