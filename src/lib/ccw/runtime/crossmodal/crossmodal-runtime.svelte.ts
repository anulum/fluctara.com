// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Cross-Modal Sync Runtime
//
// Reactive facade that keeps a master oscillator running and a
// registry of modalities locked to it. Every tick samples each
// modality's phase, fires `onPulse` on zero-crossings, and reports
// the largest phase-delta as the current sync quality.

import {
	crossedZero,
	cyclesElapsed,
	phaseAt,
	phaseDelta,
	qualityFor
} from './master-clock';
import {
	CROSSMODAL_TICK_MS,
	DEFAULT_MASTER_FREQ_HZ,
	type MasterState,
	type Modality,
	type ModalityKind,
	type PhaseReport,
	type PulseEvent,
	type SyncQuality
} from './types';

let running = $state(false);
let masterState = $state<MasterState | null>(null);
let syncQuality = $state<SyncQuality>('idle');
let masterPhase = $state(0);
let modalities = $state<Modality[]>([]);
let lastReports = $state<PhaseReport[]>([]);

const pulseListeners: Array<(event: PulseEvent) => void> = [];
const prevPhaseByModality = new Map<string, number>();
let tickHandle: ReturnType<typeof setInterval> | null = null;

function now(): number {
	return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function firePulse(event: PulseEvent): void {
	for (const listener of pulseListeners) listener(event);
}

function tick(): void {
	if (!running || !masterState) return;
	const t = now();
	masterState = { ...masterState, updatedAt: t };
	masterPhase = phaseAt(masterState.frequencyHz, masterState.startedAt, t);

	const reports: PhaseReport[] = [];
	let maxDelta = 0;

	modalities = modalities.map((m) => {
		const phase = phaseAt(m.frequencyHz, masterState!.startedAt, t, m.phaseOffsetRad);
		const delta = phaseDelta(phase, masterPhase);
		reports.push({
			modalityId: m.id,
			modalityPhaseRad: phase,
			masterPhaseRad: masterPhase,
			phaseDeltaRad: delta,
			observedAt: t
		});
		const prev = prevPhaseByModality.get(m.id);
		let updated: Modality = m;
		if (prev !== undefined && crossedZero(prev, phase)) {
			const cycleIndex = cyclesElapsed(m.frequencyHz, masterState!.startedAt, t);
			updated = { ...m, lastPulseAt: t, pulseCount: cycleIndex };
			firePulse({ modalityId: m.id, kind: m.kind, cycleIndex, atMs: t });
		}
		prevPhaseByModality.set(m.id, phase);
		if (Math.abs(delta) > Math.abs(maxDelta)) maxDelta = delta;
		return updated;
	});

	lastReports = reports;
	syncQuality = modalities.length > 0 ? qualityFor(Math.abs(maxDelta)) : 'idle';
}

function stopInternal(): void {
	if (tickHandle !== null) {
		clearInterval(tickHandle);
		tickHandle = null;
	}
	running = false;
}

export const crossmodal = {
	get running(): boolean { return running; },
	get master(): MasterState | null { return masterState; },
	get masterPhase(): number { return masterPhase; },
	get modalities(): ReadonlyArray<Modality> { return modalities; },
	get quality(): SyncQuality { return syncQuality; },
	get reports(): ReadonlyArray<PhaseReport> { return lastReports; },

	start(frequencyHz: number = DEFAULT_MASTER_FREQ_HZ): MasterState {
		stopInternal();
		const t = now();
		masterState = {
			frequencyHz: Math.max(0.01, frequencyHz),
			phaseRad: 0,
			startedAt: t,
			updatedAt: t
		};
		running = true;
		tickHandle = setInterval(tick, CROSSMODAL_TICK_MS);
		tick();
		return masterState;
	},

	stop(): void {
		stopInternal();
		masterState = null;
		modalities = [];
		lastReports = [];
		prevPhaseByModality.clear();
		syncQuality = 'idle';
		masterPhase = 0;
	},

	setMasterFrequency(hz: number): void {
		if (!masterState) return;
		const clamped = Math.max(0.01, hz);
		// Reset startedAt so the new frequency takes effect without a
		// visible phase jump: solve for startedAt that preserves current
		// `masterPhase`. For simplicity we just restart the clock; the
		// modalities resync on the next tick.
		masterState = { ...masterState, frequencyHz: clamped, startedAt: now() };
		prevPhaseByModality.clear();
	},

	register(modality: {
		id: string;
		kind: ModalityKind;
		frequencyHz: number;
		phaseOffsetRad?: number;
	}): Modality {
		if (!masterState) throw new Error('crossmodal runtime is not started');
		const existingIdx = modalities.findIndex((m) => m.id === modality.id);
		const entry: Modality = {
			id: modality.id,
			kind: modality.kind,
			frequencyHz: Math.max(0.01, modality.frequencyHz),
			phaseOffsetRad: modality.phaseOffsetRad ?? 0,
			registeredAt: now(),
			lastPulseAt: null,
			pulseCount: 0
		};
		if (existingIdx >= 0) {
			modalities = modalities.map((m, i) => (i === existingIdx ? entry : m));
		} else {
			modalities = [...modalities, entry];
		}
		prevPhaseByModality.delete(modality.id);
		return entry;
	},

	unregister(id: string): void {
		modalities = modalities.filter((m) => m.id !== id);
		prevPhaseByModality.delete(id);
	},

	onPulse(listener: (event: PulseEvent) => void): () => void {
		pulseListeners.push(listener);
		return () => {
			const idx = pulseListeners.indexOf(listener);
			if (idx !== -1) pulseListeners.splice(idx, 1);
		};
	}
};
