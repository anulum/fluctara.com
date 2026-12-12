// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Chromium accessibility checks for generated public guides.

import { globSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";
import { createStaticServer } from "./static-export-server.mjs";

const root = resolve(import.meta.dirname, "..");
const policy = JSON.parse(await readFile(resolve(root, "config/web-baseline.json"), "utf8"));
// This loopback server previews the TypeDoc artifact with its own generated scripts.
delete policy.securityHeaders["Content-Security-Policy"];
const site = resolve(root, "build/docs-site");
const axe = await readFile(resolve(root, "build/docs-tools/axe.min.js"), "utf8");
const axeOptions = {
  runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
  resultTypes: ["violations", "incomplete"],
};
const axeQuery = "window.axe.run(" + JSON.stringify(axeOptions) + ")";
const html = globSync("**/*.html", { cwd: site }).sort();
if (!html.includes("index.html") || !html.includes("documents/workspaces.html")) {
  throw new Error("Build the public documentation before the browser audit");
}

const server = createStaticServer({ root: site, policy });
await new Promise((onListen, onError) => {
  server.once("error", onError);
  server.listen(0, "127.0.0.1", onListen);
});
const origin = "http://127.0.0.1:" + server.address().port;
const results = {};
try {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await context.route("**/*", (route) => route.request().url().startsWith(origin + "/")
      ? route.continue()
      : route.abort());
    const page = await context.newPage();
    for (const path of html) {
      const response = await page.goto(origin + "/" + path, { waitUntil: "load" });
      if (!response?.ok()) throw new Error("Failed to open " + path);
      await page.evaluate(axe);
      results[path] = await page.evaluate(axeQuery);
    }
  } finally {
    await browser.close();
  }
} finally {
  server.close();
}
await writeFile(resolve(root, "build/docs-accessibility.json"), JSON.stringify(results, null, 2) + "\n");

let violations = 0;
for (const [path, result] of Object.entries(results)) {
  for (const issue of result.violations) {
    console.error(path + ": " + issue.id + " (" + issue.nodes.length + " nodes)");
    violations += 1;
  }
}
console.log("Checked " + html.length + " rendered pages. " + violations + " violations.");
process.exitCode = Number(violations > 0);
