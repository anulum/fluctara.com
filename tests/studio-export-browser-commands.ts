// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Confirmed disposable export child exit
import { readFileSync, readdirSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import type { BrowserCommandContext } from "vitest/node";
import { HANGING_STEP_MS } from "../config/test/limits";

/** Read only the kernel's direct children of an explicitly owned runtime parent. */
function children(parent: number): number[] {
  const result = new Set<number>();
  for (const task of readdirSync(`/proc/${parent}/task`)) {
    if (!/^[0-9]+$/.test(task)) continue;
    try {
      const value = readFileSync(`/proc/${parent}/task/${task}/children`, "utf8").trim();
      if (value) value.split(/\s+/).map(Number).forEach(pid => result.add(pid));
    } catch (error) {
      if (!(error instanceof Error) || !("code" in error) || error.code !== "ENOENT") throw error;
    }
  }
  return [...result];
}

/** Read an owned candidate's actual arguments; disappearance is a normal process race. */
function argumentsFor(pid: number): string[] {
  try { return readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0"); }
  catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return [];
    throw error;
  }
}

/**
 * Kill only the matching real child, after proving backend, private runtime and guard custody.
 * A job is stored as running before its process starts, so the child is awaited.
 */
async function terminateStudioExportChild({ project }: BrowserCommandContext, operation: string): Promise<number> {
  if (!/^[a-f0-9]{32}$/.test(operation)) throw new Error("Invalid disposable export operation");
  const context = project.getProvidedContext(), root = context.studioExportRuntimeRoot;
  const backends = children(context.studioExportLauncherPid).filter(pid => {
    const args = argumentsFor(pid);
    return args.some(value => value.endsWith("/serve_lif_runtime.py")) &&
      args[args.indexOf("--state") + 1] === context.cymaticsBrowserState;
  });
  if (backends.length !== 1) throw new Error("The exact disposable export backend is not live");
  const matching = () => children(backends[0]).filter(pid => {
    const args = argumentsFor(pid);
    if (!args.includes("fluctara.studio.export_worker_bootstrap") ||
      args[args.indexOf("--operation") + 1] !== operation) return false;
    const runtime: unknown = JSON.parse(args[args.indexOf("--runtime") + 1]);
    if (!runtime || typeof runtime !== "object" || !("export_root" in runtime) ||
      !("billing_path" in runtime) || runtime.export_root !== join(root, "exports") ||
      typeof runtime.billing_path !== "string") return false;
    // The test server keeps its databases in a folder of its own beside its state file.
    const databases = dirname(runtime.billing_path);
    if (dirname(databases) !== dirname(context.cymaticsBrowserState) ||
      !basename(databases).startsWith("lif-real-")) return false;
    const descriptor = args[args.indexOf("--guard") + 1];
    if (!/^[0-9]+$/.test(descriptor)) throw new Error("The actual export guard is missing");
    const actual = statSync(`/proc/${pid}/fd/${descriptor}`);
    const named = statSync(`${runtime.billing_path}.studio-export.resource-workers.lock`);
    return actual.isFile() && actual.dev === named.dev && actual.ino === named.ino;
  });
  const deadline = Date.now() + HANGING_STEP_MS;
  let candidates = matching();
  while (candidates.length === 0 && Date.now() < deadline) {
    await pause(20);
    candidates = matching();
  }
  if (candidates.length !== 1) throw new Error("No unique owned live export child matches this operation");
  process.kill(candidates[0], "SIGKILL");
  return candidates[0];
}

/** Test-only fault commands retain all successful routes, authentication and DSP. */
export const studioExportBrowserCommands = { terminateStudioExportChild };

declare module "vitest/browser" {
  interface BrowserCommands {
    terminateStudioExportChild(operation: string): Promise<number>;
  }
}

declare module "vitest" {
  interface ProvidedContext {
    studioExportRuntimeRoot: string;
    studioExportLauncherPid: number;
  }
}
