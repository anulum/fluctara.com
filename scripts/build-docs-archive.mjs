// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Versioned archives of rendered frontend documentation.

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { cp, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: {
    verify: { type: "boolean" },
    version: { type: "string" },
    output: { type: "string" },
    previous: { type: "string" },
  },
});
const versionPattern = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/;
const source = resolve("build/docs-site");

async function archive(version, output, previous) {
  if (!versionPattern.test(version ?? "") || !output) {
    throw new Error("Supply a release version and a new output directory");
  }
  if (!existsSync(join(source, "index.html"))) throw new Error("Build the documentation first");
  const target = resolve(output);
  if (existsSync(target)) throw new Error("Output already exists: " + target);

  let retained = [];
  if (previous) {
    const archiveDirectory = resolve(previous);
    const previousManifest = JSON.parse(await readFile(join(archiveDirectory, "versions.json"), "utf8"));
    if (!Array.isArray(previousManifest.versions) ||
        previousManifest.versions.some((entry) => typeof entry !== "string" || !versionPattern.test(entry)) ||
        !previousManifest.versions.includes(previousManifest.latest) ||
        new Set(previousManifest.versions).size !== previousManifest.versions.length) {
      throw new Error("Invalid previous documentation versions");
    }
    retained = previousManifest.versions;
    if (retained.includes(version)) throw new Error("Version already archived: " + version);
  }

  const versions = [version, ...retained];
  await mkdir(dirname(target), { recursive: true });
  const staging = await mkdtemp(join(dirname(target), ".docs-archive-"));
  try {
    await mkdir(join(staging, "versions"));
    for (const earlier of retained) {
      await cp(join(resolve(previous), "versions", earlier), join(staging, "versions", earlier), {
        recursive: true,
        errorOnExist: true,
        force: false,
      });
    }
    await cp(source, join(staging, "versions", version), { recursive: true });
    await cp(source, join(staging, "latest"), { recursive: true });
    await writeFile(join(staging, "versions.json"), JSON.stringify({ latest: version, versions }, null, 2) + "\n");
    const links = versions.map((entry) => '<li><a href="versions/' + entry + '/">' + entry + "</a></li>");
    await writeFile(
      join(staging, "index.html"),
      '<!doctype html><html lang="en-GB"><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width, initial-scale=1">' +
      "<title>Fluctara app documentation versions</title><main><h1>Fluctara app documentation</h1>" +
      '<p><a href="latest/">Latest version (' + version + ")</a></p><h2>All versions</h2><ul>" +
      links.join("") + "</ul></main></html>\n",
    );
    if (existsSync(target)) throw new Error("Output already exists: " + target);
    await rename(staging, target);
  } finally {
    await rm(staging, { force: true, recursive: true });
  }
}

if (values.verify) {
  await mkdir("build", { recursive: true });
  const proof = await mkdtemp(resolve("build/docs-archive-check-"));
  try {
    const first = join(proof, "first");
    const second = join(proof, "second");
    await archive("0.0.1", first);
    await archive("0.0.2", second, first);
    const bytes = (directory, path) => readFile(join(directory, path));
    assert.deepEqual(await bytes(first, "latest/index.html"), await bytes(second, "versions/0.0.1/index.html"));
    assert.deepEqual(await bytes(second, "latest/index.html"), await bytes(second, "versions/0.0.2/index.html"));
    assert.deepEqual(JSON.parse(await bytes(second, "versions.json")), {
      latest: "0.0.2",
      versions: ["0.0.2", "0.0.1"],
    });
    await assert.rejects(archive("0.0.1", join(proof, "duplicate"), second), /Version already archived/);
    console.log("Verified two documentation versions, retained HTML and the latest version.");
  } finally {
    await rm(proof, { force: true, recursive: true });
  }
} else {
  await archive(values.version, values.output, values.previous);
}
