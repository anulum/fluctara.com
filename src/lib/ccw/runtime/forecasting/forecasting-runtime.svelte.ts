// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Forecasting Reactive Runtime
//
// Keeps a sliding window of samples per metric and exposes forecast
// + risk getters. The store is intentionally global so the
// predictive page can share history with other routes that care
// about the same metrics (e.g. /app/monitor, /app/biofeedback) if
// they start feeding this runtime.

import { ewma, linearTrend, movingAverage, project } from './stats';
import { DEFAULT_THRESHOLDS, scoreRisk } from './risk';
import type {
	ForecastResult,
	MetricThreshold,
	RiskLevel,
	TimeSeriesPoint
} from './types';
import {
	DEFAULT_EWMA_ALPHA,
	DEFAULT_FORECAST_HORIZON,
	DEFAULT_HISTORY_CAP,
	DEFAULT_MOVING_AVERAGE_WINDOW
} from './types';

let history = $state<Record<string, TimeSeriesPoint[]>>({});
let thresholds = $state<MetricThreshold[]>([...DEFAULT_THRESHOLDS]);
let lastRisk = $state<RiskLevel | null>(null);

function bounded(list: TimeSeriesPoint[], cap: number): TimeSeriesPoint[] {
	return list.length <= cap ? list : list.slice(list.length - cap);
}

export const forecasting = {
	get metrics(): ReadonlyArray<string> {
		return Object.keys(history);
	},

	get lastRisk(): RiskLevel | null {
		return lastRisk;
	},

	historyFor(metric: string): ReadonlyArray<TimeSeriesPoint> {
		return history[metric] ?? [];
	},

	ingest(metric: string, value: number, timestamp: number = Date.now()): void {
		if (!Number.isFinite(value)) return;
		const bucket = history[metric] ?? [];
		const next = bounded([...bucket, { timestamp, value }], DEFAULT_HISTORY_CAP);
		history = { ...history, [metric]: next };
	},

	ingestSnapshot(snapshot: Record<string, number>, timestamp: number = Date.now()): void {
		const nextHistory = { ...history };
		let changed = false;
		for (const [metric, value] of Object.entries(snapshot)) {
			if (typeof value !== 'number' || !Number.isFinite(value)) continue;
			const bucket = nextHistory[metric] ?? [];
			nextHistory[metric] = bounded(
				[...bucket, { timestamp, value }],
				DEFAULT_HISTORY_CAP
			);
			changed = true;
		}
		if (changed) history = nextHistory;
	},

	forecast(
		metric: string,
		horizon: number = DEFAULT_FORECAST_HORIZON,
		window: number = DEFAULT_MOVING_AVERAGE_WINDOW,
		alpha: number = DEFAULT_EWMA_ALPHA
	): ForecastResult {
		const points = history[metric] ?? [];
		const values = points.map((p) => p.value);
		const ma = movingAverage(values, window);
		const smooth = ewma(values, alpha);
		const trend = linearTrend(points);
		const projection = project(points, horizon, trend);
		return { metric, horizon, movingAverage: ma, ewma: smooth, trend, projection };
	},

	evaluateRisk(
		samples: Record<string, number> = {},
		extraThresholds: ReadonlyArray<MetricThreshold> = []
	): RiskLevel {
		const merged: Record<string, number> = { ...samples };
		for (const metric of Object.keys(history)) {
			const bucket = history[metric];
			if (!bucket || bucket.length === 0 || merged[metric] !== undefined) continue;
			merged[metric] = bucket[bucket.length - 1].value;
		}
		const allThresholds = [...thresholds, ...extraThresholds];
		const risk = scoreRisk(merged, allThresholds);
		lastRisk = risk;
		return risk;
	},

	setThresholds(next: ReadonlyArray<MetricThreshold>): void {
		thresholds = [...next];
	},

	clear(metric?: string): void {
		if (metric) {
			const next = { ...history };
			delete next[metric];
			history = next;
			return;
		}
		history = {};
		lastRisk = null;
	}
};
