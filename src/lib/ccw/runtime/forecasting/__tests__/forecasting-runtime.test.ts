// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Forecasting Facade Tests

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

async function loadFacade() {
	const mod = await import('../forecasting-runtime.svelte');
	return mod.forecasting;
}

describe('forecasting facade — ingest + history', () => {
	beforeEach(async () => {
		(await import('vitest')).vi.resetModules();
	});

	afterEach(async () => {
		const f = await loadFacade();
		f.clear();
	});

	it(
		'starts with no metrics registered',
		async () => {
			const f = await loadFacade();
			expect(f.metrics).toEqual([]);
			expect(f.historyFor('heartRate')).toEqual([]);
		},
		20_000
	);

	it('ingest records a single sample', async () => {
		const f = await loadFacade();
		f.ingest('heartRate', 72, 1000);
		expect(f.historyFor('heartRate')).toEqual([{ timestamp: 1000, value: 72 }]);
	});

	it('ingestSnapshot populates multiple metrics in one call', async () => {
		const f = await loadFacade();
		f.ingestSnapshot({ heartRate: 72, spo2: 97 }, 1000);
		expect([...f.metrics].sort()).toEqual(['heartRate', 'spo2']);
	});

	it('ingest ignores non-finite values', async () => {
		const f = await loadFacade();
		f.ingest('heartRate', Number.NaN);
		f.ingest('heartRate', Infinity);
		expect(f.historyFor('heartRate')).toEqual([]);
	});

	it('ingestSnapshot ignores non-finite entries per metric', async () => {
		const f = await loadFacade();
		f.ingestSnapshot(
			{ heartRate: 72, spo2: Number.NaN } as Record<string, number>,
			1000
		);
		expect(f.metrics).toEqual(['heartRate']);
	});

	it('clear(metric) drops only the requested metric', async () => {
		const f = await loadFacade();
		f.ingest('heartRate', 72);
		f.ingest('spo2', 97);
		f.clear('heartRate');
		expect(f.metrics).toEqual(['spo2']);
	});

	it('clear() wipes all history', async () => {
		const f = await loadFacade();
		f.ingest('heartRate', 72);
		f.clear();
		expect(f.metrics).toEqual([]);
	});
});

describe('forecasting facade — forecast', () => {
	beforeEach(async () => {
		(await import('vitest')).vi.resetModules();
	});

	afterEach(async () => {
		const f = await loadFacade();
		f.clear();
	});

	it('reports trend + moving average over ingested points', async () => {
		const f = await loadFacade();
		for (let i = 0; i < 20; i++) f.ingest('heartRate', 70 + i, 1000 * i);
		const forecast = f.forecast('heartRate', 3, 5, 0.3);
		expect(forecast.horizon).toBe(3);
		expect(forecast.movingAverage.samples).toBe(5);
		expect(forecast.projection).toHaveLength(3);
		expect(forecast.trend.slope).toBeGreaterThan(0);
	});

	it('empty history → zero projection, zero trend slope', async () => {
		const f = await loadFacade();
		const forecast = f.forecast('unknown');
		expect(forecast.projection).toEqual([]);
		expect(forecast.trend.slope).toBe(0);
	});
});

describe('forecasting facade — risk', () => {
	beforeEach(async () => {
		(await import('vitest')).vi.resetModules();
	});

	afterEach(async () => {
		const f = await loadFacade();
		f.clear();
	});

	it('uses the last ingested value when no sample is passed', async () => {
		const f = await loadFacade();
		f.ingest('heartRate', 140);
		const risk = f.evaluateRisk();
		expect(risk.label).toBe('danger');
	});

	it('explicit sample overrides history', async () => {
		const f = await loadFacade();
		f.ingest('heartRate', 140);
		const risk = f.evaluateRisk({ heartRate: 70 });
		expect(risk.label).toBe('safe');
	});

	it('accepts an additional threshold set per call', async () => {
		const f = await loadFacade();
		const risk = f.evaluateRisk(
			{ customMetric: 5 },
			[{ metric: 'customMetric', warn: 3, danger: 6, direction: 'above', weight: 2 }]
		);
		expect(['watch', 'warn', 'danger']).toContain(risk.label);
	});

	it('setThresholds replaces the default set', async () => {
		const f = await loadFacade();
		f.setThresholds([
			{ metric: 'flow', warn: 0.5, danger: 0.2, direction: 'below', weight: 1 }
		]);
		const risk = f.evaluateRisk({ flow: 0.1 });
		expect(risk.label).toBe('danger');
	});

	it('lastRisk reflects the most recent evaluation', async () => {
		const f = await loadFacade();
		f.evaluateRisk({ heartRate: 140 });
		expect(f.lastRisk?.label).toBe('danger');
	});
});
