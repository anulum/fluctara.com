// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// Copyright © 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Shared audio playback boundary tests

import { describe, expect, it } from 'vitest';

const TRANSPORT_CALL = /\baudioFeed\.(playBlob|crossfadeTo|resume|pause|stop)\s*\(/g;
const ALLOWED_FILES = new Set([
	'/src/lib/ccw/runtime/audio-feed/audio-playback.svelte.ts',
	'/src/lib/ccw/runtime/audio-feed/__tests__/audio-feed.test.ts'
]);
const SOURCES = import.meta.glob('/src/{routes,lib}/**/*.{svelte,ts,js}', {
	query: '?raw',
	import: 'default',
	eager: true
}) as Record<string, string>;

describe('shared audio playback boundary', () => {
	it('keeps playback transport calls behind the shared helper', () => {
		const violations = Object.entries(SOURCES).flatMap(([filePath, source]) => {
			if (ALLOWED_FILES.has(filePath)) return [];
			const matches = Array.from(source.matchAll(TRANSPORT_CALL), (match) => match[0]);
			return matches.map((match) => `${filePath}: ${match}`);
		});

		expect(violations).toEqual([]);
	});
});
