// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Hermetic deployment source-identity gate tests.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const source = join(dirname(dirname(fileURLToPath(import.meta.url))), 'deploy.sh');

function command(cwd, executable, args, env = process.env) {
  return spawnSync(executable, args, { cwd, env, encoding: 'utf8' });
}

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'fluctara-deploy-gate-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, 'repo');
  mkdirSync(dir);
  copyFileSync(source, join(dir, 'deploy.sh'));
  assert.equal(command(dir, 'git', ['init', '--quiet', '--initial-branch=main']).status, 0);
  assert.equal(command(dir, 'git', ['add', 'deploy.sh']).status, 0);
  assert.equal(command(dir, 'git', ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', 'commit', '--quiet', '-m', 'base']).status, 0);
  const sha = command(dir, 'git', ['rev-parse', 'HEAD']).stdout.trim();
  const bin = join(root, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'pnpm'), '#!/bin/sh\necho BUILD_REACHED >&2\nexit 42\n', { mode: 0o755 });
  const run = (selected) => command(dir, 'bash', ['deploy.sh'], {
    ...process.env,
    PATH: `${bin}:${process.env.PATH}`,
    FLUCTARA_RELEASE_SHA: selected,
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

test('matching clean SHA reaches local build boundary', (t) => {
  const { sha, run } = fixture(t);
  const result = run(sha);
  assert.equal(result.status, 42);
  assert.match(result.stderr, /BUILD_REACHED/);
});
