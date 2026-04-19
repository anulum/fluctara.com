// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Closed-Loop ↔ Audio Action Bridge Tests

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { adapterFromParts, applyClosedLoopActions } from '../bridge';
import type { AudioActionAdapter } from '../types';

function makeAdapter(initial = 0.5) {
	let volume = initial;
	const setVolume = vi.fn((v: number) => {
		volume = v;
	});
	const pause = vi.fn();
	const resume = vi.fn();
	const requestScene = vi.fn();
	const adapter: AudioActionAdapter = {
		getVolume: () => volume,
		setVolume,
		pause,
		resume,
		requestScene
	};
	return { adapter, setVolume, pause, resume, requestScene, getVolume: () => volume };
}

describe('applyClosedLoopActions — deepen', () => {
	it('adds deepenStep to volume, emits volume_up, hints a scene', () => {
		const { adapter, setVolume, requestScene } = makeAdapter(0.5);
		const result = applyClosedLoopActions(
			{ coherence: 'deepen' },
			adapter,
			{ deepenStep: 0.1 }
		);
		expect(setVolume).toHaveBeenCalledWith(0.6);
		expect(requestScene).toHaveBeenCalledWith('deepen');
		expect(result.applied).toHaveLength(1);
		expect(result.applied[0]).toMatchObject({
			action: 'deepen',
			metric: 'coherence',
			sideEffect: 'volume_up',
			volumeBefore: 0.5,
			volumeAfter: 0.6
		});
	});

	it('does not exceed maxVolume', () => {
		const { adapter, setVolume } = makeAdapter(0.95);
		applyClosedLoopActions({ hrv_rmssd: 'deepen' }, adapter, {
			deepenStep: 0.3,
			maxVolume: 1
		});
		expect(setVolume).toHaveBeenCalledWith(1);
	});

	it('skips scene hint when hintSceneOnDeepen is false', () => {
		const { adapter, requestScene } = makeAdapter(0.5);
		applyClosedLoopActions({ coherence: 'deepen' }, adapter, {
			hintSceneOnDeepen: false
		});
		expect(requestScene).not.toHaveBeenCalled();
	});

	it('reports noop when target === before (volume already at ceiling)', () => {
		const { adapter } = makeAdapter(1);
		const result = applyClosedLoopActions({ coherence: 'deepen' }, adapter, {
			deepenStep: 0.1,
			maxVolume: 1
		});
		expect(result.applied[0].sideEffect).toBe('noop');
	});
});

describe('applyClosedLoopActions — reduce_intensity', () => {
	it('subtracts reduceStep, emits volume_down', () => {
		const { adapter, setVolume } = makeAdapter(0.5);
		const result = applyClosedLoopActions(
			{ stress: 'reduce_intensity' },
			adapter,
			{ reduceStep: 0.1 }
		);
		expect(setVolume).toHaveBeenCalledWith(0.4);
		expect(result.applied[0].sideEffect).toBe('volume_down');
	});

	it('does not drop below minVolume', () => {
		const { adapter, setVolume } = makeAdapter(0.05);
		applyClosedLoopActions({ stress: 'reduce_intensity' }, adapter, {
			reduceStep: 0.2,
			minVolume: 0
		});
		expect(setVolume).toHaveBeenCalledWith(0);
	});

	it('respects custom minVolume floor', () => {
		const { adapter, setVolume } = makeAdapter(0.3);
		applyClosedLoopActions({ stress: 'reduce_intensity' }, adapter, {
			reduceStep: 0.5,
			minVolume: 0.15
		});
		expect(setVolume).toHaveBeenCalledWith(0.15);
	});
});

describe('applyClosedLoopActions — pause', () => {
	it('calls pause, records side-effect, volume unchanged', () => {
		const { adapter, pause } = makeAdapter(0.7);
		const result = applyClosedLoopActions({ stress: 'pause' }, adapter);
		expect(pause).toHaveBeenCalledOnce();
		expect(result.applied[0]).toMatchObject({
			sideEffect: 'pause',
			volumeBefore: 0.7,
			volumeAfter: 0.7
		});
	});
});

describe('applyClosedLoopActions — hold-class + unknown', () => {
	it('maintain / increase_frequency / decrease_frequency → skipped', () => {
		const { adapter } = makeAdapter(0.5);
		const result = applyClosedLoopActions(
			{
				hrv_rmssd: 'maintain',
				eeg_alpha: 'increase_frequency',
				eeg_theta: 'decrease_frequency'
			},
			adapter
		);
		expect(result.applied).toHaveLength(0);
		expect(result.skipped).toHaveLength(3);
		for (const r of result.skipped) {
			expect(r.sideEffect).toBe('noop');
		}
	});

	it('unknown action string is skipped', () => {
		const { adapter } = makeAdapter(0.5);
		const result = applyClosedLoopActions(
			{ custom: 'fire_missiles' },
			adapter
		);
		expect(result.skipped[0].action).toBe('fire_missiles');
	});
});

describe('applyClosedLoopActions — autoResume', () => {
	it('calls resume when no pause was triggered and autoResume is on', () => {
		const { adapter, resume } = makeAdapter(0.5);
		applyClosedLoopActions(
			{ coherence: 'deepen' },
			adapter,
			{ autoResume: true }
		);
		expect(resume).toHaveBeenCalledOnce();
	});

	it('does NOT resume when pause was triggered this tick', () => {
		const { adapter, resume } = makeAdapter(0.5);
		applyClosedLoopActions(
			{ stress: 'pause', coherence: 'deepen' },
			adapter,
			{ autoResume: true }
		);
		expect(resume).not.toHaveBeenCalled();
	});

	it('does NOT resume when autoResume is off even with no pause', () => {
		const { adapter, resume } = makeAdapter(0.5);
		applyClosedLoopActions({ coherence: 'deepen' }, adapter);
		expect(resume).not.toHaveBeenCalled();
	});

	it('handles adapter without resume fn silently', () => {
		const partial: AudioActionAdapter = {
			getVolume: () => 0.5,
			setVolume: () => {},
			pause: () => {}
		};
		expect(() =>
			applyClosedLoopActions(
				{ coherence: 'deepen' },
				partial,
				{ autoResume: true }
			)
		).not.toThrow();
	});
});

describe('applyClosedLoopActions — option resolution', () => {
	it('clamps minVolume into [0, 1] and maxVolume above minVolume', () => {
		const { adapter, setVolume } = makeAdapter(0.5);
		applyClosedLoopActions({ coherence: 'deepen' }, adapter, {
			deepenStep: 10,
			minVolume: -5,
			maxVolume: 50
		});
		expect(setVolume).toHaveBeenCalledWith(1);
	});

	it('negative deepenStep is floored to zero', () => {
		const { adapter, setVolume } = makeAdapter(0.5);
		const result = applyClosedLoopActions(
			{ coherence: 'deepen' },
			adapter,
			{ deepenStep: -5 }
		);
		expect(setVolume).not.toHaveBeenCalled();
		expect(result.applied[0].sideEffect).toBe('noop');
	});

	it('non-finite getVolume is clamped on read', () => {
		const adapter: AudioActionAdapter = {
			getVolume: () => Number.NaN,
			setVolume: vi.fn(),
			pause: vi.fn()
		};
		const result = applyClosedLoopActions(
			{ coherence: 'deepen' },
			adapter,
			{ deepenStep: 0.1 }
		);
		expect(result.applied[0].volumeBefore).toBe(0);
	});
});

describe('adapterFromParts', () => {
	it('returns the adapter unchanged', () => {
		const parts: AudioActionAdapter = {
			getVolume: () => 0.4,
			setVolume: () => {},
			pause: () => {}
		};
		expect(adapterFromParts(parts)).toBe(parts);
	});
});

describe('applyClosedLoopActions — multiple metrics in one tick', () => {
	let adapterState: ReturnType<typeof makeAdapter>;

	beforeEach(() => {
		adapterState = makeAdapter(0.5);
	});

	it('applies deepen then reduce in one tick, returns both records', () => {
		const result = applyClosedLoopActions(
			{ coherence: 'deepen', stress: 'reduce_intensity' },
			adapterState.adapter,
			{ deepenStep: 0.2, reduceStep: 0.1 }
		);
		expect(result.applied).toHaveLength(2);
		// Order matters: iteration over resolvedActions is the entry order.
		expect(result.applied[0].action).toBe('deepen');
		expect(result.applied[1].action).toBe('reduce_intensity');
	});

	it('pause short-circuits only its own metric, others still evaluate', () => {
		const result = applyClosedLoopActions(
			{ stress: 'pause', coherence: 'deepen' },
			adapterState.adapter
		);
		expect(adapterState.pause).toHaveBeenCalledOnce();
		expect(result.applied).toHaveLength(2);
		expect(result.applied.map((a) => a.action)).toEqual(['pause', 'deepen']);
	});
});
