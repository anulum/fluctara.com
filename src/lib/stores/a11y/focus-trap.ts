// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — a11y Focus Trap + Region Navigation
//
// Implements the keyboard-focus containment used by modal dialogs (so Tab
// cycles within the modal) plus F6/Shift+F6 region-cycling for screen-reader
// users. Shared state is scoped to this module so the facade can call it
// without exposing trap internals.

import type { FocusTrapHandle } from './types';

const FOCUSABLE_SELECTOR =
	'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

let trap: FocusTrapHandle | null = null;
const focusHistory: Element[] = [];

export function pushFocusHistory(el: Element | null): void {
	if (!el) return;
	focusHistory.push(el);
	if (focusHistory.length > 10) focusHistory.shift();
}

export function setFocusTrap(container: Element): void {
	if (typeof document === 'undefined') return;
	pushFocusHistory(document.activeElement);
	const focusable = container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
	trap = {
		container,
		first: focusable[0] ?? null,
		last: focusable[focusable.length - 1] ?? null
	};
}

export function releaseFocusTrap(): void {
	trap = null;
}

export function restoreFocus(): void {
	const previous = focusHistory.pop();
	if (previous && document.contains(previous) && previous instanceof HTMLElement) {
		previous.focus();
	}
}

/** Handle Tab within the active trap; cycle first↔last. */
export function handleTabTrap(e: KeyboardEvent): void {
	if (!trap) return;
	const { first, last } = trap;
	if (!first || !last) return;
	if (e.shiftKey && document.activeElement === first) {
		e.preventDefault();
		last.focus();
	} else if (!e.shiftKey && document.activeElement === last) {
		e.preventDefault();
		first.focus();
	}
}

export function isTrapped(): boolean {
	return trap !== null;
}

export type AnnounceFn = (message: string) => void;

/**
 * F6 region navigation. `direction` is +1 for next region or -1 for previous.
 * `announce` is invoked with a human-readable region label after the move.
 */
export function focusRegion(direction: 1 | -1, announce: AnnounceFn): void {
	if (typeof document === 'undefined') return;
	const regions = document.querySelectorAll<HTMLElement>('[role="region"], main, nav, aside');
	if (!regions.length) return;
	const current = document.activeElement;
	let currentIndex = direction > 0 ? -1 : regions.length;
	regions.forEach((r, i) => {
		if (r.contains(current)) currentIndex = i;
	});
	const next = regions[(currentIndex + direction + regions.length) % regions.length];
	if (!next) return;
	const focusable = next.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
	(focusable ?? next).focus();
	announce(`Moved to ${next.getAttribute('aria-label') ?? next.tagName.toLowerCase()}`);
}
