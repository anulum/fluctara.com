// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — a11y System-Preference Detection + Live Watchers
//
// Reads OS/browser accessibility preferences and mutates the settings bucket
// in place on initial bootstrap plus on live change. Pure-ish: the callers
// pass in the settings record and receive `online` state via a pair of
// callbacks, so the facade owns reactivity.

import type { AccessibilitySettings } from './types';

export function detectSystemPreferences(settings: AccessibilitySettings): void {
	if (typeof window === 'undefined') return;
	if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) settings.reducedMotion = true;
	if (window.matchMedia('(prefers-contrast: more)').matches) settings.highContrast = true;
	if (window.matchMedia('(prefers-reduced-transparency: reduce)').matches) {
		settings.reducedTransparency = true;
	}
}

export interface WatcherCallbacks {
	onReducedMotionChange: (matches: boolean) => void;
	onContrastChange: (matches: boolean) => void;
	onOnline: (value: boolean) => void;
}

export function watchPreferences(callbacks: WatcherCallbacks): void {
	if (typeof window === 'undefined') return;
	window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', (e) =>
		callbacks.onReducedMotionChange(e.matches)
	);
	window.matchMedia('(prefers-contrast: more)').addEventListener('change', (e) =>
		callbacks.onContrastChange(e.matches)
	);
	window.addEventListener('online', () => callbacks.onOnline(true));
	window.addEventListener('offline', () => callbacks.onOnline(false));
	callbacks.onOnline(navigator.onLine);
}

export function createSkipLinks(): void {
	if (typeof document === 'undefined') return;
	if (document.querySelector('.skip-links')) return;
	const skipNav = document.createElement('nav');
	skipNav.className = 'skip-links';
	skipNav.setAttribute('aria-label', 'Skip links');
	skipNav.innerHTML = `
		<a href="#main-content" class="skip-link">Skip to main content</a>
		<a href="#session-controls" class="skip-link">Skip to session controls</a>
		<a href="#visualization" class="skip-link">Skip to visualisation</a>`;
	document.body.insertBefore(skipNav, document.body.firstChild);
	const main = document.querySelector('main');
	if (main && !main.id) main.id = 'main-content';
}
