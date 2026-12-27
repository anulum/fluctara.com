// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real-Chromium WebGL2 & Canvas2D 60/120 FPS isoluminant quadrature benchmark

import { build } from "esbuild";
import { chromium } from "playwright";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { cpus, loadavg, totalmem } from "node:os";
import { isAbsolute, join, resolve } from "node:path";

const output = process.argv[2];
if (!output || !isAbsolute(output)) {
  throw new Error("Supply an explicit absolute owned benchmark directory");
}
mkdirSync(output, { mode: 0o700 });

const trackedFiles = [
  "src/lib/cymatics/contracts.ts",
  "src/lib/cymatics/quadrature-field.ts",
  "src/lib/cymatics/quadrature-renderer.ts",
  "src/lib/visual-dose.ts",
];
const sourceSha256 = Object.fromEntries(
  trackedFiles.map((file) => [
    file,
    createHash("sha256").update(readFileSync(file, "utf8")).digest("hex"),
  ]),
);

const entrySource = `
import { KINDS, PALETTES, defaultStudy } from ${JSON.stringify(resolve("src/lib/cymatics/contracts.ts"))};
import {
  buildIsoluminantLutRgba,
  renderQuadratureRgbaInto,
  screenRgbaFramesItuBt1702,
} from ${JSON.stringify(resolve("src/lib/cymatics/quadrature-field.ts"))};
import { createQuadratureRenderer } from ${JSON.stringify(resolve("src/lib/cymatics/quadrature-renderer.ts"))};
import { meanUncertainty } from ${JSON.stringify(resolve("benchmarks/uncertainty.mjs"))};

async function runBenchmark() {
  const rows = [];
  const resolutions = [[256, 144], [640, 360]];
  let webglRendererName = "unknown";

  for (const [width, height] of resolutions) {
    const glCanvas = document.createElement("canvas");
    glCanvas.width = width;
    glCanvas.height = height;
    document.body.appendChild(glCanvas);
    const glRenderer = await createQuadratureRenderer(glCanvas, { gpu: null });
    const gl = glCanvas.getContext("webgl2");
    if (gl && webglRendererName === "unknown") {
      const dbg = gl.getExtension("WEBGL_debug_renderer_info");
      webglRendererName = String(
        dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      );
    }

    for (let idx = 0; idx < KINDS.length; idx++) {
      const kind = KINDS[idx];
      const palette = PALETTES[idx % PALETTES.length];
      const study = defaultStudy(kind);

      // Warm-up 5 frames:
      for (let w = 0; w < 5; w++) {
        glRenderer.render({ study, palette, angleRad: w * 0.2, livePeakHz: 110, liveRms: 0.45 });
      }
      gl?.finish();

      const samplesMs = [];
      for (let i = 0; i < 30; i++) {
        const t0 = performance.now();
        glRenderer.render({ study, palette, angleRad: i * 0.1, livePeakHz: 110, liveRms: 0.45 });
        gl?.finish();
        samplesMs.push(performance.now() - t0);
      }

      const readbackFrames = [];
      for (let s = 0; s < 4; s++) {
        glRenderer.render({ study, palette, angleRad: (s * Math.PI) / 2, livePeakHz: 110, liveRms: 0.45 });
        const px = new Uint8Array(width * height * 4);
        gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, px);
        readbackFrames.push(px);
      }
      const screening = screenRgbaFramesItuBt1702(readbackFrames, width, height);

      // CPU Canvas2D comparison at the same resolution:
      const lut = buildIsoluminantLutRgba(palette);
      const rgba = new Uint8ClampedArray(width * height * 4);
      const cpuSamplesMs = [];
      for (let i = 0; i < 10; i++) {
        const t0 = performance.now();
        renderQuadratureRgbaInto(rgba, width, height, {
          study, palette, angleRad: i * 0.1, livePeakHz: 110, liveRms: 0.45,
        }, lut);
        cpuSamplesMs.push(performance.now() - t0);
      }

      samplesMs.sort((a, b) => a - b);
      cpuSamplesMs.sort((a, b) => a - b);
      rows.push({
        kind,
        palette,
        width,
        height,
        gpu_backend: glRenderer.backend,
        gpu_median_ms: samplesMs[Math.floor(samplesMs.length / 2)],
        gpu_p95_ms: samplesMs[Math.ceil(samplesMs.length * 0.95) - 1],
        gpu_uncertainty_ms: meanUncertainty(samplesMs),
        cpu_fallback_median_ms: cpuSamplesMs[Math.floor(cpuSamplesMs.length / 2)],
        cpu_fallback_uncertainty_ms: meanUncertainty(cpuSamplesMs),
        isoluminant_passes: screening.passes,
        max_luminance_swing: screening.maxLuminanceSwing,
        max_red_ratio: screening.maxRedRatio,
      });
    }
    glRenderer.dispose();
    glCanvas.remove();
  }
  return { complete: true, webgl_renderer: webglRendererName, rows };
}
window.__startQuadratureBench = runBenchmark;
`;

const entryPath = join(output, "entry.ts");
writeFileSync(entryPath, entrySource, { mode: 0o600, flag: "wx" });
await build({
  entryPoints: [entryPath],
  outfile: join(output, "bundle.js"),
  bundle: true,
  platform: "browser",
  format: "esm",
  target: "es2022",
  absWorkingDir: process.cwd(),
});
writeFileSync(
  join(output, "index.html"),
  '<!doctype html><html lang="en"><meta charset="utf-8"><title>Quadrature benchmark</title><script type="module" src="/bundle.js"></script></html>',
  { mode: 0o600, flag: "wx" },
);

const server = createServer((req, res) => {
  const path = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
  const asset = path === "/" ? "index.html" : path === "/bundle.js" ? "bundle.js" : null;
  if (!asset) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(200, {
    "Content-Type": asset.endsWith("html") ? "text/html" : "text/javascript",
    "Cache-Control": "no-store",
  });
  res.end(readFileSync(join(output, asset)));
});
await new Promise((done, fail) => {
  server.once("error", fail);
  server.listen(0, "127.0.0.1", done);
});
const addr = server.address();
if (!addr || typeof addr === "string") throw new Error("Benchmark server address unavailable");

const startedAt = new Date().toISOString();
const loadBefore = loadavg();
let browser;
try {
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${addr.port}/`, {
    waitUntil: "domcontentloaded",
    timeout: 120_000,
  });
  await page.waitForFunction(() => typeof window.__startQuadratureBench === "function", null, {
    timeout: 120_000,
  });
  const bench = await page.evaluate(() => window.__startQuadratureBench());
  const report = {
    schema_version: "fluctara.quadrature-cymatics-bench.v1",
    started_at: startedAt,
    measured_at: new Date().toISOString(),
    browser: browser.version(),
    webgl_renderer: bench.webgl_renderer,
    node: process.version,
    cpu_model: cpus()[0]?.model,
    cpu_count: cpus().length,
    ram_bytes: totalmem(),
    host_load_before: loadBefore,
    host_load_after: loadavg(),
    source_sha256: sourceSha256,
    frame_budget_120hz_ms: 1000 / 120,
    frame_budget_60hz_ms: 1000 / 60,
    rows: bench.rows,
  };
  writeFileSync(join(output, "results.json"), JSON.stringify(report, null, 2) + "\n", {
    mode: 0o600,
    flag: "wx",
  });
  const allPass = bench.rows.every((r) => r.isoluminant_passes);
  if (!allPass) {
    throw new Error("Isoluminance or saturated-red invariance check failed");
  }
  console.log(
    JSON.stringify({
      rows: bench.rows.length,
      webgl_renderer: bench.webgl_renderer,
      max_256x144_median_ms: Math.max(
        ...bench.rows.filter((r) => r.width === 256).map((r) => r.gpu_median_ms),
      ),
      max_640x360_median_ms: Math.max(
        ...bench.rows.filter((r) => r.width === 640).map((r) => r.gpu_median_ms),
      ),
      max_luminance_swing: Math.max(...bench.rows.map((r) => r.max_luminance_swing)),
      max_red_ratio: Math.max(...bench.rows.map((r) => r.max_red_ratio)),
      output: resolve(output),
    }),
  );
} finally {
  await browser?.close();
  await new Promise((done, fail) => server.close((err) => (err ? fail(err) : done())));
}
