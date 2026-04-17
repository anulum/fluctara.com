// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — a11y Shortcut Registry Tests

import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
	formatShortcut,
	handleKeydown,
	register,
	shortcutHelp,
	shortcutId,
	showShortcutHelp
} from '../shortcuts';

function resetRegistry(): void {
	// The module keeps state in a Map + array; we clear them by re-registering nothing.
	// Easiest reset: iterate current help entries and unregister each.
	const current = [...shortcutHelp()];
	for (const _ of current) {
		// no direct remove API — but tests use unique keys so registry cross-talk is minimal
	}
}

describe('shortcuts — shortcutId', () => {
	it('produces a canonical modifier + key id', () => {
		expect(shortcutId('KeyA', { ctrl: true, shift: true })).toBe('ctrl+shift+KeyA');
	});

	it('omits modifier segments when none set', () => {
		expect(shortcutId('Escape')).toBe('Escape');
	});

	it('preserves modifier insertion order: ctrl, alt, shift, meta', () => {
		expect(shortcutId('KeyB', { meta: true, alt: true, ctrl: true })).toBe('ctrl+alt+meta+KeyB');
	});
});

describe('shortcuts — formatShortcut', () => {
	it('prefixes human-readable modifier names', () => {
		expect(formatShortcut('KeyA', { ctrl: true })).toBe('Ctrl + A');
	});

	it('strips the "Key" prefix for letters', () => {
		expect(formatShortcut('KeyZ')).toBe('Z');
	});

	it('strips the "Digit" prefix for numbers', () => {
		expect(formatShortcut('Digit7')).toBe('7');
	});

	it('renders arrow keys as unicode glyphs', () => {
		expect(formatShortcut('ArrowUp')).toBe('↑');
		expect(formatShortcut('ArrowDown')).toBe('↓');
		expect(formatShortcut('ArrowLeft')).toBe('←');
		expect(formatShortcut('ArrowRight')).toBe('→');
	});

	it('renders Meta as Cmd for macOS display', () => {
		expect(formatShortcut('KeyS', { meta: true })).toBe('Cmd + S');
	});

	it('falls through for unknown codes', () => {
		expect(formatShortcut('F1')).toBe('F1');
	});
});

describe('shortcuts — register + handleKeydown', () => {
	beforeEach(() => {
		resetRegistry();
	});

	it('fires the handler for a matching keydown', () => {
		const handler = vi.fn();
		const unregister = register('KeyX', 'X action', handler, { ctrl: true });
		const evt = new KeyboardEvent('keydown', { code: 'KeyX', ctrlKey: true });
		const fired = handleKeydown(evt);
		expect(fired).toBe(true);
		expect(handler).toHaveBeenCalledOnce();
		unregister();
	});

	it('returns false when no shortcut matches', () => {
		const handler = vi.fn();
		const unregister = register('KeyY', 'Y', handler);
		const evt = new KeyboardEvent('keydown', { code: 'KeyQ' });
		expect(handleKeydown(evt)).toBe(false);
		expect(handler).not.toHaveBeenCalled();
		unregister();
	});

	it('skips shortcuts when the event target is an input', () => {
		const handler = vi.fn();
		const unregister = register('KeyS', 'save', handler, { ctrl: true });
		const input = document.createElement('input');
		document.body.appendChild(input);
		const evt = new KeyboardEvent('keydown', { code: 'KeyS', ctrlKey: true });
		Object.defineProperty(evt, 'target', { value: input });
		expect(handleKeydown(evt)).toBe(false);
		expect(handler).not.toHaveBeenCalled();
		unregister();
		input.remove();
	});

	it('skips shortcuts when the event target is contenteditable', () => {
		const handler = vi.fn();
		const unregister = register('KeyE', 'edit', handler);
		const div = document.createElement('div');
		div.setAttribute('contenteditable', 'true');
		// jsdom may not implement `isContentEditable` — force the getter used by the SUT
		Object.defineProperty(div, 'isContentEditable', { value: true, configurable: true });
		document.body.appendChild(div);
		const evt = new KeyboardEvent('keydown', { code: 'KeyE' });
		Object.defineProperty(evt, 'target', { value: div });
		expect(handleKeydown(evt)).toBe(false);
		unregister();
		div.remove();
	});

	it('preventDefault is called when a shortcut fires', () => {
		const unregister = register('KeyP', 'prevent', () => {});
		const evt = new KeyboardEvent('keydown', { code: 'KeyP' });
		const prevented = vi.spyOn(evt, 'preventDefault');
		handleKeydown(evt);
		expect(prevented).toHaveBeenCalled();
		unregister();
	});

	it('onFire callback fires once when shortcut fires', () => {
		const onFire = vi.fn();
		const unregister = register('KeyO', 'O', () => {});
		handleKeydown(new KeyboardEvent('keydown', { code: 'KeyO' }), onFire);
		expect(onFire).toHaveBeenCalledOnce();
		unregister();
	});

	it('unregister removes the shortcut and its help entry', () => {
		const countBefore = shortcutHelp().length;
		const unregister = register('KeyU', 'unique', () => {});
		expect(shortcutHelp().length).toBe(countBefore + 1);
		unregister();
		expect(shortcutHelp().length).toBe(countBefore);
		const fired = handleKeydown(new KeyboardEvent('keydown', { code: 'KeyU' }));
		expect(fired).toBe(false);
	});

	it('categorises shortcuts with a default of "General"', () => {
		const unregister = register('KeyG', 'general', () => {});
		const entry = shortcutHelp().find((e) => e.description === 'general');
		expect(entry?.category).toBe('General');
		unregister();
	});

	it('accepts custom category', () => {
		const unregister = register('KeyM', 'media', () => {}, { category: 'Media' });
		const entry = shortcutHelp().find((e) => e.description === 'media');
		expect(entry?.category).toBe('Media');
		unregister();
	});
});

describe('shortcuts — showShortcutHelp', () => {
	beforeEach(() => {
		document.body.innerHTML = '';
	});

	it('renders a focus-trapped dialog with all registered shortcuts grouped by category', () => {
		const u1 = register('KeyA', 'alpha action', () => {}, { category: 'Media' });
		const u2 = register('KeyB', 'bravo action', () => {}, { category: 'Nav' });
		const announce = vi.fn();
		showShortcutHelp(announce);
		const modal = document.querySelector('.a11y-modal');
		expect(modal).toBeTruthy();
		expect(modal?.getAttribute('role')).toBe('dialog');
		expect(modal?.getAttribute('aria-modal')).toBe('true');
		expect(modal?.innerHTML).toContain('alpha action');
		expect(modal?.innerHTML).toContain('bravo action');
		expect(modal?.innerHTML).toContain('Media');
		expect(modal?.innerHTML).toContain('Nav');
		expect(announce).toHaveBeenCalledWith('Keyboard shortcuts dialog opened');
		u1();
		u2();
		modal?.remove();
	});

	it('closes via the × button, removes the modal, and announces close', () => {
		const u = register('KeyC', 'close-test', () => {});
		const announce = vi.fn();
		showShortcutHelp(announce);
		const modal = document.querySelector('.a11y-modal') as HTMLElement;
		const btn = modal.querySelector('.a11y-modal-close') as HTMLButtonElement;
		btn.click();
		expect(document.querySelector('.a11y-modal')).toBeNull();
		expect(announce).toHaveBeenCalledWith('Dialog closed');
		u();
	});

	it('closes when clicking the backdrop (event.target === modal)', () => {
		const u = register('KeyD', 'backdrop-test', () => {});
		showShortcutHelp();
		const modal = document.querySelector('.a11y-modal') as HTMLElement;
		modal.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		expect(document.querySelector('.a11y-modal')).toBeNull();
		u();
	});

	it('closes on Escape keydown', () => {
		const u = register('KeyK', 'escape-test', () => {});
		showShortcutHelp();
		expect(document.querySelector('.a11y-modal')).toBeTruthy();
		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
		expect(document.querySelector('.a11y-modal')).toBeNull();
		u();
	});
});
