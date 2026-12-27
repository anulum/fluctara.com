// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Hermetic deployment source-identity gate tests.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const source = join(dirname(dirname(fileURLToPath(import.meta.url))), 'deploy.sh');
const helper = join(dirname(source), 'scripts', 'activate-static-release.sh');
const cspTool = join(dirname(source), 'scripts', 'generate-csp-hashes.mjs');
const baseline = join(dirname(source), 'config', 'web-baseline.json');
const readme = join(dirname(source), 'README.md');
const caddySite = join(dirname(source), 'operations', 'caddy', 'fluctara.caddy');
/** The SSH destination of the disposable host. */
const HOST = 'deploy@web.invalid';
/** The real rsync, which the disposable host's rsync stub runs with every `host:` prefix removed. */
const realRsync = spawnSync('sh', ['-c', 'command -v rsync'], { encoding: 'utf8' }).stdout.trim();

function command(cwd, executable, args, env = process.env) {
  return spawnSync(executable, args, { cwd, env, encoding: 'utf8' });
}

/** The host and an empty key file in `root`, which the script asks for before it builds. */
function webServer(root) {
  const key = join(root, 'web-key');
  writeFileSync(key, '', { mode: 0o600 });
  return { FLUCTARA_FRONTEND_HOST: HOST, FLUCTARA_SSH_KEY: key };
}

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'fluctara-deploy-gate-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, 'repo');
  mkdirSync(join(dir, 'scripts'), { recursive: true });
  copyFileSync(helper, join(dir, 'scripts', 'activate-static-release.sh'));
  copyFileSync(source, join(dir, 'deploy.sh'));
  assert.equal(command(dir, 'git', ['init', '--quiet', '--initial-branch=main']).status, 0);
  assert.equal(command(dir, 'git', ['add', 'deploy.sh', 'scripts/activate-static-release.sh']).status, 0);
  assert.equal(command(dir, 'git', ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', 'commit', '--quiet', '-m', 'base']).status, 0);
  const sha = command(dir, 'git', ['rev-parse', 'HEAD']).stdout.trim();
  const bin = join(root, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'pnpm'), '#!/bin/sh\necho BUILD_REACHED >&2\nexit 42\n', { mode: 0o755 });
  const run = (selected, env = {}) => command(dir, 'bash', ['deploy.sh'], {
    ...process.env,
    PATH: `${bin}:${process.env.PATH}`,
    FLUCTARA_RELEASE_SHA: selected,
    TMPDIR: root,
    ...webServer(root),
    ...env,
  });
  return { dir, sha, run };
}

test('missing and malformed SHA refuse before build', (t) => {
  const { run } = fixture(t);
  for (const selected of ['', 'deadbeef', 'A'.repeat(40)]) {
    const result = run(selected);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /FLUCTARA_RELEASE_SHA must be/);
    assert.doesNotMatch(result.stderr, /BUILD_REACHED/);
  }
});

test('wrong SHA refuses before build', (t) => {
  const { run } = fixture(t);
  const result = run('0'.repeat(40));
  assert.equal(result.status, 1);
  assert.match(result.stderr, /checkout HEAD differs/);
  assert.doesNotMatch(result.stderr, /BUILD_REACHED/);
});

test('dirty and untracked source refuse before build', (t) => {
  const { dir, sha, run } = fixture(t);
  writeFileSync(join(dir, 'deploy.sh'), '# local overlay\n', { flag: 'a' });
  let result = run(sha);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /checkout must be clean/);
  copyFileSync(source, join(dir, 'deploy.sh'));
  writeFileSync(join(dir, 'extra.js'), 'unreviewed source\n');
  result = run(sha);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /checkout must be clean/);
});

test('invalid and root-backed scratch refuse before build', (t) => {
  const { dir, sha, run } = fixture(t);
  const rootLink = join(dirname(dir), 'root-link');
  symlinkSync('/', rootLink);
  for (const value of ['', 'relative', join(dirname(dir), 'missing')]) {
    const result = run(sha, { TMPDIR: value });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /TMPDIR must name an existing absolute release scratch directory/);
    assert.doesNotMatch(result.stderr, /BUILD_REACHED/);
  }
  for (const value of ['/', rootLink]) {
    const result = run(sha, { TMPDIR: value });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /TMPDIR must be on a separate work volume/);
    assert.doesNotMatch(result.stderr, /BUILD_REACHED/);
  }
  const transient = run(sha, { TMPDIR: '/proc' });
  assert.equal(transient.status, 1);
  assert.match(transient.stderr, /TMPDIR must be on a persistent local filesystem/);
  assert.doesNotMatch(transient.stderr, /BUILD_REACHED/);
});

test('a missing web server or key file refuses before build', (t) => {
  const { dir, sha, run } = fixture(t);
  const refused = [
    [{ FLUCTARA_FRONTEND_HOST: undefined }, /ABORT: FLUCTARA_FRONTEND_HOST must name the SSH destination of the web server/],
    [{ FLUCTARA_FRONTEND_HOST: '' }, /ABORT: FLUCTARA_FRONTEND_HOST must name the SSH destination of the web server/],
    [{ FLUCTARA_SSH_KEY: undefined }, /ABORT: FLUCTARA_SSH_KEY must name the readable private key file/],
    [{ FLUCTARA_SSH_KEY: join(dirname(dir), 'missing') }, /ABORT: FLUCTARA_SSH_KEY must name the readable private key file/],
    [{ FLUCTARA_SSH_KEY: dir }, /ABORT: FLUCTARA_SSH_KEY must name the readable private key file/],
  ];
  for (const [env, sentence] of refused) {
    const result = run(sha, env);
    assert.equal(result.status, 1);
    assert.match(result.stderr, sentence);
    assert.doesNotMatch(result.stderr, /BUILD_REACHED/);
  }
});

test('the script and the README name no address of a server and no key file', () => {
  for (const file of [source, readme]) {
    assert.doesNotMatch(readFileSync(file, 'utf8'), /\broot@|\b\d{1,3}(?:\.\d{1,3}){3}\b(?<!127\.0\.0\.1)|\.ssh\//);
  }
});

test('matching clean SHA reaches local build boundary', (t) => {
  const { sha, run } = fixture(t);
  const result = run(sha);
  assert.equal(result.status, 42);
  assert.match(result.stderr, /BUILD_REACHED/);
});

/** Build a passing candidate, answer the host prerequisite check, then record the next remote call and stop there. */
function remoteBoundary(t, env = {}) {
  const { dir, sha } = fixture(t);
  const root = dirname(dir), bin = join(root, 'bin'), calls = join(root, 'ssh-calls');
  const checks = join(root, 'ssh-checks'), server = webServer(root);
  writeFileSync(join(bin, 'pnpm'), [
    '#!/bin/sh',
    'if [ "$2" = build ]; then',
    '  for route in verify-email reset-password account/email-change unsubscribe mail/preferences login membership session; do',
    '    mkdir -p "out/$(dirname "$route")" && echo page > "out/$route.html"',
    '  done',
    '  mkdir -p out/_next/static && echo "/api/v1/auth/" > out/_next/static/app.js',
    'fi',
    'exit 0',
  ].join('\n'), { mode: 0o755 });
  writeFileSync(join(bin, 'ssh'), [
    '#!/bin/sh',
    'for last; do :; done',
    `case "$last" in *'command -v node'*) printf '%s\\n' "$@" > ${JSON.stringify(checks)}; echo ok; exit 0 ;; esac`,
    `printf '%s\\n' "$@" > ${JSON.stringify(calls)}`,
    'exit 7',
    '',
  ].join('\n'), { mode: 0o755 });
  const result = command(dir, 'bash', ['deploy.sh'], {
    ...process.env, PATH: `${bin}:${process.env.PATH}`, FLUCTARA_RELEASE_SHA: sha, TMPDIR: root, ...server, ...env,
  });
  const check = existsSync(checks) ? readFileSync(checks, 'utf8').trim().split('\n') : [];
  return { result, call: readFileSync(calls, 'utf8').trim().split('\n'), check, key: server.FLUCTARA_SSH_KEY };
}

test('the web server gets its releases under the default paths', (t) => {
  const { result, call, check, key } = remoteBoundary(t);
  assert.equal(result.status, 7);
  assert.equal(check[6], HOST);
  assert.match(check[7], /\[ -e \/srv\/fluctara-app\/\.active-release\.caddy \]/);
  assert.match(check[7], /import\\ \/srv\/fluctara-app\/\.active-release\.caddy \/etc\/caddy\/sites\/fluctara\.caddy/);
  assert.deepEqual(call.slice(0, 2), ['-i', key]);
  assert.equal(call[6], HOST);
  assert.match(call[7], /^mkdir -p \/srv\/fluctara-app\/releases\/\d{8}T\d{6}Z$/);
});

test('release root, target and site follow their overrides', (t) => {
  const { result, call, check } = remoteBoundary(t, {
    FLUCTARA_FRONTEND_RELEASE_ROOT: '/srv/staging/releases',
    FLUCTARA_FRONTEND_DIR: '/srv/staging/current',
    FLUCTARA_CADDY_SITE: '/etc/caddy/sites/staging.caddy',
  });
  assert.equal(result.status, 7);
  assert.match(check[7], /import\\ \/srv\/staging\/\.active-release\.caddy \/etc\/caddy\/sites\/staging\.caddy/);
  assert.match(call[7], /^mkdir -p \/srv\/staging\/releases\/\d{8}T\d{6}Z$/);
});

const PAGE = '<title>Fluctara</title>';

/**
 * Run the whole deployment against a disposable host: ssh runs each remote command locally, rsync copies in both
 * directions with the host prefix removed, and curl answers from the active release the way the Caddy site does
 * (`try_files {path}.html {path} {path}/index.html`).
 *
 * `retained` sets up the live release the deployment finds: `legacy` has no CSP artefacts and must be qualified,
 * `qualified` carries artefacts that verify, and `tampered` carries artefacts its pages no longer match.
 *
 * `host` prepares the host prerequisites: `snippet` writes an active-release snippet beside the target, and
 * `siteImports` (true or false) writes a Caddy site that does or does not import it, named by `FLUCTARA_CADDY_SITE`.
 * `FLUCTARA_TEST_HOST_PATH` replaces `PATH` for remote commands, so a host without `node` can be modelled.
 *
 * The disposable host has no Caddy to answer with live headers, so `scripts/verify-live-web-headers.mjs` is a stand-in
 * that records the origin it was given and passes unless `FLUCTARA_TEST_HEADERS_FAIL` is set. The real verifier has
 * its own tests in `scripts/verify-live-web-headers.node-test.mjs`.
 */
function liveDeploy(t, env = {}, retained = 'legacy', host = {}) {
  assert.ok(realRsync, 'rsync is required to stand in for the deployment host');
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'fluctara-deploy-live-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, 'repo'), bin = join(root, 'bin'), home = join(root, 'home');
  const releases = join(root, 'host', 'releases'), target = join(root, 'host', 'current');
  for (const path of [join(dir, 'scripts'), join(dir, 'config'), bin, home, releases]) mkdirSync(path, { recursive: true });
  copyFileSync(source, join(dir, 'deploy.sh'));
  copyFileSync(helper, join(dir, 'scripts', 'activate-static-release.sh'));
  copyFileSync(cspTool, join(dir, 'scripts', 'generate-csp-hashes.mjs'));
  copyFileSync(baseline, join(dir, 'config', 'web-baseline.json'));
  const verified = join(root, 'verified-origins');
  writeFileSync(join(dir, 'scripts', 'verify-live-web-headers.mjs'), [
    "import { appendFileSync } from 'node:fs';",
    `appendFileSync(${JSON.stringify(verified)}, \`\${process.argv.slice(2).join(' ')}\\n\`);`,
    "process.exitCode = process.env.FLUCTARA_TEST_HEADERS_FAIL ? 1 : 0;",
    '',
  ].join('\n'));
  assert.equal(command(dir, 'git', ['init', '--quiet', '--initial-branch=main']).status, 0);
  assert.equal(command(dir, 'git', ['add', '.']).status, 0);
  assert.equal(command(dir, 'git', ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', 'commit', '--quiet', '-m', 'base']).status, 0);
  const sha = command(dir, 'git', ['rev-parse', 'HEAD']).stdout.trim();
  const previous = join(releases, '20260101T000000Z');
  mkdirSync(join(previous, '_next', 'static'), { recursive: true });
  writeFileSync(join(previous, 'index.html'), `${PAGE}\n`);
  writeFileSync(join(previous, '_next', 'static', 'earlier.js'), 'earlier\n');
  writeFileSync(join(previous, 'DEPLOYED_SHA'), `${'e'.repeat(40)}\n`);
  if (retained !== 'legacy') {
    const qualified = command(dir, process.execPath, ['scripts/generate-csp-hashes.mjs', '--qualify-legacy', previous]);
    assert.equal(qualified.status, 0, qualified.stderr);
  }
  const retainedManifest = retained === 'legacy' ? null : readFileSync(join(previous, '.csp-manifest.json'), 'utf8');
  if (retained === 'tampered') writeFileSync(join(previous, 'index.html'), `${PAGE}<script>unlisted()</script>\n`);
  symlinkSync(previous, target);
  const snippet = join(root, 'host', '.active-release.caddy'), site = join(root, 'host', 'fluctara.caddy');
  if (host.snippet) writeFileSync(snippet, `(fluctara_active_root) {\n\troot * ${previous}\n}\n`);
  if (host.siteImports !== undefined) writeFileSync(site, host.siteImports ? `# site\nimport ${snippet}\n` : '# site without the import\n');
  const stub = (name, lines) => writeFileSync(join(bin, name), ['#!/bin/sh', ...lines, ''].join('\n'), { mode: 0o755 });
  stub('pnpm', [
    'if [ "$*" = "run build" ]; then',
    '  for route in verify-email reset-password account/email-change unsubscribe mail/preferences login membership session; do',
    `    mkdir -p "out/$(dirname "$route")" && echo '${PAGE}' > "out/$route.html"`,
    '  done',
    `  echo '${PAGE}' > out/index.html && echo worker > out/sw.js`,
    '  mkdir -p out/_next/static && echo "/api/v1/auth/" > out/_next/static/app.js',
    // As the real postbuild does, the build emits the per-route CSP artefacts for its pages.
    '  node scripts/generate-csp-hashes.mjs > /dev/null || exit 1',
    'fi',
  ]);
  stub('ssh', ['for last; do :; done', 'shell=$(command -v bash)', 'PATH="${FLUCTARA_TEST_HOST_PATH:-$PATH}" exec "$shell" -c "$last"']);
  writeFileSync(join(bin, 'rsync'), [
    '#!/usr/bin/env bash',
    'args=()',
    'while (($#)); do',
    '  case "$1" in',
    '    -e) shift ;;',
    '    [!-]*:*) args+=("${1#*:}") ;;',
    '    *) args+=("$1") ;;',
    '  esac',
    '  shift',
    'done',
    `exec ${JSON.stringify(realRsync)} "\${args[@]}"`,
    '',
  ].join('\n'), { mode: 0o755 });
  stub('curl', [
    'url=""; code=0; with_body=0',
    'for arg; do case "$arg" in http://*) url=$arg ;; -w) code=1 ;; *\\n%*) with_body=1 ;; esac; done',
    'path=${url#"$FLUCTARA_APP_URL"}',
    'if [ "$path" = /DEPLOYED_SHA ] && [ -n "$FLUCTARA_TEST_SERVED_SHA" ]; then echo "$FLUCTARA_TEST_SERVED_SHA"; exit 0; fi',
    'for candidate in "$FLUCTARA_FRONTEND_DIR$path.html" "$FLUCTARA_FRONTEND_DIR$path" "$FLUCTARA_FRONTEND_DIR$path/index.html"; do',
    '  if [ -f "$candidate" ]; then',
    '    if [ "$code" = 0 ]; then cat "$candidate";',
    '    elif [ "$with_body" = 1 ]; then cat "$candidate"; printf "\\n200";',
    '    else printf 200; fi',
    '    exit 0',
    '  fi',
    'done',
    'if [ "$code" = 1 ]; then printf 404; exit 0; fi',
    'exit 22',
  ]);
  const result = command(dir, 'bash', ['deploy.sh'], {
    ...process.env, PATH: `${bin}:${process.env.PATH}`, HOME: home, FLUCTARA_RELEASE_SHA: sha, TMPDIR: root, ...webServer(root),
    FLUCTARA_APP_URL: 'http://deploy.invalid', FLUCTARA_FRONTEND_DIR: target, FLUCTARA_FRONTEND_RELEASE_ROOT: releases,
    ...(host.siteImports === undefined ? {} : { FLUCTARA_CADDY_SITE: site }), ...env,
  });
  const origins = existsSync(verified) ? readFileSync(verified, 'utf8').trim().split('\n') : [];
  return { result, sha, previous, active: realpathSync(target), origins, retainedManifest, releases: readdirSync(releases) };
}

test('a live origin that names the released commit keeps the new release active', (t) => {
  const { result, sha, previous, active, origins } = liveDeploy(t);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, new RegExp(`ok: /DEPLOYED_SHA \\(${sha}\\)`));
  assert.deepEqual(origins, ['http://deploy.invalid']);
  assert.match(result.stdout, /ok: live CSP & security headers verified \(http:\/\/deploy\.invalid\)/);
  assert.notEqual(active, previous);
  assert.equal(readFileSync(join(active, 'DEPLOYED_SHA'), 'utf8').trim(), sha);
  assert.match(result.stdout, /is active and verified/);
  assert.match(result.stdout, /ok: \/account\/email-change \(200\)/);
  // The pre-CSP release kept for rollback was pulled, qualified, and given its artefacts back on the host.
  assert.match(result.stdout, /qualifying pre-CSP retained release/);
  for (const artefact of ['.csp-manifest.json', '.csp-headers.caddy']) assert.ok(existsSync(join(previous, artefact)), artefact);
});

test('a retained release whose CSP artefacts verify is kept as they are', (t) => {
  const { result, previous, active, retainedManifest } = liveDeploy(t, {}, 'qualified');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /verifying existing CSP artefacts on retained release/);
  assert.doesNotMatch(result.stdout, /qualifying pre-CSP retained release/);
  assert.notEqual(active, previous);
  assert.equal(readFileSync(join(previous, '.csp-manifest.json'), 'utf8'), retainedManifest);
});

test('a retained release whose pages no longer match its CSP artefacts stops the deployment before cutover', (t) => {
  const { result, previous, active, origins } = liveDeploy(t, {}, 'tampered');
  assert.notEqual(result.status, 0);
  assert.match(result.stdout, /verifying existing CSP artefacts on retained release/);
  assert.doesNotMatch(result.stdout, /Atomically activate candidate/);
  assert.equal(active, previous);
  assert.deepEqual(origins, []);
});

test('live headers that fail verification restore the previous release', (t) => {
  const { result, sha, previous, active, origins } = liveDeploy(t, { FLUCTARA_TEST_HEADERS_FAIL: '1' });
  assert.equal(result.status, 1);
  assert.match(result.stdout, new RegExp(`ok: /DEPLOYED_SHA \\(${sha}\\)`));
  assert.deepEqual(origins, ['http://deploy.invalid']);
  assert.match(result.stderr, /FAIL: live CSP\/header verification failed \(http:\/\/deploy\.invalid\)/);
  assert.match(result.stderr, /DEPLOY VERIFICATION FAILED: atomically restoring/);
  assert.equal(active, previous);
});

test('a live origin that names another commit fails verification and restores the previous release', (t) => {
  const stale = 'f'.repeat(40);
  const { result, sha, previous, active } = liveDeploy(t, { FLUCTARA_TEST_SERVED_SHA: stale });
  assert.equal(result.status, 1);
  assert.match(result.stderr, new RegExp(`FAIL: /DEPLOYED_SHA reports ${stale}, not ${sha}`));
  assert.match(result.stderr, /DEPLOY VERIFICATION FAILED: atomically restoring/);
  assert.equal(active, previous);
});

test('a host without node stops the deployment before anything is transferred', (t) => {
  const empty = mkdtempSync(join(tmpdir(), 'fluctara-host-path-'));
  t.after(() => rmSync(empty, { recursive: true, force: true }));
  const { result, previous, active, origins, releases } = liveDeploy(t, { FLUCTARA_TEST_HOST_PATH: empty });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /ABORT: \S+ has no node, which scripts\/activate-static-release\.sh needs/);
  assert.doesNotMatch(result.stdout, /Transfer immutable candidate/);
  assert.deepEqual(releases, ['20260101T000000Z']);
  assert.equal(active, previous);
  assert.deepEqual(origins, []);
});

test('a Caddy site that does not import an existing active-release snippet stops the deployment before transfer', (t) => {
  const { result, previous, active, releases } = liveDeploy(t, {}, 'legacy', { snippet: true, siteImports: false });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /ABORT: \S+fluctara\.caddy does not import \S+\.active-release\.caddy; install the reviewed operations\/caddy\/fluctara\.caddy before \.\/deploy\.sh/);
  assert.doesNotMatch(result.stdout, /Transfer immutable candidate/);
  assert.deepEqual(releases, ['20260101T000000Z']);
  assert.equal(active, previous);
});

test('a Caddy site that imports the active-release snippet lets the deployment proceed', (t) => {
  const { result, sha, previous, active } = liveDeploy(t, {}, 'legacy', { snippet: true, siteImports: true });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /ok: node on the host; the Caddy site imports \S+\.active-release\.caddy or no snippet exists yet/);
  assert.notEqual(active, previous);
  assert.equal(readFileSync(join(active, 'DEPLOYED_SHA'), 'utf8').trim(), sha);
});

test('the README states the host prerequisites the release helper and the Caddy site impose', () => {
  const text = readFileSync(readme, 'utf8');
  const deployment = text.slice(text.indexOf('## Deployment'), text.indexOf('\n## ', text.indexOf('## Deployment') + 1));
  assert.match(readFileSync(helper, 'utf8'), /command -v node >\/dev\/null/);
  assert.match(deployment, /The host needs `node`/);
  const snippet = /^import (\/\S+\.caddy)$/m.exec(readFileSync(caddySite, 'utf8'))[1];
  assert.ok(deployment.includes(`\`${snippet}\``), snippet);
  assert.match(deployment, /install it \*\*before\*\* `\.\/deploy\.sh`/);
});
