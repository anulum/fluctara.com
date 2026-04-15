// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Session Store Tests
import { describe, it, expect, beforeEach } from 'vitest';

describe('session store', () => {
	let session: typeof import('../session.svelte')['session'];

	beforeEach(async () => {
		const mod = await import('../session.svelte');
		session = mod.session;
		session.reset();
	});

	it('defaults to idle', () => {
		expect(session.playbackState).toBe('idle');
		expect(session.elapsed).toBe(0);
		expect(session.evsScore).toBe(0);
		expect(session.protocol).toBeNull();
	});

	it('allows state transitions', () => {
		session.playbackState = 'loading';
		expect(session.playbackState).toBe('loading');

		session.playbackState = 'playing';
		expect(session.playbackState).toBe('playing');

		session.playbackState = 'paused';
		expect(session.playbackState).toBe('paused');
	});

	it('accumulates elapsed time', () => {
		session.elapsed = 10;
		session.elapsed += 5;
		expect(session.elapsed).toBe(15);
	});

	it('tracks EVS state', () => {
		session.evsScore = 0.85;
		session.evsVerified = true;
		expect(session.evsScore).toBe(0.85);
		expect(session.evsVerified).toBe(true);
	});

	it('reset clears all fields', () => {
		session.playbackState = 'playing';
		session.elapsed = 42;
		session.evsScore = 0.9;
		session.evsVerified = true;
		session.lastSummary = { evs_avg: 55, evs_peak: 72, evs_grade: 'B', time_verified_pct: 61, snapshot_count: 10, duration_s: 42 };
		session.protocol = { id: 'p1', name: 'Test', category: 'focus', duration_s: 300, phase_count: 0 };
		session.phase = { state: 'active', progress: 0.5, protocol_id: 'p1', phase_name: 'a', target_hz: 10, intensity: 0.8, elapsed_s: 10 };

		session.reset();

		expect(session.playbackState).toBe('idle');
		expect(session.elapsed).toBe(0);
		expect(session.evsScore).toBe(0);
		expect(session.evsVerified).toBe(false);
		expect(session.protocol).toBeNull();
		expect(session.phase).toBeNull();
		expect(session.latestEvs).toBeNull();
		expect(session.lastSummary).toBeNull();
	});
});
