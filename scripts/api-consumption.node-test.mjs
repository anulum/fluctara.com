// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Calibration of the API consumption extraction
//
// Each case writes a small TypeScript project into a temporary root and requires the exact
// operations the extraction must report. The unsafe direction is a call the snapshot omits,
// so the cases prove both the precise answers and the fallbacks to `{}` and `ANY`.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  SNAPSHOT_PATH,
  TRANSPORTS,
  createProgram,
  extractApiConsumption,
  isSourceFile,
  main,
  normalisePath,
  renderSnapshot,
} from "./api-consumption.mjs";

const TSCONFIG = {
  compilerOptions: {
    target: "ES2020",
    lib: ["dom", "esnext"],
    module: "esnext",
    moduleResolution: "bundler",
    jsx: "preserve",
    strict: true,
    noEmit: true,
    skipLibCheck: true,
  },
  include: ["**/*.ts", "**/*.tsx"],
};

/** Write a temporary project whose `src/` holds the given files. */
function project(files, tsconfig = JSON.stringify(TSCONFIG)) {
  const root = mkdtempSync(join(tmpdir(), "fluctara-api-consumption-"));
  writeFileSync(join(root, "tsconfig.json"), tsconfig);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

/** Browser-global transport rules, the part of {@link TRANSPORTS} every fixture shares. */
const GLOBALS = Object.fromEntries(Object.entries(TRANSPORTS).filter(([key]) => key.startsWith("lib#")));

/** Extract a project with the given transport rules and return `METHOD path` lines. */
function operations(files, transports = GLOBALS) {
  const root = project(files);
  try {
    const result = extractApiConsumption(createProgram(root), root, transports);
    return { lines: result.operations.map((entry) => `${entry.method} ${entry.path}`), result };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("fetch methods come from the request init or default to GET", () => {
  const { lines } = operations({
    "src/a.ts": `
      declare const unknownMethod: string;
      declare const init: RequestInit;
      declare const extra: RequestInit;
      const verb: "PUT" | "DELETE" = Math.random() > 0.5 ? "PUT" : "DELETE";
      const method = "PATCH";
      fetch("/api/v1/plain");
      fetch("/api/v1/posted", { method: "post" });
      fetch("/api/v1/union", { method: verb });
      fetch("/api/v1/unknown", { method: unknownMethod });
      fetch("/api/v1/variable-init", init);
      fetch("/api/v1/spread", { ...extra });
      fetch("/api/v1/shorthand", { method });
      fetch("/api/v1/no-method", { cache: "no-store" });
      fetch("/api/v1/parenthesised", ({ method: "DELETE" }));
      fetch("/api/v1/accessor", { get method() { return "POST"; } });
    `,
  });
  assert.deepEqual(lines, [
    "ANY /api/v1/accessor",
    "GET /api/v1/no-method",
    "DELETE /api/v1/parenthesised",
    "GET /api/v1/plain",
    "POST /api/v1/posted",
    "ANY /api/v1/shorthand",
    "ANY /api/v1/spread",
    "DELETE /api/v1/union",
    "PUT /api/v1/union",
    "ANY /api/v1/unknown",
    "ANY /api/v1/variable-init",
  ]);
});

test("WebSocket and EventSource globals and configured transports set the method", () => {
  const { lines, result } = operations(
    {
      "src/client.ts": `
        export function send(path: string, body?: object): void { void path; void body; }
        export function ping(path: string): void { void path; }
      `,
      "src/use.ts": `
        import { send, ping } from "./client";
        new WebSocket("wss://host/ws/live");
        new EventSource("/api/v1/events");
        send("/api/v1/with-body", {});
        send("/api/v1/without-body");
        ping("/api/v1/ping");
        const unrelated = (path: string) => path;
        unrelated("/api/v1/unknown-callee");
        const factory = () => fetch;
        factory()("/api/v1/no-symbol");
      `,
    },
    {
      ...GLOBALS,
      "src/client.ts#send": { kind: "body", index: 1 },
      "src/client.ts#ping": { kind: "fixed", method: "HEAD" },
      "src/missing.ts#gone": { kind: "fixed", method: "GET" },
    },
  );
  assert.deepEqual(lines, [
    "GET /api/v1/events",
    "ANY /api/v1/no-symbol{}",
    "HEAD /api/v1/ping",
    "ANY /api/v1/unknown-callee{}",
    "POST /api/v1/with-body",
    "GET /api/v1/without-body",
    "WS /ws/live",
  ]);
  assert.deepEqual(result.errors, ["transport rule src/missing.ts#gone matches no call in the app sources"]);
});

test("path text is resolved through templates, unions, constants, imports and conditionals", () => {
  const { lines } = operations({
    "src/constants.ts": `
      export const BASE = "/api/v1/imported";
      export let mutable = "/api/v1/mutable";
    `,
    "src/a.ts": `
      import { BASE, mutable } from "./constants";
      declare const id: string;
      declare const kind: "gamma" | "hrv";
      declare const count: 1 | 2;
      declare const flag: boolean;
      declare function later(): string;
      fetch(\`/api/v1/items/\${id}/history\`);
      fetch(\`/api/v1/protocols/\${kind}/generate\`, { method: "POST" });
      fetch("/api/v1/pages/" + count);
      fetch(\`\${BASE}/\${encodeURIComponent(id)}\`);
      fetch(\`\${mutable}/child\`);
      fetch(flag ? "/api/v1/yes" : "/api/v1/no");
      fetch((\`/api/v1/wrapped\` as string)!);
      fetch(\`https://example.test/api/v1/absolute?x=\${id}#frag\`);
      fetch(\`/api/v1/tail\${later()}\${later()}\`);
      fetch(later() === "/api/v1/in-condition" ? "/api/v1/after-condition" : "/elsewhere");
    `,
  });
  assert.deepEqual(lines, [
    "GET /api/v1/absolute",
    "GET /api/v1/after-condition",
    "GET /api/v1/imported/{}",
    "GET /api/v1/items/{}/history",
    "GET /api/v1/mutable{}",
    "GET /api/v1/no",
    "GET /api/v1/pages/1",
    "GET /api/v1/pages/2",
    "POST /api/v1/protocols/gamma/generate",
    "POST /api/v1/protocols/hrv/generate",
    "GET /api/v1/tail{}",
    "GET /api/v1/wrapped",
    "GET /api/v1/yes",
  ]);
});

test("constants and function returns take the methods of their uses", () => {
  const { lines } = operations({
    "src/a.ts": `
      declare function unknown(value: unknown): void;
      const POSTED = "/api/v1/posted-constant";
      fetch(POSTED, { method: "POST" });
      const EMBEDDED = "/api/v1/embedded";
      fetch(\`\${EMBEDDED}/child\`);
      const UNUSED = "/api/v1/unused";
      const HANDED = "/api/v1/handed";
      unknown(HANDED);
      let root = "/api/v1/root";
      const derived = \`\${root}/x\`;
      unknown(derived);
      const SHORTHAND = "/api/v1/shorthand-property";
      fetch(SHORTHAND);
      unknown({ SHORTHAND });
      const FIRST = "/api/v1/aliased";
      const SECOND = FIRST;
      fetch(SECOND, { method: "PUT" });
      function socketUrl(): string {
        return \`\${location.origin.replace(/^http/, "ws")}/ws/stream\`;
      }
      new WebSocket(socketUrl());
      const arrowUrl = () => "/api/v1/arrow";
      fetch(arrowUrl());
      function passedAround(): string {
        return "/api/v1/passed-around";
      }
      unknown(passedAround);
      unknown(function () {
        return "/api/v1/anonymous";
      });
      export { UNUSED };
    `,
  });
  assert.deepEqual(lines, [
    "PUT /api/v1/aliased",
    "ANY /api/v1/anonymous{}",
    "GET /api/v1/arrow",
    "GET /api/v1/embedded/child",
    "ANY /api/v1/handed{}",
    "ANY /api/v1/passed-around{}",
    "POST /api/v1/posted-constant",
    "ANY /api/v1/root{}",
    "GET /api/v1/shorthand-property",
    "ANY /api/v1/shorthand-property{}",
    "ANY /api/v1/unused{}",
    "WS /ws/stream",
  ]);
});

test("object properties, JSX attributes and deep alias chains fall back safely", () => {
  const chain = Array.from({ length: 12 }, (_, index) =>
    index === 0 ? `const C0 = "/api/v1/deep";` : `const C${index} = C${index - 1};`,
  ).join("\n");
  const many = Array.from({ length: 20 }, (_, index) => `"v${index}"`).join(" | ");
  const huge = Array.from({ length: 300 }, (_, index) => `"h${index}"`).join(" | ");
  const { lines } = operations({
    "src/a.tsx": `
      declare const verb: string;
      declare const left: ${many};
      declare const right: ${many};
      declare const wide: ${huge};
      declare const mixed: string | "x";
      export const specs = [
        { path: "/api/v1/with-method", method: "DELETE" },
        { path: "/api/v1/unknown-method", method: verb },
        { path: "/api/v1/without-method" },
      ];
      export const link = <a href="/api/v1/download">download</a>;
      export const expression = <a href={"/api/v1/expression"}>x</a>;
      ${chain}
      fetch(C11, { method: "PATCH" });
      fetch(\`/api/v1/product/\${left}/\${right}\`);
      fetch(\`/api/v1/wide/\${wide}\`);
      fetch(\`/api/v1/mixed/\${mixed}\`);
      const nested = "/api/v1/" + ("a" + ("b" + ("c" + ("d" + ("e" + ("f" + ("g" + ("h" + ("i" + "j")))))))));
      fetch(nested);
    `,
  });
  assert.deepEqual(lines, [
    "GET /api/v1/abc{}",
    "ANY /api/v1/deep{}",
    "GET /api/v1/download",
    "GET /api/v1/expression",
    "GET /api/v1/mixed/{}",
    ...Array.from({ length: 20 }, (_, index) => `GET /api/v1/product/v${index}/{}`).sort(),
    "ANY /api/v1/unknown-method{}",
    "GET /api/v1/wide/{}",
    "DELETE /api/v1/with-method{}",
    "ANY /api/v1/without-method{}",
  ]);
});

test("sources are scoped to application files and merged per operation", () => {
  assert.equal(isSourceFile("src/a.js"), true);
  assert.equal(isSourceFile("src/a.jsx"), true);
  assert.equal(isSourceFile("src/a.test.js"), false);
  assert.equal(isSourceFile("src/a.spec.jsx"), false);
  assert.equal(isSourceFile("src/a.ts"), true);
  assert.equal(isSourceFile("src/a.tsx"), true);
  assert.equal(isSourceFile("src/a.test.ts"), false);
  assert.equal(isSourceFile("src/a.spec.tsx"), false);
  assert.equal(isSourceFile("src/types.d.ts"), false);
  assert.equal(isSourceFile("src/a.mjs"), false);
  const { result } = operations({
    "src/a.ts": `fetch("/api/v1/shared"); fetch("/api/v1/shared", { method: "POST" });`,
    "src/b.ts": `fetch("/api/v1/shared");`,
    "src/a.test.ts": `fetch("/api/v1/test-only");`,
    "outside/c.ts": `fetch("/api/v1/outside");`,
  });
  assert.deepEqual(result.operations, [
    { method: "GET", path: "/api/v1/shared", sources: ["src/a.ts", "src/b.ts"] },
    { method: "POST", path: "/api/v1/shared", sources: ["src/a.ts"] },
  ]);
});

test("path normalisation keeps the API part and collapses unknown runs", () => {
  assert.equal(normalisePath("no api here"), null);
  assert.equal(normalisePath("{}/ws/x/api/y"), "/ws/x/api/y");
  assert.equal(normalisePath("/api/v1/a{}{}{}/b?c#d"), "/api/v1/a{}/b");
  assert.equal(normalisePath("/api/v1/a#d?e"), "/api/v1/a");
});

test("an unreadable tsconfig fails loudly", () => {
  const root = project({}, "{ not json");
  try {
    assert.throws(() => createProgram(root), /expected/i);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("main writes, confirms, and rejects missing or stale snapshots and stale rules", () => {
  const root = project({ "src/a.ts": `fetch("/api/v1/one"); const x: string = ""; fetch(x);` });
  const output = [];
  const write = (line) => output.push(line);
  try {
    mkdirSync(join(root, "config"));
    assert.equal(main([], root, write, GLOBALS), 1);
    assert.match(output.pop(), /is missing/);
    assert.equal(main(["--write"], root, write, GLOBALS), 0);
    assert.equal(output.pop(), "API consumption snapshot written: 1 operations");
    assert.equal(readFileSync(join(root, SNAPSHOT_PATH), "utf8"), renderSnapshot([{ method: "GET", path: "/api/v1/one", sources: ["src/a.ts"] }]));
    assert.equal(main([], root, write, GLOBALS), 0);
    assert.equal(output.pop(), "API consumption snapshot current: 1 operations, 0 with a method not known statically");
    writeFileSync(join(root, SNAPSHOT_PATH), "{}\n");
    assert.equal(main([], root, write, GLOBALS), 1);
    assert.match(output.pop(), /is stale/);
    assert.equal(main([], root, write, { "src/gone.ts#send": { kind: "fixed", method: "GET" } }), 1);
    assert.equal(output.pop(), "transport rule src/gone.ts#send matches no call in the app sources");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the committed snapshot matches the application sources", (context) => {
  const printed = context.mock.method(console, "log", () => undefined);
  assert.equal(main(), 0, printed.mock.calls.map((call) => call.arguments[0]).join("\n"));
  assert.match(String(printed.mock.calls.at(-1).arguments[0]), /^API consumption snapshot current: \d+ operations/);
  printed.mock.restore();
});


test("Cymatics request methods are read from the third argument with a GET default", () => {
  const transports = { ...GLOBALS, "src/client.ts#request": { kind: "method", index: 2, method: "GET" } };
  const { lines, result } = operations({
    "src/client.ts": `
      export function request(path: string, signal: AbortSignal, method = "GET", value?: unknown) {
        return fetch(path, { signal, method, body: JSON.stringify(value) });
      }
    `,
    "src/use.ts": `
      import { request } from "./client";
      declare const signal: AbortSignal;
      declare const method: string;
      declare const write: "PUT" | "DELETE";
      request("/api/v1/cymatics/catalogue", signal);
      request("/api/v1/cymatics/workspace", signal);
      request("/api/v1/cymatics/workspace", signal, "PUT", {});
      request("/api/v1/cymatics/workspace", signal, "DELETE");
      request("/api/v1/cymatics/images", signal, "post", {});
      request("/api/v1/cymatics/spectrum", signal, "POST", {});
      request("/api/v1/unknown", signal, method);
      request("/api/v1/union", signal, write);
      request("/api/v1/explicit-undefined", signal, undefined);
    `,
  }, transports);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(lines, [
    "GET /api/v1/cymatics/catalogue", "POST /api/v1/cymatics/images", "POST /api/v1/cymatics/spectrum",
    "DELETE /api/v1/cymatics/workspace", "GET /api/v1/cymatics/workspace", "PUT /api/v1/cymatics/workspace",
    "ANY /api/v1/explicit-undefined", "DELETE /api/v1/union", "PUT /api/v1/union", "ANY /api/v1/unknown",
  ]);
});

test("the actual Cymatics client enumerates all six exact HTTP operations", () => {
  const { operations, errors } = extractApiConsumption(createProgram());
  assert.deepEqual(errors, []);
  assert.deepEqual(operations.filter((entry) => entry.sources.includes("src/lib/cymatics/client.ts")), [
    { method: "GET", path: "/api/v1/cymatics/catalogue", sources: ["src/lib/cymatics/client.ts"] },
    { method: "POST", path: "/api/v1/cymatics/images", sources: ["src/lib/cymatics/client.ts"] },
    { method: "POST", path: "/api/v1/cymatics/spectrum", sources: ["src/lib/cymatics/client.ts"] },
    { method: "DELETE", path: "/api/v1/cymatics/workspace", sources: ["src/lib/cymatics/client.ts"] },
    { method: "GET", path: "/api/v1/cymatics/workspace", sources: ["src/lib/cymatics/client.ts"] },
    { method: "PUT", path: "/api/v1/cymatics/workspace", sources: ["src/lib/cymatics/client.ts"] },
  ]);
});

test("the actual sleep recording client consumes all nineteen native operations with exact verbs", () => {
  const { operations, errors } = extractApiConsumption(createProgram());
  assert.deepEqual(errors, []);
  const sleep = operations.filter((entry) => entry.sources.includes("src/lib/sleep/client.ts"));
  assert.equal(sleep.length, 19);
  assert.deepEqual(sleep.map((entry) => entry.method + " " + entry.path).sort(), [
    "POST /api/v1/sleep/audio/render",
    "GET /api/v1/sleep/circadian", "GET /api/v1/sleep/circadian/recommend",
    "POST /api/v1/sleep/circadian/profile", "GET /api/v1/sleep/dreams",
    "POST /api/v1/sleep/dreams/start", "POST /api/v1/sleep/dreams/{}/cue",
    "POST /api/v1/sleep/dreams/{}/stop", "GET /api/v1/sleep/sessions",
    "GET /api/v1/sleep/sessions/{}", "POST /api/v1/sleep/sessions/start",
    "POST /api/v1/sleep/sessions/{}/stage", "POST /api/v1/sleep/sessions/{}/stop",
    "GET /api/v1/sleep/stages",
    "GET /api/v1/sleep/tmr/plans", "POST /api/v1/sleep/tmr/plans",
    "DELETE /api/v1/sleep/tmr/plans/{}", "POST /api/v1/sleep/tmr/plans/{}/evaluate-gate",
    "POST /api/v1/sleep/tmr/plans/{}/recall",
  ].sort());
  assert.ok(sleep.every((entry) => entry.sources.length === 1));
});

test("the CLI entry point reports the committed snapshot and stays silent on import", () => {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const script = join(root, "scripts/api-consumption.mjs");
  const run = spawnSync(process.execPath, [script], { cwd: root, encoding: "utf8", timeout: 600_000 });
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /API consumption snapshot current:/);

  const imported = spawnSync(process.execPath, ["--input-type=module", "-e", `await import(${JSON.stringify(script)});`], {
    cwd: root,
    encoding: "utf8",
    timeout: 600_000,
  });
  assert.equal(imported.status, 0, imported.stderr);
  assert.equal(imported.stdout, "");
});
test("a type query is not a runtime use and a real escape still widens the route", () => {
  const { lines } = operations({
    "src/client.ts": `
      const path = "/api/v1/example";
      type Allowed = typeof path;
      fetch(path, {method: "POST"});
      const shared = "/api/v1/elsewhere";
      const value: typeof shared = shared;
      fetch(value);
      forward(shared);
    `,
  });
  assert.deepEqual(lines.sort(), [
    "ANY /api/v1/elsewhere{}", "GET /api/v1/elsewhere", "POST /api/v1/example",
  ].sort());
});

test("the application binds actual client verbs without counting session comparisons", () => {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const { operations } = JSON.parse(readFileSync(join(root, SNAPSHOT_PATH), "utf8"));
  const sent = new Set(operations.map(({ method, path }) => method + " " + path));
  assert.deepEqual(operations.filter(({ method }) => method === "ANY"), []);
  for (const path of [
    "register", "login", "mfa/verify", "passkeys/authentication/verify", "passkeys/signup/verify",
    "passkeys/recovery/verify", "password-reset/confirm", "email/change/confirm", "logout", "logout-all", "refresh",
  ]) assert.ok(sent.has("POST /api/v1/auth/" + path), path);
  assert.ok(operations.every(({ sources }) => !sources.includes("src/lib/session-transition.ts")));
  const expected = {
    "components/devices/sensory-assets.js": ["GET /api/v1/catalogue/anatomy/{}"],
    "lib/ssgf/stream.ts": ["WS /ws/ssgf"],
    "lib/audio-resources.ts": [
      "GET /api/v1/audio/usage", "GET /api/v1/audio/operations",
      "GET /api/v1/audio/operations/{}/result", "POST /api/v1/audio/operations/{}/reconcile",
    ],
    "lib/protocol-audio.ts": ["gamma", "hrv", "tinnitus"].flatMap((kind) => [
      "GET /api/v1/protocols/info/" + kind, "POST /api/v1/protocols/" + kind + "/generate",
    ]),
    "components/VagalPlayer.tsx": ["POST /api/v1/protocols/vagus/generate"],
    "lib/experience-bundle-client.ts": [
      "GET /api/v1/studio/experience-bundles/capabilities", "GET /api/v1/studio/experience-bundles/references",
      "POST /api/v1/studio/experience-bundles/export", "POST /api/v1/studio/experience-bundles/import",
      "POST /api/v1/studio/exports/{}/download-access",
    ],
    "lib/studio-export-client.ts": [
      "GET /api/v1/studio/exports", "POST /api/v1/studio/exports", "GET /api/v1/studio/exports/{}",
      "GET /api/v1/studio/exports/capabilities", "POST /api/v1/studio/exports/{}/cancel",
      "POST /api/v1/studio/exports/{}/download-access", "GET /api/v1/studio/exports/{}/download",
    ],
    "lib/studio-projects.ts": [
      "GET /api/v1/studio/projects", "POST /api/v1/studio/projects", "GET /api/v1/studio/projects/{}",
      "PUT /api/v1/studio/projects/{}", "DELETE /api/v1/studio/projects/{}",
      "GET /api/v1/studio/projects/{}/export", "POST /api/v1/studio/projects/import",
    ],
  };
  for (const [source, required] of Object.entries(expected)) {
    const actual = operations.filter(({ sources }) => sources.includes("src/" + source));
    assert.deepEqual(actual.map(({ method, path }) => method + " " + path).sort(), required.sort(), source);
  }
});

test("JavaScript fetches count, DOM cache keys stay local and unknown put calls still widen", () => {
  const { lines } = operations({
    "src/loader.js": `
      async function load(name) {
        const cache = await caches.open("reference");
        const key = "/api/v1/asset/" + name;
        await cache.match(key);
        await cache.put(key, new Response());
        await cache.match("/api/v1/local-only");
        await cache.add("/api/v1/network");
        fetch(key + "?version=1");
      }
    `,
    "src/client.ts": `
      declare const sink: { put(path: string): void };
      sink.put("/api/v1/remote");
      "/".match("/api/v1/pattern");
    `,
    "src/loader.test.js": 'fetch("/api/v1/test-only")',
  });
  assert.deepEqual(lines.sort(), [
    "ANY /api/v1/network{}", "ANY /api/v1/pattern{}", "ANY /api/v1/remote{}", "GET /api/v1/asset/{}",
  ]);
});
