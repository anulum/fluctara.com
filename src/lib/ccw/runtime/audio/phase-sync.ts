// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Cross-Participant Phase Alignment (pure)
//
// When multiple participants run the same `SessionPlan` inside a
// collaborative session, each client samples its own `elapsedMs` from a
// monotonic clock. Drift accumulates from clock skew, audio buffer
// stalls, and deferred session starts. Periodic phase frames from peers
// let us compute a target elapsed-time the local client should match.

import type { PhaseFrame, PlanPosition } from './types';
import { MAX_PHASE_CORRECTION_MS, PHASE_DRIFT_TOLERANCE_MS } from './types';

export interface PhaseSyncResult {
	medianPeerElapsedMs: number;
	localElapsedMs: number;
	driftMs: number;
	withinTolerance: boolean;
	correctionMs: number;
}

function median(nums: number[]): number {
	if (nums.length === 0) return 0;
	const sorted = [...nums].sort((a, b) => a - b);
	const mid = sorted.length >>> 1;
	return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * For a given set of peer phase frames plus the local position, compute
 * the drift between the local client and the median peer. Peer frames
 * older than `maxFrameAgeMs` are ignored. Returns `correctionMs`
 * clamped to `MAX_PHASE_CORRECTION_MS` so a single sync cannot teleport
 * the local session across a scene boundary.
 */
export function computePhaseCorrection(
	localPosition: PlanPosition,
	peerFrames: ReadonlyArray<PhaseFrame>,
	options: {
		now?: number;
		maxFrameAgeMs?: number;
		tolerance?: number;
		maxCorrection?: number;
	} = {}
): PhaseSyncResult {
	const now = options.now ?? Date.now();
	const maxAge = options.maxFrameAgeMs ?? 10_000;
	const tolerance = options.tolerance ?? PHASE_DRIFT_TOLERANCE_MS;
	const maxCorrection = options.maxCorrection ?? MAX_PHASE_CORRECTION_MS;

	const fresh = peerFrames
		.filter((f) => f.planId === localPosition.planId)
		.filter((f) => now - f.reportedAt <= maxAge);

	// Extrapolate each peer's elapsed to "now" assuming they kept playing
	// since their report landed. This is approximate — it doesn't model
	// their local pauses — but is accurate enough for drift detection.
	const projected = fresh.map((f) => f.elapsedMs + (now - f.reportedAt));
	const medianPeerElapsedMs = median(projected);
	const driftMs = medianPeerElapsedMs - localPosition.totalElapsedMs;

	const effectiveDrift = fresh.length === 0 ? 0 : driftMs;
	let correctionMs = 0;
	if (Math.abs(effectiveDrift) > tolerance) {
		correctionMs = Math.max(-maxCorrection, Math.min(maxCorrection, effectiveDrift));
	}

	return {
		medianPeerElapsedMs: fresh.length ? medianPeerElapsedMs : localPosition.totalElapsedMs,
		localElapsedMs: localPosition.totalElapsedMs,
		driftMs: effectiveDrift,
		withinTolerance: Math.abs(effectiveDrift) <= tolerance,
		correctionMs
	};
}
