// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Licence delivery and public-claim gate tests.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = dirname(dirname(fileURLToPath(import.meta.url)));

// sha256 of the verbatim GNU Affero General Public License v3, LF line endings.
const AGPL3_SHA256 = '0d96a4ff68ad6d4b6f1f30f713b18d5184912ba8dd389f86aa7710db079abcb0';

test('LICENSES holds the verbatim licence text for SPDX resolution', () => {
  const names = readdirSync(join(root, 'LICENSES')).sort();
  // The owner-supplied brand marks of the README logo block carry their own identifier.
  assert.deepEqual(names, ['AGPL-3.0-or-later.txt', 'CC-BY-4.0.txt', 'CC-BY-SA-4.0.txt', 'LicenseRef-Owner-Supplied-Emblem.txt']);
  const nerveLicence = readFileSync(join(root, 'LICENSES', 'CC-BY-SA-4.0.txt'));
  assert.equal(createHash('sha256').update(nerveLicence).digest('hex'),
    'cde7883b9050a1104f4ac19a1572aafd6e5d7323b68351aaf51fbf4beba54966');
  const atlasLicence = readFileSync(join(root, 'LICENSES', 'CC-BY-4.0.txt'));
  assert.equal(createHash('sha256').update(atlasLicence).digest('hex'),
    'd557539df68e771cc1eedcc91d13f70fca930e508d11eedcafa4b15db49e3744');
  const text = readFileSync(join(root, 'LICENSES', 'AGPL-3.0-or-later.txt'));
  assert.equal(createHash('sha256').update(text).digest('hex'), AGPL3_SHA256);
});

test('the root LICENSE delivers the licence rather than referencing it', () => {
  // An earlier revision carried "[Full AGPL-3.0 text at ...]" where the licence
  // belongs, while README links LICENSE as the copy. The AGPL requires a copy to
  // accompany the program, so this pins delivery, not the reference.
  const verbatim = readFileSync(join(root, 'LICENSES', 'AGPL-3.0-or-later.txt'));
  const licence = readFileSync(join(root, 'LICENSE'));
  assert.ok(licence.subarray(0, verbatim.length).equals(verbatim));

  const text = licence.toString('utf8');
  assert.ok(!text.includes('Full AGPL-3.0 text at'));
  // Section 13 is what makes this the Affero licence rather than the GPL.
  assert.match(text, /13\. Remote Network Interaction/);
  assert.match(text, /COMMERCIAL LICENSING/);
});

test('the licence copyright agrees with the header every source file carries', () => {
  const text = readFileSync(join(root, 'LICENSE'), 'utf8');
  assert.match(text, /© Concepts 1996–2026 Miroslav Šotek\. All rights reserved\./);
  assert.match(text, /© Code 2020–2026 Miroslav Šotek\. All rights reserved\./);
  // The previous statement said "1998-2026 Miroslav Sotek", disagreeing with the
  // source headers on both the year range and the spelling of the name.
  assert.ok(!text.includes('Miroslav Sotek'));
});

test('package.json declares the licence it ships', () => {
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  assert.equal(manifest.license, 'AGPL-3.0-or-later');
});

test('the retired brand claim is absent from the licence surface', () => {
  // The LICENSE had read "Consciousness-Grade Audio Entrainment Engine". That is
  // the claim class this product removed from its public surface, and a licence
  // file is a public surface.
  for (const relative of ['LICENSE', 'README.md', 'package.json']) {
    const text = readFileSync(join(root, relative), 'utf8').toLowerCase();
    for (const claim of ['consciousness-grade', 'audio entrainment engine']) {
      assert.ok(!text.includes(claim), `${claim} present in ${relative}`);
    }
  }
});
