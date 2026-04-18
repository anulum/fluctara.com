// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Runtime Modules Micro-Benchmark (vitest bench)
//
//   node node_modules/vitest/dist/cli.js bench benchmarks/runtime-modules.bench.ts --run
//
// Measures the per-call cost of every non-trivial pure-compute
// helper added to src/lib/ccw/runtime/* during the 2026-04-18
// thin-page deepening pass. These inform the decision on whether
// each kernel qualifies for a Rust/WASM path: if a helper's pure-TS
// cost is already below the JS ↔ WASM boundary-cross overhead at
// typical call sizes, keeping pure-TS at the top of the Multi-Lang
// Accel Chain is the faster-measured choice.

import { bench, describe } from 'vitest';
import { summariseAlerts, triageAlerts } from '../src/lib/ccw/runtime/alert-triage/triage';
import type { AlertRecord } from '../src/lib/ccw/runtime/alert-triage/types';
import { analyseBaseline } from '../src/lib/ccw/runtime/baseline-profile/profile';
import { summariseBridgeHealth } from '../src/lib/ccw/runtime/bridge-health/health';
import type { BridgeDeviceRecord } from '../src/lib/ccw/runtime/bridge-health/types';
import {
	mergeRecommendations,
	rankTemplatesByGoal,
	summariseBlueprint
} from '../src/lib/ccw/runtime/protocol-planner/planner';
import type {
	ProtocolBlueprint,
	ProtocolRecommendation,
	ProtocolTemplate
} from '../src/lib/ccw/runtime/protocol-planner/types';
import {
	regularityScore,
	sleepDebt,
	stageDistribution
} from '../src/lib/ccw/runtime/sleep-stats/stats';
import type { SleepSession } from '../src/lib/ccw/runtime/sleep-stats/types';
import {
	buildHarmonyDigest,
	normaliseTransit
} from '../src/lib/ccw/runtime/transit-harmony/harmony';

const NOW = Date.parse('2026-04-18T12:00:00Z');

// ── alert-triage inputs ─────────────────────────────────────────
const alertFixture: AlertRecord[] = Array.from({ length: 32 }, (_, i) => ({
	id: `a${i}`,
	message: i % 3 === 0 ? 'critical disconnected' : i % 2 === 0 ? 'low battery warning' : 'heartbeat',
	source: i % 2 === 0 ? 'eeg' : 'bridge',
	timestamp: new Date(NOW - i * 60_000).toISOString(),
	acknowledged: i % 5 === 0
}));

// ── sleep-stats inputs ─────────────────────────────────────────
const sleepFixture: SleepSession[] = Array.from({ length: 14 }, (_, i) => {
	const day = String(1 + (i % 28)).padStart(2, '0');
	const startHour = 22 + (i % 3);
	const endHour = (startHour + 8) % 24;
	const startDay = day;
	const endDayNum = startHour + 8 >= 24 ? (1 + (i % 28) + 1) : 1 + (i % 28);
	const endDay = String(endDayNum).padStart(2, '0');
	return {
		startedAt: `2026-04-${startDay}T${String(startHour).padStart(2, '0')}:00:00Z`,
		endedAt: `2026-04-${endDay}T${String(endHour).padStart(2, '0')}:00:00Z`,
		stageMinutes: { wake: 20, n1: 30, n2: 250, n3: 90, rem: 90 }
	};
});

// ── protocol-planner inputs ────────────────────────────────────
const templateFixture: ProtocolTemplate[] = Array.from({ length: 12 }, (_, i) => ({
	id: `t${i}`,
	name: `Template ${i}`,
	goal: i % 2 === 0 ? 'focus attention' : 'sleep onset',
	description: 'training protocol',
	tags: i % 2 === 0 ? ['focus', 'beta'] : ['sleep', 'delta']
}));
const blueprintFixture: ProtocolBlueprint[] = Array.from({ length: 10 }, (_, i) => ({
	id: `bp-${i}`,
	name: `Blueprint ${i}`,
	steps: Array.from({ length: 6 }, (_, j) => ({
		stage: ['warmup', 'peak', 'cooldown'][j % 3],
		durationMinutes: 5 + j,
		frequencyHz: 4 + j * 2
	}))
}));
const recommendationFixture: ProtocolRecommendation[] = [
	{ id: 'bp-3', reason: 'best HRV match' },
	{ id: 'bp-7', reason: 'alpha dominance' }
];

// ── transit-harmony inputs ─────────────────────────────────────
const transitFixture = Array.from({ length: 16 }, (_, i) => ({
	planet1: ['Sun', 'Moon', 'Mars', 'Venus', 'Jupiter', 'Saturn'][i % 6],
	planet2: ['Mercury', 'Uranus', 'Neptune', 'Pluto'][i % 4],
	aspect: ['trine', 'square', 'sextile', 'opposition', 'conjunction'][i % 5],
	orb: (i % 6) + 0.5
}));
const normalisedTransits = transitFixture.map((t) => normaliseTransit(t));

// ── baseline-profile inputs ────────────────────────────────────
const baselineFixture = { delta: 22, theta: 12, alpha: 30, beta: 18, gamma: 6 };

// ── bridge-health inputs ───────────────────────────────────────
const bridgeFixture: BridgeDeviceRecord[] = Array.from({ length: 8 }, (_, i) => ({
	device_id: `d${i}`,
	type: i % 2 === 0 ? 'eeg' : 'hrv',
	connected: i % 3 !== 0,
	battery_pct: 20 + i * 8,
	rssi: -50 - i * 4,
	last_seen: NOW - i * 30_000
}));

describe('runtime / alert-triage', () => {
	bench('triageAlerts (32 records)', () => {
		triageAlerts(alertFixture, NOW);
	});
	bench('summariseAlerts (32 records, 60 min window)', () => {
		summariseAlerts(alertFixture, 60, NOW);
	});
});

describe('runtime / sleep-stats', () => {
	bench('sleepDebt (14 nights)', () => {
		sleepDebt(sleepFixture);
	});
	bench('regularityScore (14 nights, circular-σ)', () => {
		regularityScore(sleepFixture);
	});
	bench('stageDistribution (14 nights)', () => {
		stageDistribution(sleepFixture);
	});
});

describe('runtime / protocol-planner', () => {
	bench('rankTemplatesByGoal (12 templates)', () => {
		rankTemplatesByGoal(templateFixture, 'focus_attention');
	});
	bench('summariseBlueprint (6 steps)', () => {
		summariseBlueprint(blueprintFixture[0]);
	});
	bench('mergeRecommendations (10 blueprints, 2 recs)', () => {
		mergeRecommendations(blueprintFixture, recommendationFixture);
	});
});

describe('runtime / transit-harmony', () => {
	bench('buildHarmonyDigest (16 transits)', () => {
		buildHarmonyDigest(normalisedTransits);
	});
});

describe('runtime / baseline-profile', () => {
	bench('analyseBaseline (5-band power)', () => {
		analyseBaseline(baselineFixture);
	});
});

describe('runtime / bridge-health', () => {
	bench('summariseBridgeHealth (8 bridges)', () => {
		summariseBridgeHealth(bridgeFixture, NOW);
	});
});
