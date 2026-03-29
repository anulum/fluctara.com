// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Onboarding Store
import { authApi } from '$lib/api/endpoints';
import { onboardingApi } from '$lib/api/endpoints';

export interface OnboardingState {
	goals: string[];
	experience: string;
	contraindications: string[];
	usesHeadphones: boolean;
	acceptsTerms: boolean;
	age: number | null;
}

const STORE_KEY = 'fluctara:onboarding';

function loadDraft(): OnboardingState {
	if (typeof localStorage === 'undefined') return defaults();
	try {
		const raw = localStorage.getItem(STORE_KEY);
		return raw ? JSON.parse(raw) : defaults();
	} catch {
		return defaults();
	}
}

function defaults(): OnboardingState {
	return {
		goals: [],
		experience: 'beginner',
		contraindications: [],
		usesHeadphones: true,
		acceptsTerms: false,
		age: null
	};
}

let state = $state<OnboardingState>(loadDraft());
let step = $state(0);
let submitting = $state(false);
let result = $state<Record<string, unknown> | null>(null);
let error = $state('');

function save() {
	localStorage.setItem(STORE_KEY, JSON.stringify(state));
}

export const onboarding = {
	get state() { return state; },
	get step() { return step; },
	get submitting() { return submitting; },
	get result() { return result; },
	get error() { return error; },

	setGoals(goals: string[]) {
		state.goals = goals;
		save();
	},

	setExperience(exp: string) {
		state.experience = exp;
		save();
	},

	setContraindications(items: string[]) {
		state.contraindications = items;
		save();
	},

	setHeadphones(v: boolean) {
		state.usesHeadphones = v;
		save();
	},

	setTerms(v: boolean) {
		state.acceptsTerms = v;
		save();
	},

	setAge(v: number | null) {
		state.age = v;
		save();
	},

	nextStep() {
		step = Math.min(step + 1, 3);
	},

	prevStep() {
		step = Math.max(step - 1, 0);
	},

	goToStep(n: number) {
		step = Math.max(0, Math.min(n, 3));
	},

	async submit(userId: string) {
		submitting = true;
		error = '';
		try {
			result = await onboardingApi.process({
				user_id: userId,
				goals: state.goals,
				experience: state.experience,
				contraindications: state.contraindications,
				uses_headphones: state.usesHeadphones,
				accepts_terms: state.acceptsTerms,
				age: state.age
			});
			localStorage.removeItem(STORE_KEY);
			step = 3;
		} catch (err: unknown) {
			error = err instanceof Error ? err.message : 'Onboarding failed';
		} finally {
			submitting = false;
		}
	},

	reset() {
		state = defaults();
		step = 0;
		result = null;
		error = '';
		localStorage.removeItem(STORE_KEY);
	}
};
