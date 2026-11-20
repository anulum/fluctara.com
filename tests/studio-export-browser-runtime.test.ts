// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Unit tests for Studio export local runtime selection, preflight, and cleanup
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { TestProject } from "vitest/node";
import setupStudioExportBrowser, {
  durableDeviceIds,
  linuxDevId,
  preflightStudioExportBackend,
  runDefaultBackendProbe,
  selectDurableScratchParent,
} from "./studio-export-browser-runtime";

function makedev(major: number, minor: number): bigint {
  const maj = BigInt(major);
  const min = BigInt(minor);
  const b8 = BigInt(8);
  const b12 = BigInt(12);
  const b32 = BigInt(32);
  const majorLowMask = BigInt(0xfff);
  const majorHighMask = BigInt(0xfffff000);
  const minorLowMask = BigInt(0xff);
  const minorHighMask = BigInt(0xffffff00);
  return (
    ((maj & majorLowMask) << b8) |
    (min & minorLowMask) |
    ((maj & majorHighMask) << b32) |
    ((min & minorHighMask) << b12)
  );
}

const FIXTURE_MOUNTINFO = [
  "28 1 8:5 / / rw,relatime shared:1 - ext4 /dev/sda5 rw",
  "29 28 0:42 / /tmp rw,nosuid,nodev shared:2 - tmpfs tmpfs rw",
  "30 28 8:17 / /media/anulum/GOTM rw,relatime shared:3 - ext4 /dev/sdb1 rw",
  "31 28 259:2 / /mnt/data rw,relatime shared:4 - xfs /dev/nvme0n1p2 rw",
  "32 28 7:0 / /tmp/loop-work rw,nosuid,nodev - ext4 /dev/loop0 rw",
  "",
].join("\n");

describe("Studio export local runtime mount selection and preflight", () => {
  it("encodes Linux major:minor device IDs including extended device numbers and major >= 4096", () => {
    expect(linuxDevId(Number(makedev(8, 5)))).toBe("8:5");
    expect(linuxDevId(Number(makedev(8, 17)))).toBe("8:17");
    expect(linuxDevId(makedev(259, 512))).toBe("259:512");
    // Kernel encoding for major = 4096 (0x1000), minor = 257 (0x101):
    // ((0x1000 & 0xfffff000) << 32) | ((0x101 & 0xffffff00) << 12) | (0x101 & 0xff) = 0x100000100001.
    expect(makedev(4096, 257)).toBe(BigInt("0x100000100001"));
    expect(linuxDevId(BigInt("0x100000100001"))).toBe("4096:257");
    expect(linuxDevId(makedev(65535, 1048575))).toBe("65535:1048575");
  });

  it("extracts persistent filesystem device IDs and bounds mountinfo size", () => {
    expect([...durableDeviceIds(FIXTURE_MOUNTINFO)].sort()).toEqual(["259:2", "7:0", "8:17", "8:5"]);
    expect(() => durableDeviceIds("x".repeat(262_145))).toThrow("verification bound");
  });

  it("skips root and tmpfs candidates and selects a separate ext4 fallback", () => {
    const devices = new Map<string, bigint>([
      ["/", makedev(8, 5)],
      ["/tmp", makedev(8, 5)],
      ["/volatile", makedev(0, 42)],
      ["/media/anulum/GOTM", makedev(8, 17)],
    ]);
    const chosen = selectDurableScratchParent(
      [
        "relative/output",
        "/symlink-leaf",
        "/tmp",
        "/volatile/sub",
        "/media/anulum/GOTM/fluctara-app/output/playwright",
      ],
      {
        mountinfo: FIXTURE_MOUNTINFO,
        stat: path => ({ dev: devices.get(path) ?? makedev(8, 5) }),
        lstat: path => ({ isSymbolicLink: () => path === "/symlink-leaf" }),
        exists: path => devices.has(path) || path === "/symlink-leaf",
      },
    );
    expect(chosen).toBe("/media/anulum/GOTM/fluctara-app/output/playwright");
  });

  it("keeps TMPDIR when it already points to a non-root persistent loop mount", () => {
    const devices = new Map<string, bigint>([
      ["/", makedev(8, 5)],
      ["/tmp/loop-work", makedev(7, 0)],
      ["/mnt/data", makedev(259, 2)],
    ]);
    const chosen = selectDurableScratchParent(
      ["/tmp/loop-work/work", "/mnt/data/output/playwright"],
      {
        mountinfo: FIXTURE_MOUNTINFO,
        stat: path => ({ dev: devices.get(path) ?? makedev(8, 5) }),
        lstat: () => ({ isSymbolicLink: () => false }),
        exists: path => devices.has(path),
      },
    );
    expect(chosen).toBe("/tmp/loop-work/work");
  });

  it("throws a clear setup error when every candidate sits on root or tmpfs", () => {
    const devices = new Map<string, bigint>([
      ["/", makedev(8, 5)],
      ["/tmp", makedev(0, 42)],
    ]);
    expect(() =>
      selectDurableScratchParent(["/nonexistent/child", "/tmp"], {
        mountinfo: FIXTURE_MOUNTINFO,
        stat: path => ({ dev: devices.get(path) ?? makedev(8, 5) }),
        lstat: () => ({ isSymbolicLink: () => false }),
        exists: path => path === "/tmp",
      }),
    ).toThrow(
      "FLUCTARA_STUDIO_QUALIFICATION_DIR, TMPDIR, or output/playwright on a persistent non-root filesystem",
    );
  });

  it("preflights backend Studio export streams and host tools without building", () => {
    expect(() =>
      preflightStudioExportBackend("/repo/FLUCTARA", () => ({ status: 0, stderr: "" })),
    ).not.toThrow();

    expect(() =>
      preflightStudioExportBackend("/repo/FLUCTARA", () => ({
        status: 1,
        stderr:
          "fluctara_engine lacks Studio export streams; rebuild with: maturin develop --release --locked -m fluctara-rs/crates/fluctara-python/Cargo.toml\n",
      })),
    ).toThrow(
      "maturin develop --release --locked -m fluctara-rs/crates/fluctara-python/Cargo.toml",
    );

    expect(() =>
      preflightStudioExportBackend("/repo/FLUCTARA", () => ({
        status: null,
        stderr: "",
        errorMessage: "spawn ENOENT",
      })),
    ).toThrow("spawn ENOENT");

    expect(() =>
      preflightStudioExportBackend("/repo/FLUCTARA", () => ({
        status: 2,
        stderr: "",
      })),
    ).toThrow("status 2");

    const okProbe = runDefaultBackendProbe(process.execPath, ["-e", "process.exit(0)"]);
    expect(okProbe.status).toBe(0);
    const missingProbe = runDefaultBackendProbe("/nonexistent-python-binary-for-probe", ["-V"]);
    expect(missingProbe.errorMessage).toBeDefined();
    expect(() => preflightStudioExportBackend("/nonexistent-backend-root-for-probe")).toThrow();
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

      const mountProbe = {
        mountinfo: FIXTURE_MOUNTINFO,
        stat: (path: string) => ({
          dev: path === "/" ? makedev(8, 5) : path === "/tmp" ? makedev(0, 42) : makedev(8, 17),
        }),
        lstat: () => ({ isSymbolicLink: () => false }),
        exists: (path: string) => path === "/" || path === "/tmp" || existsSync(path),
      };

      const prevBackendRoot = process.env.FLUCTARA_E2E_BACKEND_ROOT;
      const prevQual = process.env.FLUCTARA_STUDIO_QUALIFICATION_DIR;
      const prevGrant = process.env.FLUCTARA_BILLING_GRANTED_ACCESS;
      process.env.FLUCTARA_BILLING_GRANTED_ACCESS = "temporary-test-grant";
      delete process.env.FLUCTARA_STUDIO_QUALIFICATION_DIR;

      try {
        process.env.FLUCTARA_E2E_BACKEND_ROOT = "/nonexistent-backend-root-for-probe";
        await expect(setupStudioExportBrowser(fakeProject)).rejects.toThrow();

        await expect(
          setupStudioExportBrowser(fakeProject, 8817, {
            preflight: () => {},
            mountProbe,
          }),
        ).rejects.toThrow("did not become ready");
        const cymaticsState = provided.get("cymaticsBrowserState");
        if (typeof cymaticsState === "string") {
          rmSync(`${cymaticsState}.log`, { force: true });
        }

        delete process.env.FLUCTARA_E2E_BACKEND_ROOT;
        await expect(
          setupStudioExportBrowser(fakeProject, 8817, {
            preflight: () => {},
            mountProbe,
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
          mountProbe,
          startBackend: async () => {
            const activeRoot = String(provided.get("studioExportRuntimeRoot"));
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
