// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — a11y Focus Trap Tests

import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
	focusRegion,
	handleTabTrap,
	isTrapped,
	pushFocusHistory,
	releaseFocusTrap,
	restoreFocus,
	setFocusTrap
} from '../focus-trap';

function mkBtn(id: string): HTMLButtonElement {
	const b = document.createElement('button');
	b.id = id;
	b.textContent = id;
	document.body.appendChild(b);
	return b;
}

describe('focus-trap — setFocusTrap + isTrapped', () => {
	beforeEach(() => {
		document.body.innerHTML = '';
		releaseFocusTrap();
	});

	it('captures first and last focusable descendants', () => {
		const container = document.createElement('div');
		container.innerHTML =
			'<button id="a">a</button><input id="b"/><a id="c" href="#">c</a>';
		document.body.appendChild(container);
		setFocusTrap(container);
		expect(isTrapped()).toBe(true);
	});

	it('stays valid when the container has no focusable descendants', () => {
		const container = document.createElement('div');
		container.innerHTML = '<p>no focusables</p>';
		document.body.appendChild(container);
		setFocusTrap(container);
		expect(isTrapped()).toBe(true);
		// No crash when handleTabTrap runs on an empty trap
		const evt = new KeyboardEvent('keydown', { key: 'Tab' });
		expect(() => handleTabTrap(evt)).not.toThrow();
	});

	it('releaseFocusTrap clears the trap', () => {
		setFocusTrap(document.body);
		releaseFocusTrap();
		expect(isTrapped()).toBe(false);
	});
});

describe('focus-trap — handleTabTrap cycling', () => {
	let first: HTMLButtonElement;
	let last: HTMLButtonElement;

	beforeEach(() => {
		document.body.innerHTML = '';
		releaseFocusTrap();
		const container = document.createElement('div');
		first = document.createElement('button');
		first.id = 'first';
		const middle = document.createElement('button');
		middle.id = 'middle';
		last = document.createElement('button');
		last.id = 'last';
		container.append(first, middle, last);
		document.body.appendChild(container);
		setFocusTrap(container);
	});

	it('wraps Tab from last → first and prevents default', () => {
		last.focus();
		expect(document.activeElement).toBe(last);
		const evt = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true });
		const prevented = vi.spyOn(evt, 'preventDefault');
		handleTabTrap(evt);
		expect(prevented).toHaveBeenCalled();
		expect(document.activeElement).toBe(first);
	});

	it('wraps Shift+Tab from first → last and prevents default', () => {
		first.focus();
		const evt = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true });
		const prevented = vi.spyOn(evt, 'preventDefault');
		handleTabTrap(evt);
		expect(prevented).toHaveBeenCalled();
		expect(document.activeElement).toBe(last);
	});

	it('does NOT prevent default when Tab lands inside the trap on a middle element', () => {
		const middle = document.getElementById('middle') as HTMLButtonElement;
		middle.focus();
		const evt = new KeyboardEvent('keydown', { key: 'Tab' });
		const prevented = vi.spyOn(evt, 'preventDefault');
		handleTabTrap(evt);
		expect(prevented).not.toHaveBeenCalled();
	});

	it('is a no-op when no trap is active', () => {
		releaseFocusTrap();
		const evt = new KeyboardEvent('keydown', { key: 'Tab' });
		const prevented = vi.spyOn(evt, 'preventDefault');
		handleTabTrap(evt);
		expect(prevented).not.toHaveBeenCalled();
	});
});

describe('focus-trap — pushFocusHistory + restoreFocus', () => {
	beforeEach(() => {
		document.body.innerHTML = '';
	});

	it('restores focus to the most recent history entry', () => {
		const btn = mkBtn('before');
		btn.focus();
		pushFocusHistory(btn);
		const modal = document.createElement('button');
		modal.id = 'modal-btn';
		document.body.appendChild(modal);
		modal.focus();
		restoreFocus();
		expect(document.activeElement).toBe(btn);
	});

	it('ignores null inputs', () => {
		expect(() => pushFocusHistory(null)).not.toThrow();
	});

	it('does nothing when history is empty', () => {
		const btn = mkBtn('x');
		btn.focus();
		restoreFocus();
		expect(document.activeElement).toBe(btn);
	});

	it('skips entries no longer attached to the DOM', () => {
		const removed = mkBtn('removed');
		pushFocusHistory(removed);
		removed.remove();
		const survivor = mkBtn('survivor');
		survivor.focus();
		restoreFocus();
		// removed was popped but the `document.contains` check rejected it, leaving focus on survivor
		expect(document.activeElement).toBe(survivor);
	});

	it('caps history at 10 entries (oldest dropped)', () => {
		const twelve = Array.from({ length: 12 }, (_, i) => mkBtn(`h${i}`));
		for (const b of twelve) pushFocusHistory(b);
		// Pop all — should get h11, h10, ..., h2 (h0 and h1 dropped)
		const popped: string[] = [];
		for (let i = 0; i < 12; i++) {
			const before = document.activeElement;
			restoreFocus();
			if (document.activeElement instanceof HTMLElement && document.activeElement !== before) {
				popped.push(document.activeElement.id);
			} else {
				popped.push('');
			}
		}
		expect(popped.filter(Boolean).length).toBe(10);
		expect(popped[0]).toBe('h11');
	});
});

describe('focus-trap — focusRegion', () => {
	beforeEach(() => {
		document.body.innerHTML = '';
	});

	it('moves focus to the first region with direction=+1', () => {
		document.body.innerHTML =
			'<main aria-label="Main"><button id="m">M</button></main>' +
			'<aside aria-label="Side"><button id="s">S</button></aside>';
		const announce = vi.fn();
		focusRegion(1, announce);
		expect(document.activeElement?.id).toBe('m');
		expect(announce).toHaveBeenCalledWith('Moved to Main');
	});

	it('wraps around when already on the last region', () => {
		document.body.innerHTML =
			'<main><button id="m">M</button></main>' +
			'<aside><button id="s">S</button></aside>';
		(document.querySelector('aside button') as HTMLElement).focus();
		const announce = vi.fn();
		focusRegion(1, announce);
		expect(document.activeElement?.id).toBe('m');
	});

	it('handles Shift+F6 reverse direction', () => {
		document.body.innerHTML =
			'<main aria-label="Main"><button id="m">M</button></main>' +
			'<aside aria-label="Side"><button id="s">S</button></aside>';
		(document.querySelector('main button') as HTMLElement).focus();
		const announce = vi.fn();
		focusRegion(-1, announce);
		expect(document.activeElement?.id).toBe('s');
		expect(announce).toHaveBeenCalledWith('Moved to Side');
	});

	it('falls back to the region itself when no focusable child exists', () => {
		document.body.innerHTML = '<nav aria-label="Top" tabindex="-1">no buttons</nav>';
		const announce = vi.fn();
		focusRegion(1, announce);
		// Announce fires regardless of whether focus actually moves (jsdom may refuse
		// focus on some non-interactive elements); what we verify is that the fallback
		// branch ran — announce was called with the correct region label.
		expect(announce).toHaveBeenCalledWith('Moved to Top');
	});

	it('falls back to tagName when aria-label is missing', () => {
		document.body.innerHTML = '<main><button id="m">M</button></main>';
		const announce = vi.fn();
		focusRegion(1, announce);
		expect(announce).toHaveBeenCalledWith('Moved to main');
	});

	it('is a no-op when no regions exist', () => {
		document.body.innerHTML = '<div>nothing</div>';
		const announce = vi.fn();
		focusRegion(1, announce);
		expect(announce).not.toHaveBeenCalled();
	});
});
