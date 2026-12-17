// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Whitespace-only production audio-worklet packaging

import { lstatSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { transform } from "esbuild";

const worklets = [
  "ambient-worklet.js",
  "breath-mic-worklet.js",
  "closedloop-worklet.js",
  "loopback-worklet.js",
  "noise-worklet.js",
  "tactile-dose-worklet.js",
  "tonal-worklet.js",
  "vagal-worklet.js",
  "vocal-biofeedback-worklet.js",
];

/**
 * @typedef {object} MinifiedWorkletSummary Byte-size summary for one whitespace-compacted AudioWorklet module.
 * @property {string} name Worklet filename inside the static export directory.
 * @property {number} beforeBytes Original UTF-8 byte length prior to whitespace compaction.
 * @property {number} afterBytes Final UTF-8 byte length with the seven-line SPDX header restored.
 */

/**
 * Compact exported worklets before the service-worker content digest is made.
 * @param {string} root Static export directory containing the nine worklets.
 * @returns {Promise<MinifiedWorkletSummary[]>}
 * Per-file byte counts. Source modules and their seven-line notices are preserved;
 * syntax optimisation, identifier mangling and bundling are disabled. Refuse
 * missing, symlinked, malformed or unlicensed inputs before writing any output.
 */
export async function minifyAudioWorklets(root) {
  const outputs = [];
  for (const name of worklets) {
    const path = join(root, name);
    if (!lstatSync(path).isFile()) throw new Error(`Worklet is not a regular file: ${name}`);
    const source = readFileSync(path, "utf8");
    const lines = source.split("\n").slice(0, 7);
    if (lines.length !== 7 || !lines.every((line) => line.startsWith("// ")) ||
        // REUSE-IgnoreStart
        lines[0] !== "// SPDX-License-Identifier: AGPL-3.0-or-later") {
        // REUSE-IgnoreEnd
      throw new Error(`Worklet notice is missing: ${name}`);
    }
    const { code } = await transform(source, {
      sourcefile: name, target: "esnext", charset: "utf8", legalComments: "none",
      minifyWhitespace: true, minifySyntax: false, minifyIdentifiers: false,
    });
    outputs.push({ name, path, source, code: `${lines.join("\n")}\n${code}` });
  }
  for (const output of outputs) writeFileSync(output.path, output.code);
  return outputs.map(({ name, source, code }) => ({
    /** Worklet filename inside the static export directory. */
    name,
    /** Original UTF-8 byte length prior to whitespace compaction. */
    beforeBytes: Buffer.byteLength(source),
    /** Final UTF-8 byte length with the seven-line SPDX header restored. */
    afterBytes: Buffer.byteLength(code),
  }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.stdout.write(`${JSON.stringify(await minifyAudioWorklets(resolve(process.argv[2] ?? "out")))}\n`);
}
