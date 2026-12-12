// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Reported journal

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join, posix } from "node:path";
import { test } from "node:test";
import nextConfig from "../next.config.ts";
const require = createRequire(import.meta.url);
const { webpack } = require("next/dist/compiled/webpack/webpack");
const { MinifyPlugin } = require("next/dist/build/webpack/plugins/minify-webpack-plugin/src");
const { ProfilingPlugin } = require("next/dist/build/webpack/plugins/profiling-plugin");
const { trace } = require("next/dist/trace");
const { loadBindings } = require("next/dist/build/swc");

/** Run and close the actual installed production compiler; no compiler method is mocked. */
async function compile(compiler) {
  try {
    await new Promise((done, reject) => compiler.run((error, stats) => {
      if (error) reject(error);
      else if (stats.hasErrors()) reject(new Error(stats.toString({ all: false, errors: true })));
      else done();
    }));
  } finally { await new Promise((done, reject) => compiler.close((error) => error ? reject(error) : done())); }
}
test("compiles the actual appearance entry twice with complete native options and without persistent hash cache", { timeout: 30_000 }, async () => {
  const directory = mkdtempSync(join(tmpdir(), "fluctara-sleep-compiler-"));
  const runWebpackSpan = trace("fluctara-sleep-config-qualification");
  try {
    await loadBindings();
    const options = { mode: "production", cache: { type: "filesystem", cacheDirectory: join(directory, "cache") },
      optimization: { minimizer: [new MinifyPlugin({})] },
      plugins: [new ProfilingPlugin({ runWebpackSpan, rootDir: resolve(".") })],
      entry: resolve("public/ui-init.js"), output: { path: directory, filename: "appearance.js" } };
    const configured = nextConfig.webpack(options);
    assert.equal(configured, options);
    assert.equal(configured.cache, false);
    assert.equal(nextConfig.output, "export");
    assert.equal(nextConfig.images.unoptimized, true);
    await compile(webpack(configured));
    const first = readFileSync(join(directory, "appearance.js"), "utf8");
    assert.match(first, /fluctara-theme/);
    await compile(webpack(configured));
    assert.equal(readFileSync(join(directory, "appearance.js"), "utf8"), first);
  } finally { runWebpackSpan.stop(); rmSync(directory, { recursive: true, force: true }); }
});

test("every package script that runs the Next.js CLI disables its telemetry", () => {
  // `next build`, `next dev` and `next start` report anonymous usage to the framework vendor
  // unless NEXT_TELEMETRY_DISABLED is set. CI, deploy.sh and local work all run them through
  // these package scripts, so each one sets it.
  const { scripts } = JSON.parse(readFileSync(resolve(import.meta.dirname, "..", "package.json"), "utf8"));
  const nextScripts = Object.entries(scripts).filter(([, command]) => /(^|[\s;&|])next\s/.test(command));
  assert.deepEqual(nextScripts.map(([name]) => name).sort(), ["build", "dev", "start"]);
  for (const [name, command] of nextScripts) {
    assert.match(command, /^NEXT_TELEMETRY_DISABLED=1 next /, name);
  }
});

test("Next development disables agent rules and upgrade instructions", () => {
  assert.deepEqual(
    [nextConfig.agentRules, nextConfig.experimental?.agentUpgrade],
    [false, false],
  );
});

test("the repository keeps agent instruction files out of its Git index", () => {
  const paths = execFileSync("git", ["ls-files", "-z"], {
    cwd: resolve(import.meta.dirname, ".."),
    encoding: "utf8",
  }).split("\0");
  const agentFile = /^(?:agents\.md|claude\.md|gemini\.md|codex\.md|.*_(?:instructions|rules)\.md|\.cursorrules)$/i;
  const forbidden = paths.filter(
    (path) => agentFile.test(posix.basename(path)) || /(?:^|\/)\.github\/copilot-instructions\.md$/i.test(path),
  );
  assert.deepEqual(forbidden, []);
});
