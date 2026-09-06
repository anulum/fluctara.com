// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — The browser harness must be able to serve the whole import graph
//
// A module the harness cannot serve is invisible to every other gate. It is not
// a type error and no unit test touches it; the harness answers 404 at import
// time and the entire graph fails to load in the browser. Exactly that happened
// when the session player gained its ambient adapter: the player stayed green
// everywhere and could not be loaded in Chromium at all.

import { readFileSync } from "node:fs";
import { dirname, join, normalize, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { HARNESS_MODULES } from "./harness-modules.mjs";

/** Specifiers a transpiled module still asks the network for. */
function valueImports(source: string): string[] {
  const specifiers: string[] = [];
  const pattern = /(?:^|\n)\s*(?:import|export)\s+(?!type\s)([^'"\n]*?)from\s+["']([^"']+)["']/g;
  for (const match of source.matchAll(pattern)) {
    // `import type {...}` is erased by transpileModule and never fetched; a
    // plain import of only types may survive, so it is still required here.
    if (!/^\s*type\s/.test(match[1])) specifiers.push(match[2]);
  }
  for (const match of source.matchAll(/import\(\s*["']([^"']+)["']\s*\)/g)) {
    specifiers.push(match[1]);
  }
  return specifiers;
}

const served = new Set(HARNESS_MODULES.values());

describe("the browser harness module map", () => {
  it("serves every module reachable from the modules it already serves", () => {
    const missing: string[] = [];
    for (const [url, file] of HARNESS_MODULES) {
      const source = readFileSync(resolve(process.cwd(), file), "utf8");
      for (const specifier of valueImports(source)) {
        if (!specifier.startsWith(".")) continue;
        const target = normalize(join(dirname(file), specifier));
        const candidates = [`${target}.ts`, `${target}.mjs`, `${target}.js`, join(target, "index.ts")];
        if (!candidates.some((candidate) => served.has(candidate))) {
          missing.push(`${url} (${file}) imports ${specifier}`);
        }
      }
    }
    expect(missing, `harness would 404 on:\n${missing.join("\n")}`).toEqual([]);
  });

  it("maps every url onto a file that exists", () => {
    for (const [url, file] of HARNESS_MODULES) {
      expect(() => readFileSync(resolve(process.cwd(), file)), url).not.toThrow();
    }
  });

  it("covers the session player, which the stems capture drives", () => {
    // Named explicitly: this is the module whose absence went unnoticed.
    expect(served.has("src/lib/session-player.ts")).toBe(true);
    expect(served.has("src/lib/ambient/bed-adapter.ts")).toBe(true);
    expect(served.has("src/lib/ambient/headroom.ts")).toBe(true);
    expect(served.has("src/lib/ambient/bed-scope.ts")).toBe(true);
  });
});
