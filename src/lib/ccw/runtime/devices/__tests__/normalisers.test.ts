// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — CCW Devices Normalisers Tests

import { describe, expect, it } from 'vitest';
import {
	normaliseBridgeDevice,
	normaliseBridgeHealth,
	normaliseEegBands,
	pushBounded,
	pushBoundedTrace,
	toNumber,
	toStringValue
} from '../normalisers';

describe('toNumber', () => {
	it('passes through finite numbers', () => {
		expect(toNumber(42)).toBe(42);
		expect(toNumber(-3.14)).toBe(-3.14);
		expect(toNumber(0)).toBe(0);
	});

	it('rejects strings, booleans, objects, NaN, Infinity', () => {
		expect(toNumber('42')).toBeNull();
		expect(toNumber(true)).toBeNull();
		expect(toNumber({})).toBeNull();
		expect(toNumber(Number.NaN)).toBeNull();
		expect(toNumber(Infinity)).toBeNull();
		expect(toNumber(null)).toBeNull();
		expect(toNumber(undefined)).toBeNull();
	});
});

describe('toStringValue', () => {
	it('passes through non-empty strings', () => {
		expect(toStringValue('hi')).toBe('hi');
	});

	it('rejects empty string, non-strings', () => {
		expect(toStringValue('')).toBeNull();
		expect(toStringValue(42)).toBeNull();
		expect(toStringValue(null)).toBeNull();
		expect(toStringValue(undefined)).toBeNull();
	});
});

describe('pushBounded', () => {
	it('appends a sample and keeps length at most `max`', () => {
		expect(pushBounded([], 1, 3)).toEqual([1]);
		expect(pushBounded([1, 2], 3, 3)).toEqual([1, 2, 3]);
	});

	it('drops the oldest sample when over capacity', () => {
		expect(pushBounded([1, 2, 3], 4, 3)).toEqual([2, 3, 4]);
		// pushBounded keeps `max - 1` samples from the tail and appends the
		// new one, so a longer-than-max history still yields exactly `max`.
		expect(pushBounded([1, 2, 3, 4, 5], 6, 3)).toEqual([4, 5, 6]);
	});

	it('does not mutate the input array', () => {
		const src = [1, 2, 3];
		pushBounded(src, 4, 3);
		expect(src).toEqual([1, 2, 3]);
	});
});

describe('pushBoundedTrace', () => {
	it('appends a row and keeps row count at most `max`', () => {
		const out = pushBoundedTrace([[1, 2]], [3, 4], 2);
		expect(out).toEqual([
			[1, 2],
			[3, 4]
		]);
	});

	it('drops the oldest row past the cap', () => {
		const out = pushBoundedTrace(
			[
				[1, 1],
				[2, 2],
				[3, 3]
			],
			[4, 4],
			2
		);
		expect(out).toEqual([
			[3, 3],
			[4, 4]
		]);
	});
});

describe('normaliseEegBands', () => {
	it('builds a band record from a partial payload', () => {
		const out = normaliseEegBands({ delta: 1, alpha: 2 });
		expect(out).toEqual({ delta: 1, theta: 0, alpha: 2, beta: 0, gamma: 0 });
	});

	it('returns null when no known band field is present', () => {
		expect(normaliseEegBands({ other: 42 })).toBeNull();
	});

	it('returns null for non-objects', () => {
		expect(normaliseEegBands(null)).toBeNull();
		expect(normaliseEegBands(42)).toBeNull();
		expect(normaliseEegBands('x')).toBeNull();
	});

	it('ignores non-numeric band values', () => {
		const out = normaliseEegBands({ delta: 'x', alpha: 3 });
		expect(out).toEqual({ delta: 0, theta: 0, alpha: 3, beta: 0, gamma: 0 });
	});
});

describe('normaliseBridgeDevice', () => {
	it('fills required fields with defaults when missing', () => {
		const out = normaliseBridgeDevice({});
		expect(out.device_id.startsWith('bridge-')).toBe(true);
		expect(out.type).toBe('generic');
		expect(out.model).toBe('Unknown device');
		expect(out.connected).toBe(false);
		expect(out.connected_at).toBeNull();
	});

	it('reads every optional field when present', () => {
		const out = normaliseBridgeDevice({
			device_id: 'd1',
			type: 'eeg',
			model: 'Muse S',
			connected: true,
			connected_at: 1_700_000_000,
			battery_pct: 82,
			rssi: -54,
			port: '/dev/ttyUSB0',
			address: 'AA:BB'
		});
		expect(out).toEqual({
			device_id: 'd1',
			type: 'eeg',
			model: 'Muse S',
			connected: true,
			connected_at: 1_700_000_000,
			battery_pct: 82,
			rssi: -54,
			port: '/dev/ttyUSB0',
			address: 'AA:BB'
		});
	});

	it('falls back to `name` when `model` is missing', () => {
		const out = normaliseBridgeDevice({ name: 'Anonymous' });
		expect(out.model).toBe('Anonymous');
	});
});

describe('normaliseBridgeHealth', () => {
	it('coerces booleans + numbers from a raw payload', () => {
		expect(normaliseBridgeHealth({ device_id: 'x', battery_pct: 50, connected: 1 })).toEqual({
			device_id: 'x',
			battery_pct: 50,
			rssi: null,
			connected: true,
			last_seen: null
		});
	});

	it('falls back to "unknown" when device_id is missing', () => {
		expect(normaliseBridgeHealth({}).device_id).toBe('unknown');
	});
});
