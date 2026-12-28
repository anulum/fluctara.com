// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Unit tests for Studio export local runtime selection, preflight, and cleanup
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import type { TestProject } from "vitest/node";
import setupStudioExportBrowser, {
  type BackendProbeResult,
  preflightStudioExportBackend,
  probeBackend,
  runDefaultBackendProbe,
  selectDurableScratchParent,
} from "./studio-export-browser-runtime";

interface ProbeCall {
  pythonBin: string;
  args: readonly string[];
  env: NodeJS.ProcessEnv;
}

/** A probe runner that records each call and answers with `result`. */
function recordingRunner(result: BackendProbeResult) {
  const calls: ProbeCall[] = [];
  const run = (pythonBin: string, args: readonly string[], env: NodeJS.ProcessEnv) => {
    calls.push({ pythonBin, args, env });
    return result;
  };
  return { calls, run };
}

const HARNESS = "/repo/FLUCTARA/tests/e2e/serve_audio_runtime.py";

describe("Studio export local runtime asks the backend harness for its checks", () => {
  it("runs the backend preflight with the backend venv and the audiovisual tools required", () => {
    const passing = recordingRunner({ status: 0, stdout: "", stderr: "" });
    expect(() => preflightStudioExportBackend("/repo/FLUCTARA", passing.run)).not.toThrow();
    expect(passing.calls).toHaveLength(1);
    expect(passing.calls[0].pythonBin).toBe("/repo/FLUCTARA/.venv/bin/python");
    expect(passing.calls[0].args).toEqual([HARNESS, "probe", "--preflight"]);
    expect(passing.calls[0].env.FLUCTARA_STUDIO_AUDIOVISUAL_EXPORTS_ENABLED).toBe("true");
    expect(passing.calls[0].env.PATH).toBe(process.env.PATH);
  });

  it("reports the backend's refusal, a spawn failure or a bare exit status", () => {
    const refusal =
      "fluctara_engine lacks Studio export streams; rebuild with: maturin develop --release --locked -m fluctara-rs/crates/fluctara-python/Cargo.toml\n";
    expect(() =>
      preflightStudioExportBackend("/repo/FLUCTARA", recordingRunner({ status: 1, stdout: "", stderr: refusal }).run),
    ).toThrow("maturin develop --release --locked -m fluctara-rs/crates/fluctara-python/Cargo.toml");
    expect(() =>
      preflightStudioExportBackend(
        "/repo/FLUCTARA",
        recordingRunner({ status: null, stdout: "", stderr: "", errorMessage: "spawn ENOENT" }).run,
      ),
    ).toThrow("spawn ENOENT");
    expect(() =>
      preflightStudioExportBackend("/repo/FLUCTARA", recordingRunner({ status: 2, stdout: "", stderr: "" }).run),
    ).toThrow("Backend probe exited with status 2.");
  });

  it("selects the candidate the backend's durability rule accepts", () => {
    const candidates = ["/qualification", "/tmp", "/repo/app/output/playwright"];
    const accepting = recordingRunner({ status: 0, stdout: "/repo/app/output/playwright\n", stderr: "" });
    expect(selectDurableScratchParent("/repo/FLUCTARA", candidates, accepting.run)).toBe("/repo/app/output/playwright");
    expect(accepting.calls[0].args).toEqual([HARNESS, "probe", "--durable-scratch", ...candidates]);
    expect(accepting.calls[0].env).toBe(process.env);

    const refusal =
      "Studio export tests need one of these on a persistent non-root filesystem (ext2/3/4, xfs, btrfs, f2fs, zfs): /qualification, /tmp.";
    expect(() =>
      selectDurableScratchParent(
        "/repo/FLUCTARA",
        ["/qualification", "/tmp"],
        recordingRunner({ status: 1, stdout: "", stderr: refusal }).run,
      ),
    ).toThrow("persistent non-root filesystem");
    expect(() =>
      selectDurableScratchParent(
        "/repo/FLUCTARA",
        ["/tmp"],
        recordingRunner({ status: 0, stdout: "/elsewhere\n", stderr: "" }).run,
      ),
    ).toThrow("not a candidate: /elsewhere");
  });

  it("runs real probes: a passing process, a missing interpreter and a missing backend", () => {
    const ok = runDefaultBackendProbe(process.execPath, ["-e", "process.stdout.write('answer')"]);
    expect(ok).toMatchObject({ status: 0, stdout: "answer", stderr: "" });
    const missing = runDefaultBackendProbe("/nonexistent-python-binary-for-probe", ["-V"], process.env);
    expect(missing.status).toBeNull();
    expect(missing.errorMessage).toBeDefined();
    expect(() => probeBackend("/nonexistent-backend-root-for-probe", ["--preflight"])).toThrow();
    expect(() => preflightStudioExportBackend("/nonexistent-backend-root-for-probe")).toThrow();
    expect(() => selectDurableScratchParent("/nonexistent-backend-root-for-probe", ["/tmp"])).toThrow();
  });

  it("creates 0700 scratch directories and removes them in finally on both failed setup and teardown", async () => {
    mkdirSync(join(process.cwd(), "output"), { recursive: true, mode: 0o700 });
    const workspaceRoot = mkdtempSync(join(process.cwd(), "output/runtime-unit-"));
    try {
      const provided = new Map<string, unknown>();
      const fakeProject = {
        config: { root: workspaceRoot },
        provide: (key: string, value: unknown) => {
          provided.set(key, value);
        },
      } as unknown as TestProject;

      const offered: (readonly string[])[] = [];
      const selectScratch = (_backendRoot: string, candidates: readonly string[]) => {
        offered.push(candidates);
        return process.env.FLUCTARA_STUDIO_QUALIFICATION_DIR ? candidates[0] : candidates[candidates.length - 1];
      };

      const prevBackendRoot = process.env.FLUCTARA_E2E_BACKEND_ROOT;
      const prevQual = process.env.FLUCTARA_STUDIO_QUALIFICATION_DIR;
      const prevGrant = process.env.FLUCTARA_BILLING_GRANTED_ACCESS;
      process.env.FLUCTARA_BILLING_GRANTED_ACCESS = "temporary-test-grant";
      delete process.env.FLUCTARA_STUDIO_QUALIFICATION_DIR;

      try {
        process.env.FLUCTARA_E2E_BACKEND_ROOT = "/nonexistent-backend-root-for-probe";
        await expect(setupStudioExportBrowser(fakeProject)).rejects.toThrow();
        // Past the preflight, the default scratch choice is the backend's own probe.
        await expect(setupStudioExportBrowser(fakeProject, 8817, { preflight: () => {} })).rejects.toThrow();
        expect(provided.has("studioExportRuntimeRoot")).toBe(false);

        await expect(
          setupStudioExportBrowser(fakeProject, 8817, {
            preflight: () => {},
            selectScratch,
          }),
        ).rejects.toThrow("did not become ready");
        // The databases of the backend lie beside its state file, so both are on the chosen disk.
        const cymaticsState = String(provided.get("cymaticsBrowserState"));
        expect(dirname(cymaticsState)).toBe(provided.get("studioExportRuntimeRoot"));
        const log = join("output/playwright", `${basename(cymaticsState)}.log`);
        expect(existsSync(log)).toBe(true);
        rmSync(log);

        delete process.env.FLUCTARA_E2E_BACKEND_ROOT;
        await expect(
          setupStudioExportBrowser(fakeProject, 8817, {
            preflight: () => {},
            selectScratch,
            startBackend: async () => {
              const failedRoot = String(provided.get("studioExportRuntimeRoot"));
              expect(statSync(failedRoot).mode & 0o777).toBe(0o700);
              writeFileSync(join(failedRoot, "partial.db"), "temp");
              throw new Error("simulated backend startup failure");
            },
          }),
        ).rejects.toThrow("simulated backend startup failure");

        const failedRoot = String(provided.get("studioExportRuntimeRoot"));
        expect(existsSync(failedRoot)).toBe(false);
        expect(process.env.FLUCTARA_BILLING_GRANTED_ACCESS).toBe("temporary-test-grant");

        const explicitDir = join(workspaceRoot, "explicit-qual");
        process.env.FLUCTARA_STUDIO_QUALIFICATION_DIR = explicitDir;
        const teardown = await setupStudioExportBrowser(fakeProject, 8817, {
          preflight: () => {},
          selectScratch,
          startBackend: async (_project, _port, stateFolder) => {
            const activeRoot = String(provided.get("studioExportRuntimeRoot"));
            expect(stateFolder).toBe(activeRoot);
            expect(activeRoot.startsWith(explicitDir)).toBe(true);
            expect(statSync(explicitDir).mode & 0o777).toBe(0o700);
            expect(statSync(activeRoot).mode & 0o777).toBe(0o700);
            expect(process.env.FLUCTARA_STUDIO_EXPORTS_ENABLED).toBe("true");
            expect(process.env.FLUCTARA_BILLING_GRANTED_ACCESS).toBeUndefined();
            return async () => {
              throw new Error("simulated teardown error");
            };
          },
        });

        const activeRoot = String(provided.get("studioExportRuntimeRoot"));
        expect(existsSync(activeRoot)).toBe(true);
        expect(offered.at(-1)?.[0]).toBe(explicitDir);
        expect(offered[0]).toEqual([expect.stringMatching(/^\//), join(workspaceRoot, "output/playwright")]);
        await expect(teardown()).rejects.toThrow("simulated teardown error");
        expect(existsSync(activeRoot)).toBe(false);
      } finally {
        if (prevBackendRoot === undefined) delete process.env.FLUCTARA_E2E_BACKEND_ROOT;
        else process.env.FLUCTARA_E2E_BACKEND_ROOT = prevBackendRoot;
        if (prevQual === undefined) delete process.env.FLUCTARA_STUDIO_QUALIFICATION_DIR;
        else process.env.FLUCTARA_STUDIO_QUALIFICATION_DIR = prevQual;
        if (prevGrant === undefined) delete process.env.FLUCTARA_BILLING_GRANTED_ACCESS;
        else process.env.FLUCTARA_BILLING_GRANTED_ACCESS = prevGrant;
      }
    } finally {
      rmSync(workspaceRoot, { recursive: true, force: true });
    }
  });
});
