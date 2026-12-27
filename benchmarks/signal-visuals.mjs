// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual browser signal observation and rendering cost matrix
import { build } from "esbuild";
import { chromium } from "playwright";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { cpus, loadavg, totalmem } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { meanUncertainty } from "./uncertainty.mjs";

const output = process.argv[2];
const selected = process.argv[3] === undefined ? [44100, 48000] : [Number(process.argv[3])];
if (selected.some(rate => rate !== 44100 && rate !== 48000)) throw new Error("Choose 44100 or 48000 Hz");
const expectedRows = selected.length * 162;
const baseline = process.argv[4] === "--baseline-ref" ? process.argv[5] : null;
if (process.argv[4] && (!baseline || process.argv[4] !== "--baseline-ref")) throw new Error("Use --baseline-ref followed by an exact commit");
if (baseline && !/^[0-9a-f]{40}$/.test(baseline)) throw new Error("The comparison needs an exact 40-character commit");
if (!output || !isAbsolute(output)) throw new Error("Supply an explicit absolute owned benchmark directory");
mkdirSync(output, { mode: 0o700 });
const before = { cpu: process.cpuUsage(), load: loadavg(), time: new Date().toISOString() };
const sources = {};
const cohort = ["tests/signal-visual-benchmark.ts", "src/lib/visuals/signal-observer.ts", "src/lib/visuals/signal-metrics.ts",
  "src/lib/visuals/scene-state.ts", "src/lib/visuals/canvas-render.ts", "src/lib/visuals/visual-runtime.ts", "src/lib/audio-observation.ts"];
const sourceContents = new Map();
for (const file of [...cohort, ...(baseline ? [] : ["src/lib/signal-graph.ts"])]) {
  const content = baseline ? execFileSync("git", ["show", `${baseline}:${file}`], { encoding: "utf8" }) : readFileSync(file, "utf8");
  sourceContents.set(resolve(file), content);
  sources[file] = createHash("sha256").update(content).digest("hex");
}
await build({ entryPoints: ["tests/signal-visual-benchmark.ts"], outfile: join(output, "signal-benchmark.js"),
  bundle: true, platform: "browser", format: "esm", sourcemap: true, target: "es2022",
  plugins: baseline ? [{ name: "exact-baseline-source", setup(builder) {
    builder.onLoad({ filter: /\.ts$/ }, args => {
      const contents = sourceContents.get(args.path);
      return contents === undefined ? undefined : { contents, loader: "ts", resolveDir: resolve(args.path, "..") };
    });
  } }] : [],
});
const html = '<!doctype html><html lang="en"><meta charset="utf-8"><title>Owned signal benchmark</title><button type="button">Start native signal benchmark</button><canvas width="640" height="240"></canvas><script type="module" src="/signal-benchmark.js"></script></html>';
writeFileSync(join(output, "index.html"), html, { flag: "wx", mode: 0o600 });
const server = createServer((request, response) => {
  const path = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
  const asset = path === "/" ? "index.html" : path === "/signal-benchmark.js" ? "signal-benchmark.js" : path === "/signal-benchmark.js.map" ? "signal-benchmark.js.map" : null;
  if (!asset) { response.writeHead(404); response.end(); return; }
  response.writeHead(200, { "Content-Type": asset.endsWith("html") ? "text/html" : "text/javascript", "Cache-Control": "no-store" });
  response.end(readFileSync(join(output, asset)));
});
await new Promise((done, fail) => { server.once("error", fail); server.listen(0, "127.0.0.1", done); });
const address = server.address();
if (!address || typeof address === "string") throw new Error("The owned benchmark listener is unavailable");
let browser;
const errors = [];
try {
  browser = await chromium.launch({ channel: "chrome", chromiumSandbox: true, headless: false });
  const cdp = await browser.newBrowserCDPSession();
  const result = { rows: [], error: null };
  const browserCpu = [];
  for (const rate of selected) {
    const page = await browser.newPage();
    try {
      page.on("pageerror", error => errors.push(error.message));
      await page.goto(`http://127.0.0.1:${address.port}/?rate=${rate}`, { timeout: 120_000 });
      const processBefore = await cdp.send("SystemInfo.getProcessInfo");
      await page.getByRole("button", { name: "Start native signal benchmark", exact: true }).click();
      await page.waitForFunction(() => window.signalBenchmark?.complete, null, { timeout: 180000 });
      const part = await page.evaluate(() => window.signalBenchmark);
      result.rows.push(...part.rows); result.error = part.error;
      const processAfter = await cdp.send("SystemInfo.getProcessInfo");
      browserCpu.push(...processAfter.processInfo.map(info => ({ sample_rate_hz: rate, type: info.type,
        elapsed_cpu_seconds: info.cpuTime - (processBefore.processInfo.find(previous => previous.id === info.id)?.cpuTime ?? 0) })));
      writeFileSync(join(output, `rate-${rate}.json`), JSON.stringify(part, null, 2) + "\n", { mode: 0o600, flag: "wx" });
      if (part.error || part.rows.length !== 162) break;
    } finally { await page.close(); }
  }
  await cdp.detach();
  const summary = result.rows.map(row => {
    const values = row.samples.map(sample => sample.totalMs).sort((a, b) => a - b);
    return { sample_rate_hz: row.sampleRateHz, fft_size: row.fftSize, quality: row.quality, source: row.source, scene: row.scene,
      repeats: values.length, min_ms: values[0], median_ms: values[Math.floor(values.length / 2)], p95_ms: values[Math.ceil(values.length * 0.95) - 1], max_ms: values.at(-1),
      uncertainty_ms: meanUncertainty(values), observed_frames: row.observations.length, dropped_intervals: row.observations.at(-1)?.droppedFrames };
  });
  const report = { schema_version: "fluctara.signal-visual-cost.v1", started_at: before.time, measured_at: new Date().toISOString(),
    basis: "Actual native Chromium AudioContext, analysers, production metrics/canvas/runtime; identical native stereo inputs, fresh-window checks and audio-clock advancement between timings; silent physical sink. Shared host; no isolation, production SLA, acoustic or photon timing claim.",
    browser: browser.version(), node: process.version, cpu_model: cpus()[0]?.model, cpu_count: cpus().length, ram_bytes: totalmem(),
    host_load_before: before.load, host_load_after: loadavg(), browser_cpu: browserCpu, driver_cpu_microseconds: process.cpuUsage(before.cpu), source_sha256: sources,
    baseline_commit: baseline, driver_sha256: createHash("sha256").update(readFileSync("benchmarks/signal-visuals.mjs")).digest("hex"),
    error: result.error, browser_errors: errors, expected_rows: expectedRows, actual_rows: result.rows.length, summary, rows: result.rows };
  writeFileSync(join(output, "results.json"), JSON.stringify(report, null, 2) + "\n", { mode: 0o600, flag: "wx" });
  if (result.error || errors.length || result.rows.length !== expectedRows) throw new Error("The native benchmark matrix did not complete");
  const median = summary.map(row => row.median_ms);
  console.log(JSON.stringify({ rows: summary.length, repeats_per_row: 20, maximum_median_ms: Math.max(...median), output: resolve(output) }));
} finally {
  try { await browser?.close(); }
  finally { await new Promise((done, fail) => server.close(error => error ? fail(error) : done())); }
}
