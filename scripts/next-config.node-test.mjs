// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Next.js compiler and static release checks

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join, posix } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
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
    const stats = await promisify(compiler.run).call(compiler);
    assert.equal(stats.hasErrors(), false, stats.toString({ all: false, errors: true }));
  } finally {
    await promisify(compiler.close).call(compiler);
  }
}
test("rebuilds the appearance entry with ordinary and release browser settings and rejects partial Git IDs", { timeout: 600_000 }, async () => {
  const directory = mkdtempSync(join(tmpdir(), "fluctara-sleep-compiler-"));
  const runWebpackSpan = trace("fluctara-sleep-config-qualification");
  try {
    await loadBindings();
    const options = { mode: "production", cache: { type: "filesystem", cacheDirectory: join(directory, "cache") },
      optimization: { minimizer: [new MinifyPlugin({})] },
      plugins: [new ProfilingPlugin({ runWebpackSpan, rootDir: resolve(".") })],
      entry: resolve("public/ui-init.js"), output: { path: directory, filename: "appearance.js" } };
    const configured = nextConfig.webpack(options, { isServer: false });
    assert.equal(configured.optimization.moduleIds, undefined);
    assert.equal(configured, options);
    assert.equal(configured.cache, false);
    assert.equal(nextConfig.output, "export");
    assert.equal(nextConfig.images.unoptimized, true);
    await compile(webpack(configured));
    const first = readFileSync(join(directory, "appearance.js"), "utf8");
    assert.match(first, /fluctara-theme/);
    await compile(webpack(configured));
    assert.equal(readFileSync(join(directory, "appearance.js"), "utf8"), first);

    const tree = execFileSync("git", ["rev-parse", "HEAD^{tree}"], { encoding: "utf8" }).trim();
    assert.equal(nextConfig.generateBuildId, undefined);
    try {
      process.env.FLUCTARA_STATIC_RELEASE_TREE = tree;
      assert.equal(nextConfig.generateBuildId(), tree);
      const server = nextConfig.webpack(options, { isServer: true });
      assert.equal(server.optimization.moduleIds, undefined);
      const browser = nextConfig.webpack(options, { isServer: false });
      assert.equal(browser.optimization.moduleIds, "natural");
      await compile(webpack(browser));
      const release = readFileSync(join(directory, "appearance.js"), "utf8");
      assert.match(release, /fluctara-theme/);
      await compile(webpack(browser));
      assert.equal(readFileSync(join(directory, "appearance.js"), "utf8"), release);

      process.env.FLUCTARA_STATIC_RELEASE_TREE = tree.slice(0, 12);
      assert.throws(() => nextConfig.generateBuildId, /Invalid static release Git tree/);
      assert.throws(() => nextConfig.webpack(options, { isServer: false }), /Invalid static release Git tree/);
    } finally {
      delete process.env.FLUCTARA_STATIC_RELEASE_TREE;
    }
  } finally {
    runWebpackSpan.stop();
    rmSync(directory, { recursive: true, force: true });
  }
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

test("browser routes share a medium module without changing server or stricter split settings", async () => {
  const directory = mkdtempSync(join(tmpdir(), "fluctara-shared-route-"));
  try {
    await loadBindings();
    // The large module saves export bytes. Extracting the smaller pair as well
    // adds an extra request to a cold visit to the second route.
    const payload = "shared-route-data".repeat(1100);
    const small = "small-route-data".repeat(900);
    writeFileSync(join(directory, "small.js"), `export default "${small}";`);
    writeFileSync(join(directory, "shared.js"), `export default "${payload}";`);
    writeFileSync(join(directory, "first.js"), 'import data from "./shared.js"; window.first = data;');
    writeFileSync(join(directory, "second.js"),
      'import data from "./shared.js"; import extra from "./small.js"; window.second = [data, extra];');
    writeFileSync(join(directory, "third.js"), 'import extra from "./small.js"; window.third = extra;');
    const splitChunks = { chunks: "all", minSize: 20000, maxInitialRequests: 25 };
    const options = {
      mode: "production", context: directory, entry: { first: "./first.js", second: "./second.js", third: "./third.js" },
      plugins: [new ProfilingPlugin({ runWebpackSpan: trace("fluctara-route-sharing"), rootDir: directory })],
      optimization: { splitChunks, minimizer: [new MinifyPlugin({})] }, output: { path: join(directory, "dist") },
    };
    nextConfig.webpack(options, { isServer: true });
    assert.equal(splitChunks.minSize, 20000);
    const configured = nextConfig.webpack(options, { isServer: false });
    assert.equal(splitChunks.maxInitialRequests, 25);
    await compile(webpack(configured));
    const bundles = readdirSync(options.output.path).filter((file) => file.endsWith(".js"));
    const chunks = bundles.filter((file) => !["first.js", "second.js", "third.js"].includes(file));
    assert.equal(chunks.length, 1);
    const copies = bundles.flatMap((file) =>
      readFileSync(join(options.output.path, file), "utf8").split(payload).slice(1));
    assert.equal(copies.length, 1);
    assert.ok(readFileSync(join(options.output.path, chunks[0]), "utf8").includes(payload));
    for (const entry of ["second.js", "third.js"]) {
      const code = readFileSync(join(options.output.path, entry), "utf8");
      assert.ok(code.includes(small));
      assert.ok(!code.includes(payload));
    }
    for (const setting of [false, { minSize: 8000 }, { minSize: { javascript: 20000 } }]) {
      const original = structuredClone(setting);
      nextConfig.webpack({ optimization: { splitChunks: setting } }, { isServer: false });
      assert.deepEqual(setting, original);
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("share app features without extracting the shell, framework or sleep route", () => {
  const cacheGroups = {};
  const splitChunks = { minSize: 20000, cacheGroups };
  nextConfig.webpack({ optimization: { splitChunks } }, { isServer: false });
  const sensors = cacheGroups.sensorRuntime;
  assert.equal(sensors.minChunks, 2);
  assert.ok(sensors.test.test("/app/src/lib/sensor-bus.ts"));
  assert.ok(sensors.test.test(String.raw`C:\app\src\lib\sensor-frame.ts`));
  assert.ok(!sensors.test.test("/app/src/lib/sensor-bus.test.ts"));
  assert.ok(!sensors.test.test("/app/src/lib/sleep/journal.ts"));
  const dose = cacheGroups.sensoryDose;
  for (const name of ["visual-dose", "sensory-load-governor", "shared-audio-player"]) {
    assert.ok(dose.test.test(`/app/src/lib/${name}.ts`));
    assert.ok(!dose.test.test(`/app/src/lib/${name}.test.ts`));
  }
  assert.ok(dose.test.test(String.raw`C:\app\src\lib\visual-dose.ts`));
  const group = cacheGroups.sharedFeatures;
  const accepts = (resource, ...names) => group.test({ resource }, {
    chunkGraph: { getModuleChunksIterable: () => names.map((name) => ({ name })) },
  });
  const feature = "/app/src/components/devices/map.tsx";
  assert.ok(accepts(feature, "app/devices/page", undefined));
  assert.ok(accepts("C:\\app\\src\\lib\\frame.ts", "app/studio/page"));
  assert.ok(!accepts("/app/node_modules/react/index.js"));
  assert.ok(!accepts(undefined));
  assert.ok(!accepts(feature, "app/devices/page", "app/sleep/page"));
  assert.ok(!accepts(feature, "app/layout"));
  const strict = { minSize: 4000, cacheGroups: {} };
  nextConfig.webpack({ optimization: { splitChunks: strict } }, { isServer: false });
  assert.deepEqual(strict, { minSize: 4000, cacheGroups: {} });
});
