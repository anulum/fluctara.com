// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Personalisation Runtime Types

export type ContraindicationSeverity = 'critical' | 'caution' | 'info';

/** Safety verdict for the whole contraindication set. */
export type SafetyVerdict = 'safe' | 'caution' | 'blocked';

export interface ContraindicationFlag {
	key: string;
	flagged: boolean;
	severity: ContraindicationSeverity;
	advice?: string;
}

export interface ContraindicationSummary {
	total: number;
	flaggedCount: number;
	criticalFlags: ContraindicationFlag[];
	cautionFlags: ContraindicationFlag[];
	infoFlags: ContraindicationFlag[];
	verdict: SafetyVerdict;
	flags: ContraindicationFlag[];
}

export interface PersonalRecommendation {
	id: string;
	name?: string;
	category?: string;
	reason?: string;
	confidence?: number; // 0-1
}

export interface RankedRecommendation extends PersonalRecommendation {
	confidencePct: number;
}

/**
 * The subset of flags the app treats as life-critical. Any of these
 * being `flagged = true` forces the verdict to `'blocked'`.
 * Hand-curated from the clinical contraindication catalogue; add to
 * the server's list first, then update here.
 */
export const CRITICAL_KEYS: ReadonlyArray<string> = [
	'seizure_history',
	'epilepsy',
	'cardiac_pacemaker',
	'severe_arrhythmia',
	'pregnancy',
	'implanted_device',
	'active_psychosis',
	'acute_head_injury'
];

/**
 * Flags that warrant user caution but do not block training.
 */
export const CAUTION_KEYS: ReadonlyArray<string> = [
	'migraine',
	'tinnitus',
	'anxiety_disorder',
	'hypertension',
	'recent_surgery',
	'medication_interactions'
];

/**
 * Short user-facing advice keyed by contraindication name. Missing
 * keys fall back to a generic "consult your clinician" message.
 */
export const ADVICE_MAP: Readonly<Record<string, string>> = {
	seizure_history: 'Photic entrainment is contraindicated. Do not run without clinician clearance.',
	epilepsy: 'Avoid flickering stimuli above 3 Hz; clinician clearance is required.',
	cardiac_pacemaker: 'Device interference risk — skip electromagnetic training modes.',
	severe_arrhythmia: 'Skip HRV-biofeedback modes; consult cardiology first.',
	pregnancy: 'Avoid electromagnetic and deep-stim modes. Only breath-pacer and gentle audio are cleared.',
	implanted_device: 'Check device compatibility with your clinical team before any electromagnetic mode.',
	active_psychosis: 'Skip entrainment sessions until stable. Training can worsen dissociation.',
	acute_head_injury: 'No entrainment until clinician clearance — at least 6 weeks post-event.',
	migraine: 'Start with the gentlest settings; stop immediately if aura appears.',
	tinnitus: 'Avoid binaural modes above 1 kHz carrier; use the soundscape path.',
	anxiety_disorder: 'Begin with the calming / theta tracks before attempting higher-energy modes.',
	hypertension: 'Avoid high-stress / peak-arousal tracks until blood pressure is under control.',
	recent_surgery: 'Wait for clinician clearance and full recovery before resuming training.',
	medication_interactions: 'Check medication effects on HRV/EEG with your clinician before biofeedback.'
};
