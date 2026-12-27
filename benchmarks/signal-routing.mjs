// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual native routing graph cost driver
import { build } from "esbuild";
import { chromium } from "playwright";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { cpus, loadavg, totalmem } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { MODULE_INTEGRITY_FILE, moduleIntegrityManifest } from "../scripts/write-module-integrity.mjs";
import { meanUncertainty } from "./uncertainty.mjs";

const output = process.argv[2];
const baseline = process.argv[3] === "--baseline-ref" ? process.argv[4] : null;
if (process.argv[3] && (!baseline || process.argv[3] !== "--baseline-ref")) throw new Error("Use --baseline-ref followed by an exact commit");
if (baseline && !/^[0-9a-f]{40}$/.test(baseline)) throw new Error("The comparison needs an exact 40-character commit");
if (!output || !isAbsolute(output)) throw new Error("Supply a new absolute owned benchmark directory");
mkdirSync(output, { mode: 0o700 });
const sourceFiles = ["benchmarks/signal-routing.mjs", "scripts/write-module-integrity.mjs", "tests/signal-routing-benchmark.ts", "tests/fixtures/studio-timeline.json",
  "src/lib/session-player.ts", "src/lib/session-output.ts", "src/lib/signal-graph.ts", "src/lib/studio-timeline.ts",
  "src/lib/studio-automation.ts", "src/lib/noise-stream.ts", "src/lib/tonal-stream.ts", "src/lib/tonal-phase.ts", "src/lib/channel-route.ts",
  "src/lib/session-plans.ts", "src/lib/scene-render.ts", "public/tonal-worklet.js", "public/noise-worklet.js"];
const historicalOwners = new Set(["src/lib/session-player.ts", "src/lib/session-output.ts", "src/lib/studio-automation.ts", "src/lib/noise-stream.ts", "src/lib/tonal-stream.ts"]);
const overrides = new Map();
const sources = Object.fromEntries(sourceFiles.filter(file => !baseline || file !== "src/lib/signal-graph.ts").map(file => {
  const content = baseline && historicalOwners.has(file) ? execFileSync("git", ["show", `${baseline}:${file}`], { encoding: "utf8" }) : readFileSync(file, "utf8");
  if (baseline && historicalOwners.has(file)) overrides.set(resolve(file), content);
  return [file, createHash("sha256").update(content).digest("hex")];
}));
const before = { cpu: process.cpuUsage(), load: loadavg(), at: new Date().toISOString() };
await build({ entryPoints: ["tests/signal-routing-benchmark.ts"], outfile: join(output, "routing-benchmark.js"), bundle: true,
  platform: "browser", format: "esm", target: "es2022", sourcemap: true,
  define: { "process.env.NEXT_PUBLIC_API_BASE": JSON.stringify(""), ROUTING_COST_BASELINE: JSON.stringify(Boolean(baseline)) },
  plugins: baseline ? [{ name: "exact-native-player-baseline", setup(builder) {
    builder.onLoad({ filter: /\.ts$/ }, args => {
      const contents = overrides.get(args.path);
      return contents === undefined ? undefined : { contents, loader: "ts", resolveDir: resolve(args.path, "..") };
    });
  } }] : [],
});
const html = '<!doctype html><html lang="en"><meta charset="utf-8"><title>Native routing cost</title><button type="button">Start native routing benchmark</button><script type="module" src="/routing-benchmark.js"></script></html>';
const manifest = moduleIntegrityManifest("public");
const workletAssets = new Map(["/tonal-worklet.js", "/noise-worklet.js"].flatMap(path => [
  [path, "public" + path],
  [manifest.immutable[path], "public" + path],
]));
const server = createServer((request, response) => {
  const path = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
  if (path === "/") { response.writeHead(200, { "Content-Type": "text/html", "Cache-Control": "no-store" }); response.end(html); return; }
  if (path === `/${MODULE_INTEGRITY_FILE}`) {
    response.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    response.end(JSON.stringify(manifest));
    return;
  }
  const asset = path === "/routing-benchmark.js" ? join(output, "routing-benchmark.js") : workletAssets.get(path);
  if (!asset) { response.writeHead(404); response.end(); return; }
  response.writeHead(200, { "Content-Type": "text/javascript", "Cache-Control": "no-store" }); response.end(readFileSync(asset));
});
await new Promise((done, fail) => { server.once("error", fail); server.listen(0, "127.0.0.1", done); });
const address = server.address();
if (!address || typeof address === "string") throw new Error("The owned loopback listener is unavailable");
let browser;
try {
  browser = await chromium.launch({ channel: "chrome", chromiumSandbox: true, headless: false, args: ["--mute-audio"] });
  const page = await browser.newPage(), errors = [];
  page.on("pageerror", error => { errors.push(error.message); console.error(JSON.stringify({ browser_error: error.message })); });
  await page.goto(`http://127.0.0.1:${address.port}/`, { timeout: 120_000 });
  await page.getByRole("button", { name: "Start native routing benchmark", exact: true }).click();
  await page.waitForFunction(() => window.routingBenchmark?.complete, null, { timeout: 180000 });
  const result = await page.evaluate(() => window.routingBenchmark);
  /** Summarise raw monotonic timings without inventing a production performance budget. */
  const distribution = values => {
    if (!values.length) return null;
    const sorted = [...values].sort((a, b) => a - b);
    return { median_ms: sorted[Math.floor(sorted.length / 2)], p95_ms: sorted[Math.ceil(sorted.length * 0.95) - 1], max_ms: sorted.at(-1),
      uncertainty_ms: meanUncertainty(values) };
  };
  const report = { schema: "fluctara.signal-routing-cost.v1", started_at: before.at, measured_at: new Date().toISOString(),
    basis: "Real public SessionPlayer, native worklets and paused seek; five warmups and twenty fresh-context repetitions. Historical source has no graph API: its read costs/counts stay unavailable. Current reads alternate actual bounded pages. Shared host; no acoustic measurement or production SLA.",
    baseline_commit: baseline,
    browser: browser.version(), node: process.version, cpu_model: cpus()[0]?.model, ram_bytes: totalmem(),
    load_before: before.load, load_after: loadavg(), driver_cpu_microseconds: process.cpuUsage(before.cpu), source_sha256: sources, integrity_build: manifest.build,
    bundle_sha256: createHash("sha256").update(readFileSync(join(output, "routing-benchmark.js"))).digest("hex"),
    summary: result.rows.map(row => ({ rate: row.rate, scenes: row.scenes, nodes: row.nodesAfterSeek, edges: row.edgesAfterSeek, pages: row.pagesAfterSeek,
      start: distribution(row.startMs), seek: distribution(row.seekMs), read_batch: distribution(row.readBatchMs), reads_per_batch: row.readsPerBatch })),
    result, browser_errors: errors };
  writeFileSync(join(output, "results.json"), JSON.stringify(report, null, 2) + "\n", { flag: "wx", mode: 0o600 });
  if (result.error || errors.length || result.rows.length !== 4) {
    throw new Error(`Native routing cost qualification did not complete after ${result.rows.length} rows: ${result.error ?? errors[0] ?? "the expected workload was incomplete"}`);
  }
  console.log(JSON.stringify({ output, rows: result.rows.length, browser: report.browser }));
} finally { try { await browser?.close(); } finally { await new Promise((done, fail) => server.close(error => error ? fail(error) : done())); } }
