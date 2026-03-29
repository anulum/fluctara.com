// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Group Session Store Tests
import { describe, it, expect, beforeEach } from 'vitest';

describe('group session store', () => {
	let groupSession: typeof import('$lib/stores/group.svelte')['groupSession'];

	beforeEach(async () => {
		const mod = await import('$lib/stores/group.svelte');
		groupSession = mod.groupSession;
		groupSession.reset();
	});

	it('starts idle', () => {
		expect(groupSession.status).toBe('idle');
		expect(groupSession.room_id).toBe('');
		expect(groupSession.participants).toHaveLength(0);
	});

	it('sets room and host flag', () => {
		groupSession.setRoom('room-123', true);
		expect(groupSession.room_id).toBe('room-123');
		expect(groupSession.is_host).toBe(true);
		expect(groupSession.status).toBe('waiting');
	});

	it('adds and removes participants', () => {
		groupSession.addParticipant({ user_id: 'a', display_name: 'Alice', evs_score: 0 });
		groupSession.addParticipant({ user_id: 'b', display_name: 'Bob', evs_score: 0 });
		expect(groupSession.participants).toHaveLength(2);

		groupSession.removeParticipant('a');
		expect(groupSession.participants).toHaveLength(1);
		expect(groupSession.participants[0].user_id).toBe('b');
	});

	it('updates EVS scores', () => {
		groupSession.addParticipant({ user_id: 'a', display_name: 'Alice', evs_score: 0 });
		groupSession.updateEvs('a', 72.5, 72.5);
		expect(groupSession.participants[0].evs_score).toBe(72.5);
		expect(groupSession.group_avg).toBe(72.5);
	});

	it('resets to defaults', () => {
		groupSession.setRoom('room-x', true);
		groupSession.addParticipant({ user_id: 'a', display_name: 'Alice', evs_score: 50 });
		groupSession.addChat({ user_id: 'a', text: 'hello' });
		groupSession.reset();
		expect(groupSession.room_id).toBe('');
		expect(groupSession.status).toBe('idle');
		expect(groupSession.participants).toHaveLength(0);
		expect(groupSession.chat).toHaveLength(0);
	});

	it('setStatus changes status', () => {
		groupSession.setStatus('active');
		expect(groupSession.status).toBe('active');
		groupSession.setStatus('ended');
		expect(groupSession.status).toBe('ended');
	});

	it('syncParticipants replaces list', () => {
		groupSession.addParticipant({ user_id: 'old', display_name: 'Old', evs_score: 10 });
		groupSession.syncParticipants(
			[{ user_id: 'new', display_name: 'New', evs_score: 50 }],
			50
		);
		expect(groupSession.participants).toHaveLength(1);
		expect(groupSession.participants[0].user_id).toBe('new');
		expect(groupSession.group_avg).toBe(50);
	});

	it('addChat accumulates messages', () => {
		groupSession.addChat({ user_id: 'a', text: 'hello' });
		groupSession.addChat({ user_id: 'b', text: 'world' });
		expect(groupSession.chat).toHaveLength(2);
	});

	it('does not duplicate participants', () => {
		groupSession.addParticipant({ user_id: 'a', display_name: 'Alice', evs_score: 0 });
		groupSession.addParticipant({ user_id: 'a', display_name: 'Alice', evs_score: 10 });
		expect(groupSession.participants).toHaveLength(1);
	});
});
