// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Session State Transitions Tests

import { describe, expect, it } from 'vitest';
import { hashPassword } from '../id';
import {
	applySessionControl,
	createSessionState,
	verifySessionPassword
} from '../session-state';
import { DEFAULT_SESSION_SETTINGS, type Session } from '../types';

describe('createSessionState', () => {
	it('creates a session in waiting status with the host id captured', () => {
		const s = createSessionState('host-1');
		expect(s.status).toBe('waiting');
		expect(s.hostId).toBe('host-1');
		expect(s.startedAt).toBeNull();
		expect(s.id).toMatch(/^session_/);
	});

	it('applies default settings', () => {
		const s = createSessionState('h');
		expect(s.settings).toEqual(DEFAULT_SESSION_SETTINGS);
	});

	it('merges caller settings over defaults', () => {
		const s = createSessionState('h', {
			settings: { syncAudio: false, scpnLayer: 3 }
		});
		expect(s.settings.syncAudio).toBe(false);
		expect(s.settings.scpnLayer).toBe(3);
		expect(s.settings.allowChat).toBe(true);
	});

	it('hashes password and sets hasPassword when supplied', () => {
		const s = createSessionState('h', { password: 'secret' });
		expect(s.hasPassword).toBe(true);
		expect(s.password).toBe(hashPassword('secret'));
	});

	it('no password → hasPassword=false and password=null', () => {
		const s = createSessionState('h');
		expect(s.hasPassword).toBe(false);
		expect(s.password).toBeNull();
	});

	it('empty-string password is treated as no password', () => {
		const s = createSessionState('h', { password: '' });
		expect(s.hasPassword).toBe(false);
	});
});

describe('applySessionControl', () => {
	function mk(): Session {
		return createSessionState('h');
	}

	it('start: status=active, startedAt set', () => {
		const s = mk();
		const out = applySessionControl(s, 'start');
		expect(out.status).toBe('active');
		expect(out.startedAt).not.toBeNull();
	});

	it('start preserves existing startedAt when already set', () => {
		const s = { ...mk(), startedAt: 1234 };
		const out = applySessionControl(s, 'start');
		expect(out.startedAt).toBe(1234);
	});

	it('pause → status=paused', () => {
		const out = applySessionControl(mk(), 'pause');
		expect(out.status).toBe('paused');
	});

	it('resume → status=active', () => {
		const out = applySessionControl({ ...mk(), status: 'paused' }, 'resume');
		expect(out.status).toBe('active');
	});

	it('end → status=ended', () => {
		const out = applySessionControl(mk(), 'end');
		expect(out.status).toBe('ended');
	});

	it('update_settings merges partial settings', () => {
		const s = mk();
		const out = applySessionControl(s, 'update_settings', {
			allowChat: false,
			preset: 'alpha'
		});
		expect(out.settings.allowChat).toBe(false);
		expect(out.settings.preset).toBe('alpha');
		expect(out.settings.syncAudio).toBe(true);
	});

	it('unknown action returns session unchanged', () => {
		const s = mk();
		const out = applySessionControl(s, 'teleport' as unknown as 'start');
		expect(out).toBe(s);
	});

	it('is pure — original session not mutated', () => {
		const s = mk();
		applySessionControl(s, 'start');
		expect(s.status).toBe('waiting');
		expect(s.startedAt).toBeNull();
	});
});

describe('verifySessionPassword', () => {
	it('accepts when session has no password', () => {
		const s = createSessionState('h');
		expect(verifySessionPassword(s, null)).toBe(true);
		expect(verifySessionPassword(s, 'anything')).toBe(true);
	});

	it('accepts the correct password', () => {
		const s = createSessionState('h', { password: 'opensesame' });
		expect(verifySessionPassword(s, 'opensesame')).toBe(true);
	});

	it('rejects the wrong password', () => {
		const s = createSessionState('h', { password: 'opensesame' });
		expect(verifySessionPassword(s, 'wrong')).toBe(false);
		expect(verifySessionPassword(s, null)).toBe(false);
		expect(verifySessionPassword(s, '')).toBe(false);
	});
});
