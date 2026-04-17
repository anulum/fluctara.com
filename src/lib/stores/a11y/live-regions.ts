// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — a11y ARIA Live Regions
//
// Creates the polite + assertive live regions used by `announce()`. The pair
// is idempotent: calling `ensureLiveRegions()` repeatedly returns the same
// pair on subsequent invocations.

const POLITE_ID = 'fluctara-live-region';
const URGENT_ID = 'fluctara-urgent-region';
const ANNOUNCE_DELAY_MS = 100;

export interface LiveRegionPair {
	polite: HTMLElement;
	urgent: HTMLElement;
}

export function ensureLiveRegions(): LiveRegionPair | null {
	if (typeof document === 'undefined') return null;
	let polite = document.getElementById(POLITE_ID);
	let urgent = document.getElementById(URGENT_ID);
	if (!polite) {
		polite = document.createElement('div');
		polite.id = POLITE_ID;
		polite.setAttribute('role', 'status');
		polite.setAttribute('aria-live', 'polite');
		polite.setAttribute('aria-atomic', 'true');
		polite.className = 'sr-only';
		document.body.appendChild(polite);
	}
	if (!urgent) {
		urgent = document.createElement('div');
		urgent.id = URGENT_ID;
		urgent.setAttribute('role', 'alert');
		urgent.setAttribute('aria-live', 'assertive');
		urgent.setAttribute('aria-atomic', 'true');
		urgent.className = 'sr-only';
		document.body.appendChild(urgent);
	}
	return { polite, urgent };
}

/**
 * Push a message into the polite or (when `urgent=true`) the assertive
 * region. The region is cleared then re-set after {@link ANNOUNCE_DELAY_MS}
 * to force screen readers to re-read identical strings.
 */
export function writeAnnouncement(message: string, urgent: boolean = false): void {
	const pair = ensureLiveRegions();
	if (!pair) return;
	const region = urgent ? pair.urgent : pair.polite;
	region.textContent = '';
	setTimeout(() => {
		region.textContent = message;
	}, ANNOUNCE_DELAY_MS);
}

export function announcementDelay(): number {
	return ANNOUNCE_DELAY_MS;
}
