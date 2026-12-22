// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Public documentation inputs and rendered link checks.

import { spawnSync } from "node:child_process";
import { mkdir, readFile, readdir, realpath, writeFile } from "node:fs/promises";
import { extname, join, relative, resolve, sep } from "node:path";
import { parseArgs } from "node:util";
import { JSDOM } from "jsdom";

const root = resolve(import.meta.dirname, "..");
const config = JSON.parse(await readFile(join(root, "typedoc.site.json"), "utf8"));
const { values } = parseArgs({
  options: {
    inputs: { type: "boolean" },
    prepare: { type: "boolean" },
    prose: { type: "boolean" },
    external: { type: "boolean" },
    site: { type: "string", default: config.out },
  },
});

const privatePath = /(?:^|\/)(?:\.coordination|internal|\.git|\.env[^/]*|agents(?:\.override)?\.md|(?:claude|codex|gemini|grok|kimi|\.agent)\.md)(?:\/|$)/i;
const mediaTypes = new Set([".md", ".png", ".jpg", ".svg", ".cff", ".txt"]);

async function guideInputs() {
  if (config.readme !== "README.md" || !Array.isArray(config.projectDocuments) || !config.projectDocuments.length) {
    throw new Error("Set the public guide inputs in typedoc.site.json");
  }

  const files = [config.readme, ...config.projectDocuments];
  for (const file of files) {
    const path = resolve(root, file);
    if (relative(root, path).split(sep).join("/") !== file ||
        (file !== "README.md" && !file.startsWith("docs/")) ||
        extname(file) !== ".md" || privatePath.test(file) ||
        await realpath(path) !== path) {
      throw new Error("Invalid public guide input: " + file);
    }
  }
  return files;
}

function allowedFile(path) {
  if (privatePath.test(path)) return false;
  const type = extname(path);
  if (path.startsWith("assets/")) return [".css", ".js", ".svg"].includes(type);
  if (path.startsWith("documents/")) return type === ".html";
  if (path.startsWith("media/")) return mediaTypes.has(type) || path === "media/LICENSE";
  return [".nojekyll", "index.html", "hierarchy.html", "modules.html", "llms.txt"].includes(path);
}

/** Return the llms.txt index of the built guides: a title, a summary, then one link per guide. */
async function guideIndex(directory) {
  const entries = [];
  for (const file of config.projectDocuments) {
    const page = "documents/" + relative("docs", file).split(sep).join("_").replace(/\.md$/, ".html");
    const dom = new JSDOM(await readFile(join(directory, page), "utf8"));
    const guide = dom.window.document.querySelector(".tsd-typography");
    const heading = guide?.querySelector("h1")?.textContent.trim();
    const opening = guide?.querySelector("p")?.textContent.replace(/\s+/g, " ").trim();
    dom.window.close();
    if (!heading || !opening) throw new Error("Start the guide with a heading and a paragraph: " + file);
    entries.push("- [" + heading + "](" + page + "): " + opening.split(/(?<=[.!?])\s+(?=[A-Z0-9])/)[0]);
  }
  return "# " + config.name + "\n\n> The guides of the Fluctara web app: its workspaces and their limits, " +
    "and how the app is developed and checked.\n\n## Guides\n\n" + entries.join("\n") + "\n";
}

async function verifyRenderedSite(directory) {
  const entries = await readdir(directory, { recursive: true, withFileTypes: true });
  const files = new Set();
  for (const entry of entries) {
    if (entry.isDirectory()) continue;
    const path = relative(directory, join(entry.parentPath, entry.name)).split(sep).join("/");
    if (!entry.isFile() || !allowedFile(path)) {
      throw new Error("Unexpected file in public documentation: " + path);
    }
    files.add(path);
  }
  if (!files.has("index.html") || !files.has("documents/workspaces.html")) {
    throw new Error("The site must contain its home page and workspace guide");
  }

  const origin = "https://documentation.invalid";
  const pages = new Map();
  for (const path of files) {
    if (!path.endsWith(".html")) continue;
    const dom = new JSDOM(await readFile(join(directory, path), "utf8"), { url: origin + "/" + path });
    const document = dom.window.document;
    pages.set(path, {
      ids: new Set(Array.from(document.querySelectorAll("[id]"), (element) => element.id)),
      links: Array.from(document.querySelectorAll("a[href]"), (element) => element.href),
    });
    dom.window.close();
  }

  let checked = 0;
  for (const [source, page] of pages) {
    for (const href of page.links) {
      const target = new URL(href);
      if (target.origin !== origin) continue;
      const pathname = decodeURIComponent(target.pathname).slice(1);
      const file = pathname.endsWith("/") || !pathname ? pathname + "index.html" : pathname;
      const fragment = decodeURIComponent(target.hash.slice(1));
      if (!files.has(file) || (fragment && !pages.get(file)?.ids.has(fragment))) {
        throw new Error(source + " links to a missing page or target: " + target.pathname + target.hash);
      }
      checked += 1;
    }
  }
  console.log("Checked " + checked + " navigation links across " + pages.size + " rendered pages.");
}

/** Require the llms.txt of the site to index the guides as they are built. */
async function verifyIndex(directory) {
  if (await readFile(join(directory, "llms.txt"), "utf8") !== await guideIndex(directory)) {
    throw new Error("Build the documentation again: llms.txt does not match the guides");
  }
}

async function prepareNavigation(directory) {
  const path = join(directory, "modules.html");
  const dom = new JSDOM(await readFile(path, "utf8"));
  const anchors = dom.window.document.querySelectorAll("summary a[href]");
  // Keep permalink controls in the associated section, outside its focusable toggle.
  for (const anchor of anchors) {
    const summary = anchor.closest("summary");
    const name = anchor.parentElement.textContent.trim();
    anchor.removeAttribute("aria-label");
    anchor.removeAttribute("class");
    anchor.textContent = "Link to " + name;
    summary.after(anchor);
  }
  await writeFile(path, dom.serialize(), "utf8");
  dom.window.close();
  console.log("Prepared " + anchors.length + " guide navigation links.");
}

async function checkLinks(directory, external) {
  const cache = join(root, "build/docs-link-cache");
  await mkdir(cache, { recursive: true });
  const flags = external
    ? [
      "--scheme", "https", "--scheme", "http", "--exclude-all-private",
      "--cache", "--max-cache-age", "1d", "--max-concurrency", "8",
      "--timeout", "8", "--max-retries", "1",
      "--format", "json", "--output", join(root, "build/docs-external-links.json"),
    ]
    : ["--offline"];
  const result = spawnSync(
    join(root, "build/docs-tools/lychee"),
    [...flags, "--no-progress", "--root-dir", directory, "--", join(directory, "**", "*.html")],
    { cwd: cache, stdio: "inherit" },
  );
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}

const inputs = await guideInputs();
if (values.prose) {
  const result = spawnSync(join(root, "build/docs-tools/vale"), inputs, { cwd: root, stdio: "inherit" });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} else if (values.prepare) {
  const site = resolve(root, values.site);
  await prepareNavigation(site);
  await writeFile(join(site, "llms.txt"), await guideIndex(site), "utf8");
} else if (values.inputs) {
  console.log("Read " + inputs.length + " public documentation inputs.");
} else {
  const site = resolve(root, values.site);
  await verifyRenderedSite(site);
  await verifyIndex(site);
  await checkLinks(site, values.external);
}
