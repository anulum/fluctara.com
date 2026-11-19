// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual export source-coverage runtime
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import type { TestProject } from "vitest/node";
import setup from "./cymatics-browser-runtime";

const DURABLE_FILESYSTEMS = new Set(["ext2", "ext3", "ext4", "xfs", "btrfs", "f2fs", "zfs"]);
const MOUNTINFO_LIMIT = 262_144;

/** Filesystem callbacks injected into mount selection for deterministic unit testing. */
export interface MountProbeOptions {
  mountinfo: string;
  stat: (path: string) => { dev: number | bigint };
  lstat: (path: string) => { isSymbolicLink: () => boolean };
  exists: (path: string) => boolean;
}

/** Convert a Linux kernel st_dev integer into its mountinfo major:minor string. */
export function linuxDevId(dev: number | bigint): string {
  const value = BigInt(dev);
  const b8 = BigInt(8);
  const b12 = BigInt(12);
  const b32 = BigInt(32);
  const majorLowMask = BigInt(0xfff);
  const majorHighMask = BigInt(0xfffff000);
  const minorLowMask = BigInt(0xff);
  const minorHighMask = BigInt(0xffffff00);
  const major = ((value >> b8) & majorLowMask) | ((value >> b32) & majorHighMask);
  const minor = (value & minorLowMask) | ((value >> b12) & minorHighMask);
  return `${major}:${minor}`;
}

/** Extract persistent block/journaled major:minor device IDs from /proc/self/mountinfo. */
export function durableDeviceIds(mountinfo: string): Set<string> {
  if (mountinfo.length > MOUNTINFO_LIMIT) {
    throw new Error("Studio export mountinfo exceeds its verification bound.");
  }
  const devices = new Set<string>();
  for (const line of mountinfo.split(/\r?\n/)) {
    const fields = line.trim().split(/\s+/);
    const fsType = fields.at(-3);
    if (fields.length >= 4 && fsType !== undefined && DURABLE_FILESYSTEMS.has(fsType)) {
      devices.add(fields[2]);
    }
  }
  return devices;
}

/** Select the first candidate path backed by a persistent non-root filesystem. */
export function selectDurableScratchParent(
  candidates: readonly string[],
  options: MountProbeOptions,
): string {
  const durableDevices = durableDeviceIds(options.mountinfo);
  const rootDevId = linuxDevId(options.stat("/").dev);
  for (const candidate of candidates) {
    if (!isAbsolute(candidate)) continue;
    if (options.exists(candidate) && options.lstat(candidate).isSymbolicLink()) continue;
    let existing = candidate;
    while (!options.exists(existing)) {
      const parent = dirname(existing);
      if (parent === existing) break;
      existing = parent;
    }
    const devId = linuxDevId(options.stat(existing).dev);
    if (devId !== rootDevId && durableDevices.has(devId)) {
      return candidate;
    }
  }
  throw new Error(
    "Studio export tests require FLUCTARA_STUDIO_QUALIFICATION_DIR, TMPDIR, or output/playwright on a persistent non-root filesystem (ext2/3/4, xfs, btrfs, f2fs, zfs).",
  );
}

/** Probe results returned by the non-building Python runtime check. */
export interface BackendProbeResult {
  status: number | null;
  stderr: string;
  errorMessage?: string;
}

const PREFLIGHT_SNIPPET = [
  "import importlib, importlib.util, os, shutil, sys",
  "if importlib.util.find_spec('fluctara_engine') is None:",
  "    sys.exit('fluctara_engine is not installed; build with: maturin develop --release --locked -m fluctara-rs/crates/fluctara-python/Cargo.toml')",
  "eng = importlib.import_module('fluctara_engine')",
  "if not (callable(getattr(eng, 'RustStudioTonalStream', None)) and callable(getattr(eng, 'RustStudioNoiseStream', None))):",
  "    sys.exit('fluctara_engine lacks Studio export streams; rebuild with: maturin develop --release --locked -m fluctara-rs/crates/fluctara-python/Cargo.toml')",
  "tools = (os.environ.get('FLUCTARA_STUDIO_EXPORT_FFMPEG', 'ffmpeg'), os.environ.get('FLUCTARA_STUDIO_EXPORT_FFPROBE', 'ffprobe'), os.environ.get('FLUCTARA_STUDIO_EXPORT_TIMEOUT', 'timeout'), 'prlimit')",
  "missing = [t for t in tools if shutil.which(t) is None]",
  "if missing:",
  "    sys.exit('Studio export tests require host tools on PATH (missing: ' + ', '.join(missing) + ').')",
].join("\n");

/** Execute the default synchronous backend preflight probe without building anything. */
export function runDefaultBackendProbe(pythonBin: string, args: readonly string[]): BackendProbeResult {
  const result = spawnSync(pythonBin, args, { encoding: "utf8", timeout: 10_000 });
  return {
    status: result.status,
    stderr: result.stderr ?? "",
    errorMessage: result.error?.message,
  };
}

/** Verify the backend venv has Studio export streams and host codec tools installed. */
export function preflightStudioExportBackend(
  backendRoot: string,
  runProbe: (pythonBin: string, args: readonly string[]) => BackendProbeResult = runDefaultBackendProbe,
): void {
  const pythonBin = resolve(backendRoot, ".venv/bin/python");
  const result = runProbe(pythonBin, ["-c", PREFLIGHT_SNIPPET]);
  if (result.status === 0) return;
  const detail = result.stderr.trim() || result.errorMessage || `Backend preflight exited with status ${String(result.status)}.`;
  throw new Error(detail);
}

/** Dependencies injectable into setupStudioExportBrowser for deterministic lifecycle testing. */
export interface StudioExportHarnessDeps {
  mountProbe?: MountProbeOptions;
  preflight?: (backendRoot: string) => void;
  startBackend?: (project: TestProject, port: number) => Promise<() => Promise<void>>;
}

/** Reuse actual authenticated HTTP ownership with explicitly isolated export/billing storage. */
export default async function setupStudioExportBrowser(
  project: TestProject,
  port = 8817,
  deps: StudioExportHarnessDeps = {},
): Promise<() => Promise<void>> {
  const backendRoot = resolve(process.env.FLUCTARA_E2E_BACKEND_ROOT ?? "../FLUCTARA");
  (deps.preflight ?? preflightStudioExportBackend)(backendRoot);

  const probe: MountProbeOptions = deps.mountProbe ?? {
    mountinfo: readFileSync("/proc/self/mountinfo", "utf8"),
    stat: statSync,
    lstat: lstatSync,
    exists: existsSync,
  };
  const candidates = [
    ...(process.env.FLUCTARA_STUDIO_QUALIFICATION_DIR
      ? [resolve(process.env.FLUCTARA_STUDIO_QUALIFICATION_DIR)]
      : []),
    resolve(tmpdir()),
    resolve(project.config.root, "output/playwright"),
  ];
  const scratchParent = selectDurableScratchParent(candidates, probe);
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
    FLUCTARA_STUDIO_EXPORT_ROOT: join(root, "exports"),
    FLUCTARA_BILLING_DB_PATH: join(root, "billing.db"),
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
    const stop = await (deps.startBackend ?? setup)(project, port);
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
