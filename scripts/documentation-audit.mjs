// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Native TypeScript documentation ratchet

import { Application, Logger } from "typedoc";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, existsSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { DEV_IMMUTABLE_WORKLET_PREFIX } from "./write-module-integrity.mjs";

const require = createRequire(import.meta.url);
const rootDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Enumerate source files; every new file starts with a zero-debt ceiling. */
function sourceFiles(root, directory) {
  // The development build copies the public modules here under content hashes.
  if (directory === resolve(root, "public", DEV_IMMUTABLE_WORKLET_PREFIX.slice(1))) return [];
  if (!existsSync(directory)) return [];
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(root, path);
    return /\.(?:tsx?|m?js)$/.test(entry.name) && !/(?:\.test|\.node-test|-self-test)\.(?:tsx?|m?js)$/.test(entry.name)
      ? [relative(root, path).replaceAll("\\", "/")] : [];
  }).sort();
}

/** Capture native validation messages without changing TypeDoc's checks. */
class MeasurementLogger extends Logger {
  messages = [];
  validationWarning(text, ...args) {
    this.messages.push(text);
    super.validationWarning(text, ...args);
  }
}

/** Measure public documentation with TypeDoc and enforce or lower per-file debt. */
export async function auditDocumentation(root = rootDirectory, update = false) {
  root = resolve(root);
  const files = ["src", "scripts", "public"].flatMap((name) => sourceFiles(root, join(root, name))).sort();
  if (!files.length) throw new Error("No source files were measured");
  const app = await Application.bootstrapWithPlugins({ options: join(root, "typedoc.json") });
  if (app.logger.hasErrors()) throw new Error("TypeDoc configuration failed");
  if (!app.options.getValue("validation").notDocumented || app.options.getValue("excludeNotDocumented")) {
    throw new Error("Native documentation validation must remain enabled and visible");
  }
  const logger = new MeasurementLogger();
  app.logger = logger;
  const entries = app.getEntryPoints();
  const measured = new Set((entries ?? []).map((entry) => relative(root, entry.sourceFile.fileName).replaceAll("\\", "/")));
  const missing = files.filter((path) => !measured.has(path));
  if (!entries || missing.length) throw new Error(`Native tool did not measure: ${missing.join(", ")}`);
  const project = await app.convert();
  if (!project || logger.hasErrors()) throw new Error("TypeDoc conversion failed");
  app.validate(project);
  if (logger.hasErrors()) throw new Error("TypeDoc validation failed");
  if (logger.warningCount !== logger.messages.length) {
    throw new Error("TypeDoc emitted non-validation warnings; measurement is incomplete");
  }
  const counts = Object.fromEntries(files.map((path) => [path, 0]));
  for (const text of logger.messages) {
    const match = /, defined in (.+), does not have any documentation$/.exec(text);
    if (!match) throw new Error(`Unexpected native validation message: ${text}`);
    const path = files.find((candidate) => match[1] === candidate || match[1].endsWith("/" + candidate));
    if (!path || !(path in counts)) throw new Error(`Unmeasured source in native validation: ${path}`);
    counts[path] += 1;
  }
  const ceilingPath = join(root, "config/documentation-ceiling.json");
  const recorded = existsSync(ceilingPath) ? JSON.parse(readFileSync(ceilingPath, "utf8")) : null;
  if (!recorded && !update) throw new Error("No measured documentation ceiling exists");
  if (recorded && (recorded.schema !== 1 || !recorded.counts)) throw new Error("Invalid documentation ceiling");
  for (const [path, count] of Object.entries(counts)) {
    const ceiling = recorded ? (recorded.counts[path] ?? 0) : count;
    if (!Number.isSafeInteger(ceiling) || ceiling < 0) throw new Error(`Invalid ceiling for ${path}`);
    if (count > ceiling) throw new Error(`${path}: ${count} undocumented items exceed ceiling ${ceiling}`);
  }
  const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
  if (update) {
    let revision = null;
    try { revision = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); }
    catch { /* Isolated calibration inputs use the content digest as provenance. */ }
    const digest = createHash("sha256");
    for (const path of files) digest.update(path).update("\0").update(readFileSync(join(root, path)));
    writeFileSync(ceilingPath, JSON.stringify({ schema: 1, counts, measuredWith: {
      typedoc: require("typedoc/package.json").version,
      typescript: require("typescript/package.json").version,
      node: process.version, sourceRevision: revision, sourceManifestSha256: digest.digest("hex"),
      configurationSha256: createHash("sha256").update(readFileSync(join(root, "typedoc.json"))).digest("hex"),
      command: "node scripts/documentation-audit.mjs --update",
    } }, null, 2) + "\n");
  }
  return {
    /** Number of source files actually measured by the native tool. */
    files: files.length,
    /** Undocumented public items emitted by native validation. */
    undocumented: total,
    /** Undocumented public items per measured file, zero included. */
    counts,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  if (args.some((arg) => arg !== "--update")) throw new Error("Only --update is supported");
  try {
    const result = await auditDocumentation(rootDirectory, args.includes("--update"));
    console.log(`Native documentation: ${result.undocumented} undocumented items across ${result.files} files; ceilings respected`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
