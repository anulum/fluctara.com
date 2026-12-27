// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Node filesystem integration tests for static release switching.

import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createServer } from "node:http";
import { once } from "node:events";
import { spawn, spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { generateCspArtifacts, qualifyLegacyRelease } from "./generate-csp-hashes.mjs";
import { CSP_PARSER_CORPUS } from "../tests/csp-parser-corpus.mjs";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const script = join(projectRoot, "scripts", "activate-static-release.sh");

const requiredPages = [
  "verify-email", "reset-password", "account/email-change", "unsubscribe",
  "mail/preferences", "login", "membership", "session",
];

/** Materialise the independent backend link inventory without replacing custom fixture pages. */
function writePages(root) {
  for (const route of requiredPages) {
    const file = join(root, route + ".html");
    mkdirSync(dirname(file), { recursive: true });
    if (!existsSync(file)) writeFileSync(file, "<title>" + route + "</title>");
  }
}

test("every release link has an application page", () => {
  for (const route of requiredPages) {
    assert.ok(existsSync(join(projectRoot, "src/app", route, "page.tsx")), route);
  }
});

test("both export layouts require every linked page before activation", (t) => {
  const root = mkdtempSync(join(tmpdir(), "fluctara-route-export-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const candidate = release(root, "20261220T010000Z", "asset.js");
  const target = join(root, "current");
  const activate = () => spawnSync("bash", ["-s", "--", "activate", target, candidate], {
    input: readFileSync(script, "utf8"),
    encoding: "utf8",
    env: { ...process.env, RELEASE_ROOT: root, CADDY_RELOAD_CMD: "none" },
    timeout: 600_000,
  });
  for (const route of requiredPages) {
    const flat = join(candidate, route + ".html");
    rmSync(flat);
    // Rebuild the CSP artefacts so the route check itself must reject this candidate.
    generateCspArtifacts(candidate);
    for (const result of [runWith({}, "check-routes", candidate), activate()]) {
      assert.equal(result.status, 1, result.stderr);
      assert.ok(result.stderr.includes("MISSING: /" + route), result.stderr);
    }
    assert.equal(existsSync(target), false);
    assert.equal(existsSync(join(root, ".active-release.caddy")), false);
    writePages(candidate);
  }
  run("check-routes", candidate);
  const emailPage = join(candidate, "account/email-change.html");
  writeFileSync(emailPage, "");
  assert.equal(runWith({}, "check-routes", candidate).status, 1);
  rmSync(emailPage);
  symlinkSync(join(candidate, "index.html"), emailPage);
  assert.equal(runWith({}, "check-routes", candidate).status, 1);
  for (const route of requiredPages) {
    rmSync(join(candidate, route + ".html"));
    mkdirSync(join(candidate, route));
    writeFileSync(join(candidate, route, "index.html"), "<title>" + route + "</title>");
  }
  generateCspArtifacts(candidate);
  run("check-routes", candidate);
  const result = activate();
  assert.equal(result.status, 0, result.stderr);
  assert.equal(readlinkSync(target), candidate);
});

test("public verification checks email change over HTTP and rejects a soft 404", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "fluctara-route-http-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writePages(root);
  const requests = [];
  const server = createServer((request, response) => {
    const route = request.url.slice(1);
    requests.push(route);
    const file = join(root, route + ".html");
    if (!requiredPages.includes(route) || !existsSync(file)) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { "Content-Type": "text/html" }).end(readFileSync(file));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const origin = "http://127.0.0.1:" + server.address().port;
  async function check(expected, diagnostic) {
    const child = spawn("bash", [script, "check-public", origin], {
      env: { ...process.env, NO_PROXY: "127.0.0.1", no_proxy: "127.0.0.1" },
      timeout: 600_000,
    });
    let output = "";
    for (const stream of [child.stdout, child.stderr]) stream.on("data", (data) => { output += data; });
    const [code] = await once(child, "close");
    assert.equal(code, expected, output);
    assert.ok(output.includes(diagnostic), output);
  }
  const page = join(root, "account/email-change.html");
  await check(0, "ok: /account/email-change (200)");
  assert.deepEqual(requests.sort(), [...requiredPages].sort());
  rmSync(page);
  await check(1, "FAIL: /account/email-change (404");
  writeFileSync(page, "");
  await check(1, "FAIL: /account/email-change (200");
  writeFileSync(page, "<title>This page could not be found</title>");
  await check(1, "FAIL: /account/email-change (200");
});

for (const { name, html } of CSP_PARSER_CORPUS) {
  test(`streamed release accepts the build parser corpus: ${name}`, (t) => {
    const temporary = mkdtempSync(join(tmpdir(), "fluctara-parser-parity-"));
    t.after(() => rmSync(temporary, { recursive: true, force: true }));
    const releaseRoot = join(temporary, "releases");
    const candidate = join(releaseRoot, "20261203T174500Z");
    const target = join(temporary, "current");
    mkdirSync(join(candidate, "_next", "static", "chunks"), { recursive: true });
    writeFileSync(join(candidate, "index.html"), html);
    writePages(candidate);
    generateCspArtifacts(candidate);
    const result = spawnSync("bash", ["-s", "--", "activate", target, candidate, "30"], {
      input: readFileSync(script, "utf8"),
      encoding: "utf8",
      env: { ...process.env, RELEASE_ROOT: releaseRoot, CADDY_RELOAD_CMD: "none" },
      timeout: 600_000,
    });
    assert.equal(result.status, 0, `${name}: ${result.stderr}`);
    assert.equal(readlinkSync(target), candidate);
    assert.equal(readFileSync(join(target, "index.html"), "utf8"), html);
  });
}

function run(...args) {
  const result = spawnSync("bash", [script, ...args], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
}

function writeCspPolicy(dir, { legacy = false } = {}) {
  if (legacy) {
    qualifyLegacyRelease(dir);
  } else {
    generateCspArtifacts(dir);
  }
}

function release(root, stamp, asset, { withCsp = true } = {}) {
  const path = join(root, stamp);
  mkdirSync(join(path, "_next", "static", "chunks"), { recursive: true });
  writeFileSync(join(path, "index.html"), stamp);
  writeFileSync(join(path, "_next", "static", "chunks", asset), asset);
  writePages(path);
  if (withCsp) writeCspPolicy(path);
  return path;
}

test("activation migrates a legacy target and retains its hashed assets", () => {
  const temporary = mkdtempSync(join(tmpdir(), "fluctara-release-"));
  const target = join(temporary, "frontend");
  const releaseRoot = `${target}-releases`;
  try {
    mkdirSync(join(target, "_next", "static", "chunks"), { recursive: true });
    writeFileSync(join(target, "index.html"), "legacy");
    writeCspPolicy(target, { legacy: true });
    writeFileSync(join(target, "_next", "static", "chunks", "old.js"), "old");
    const staleAsset = join(target, "_next", "static", "chunks", "stale.js");
    writeFileSync(staleAsset, "stale");
    const staleTime = new Date(Date.now() - 45 * 24 * 60 * 60 * 1000);
    utimesSync(staleAsset, staleTime, staleTime);
    mkdirSync(releaseRoot);
    const candidate = release(releaseRoot, "20260830T010000Z", "new.js");

    const output = run("activate", target, candidate, "30");
    const previous = output.match(/PREVIOUS_RELEASE=(.+)/)?.[1];
    assert.ok(previous?.startsWith(`${releaseRoot}/legacy-`));
    assert.equal(resolve(dirname(target), readlinkSync(target)), candidate);
    assert.equal(readFileSync(join(target, "_next", "static", "chunks", "old.js"), "utf8"), "old");
    assert.equal(readFileSync(join(target, "_next", "static", "chunks", "new.js"), "utf8"), "new.js");
    assert.equal(existsSync(join(target, "_next", "static", "chunks", "stale.js")), false);

    run("rollback", target, previous);
    assert.equal(readFileSync(join(target, "index.html"), "utf8"), "legacy");
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
});

test("pruning keeps the active, protected, and newest governed releases", () => {
  const temporary = mkdtempSync(join(tmpdir(), "fluctara-prune-"));
  const target = join(temporary, "frontend");
  const releaseRoot = `${target}-releases`;
  try {
    mkdirSync(releaseRoot);
    const oldest = release(releaseRoot, "20260830T010000Z", "one.js");
    const protectedRelease = release(releaseRoot, "20260830T020000Z", "two.js");
    const active = release(releaseRoot, "20260830T030000Z", "three.js");
    const newest = release(releaseRoot, "20260830T040000Z", "four.js");
    symlinkSync(active, target);

    const output = run("prune", target, "1", protectedRelease);
    assert.match(output, new RegExp(oldest.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.equal(readFileSync(join(active, "index.html"), "utf8"), "20260830T030000Z");
    assert.equal(readFileSync(join(protectedRelease, "index.html"), "utf8"), "20260830T020000Z");
    assert.equal(readFileSync(join(newest, "index.html"), "utf8"), "20260830T040000Z");
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
});

function runWith(env, ...args) {
  return spawnSync("bash", [script, ...args], { encoding: "utf8", env: { ...process.env, ...env } });
}

test("a release root beside the target serves the production layout", () => {
  const temporary = mkdtempSync(join(tmpdir(), "fluctara-current-"));
  const target = join(temporary, "current");
  const releaseRoot = join(temporary, "releases");
  try {
    mkdirSync(releaseRoot);
    const live = release(releaseRoot, "20261117T225107Z", "live.js");
    symlinkSync("releases/20261117T225107Z", target);
    const candidate = release(releaseRoot, "20261118T090000Z", "next.js");

    const activated = runWith({ RELEASE_ROOT: releaseRoot }, "activate", target, candidate, "30");
    assert.equal(activated.status, 0, activated.stderr);
    assert.match(activated.stdout, new RegExp(`PREVIOUS_RELEASE=${live.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\n`));
    assert.equal(readlinkSync(target), candidate);
    assert.equal(readFileSync(join(target, "_next", "static", "chunks", "live.js"), "utf8"), "live.js");
    assert.equal(existsSync(join(temporary, "current-releases")), false);

    const restored = runWith({ RELEASE_ROOT: releaseRoot }, "rollback", target, live);
    assert.equal(restored.status, 0, restored.stderr);
    assert.equal(readFileSync(join(target, "index.html"), "utf8"), "20261117T225107Z");

    const pruned = runWith({ RELEASE_ROOT: releaseRoot }, "prune", target, "1");
    assert.equal(pruned.status, 0, pruned.stderr);
    assert.equal(existsSync(live), true);
    assert.equal(existsSync(candidate), true);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
});

test("a release outside the configured release root or an unsafe root is refused", () => {
  const temporary = mkdtempSync(join(tmpdir(), "fluctara-root-"));
  const target = join(temporary, "current");
  try {
    const stray = release(`${target}-releases`, "20261118T090000Z", "stray.js");
    const outside = runWith({ RELEASE_ROOT: join(temporary, "releases") }, "activate", target, stray);
    assert.equal(outside.status, 1);
    assert.match(outside.stderr, /release must be a direct child of .*\/releases/);
    for (const root of ["releases", "/", target]) {
      const refused = runWith({ RELEASE_ROOT: root }, "rollback", target, stray);
      assert.equal(refused.status, 1);
      assert.match(refused.stderr, /release root must be a specific absolute path other than the target/);
    }
    assert.equal(existsSync(target), false);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
});

test("activation and rollback cut over active snippet before reload and preserve state on failed activate, first deploy, and rollback", () => {
  const temporary = mkdtempSync(join(tmpdir(), "fluctara-reload-"));
  const target = join(temporary, "current");
  const activeCaddy = join(temporary, ".active-release.caddy");
  const releaseRoot = join(temporary, "releases");
  const logFile = join(temporary, "reloads.log");
  try {
    mkdirSync(releaseRoot);
    const relA = release(releaseRoot, "20261127T010000Z", "a.js");
    const relB = release(releaseRoot, "20261127T020000Z", "b.js");

    // 1. Failed reload on FIRST deployment (no previous target) leaves neither symlink nor snippet.
    const firstFail = runWith(
      {
        RELEASE_ROOT: releaseRoot,
        CADDY_RELOAD_CMD: "exit 1",
      },
      "activate",
      target,
      relA,
      "30",
    );
    assert.equal(firstFail.status, 1);
    assert.match(firstFail.stderr, /first deployment; candidate release was not activated/);
    assert.doesNotMatch(firstFail.stderr, /restored previous symlink/);
    assert.equal(existsSync(target), false);
    assert.equal(existsSync(activeCaddy), false);

    // 2. Successful first deployment activates relA atomically.
    const firstOk = runWith(
      {
        RELEASE_ROOT: releaseRoot,
        CADDY_RELOAD_CMD: `printf '%s\n' "$FLUCTARA_CANDIDATE_RELEASE" >> "${logFile}"`,
      },
      "activate",
      target,
      relA,
      "30",
    );
    assert.equal(firstOk.status, 0, firstOk.stderr);
    assert.equal(readlinkSync(target), relA);
    assert.match(readFileSync(activeCaddy, "utf8"), new RegExp(`root \\* ${relA.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));

    // 3. During activation A -> B, target STILL points to relA while reload runs (zero mismatch window),
    //    and advances to relB only after reload succeeds.
    const ok = runWith(
      {
        RELEASE_ROOT: releaseRoot,
        CADDY_RELOAD_CMD: `test "$(readlink -f "${target}")" = "${relA}" && grep -Fq "root * ${relB}" "${activeCaddy}" && printf '%s\n' "$FLUCTARA_CANDIDATE_RELEASE" >> "${logFile}"`,
      },
      "activate",
      target,
      relB,
      "30",
    );
    assert.equal(ok.status, 0, ok.stderr);
    assert.equal(readlinkSync(target), relB);
    assert.match(readFileSync(activeCaddy, "utf8"), new RegExp(`root \\* ${relB.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));

    // 4. Failed reload on activate B -> C preserves relB in BOTH target symlink and .active-release.caddy.
    const relC = release(releaseRoot, "20261127T030000Z", "c.js");
    const failed = runWith(
      {
        RELEASE_ROOT: releaseRoot,
        CADDY_RELOAD_CMD: `test "$FLUCTARA_CANDIDATE_RELEASE" != "${relC}"`,
      },
      "activate",
      target,
      relC,
      "30",
    );
    assert.equal(failed.status, 1);
    assert.match(failed.stderr, /active release remains/);
    assert.equal(readlinkSync(target), relB);
    assert.match(readFileSync(activeCaddy, "utf8"), new RegExp(`root \\* ${relB.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));

    // 5. Failed reload on rollback B -> A preserves relB in BOTH target symlink and .active-release.caddy!
    const failedRb = runWith(
      {
        RELEASE_ROOT: releaseRoot,
        CADDY_RELOAD_CMD: "exit 1",
      },
      "rollback",
      target,
      relA,
    );
    assert.equal(failedRb.status, 1);
    assert.match(failedRb.stderr, /web policy reload failed during rollback; active release remains/);
    assert.equal(readlinkSync(target), relB);
    assert.match(readFileSync(activeCaddy, "utf8"), new RegExp(`root \\* ${relB.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));

    // 6. Successful rollback B -> A switches .active-release.caddy before reload, then advances target to relA.
    const rb = runWith(
      {
        RELEASE_ROOT: releaseRoot,
        CADDY_RELOAD_CMD: `test "$(readlink -f "${target}")" = "${relB}" && grep -Fq "root * ${relA}" "${activeCaddy}" && printf '%s\n' "$FLUCTARA_CANDIDATE_RELEASE" >> "${logFile}"`,
      },
      "rollback",
      target,
      relA,
    );
    assert.equal(rb.status, 0, rb.stderr);
    assert.equal(readlinkSync(target), relA);
    assert.match(readFileSync(activeCaddy, "utf8"), new RegExp(`root \\* ${relA.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
    assert.deepEqual(readFileSync(logFile, "utf8").trim().split("\n"), [relA, relB, relA]);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
});

test("exact non-wildcard CSP include and fail-closed refusal for unqualified releases", () => {
  const temporary = mkdtempSync(join(tmpdir(), "fluctara-csp-failclosed-"));
  const target = join(temporary, "current");
  const activeCaddy = join(temporary, ".active-release.caddy");
  const releaseRoot = join(temporary, "releases");
  const logFile = join(temporary, "reloads.log");
  try {
    mkdirSync(releaseRoot);
    const unqualifiedLegacyDir = join(temporary, "legacy-dir");
    mkdirSync(join(unqualifiedLegacyDir, "_next", "static", "chunks"), { recursive: true });
    writeFileSync(join(unqualifiedLegacyDir, "index.html"), "<html><script>legacy()</script></html>");
    const relA = release(releaseRoot, "20261202T010000Z", "a.js");
    const relB = release(releaseRoot, "20261202T020000Z", "b.js");
    const unqualifiedCandidate = release(releaseRoot, "20261202T030000Z", "c.js", { withCsp: false });
    const unqualifiedPrev = release(releaseRoot, "20261201T230000Z", "old.js", { withCsp: false });

    // 1. Candidate missing CSP artefacts is refused before creating snippet or target.
    const badCand = runWith(
      { RELEASE_ROOT: releaseRoot, CADDY_RELOAD_CMD: `echo called >> "${logFile}"` },
      "activate",
      target,
      unqualifiedCandidate,
      "30",
    );
    assert.equal(badCand.status, 1);
    assert.match(badCand.stderr, /candidate release lacks verified \.csp-manifest\.json/);
    assert.equal(existsSync(target), false);
    assert.equal(existsSync(activeCaddy), false);
    assert.equal(existsSync(logFile), false);

    // 2. Activating over an unqualified legacy directory fails closed without moving the directory.
    const badLegacyDir = runWith(
      { RELEASE_ROOT: releaseRoot, CADDY_RELOAD_CMD: `echo called >> "${logFile}"` },
      "activate",
      unqualifiedLegacyDir,
      relA,
      "30",
    );
    assert.equal(badLegacyDir.status, 1);
    assert.match(badLegacyDir.stderr, /legacy target release lacks verified \.csp-manifest\.json/);
    assert.equal(existsSync(join(unqualifiedLegacyDir, "index.html")), true);
    assert.equal(existsSync(logFile), false);

    // 3. Activating over an unqualified pre-CSP governed symlink fails closed before mutating pointer/snippet.
    symlinkSync(unqualifiedPrev, target);
    const badPrev = runWith(
      { RELEASE_ROOT: releaseRoot, CADDY_RELOAD_CMD: `echo called >> "${logFile}"` },
      "activate",
      target,
      relA,
      "30",
    );
    assert.equal(badPrev.status, 1);
    assert.match(badPrev.stderr, /previous release lacks verified \.csp-manifest\.json/);
    assert.equal(readlinkSync(target), unqualifiedPrev);
    assert.equal(existsSync(activeCaddy), false);
    assert.equal(existsSync(logFile), false);

    // 4. Qualifying the retained pre-CSP release with generate-csp-hashes.mjs --qualify-legacy enables safe cutover + rollback.
    writeFileSync(
      join(unqualifiedPrev, "index.html"),
      "<html><title>prev</title><script>console.log(1)</script></html>",
    );
    const qual = spawnSync(
      process.execPath,
      [join(projectRoot, "scripts", "generate-csp-hashes.mjs"), "--qualify-legacy", unqualifiedPrev],
      { encoding: "utf8" },
    );
    assert.equal(qual.status, 0, qual.stderr);

    const cutover = runWith(
      { RELEASE_ROOT: releaseRoot, CADDY_RELOAD_CMD: `printf "%s\n" "$FLUCTARA_CANDIDATE_RELEASE" >> "${logFile}"` },
      "activate",
      target,
      relA,
      "30",
    );
    assert.equal(cutover.status, 0, cutover.stderr);
    assert.equal(readlinkSync(target), relA);
    const snippet = readFileSync(activeCaddy, "utf8");
    assert.ok(snippet.includes(`import ${relA}/.csp-headers.caddy`));
    assert.equal(/import\s+[^\n]*\*/.test(snippet), false, "active release snippet must not use wildcard imports");

    // 5. Rollback to an unqualified governed release fails closed preserving relA and snippet.
    const badRollback = runWith(
      { RELEASE_ROOT: releaseRoot, CADDY_RELOAD_CMD: `echo bad-rb >> "${logFile}"` },
      "rollback",
      target,
      unqualifiedCandidate,
    );
    assert.equal(badRollback.status, 1);
    assert.match(badRollback.stderr, /rollback release lacks verified \.csp-manifest\.json/);
    assert.equal(readlinkSync(target), relA);
    assert.ok(readFileSync(activeCaddy, "utf8").includes(`import ${relA}/.csp-headers.caddy`));

    // 6. Rollback to the qualified retained first-adoption release succeeds cleanly.
    const goodRollback = runWith(
      { RELEASE_ROOT: releaseRoot, CADDY_RELOAD_CMD: `printf "rb:%s\n" "$FLUCTARA_CANDIDATE_RELEASE" >> "${logFile}"` },
      "rollback",
      target,
      unqualifiedPrev,
    );
    assert.equal(goodRollback.status, 0, goodRollback.stderr);
    assert.equal(readlinkSync(target), unqualifiedPrev);
    assert.ok(readFileSync(activeCaddy, "utf8").includes(`import ${unqualifiedPrev}/.csp-headers.caddy`));

    // 7. Also verify empty/corrupt .csp-headers.caddy without Content-Security-Policy directive is rejected.
    writeFileSync(join(relB, ".csp-headers.caddy"), "# comment only\n");
    const badDirective = runWith(
      { RELEASE_ROOT: releaseRoot, CADDY_RELOAD_CMD: "none" },
      "activate",
      target,
      relB,
      "30",
    );
    assert.equal(badDirective.status, 1);
    assert.match(badDirective.stderr, /contains no Content-Security-Policy directive/);
    assert.equal(readlinkSync(target), unqualifiedPrev);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
});


test("rollback and activate refuse a restored release whose CSP policy belongs to another HTML generation", () => {
  const temporary = mkdtempSync(join(tmpdir(), "fluctara-mismatch-"));
  const target = join(temporary, "frontend");
  const releaseRoot = `${target}-releases`;
  const activeCfg = join(temporary, ".active-release.caddy");
  try {
    mkdirSync(releaseRoot, { recursive: true });
    // Release A (live): inline script A + matching CSP policy A
    const genA = join(releaseRoot, "20260901T010000Z");
    mkdirSync(join(genA, "_next", "static", "chunks"), { recursive: true });
    writeFileSync(join(genA, "index.html"), "<!doctype html><script>window.__gen=1;</script>");
    writeFileSync(join(genA, "login.html"), "<!doctype html><script>window.__login=1;</script>");
    writeFileSync(join(genA, "_next", "static", "chunks", "a.js"), "a");
    writePages(genA);
    generateCspArtifacts(genA);

    // Release B (restored): inline script B + matching CSP policy B initially, then poisoned with policy A!
    const genB = join(releaseRoot, "20260901T020000Z");
    mkdirSync(join(genB, "_next", "static", "chunks"), { recursive: true });
    writeFileSync(join(genB, "index.html"), "<!doctype html><script>window.__gen=2;</script>");
    writeFileSync(join(genB, "login.html"), "<!doctype html><script>window.__login=2;</script>");
    writeFileSync(join(genB, "_next", "static", "chunks", "b.js"), "b");
    writePages(genB);
    generateCspArtifacts(genB);

    // Activate genA cleanly
    const actA = spawnSync("bash", [script, "activate", target, genA, "30"], {
      encoding: "utf8",
      env: { ...process.env, ACTIVE_RELEASE_CADDY: activeCfg },
    });
    assert.equal(actA.status, 0, actA.stderr);

    // Poison genB with genA's valid, well-formed .csp-manifest.json and .csp-headers.caddy
    writeFileSync(
      join(genB, ".csp-manifest.json"),
      readFileSync(join(genA, ".csp-manifest.json"), "utf8"),
    );
    writeFileSync(
      join(genB, ".csp-headers.caddy"),
      readFileSync(join(genA, ".csp-headers.caddy"), "utf8"),
    );

    // Rollback to mismatched genB MUST FAIL CLOSED and keep genA active!
    const rbMismatch = spawnSync("bash", [script, "rollback", target, genB], {
      encoding: "utf8",
      env: { ...process.env, ACTIVE_RELEASE_CADDY: activeCfg },
    });
    assert.notEqual(rbMismatch.status, 0);
    assert.match(rbMismatch.stderr, /CSP artefacts do not match its served HTML/);
    assert.equal(resolve(dirname(target), readlinkSync(target)), genA);
    assert.match(readFileSync(activeCfg, "utf8"), new RegExp(genA.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));

    // Activate on mismatched candidate genB MUST ALSO FAIL CLOSED!
    const actMismatch = spawnSync("bash", [script, "activate", target, genB, "30"], {
      encoding: "utf8",
      env: { ...process.env, ACTIVE_RELEASE_CADDY: activeCfg },
    });
    assert.notEqual(actMismatch.status, 0);
    assert.match(actMismatch.stderr, /CSP artefacts do not match its served HTML/);
    assert.equal(resolve(dirname(target), readlinkSync(target)), genA);

    // Also prove streamed `bash -s` (embedded self-contained verifier without repo checkout) refuses mismatch!
    const streamed = spawnSync("bash", ["-s", "--", "rollback", target, genB], {
      input: readFileSync(script, "utf8"),
      encoding: "utf8",
      env: { ...process.env, ACTIVE_RELEASE_CADDY: activeCfg },
    });
    assert.notEqual(streamed.status, 0);
    assert.match(streamed.stderr, /CSP artefacts do not match its served HTML/);
    assert.equal(resolve(dirname(target), readlinkSync(target)), genA);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
});

test("activate-static-release.sh default base CSP matches config/web-baseline.json", () => {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const baseline = JSON.parse(readFileSync(join(repoRoot, "config", "web-baseline.json"), "utf8"));
  const expected = baseline.securityHeaders["Content-Security-Policy"];
  const scriptSource = readFileSync(join(repoRoot, "scripts", "activate-static-release.sh"), "utf8");
  const match = scriptSource.match(/^DEFAULT_EXPECTED_BASE_CSP="([^"]+)"$/m);
  assert.ok(match, "DEFAULT_EXPECTED_BASE_CSP declaration missing from activate-static-release.sh");
  assert.equal(match[1], expected);
});

test("streamed bash -s activation enforces deployment-controlled base CSP and legacy Trusted Types eligibility", () => {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const scriptSource = readFileSync(join(repoRoot, "scripts", "activate-static-release.sh"), "utf8");
  const runStreamed = (env, ...args) =>
    spawnSync("bash", ["-s", "--", ...args], {
      input: scriptSource,
      encoding: "utf8",
      env: { ...process.env, ...env },
    });

  const temporary = mkdtempSync(join(tmpdir(), "fluctara-streamed-csp-"));
  const target = join(temporary, "current");
  const releaseRoot = join(temporary, "releases");
  try {
    mkdirSync(releaseRoot);
    const baseline = JSON.parse(readFileSync(join(repoRoot, "config", "web-baseline.json"), "utf8"));
    const strictBase = baseline.securityHeaders["Content-Security-Policy"];

    // 1. Valid governed multi-page release (including 404.html and login.html) activates cleanly via streamed bash -s.
    const validRel = join(releaseRoot, "20261202T010000Z");
    mkdirSync(join(validRel, "_next", "static", "chunks"), { recursive: true });
    writeFileSync(join(validRel, "index.html"), "<html><script>console.log('home')</script></html>");
    writeFileSync(join(validRel, "login.html"), "<html><script>console.log('login')</script></html>");
    writeFileSync(join(validRel, "404.html"), "<html><script>console.log('404')</script></html>");
    writeFileSync(join(validRel, "ui-init.js"), "// fluctara-trusted-types-default-policy\n");
    writeFileSync(join(validRel, "_next", "static", "chunks", "valid.js"), "console.log(1);");
    writePages(validRel);
    generateCspArtifacts(validRel, baseline);
    const okActivate = runStreamed(
      { RELEASE_ROOT: releaseRoot, CADDY_RELOAD_CMD: "none", EXPECTED_BASE_CSP: strictBase },
      "activate",
      target,
      validRel,
      "30",
    );
    assert.equal(okActivate.status, 0, okActivate.stderr);
    assert.equal(readlinkSync(target), validRel);

    // 2. Self-consistent release built with a weaker/altered basePolicy MUST be rejected on streamed bash -s.
    const tamperedRel = join(releaseRoot, "20261202T020000Z");
    mkdirSync(join(tamperedRel, "_next", "static", "chunks"), { recursive: true });
    writeFileSync(join(tamperedRel, "index.html"), "<html><script>console.log(1)</script></html>");
    writeFileSync(join(tamperedRel, "ui-init.js"), "// fluctara-trusted-types-default-policy\n");
    writeFileSync(join(tamperedRel, "_next", "static", "chunks", "t.js"), "console.log(1);");
    const weakerConfig = {
      ...baseline,
      securityHeaders: {
        ...baseline.securityHeaders,
        "Content-Security-Policy": strictBase.replace("object-src 'none'", "object-src 'self'"),
      },
    };
    generateCspArtifacts(tamperedRel, weakerConfig);
    const badPolicy = runStreamed(
      { RELEASE_ROOT: releaseRoot, CADDY_RELOAD_CMD: "none", EXPECTED_BASE_CSP: strictBase },
      "activate",
      target,
      tamperedRel,
      "30",
    );
    assert.equal(badPolicy.status, 1);
    assert.match(badPolicy.stderr, /differs from configured deployment baseline|do not match/);
    assert.equal(readlinkSync(target), validRel);

    // 3. Self-consistent release claiming legacyTrustedTypesFallback while its ui-init.js ships the policy MUST be rejected.
    const downgradeRel = join(releaseRoot, "20261202T030000Z");
    mkdirSync(join(downgradeRel, "_next", "static", "chunks"), { recursive: true });
    writeFileSync(join(downgradeRel, "index.html"), "<html><script>console.log(2)</script></html>");
    writeFileSync(join(downgradeRel, "_next", "static", "chunks", "d.js"), "console.log(2);");
    generateCspArtifacts(downgradeRel, baseline, { qualifyLegacy: true });
    writeFileSync(join(downgradeRel, "ui-init.js"), "// fluctara-trusted-types-default-policy\n");
    const badDowngrade = runStreamed(
      { RELEASE_ROOT: releaseRoot, CADDY_RELOAD_CMD: "none", EXPECTED_BASE_CSP: strictBase },
      "activate",
      target,
      downgradeRel,
      "30",
    );
    assert.equal(badDowngrade.status, 1);
    assert.match(badDowngrade.stderr, /forbidden when the release ships the Trusted Types policy|do not match/);
    assert.equal(readlinkSync(target), validRel);

    // 4. Genuine pre-Trusted-Types legacy release (its ui-init.js sets appearance only) qualifies and rolls back
    // cleanly via streamed bash -s.
    const legacyRel = join(releaseRoot, "20261202T000000Z");
    mkdirSync(join(legacyRel, "_next", "static", "chunks"), { recursive: true });
    writeFileSync(join(legacyRel, "index.html"), "<html><script>console.log(0)</script></html>");
    writeFileSync(join(legacyRel, "ui-init.js"), "// Fluctara — Appearance before first paint\n");
    writeFileSync(join(legacyRel, "_next", "static", "chunks", "l.js"), "console.log(0);");
    generateCspArtifacts(legacyRel, baseline, { qualifyLegacy: true });
    const okRollback = runStreamed(
      { RELEASE_ROOT: releaseRoot, CADDY_RELOAD_CMD: "none", EXPECTED_BASE_CSP: strictBase },
      "rollback",
      target,
      legacyRel,
    );
    assert.equal(okRollback.status, 0, okRollback.stderr);
    assert.equal(readlinkSync(target), legacyRel);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
});
