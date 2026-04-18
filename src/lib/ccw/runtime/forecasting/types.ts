// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Forecasting Types
//
// Client-side time-series helpers used by /app/predictive (and any
// future page that wants to run a local forecast without a server
// round trip). Every metric is a time-stamped scalar; the runtime
// keeps a sliding window and reports moving-average, EWMA, linear
// trend, and a weighted risk score.

export interface TimeSeriesPoint {
	timestamp: number;
	value: number;
}

export interface MovingAverageResult {
	window: number;
	samples: number;
	value: number;
}

export interface ExponentialSmoothingResult {
	alpha: number;
	value: number;
}

export interface LinearTrendResult {
	slope: number;
	intercept: number;
	rSquared: number;
	samples: number;
}

export interface ForecastResult {
	metric: string;
	horizon: number;
	movingAverage: MovingAverageResult;
	ewma: ExponentialSmoothingResult;
	trend: LinearTrendResult;
	projection: TimeSeriesPoint[];
}

export interface MetricThreshold {
	metric: string;
	warn: number;
	danger: number;
	direction: 'above' | 'below';
	weight: number;
}

export interface RiskLevel {
	score: number;
	label: 'safe' | 'watch' | 'warn' | 'danger';
	breaches: Array<{ metric: string; value: number; severity: 'warn' | 'danger' }>;
}

export const DEFAULT_MOVING_AVERAGE_WINDOW = 10;
export const DEFAULT_EWMA_ALPHA = 0.3;
export const DEFAULT_FORECAST_HORIZON = 5;
export const DEFAULT_HISTORY_CAP = 500;
