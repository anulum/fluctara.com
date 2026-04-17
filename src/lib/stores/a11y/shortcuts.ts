// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — a11y Keyboard Shortcut Registry + Help Modal
//
// Registry holds `{key, description, handler, modifiers}` entries indexed by
// a canonical id (modifiers+code). Exposes:
//   - register(key, description, handler, options) → teardown handle
//   - handleKeydown(event)
//   - showShortcutHelp(traps) — renders a modal listing all shortcuts
//   - shortcutHelp() — inspect the registered list

import { setFocusTrap, releaseFocusTrap, restoreFocus } from './focus-trap';
import type { Shortcut } from './types';

export interface ShortcutHelpEntry {
	key: string;
	description: string;
	category: string;
}

const shortcuts = new Map<string, Shortcut>();
const help: ShortcutHelpEntry[] = [];

export function shortcutId(key: string, opts: Partial<Shortcut> = {}): string {
	const parts: string[] = [];
	if (opts.ctrl) parts.push('ctrl');
	if (opts.alt) parts.push('alt');
	if (opts.shift) parts.push('shift');
	if (opts.meta) parts.push('meta');
	parts.push(key);
	return parts.join('+');
}

export function formatShortcut(key: string, opts: Partial<Shortcut> = {}): string {
	const parts: string[] = [];
	if (opts.ctrl) parts.push('Ctrl');
	if (opts.alt) parts.push('Alt');
	if (opts.shift) parts.push('Shift');
	if (opts.meta) parts.push('Cmd');
	let name = key;
	if (key.startsWith('Key')) name = key.slice(3);
	else if (key.startsWith('Digit')) name = key.slice(5);
	else if (key === 'ArrowUp') name = '↑';
	else if (key === 'ArrowDown') name = '↓';
	else if (key === 'ArrowLeft') name = '←';
	else if (key === 'ArrowRight') name = '→';
	parts.push(name);
	return parts.join(' + ');
}

function isEditableElement(el: EventTarget | null): boolean {
	if (!el || !(el as HTMLElement).tagName) return false;
	const tag = (el as HTMLElement).tagName.toLowerCase();
	return tag === 'input' || tag === 'textarea' || tag === 'select' || (el as HTMLElement).isContentEditable;
}

export function register(
	key: string,
	description: string,
	handler: (e: KeyboardEvent) => void,
	options: Partial<Shortcut> = {}
): () => void {
	const id = shortcutId(key, options);
	shortcuts.set(id, { key, description, handler, ...options });
	const formatted = formatShortcut(key, options);
	help.push({ key: formatted, description, category: options.category ?? 'General' });
	return () => {
		shortcuts.delete(id);
		const idx = help.findIndex((e) => e.key === formatted && e.description === description);
		if (idx !== -1) help.splice(idx, 1);
	};
}

/**
 * Dispatch a keydown to the registered handler if any matches the combined
 * modifier + code id. Editable targets are skipped so typing into inputs
 * does not trigger shortcuts. Returns `true` when a shortcut fired.
 */
export function handleKeydown(
	e: KeyboardEvent,
	onFire: () => void = () => {}
): boolean {
	if (isEditableElement(e.target)) return false;
	const id = shortcutId(e.code, {
		ctrl: e.ctrlKey,
		alt: e.altKey,
		shift: e.shiftKey,
		meta: e.metaKey
	});
	const shortcut = shortcuts.get(id);
	if (!shortcut) return false;
	e.preventDefault();
	shortcut.handler(e);
	onFire();
	return true;
}

export function shortcutHelp(): ReadonlyArray<ShortcutHelpEntry> {
	return help;
}

/**
 * Build and show a focus-trapped dialog listing every registered shortcut,
 * grouped by category. Closing the dialog (×, click outside, or Escape)
 * releases the trap and restores prior focus. `announce` is invoked once on
 * open and once on close.
 */
export function showShortcutHelp(announce: (msg: string) => void = () => {}): void {
	if (typeof document === 'undefined') return;
	const categories: Record<string, ShortcutHelpEntry[]> = {};
	for (const entry of help) {
		(categories[entry.category] ??= []).push(entry);
	}
	const modal = document.createElement('div');
	modal.className = 'a11y-modal';
	modal.setAttribute('role', 'dialog');
	modal.setAttribute('aria-labelledby', 'fluctara-shortcut-help-title');
	modal.setAttribute('aria-modal', 'true');
	let html = `<div class="a11y-modal-content">
		<h2 id="fluctara-shortcut-help-title">Keyboard Shortcuts</h2>
		<button class="a11y-modal-close" aria-label="Close">&times;</button>`;
	for (const [cat, entries] of Object.entries(categories)) {
		html += `<h3>${cat}</h3><dl class="shortcut-list">`;
		for (const s of entries) {
			html += `<div class="shortcut-item"><dt><kbd>${s.key}</kbd></dt><dd>${s.description}</dd></div>`;
		}
		html += '</dl>';
	}
	html += '</div>';
	modal.innerHTML = html;
	document.body.appendChild(modal);
	setFocusTrap(modal);
	const closeBtn = modal.querySelector<HTMLButtonElement>('.a11y-modal-close');
	closeBtn?.focus();
	const close = () => {
		releaseFocusTrap();
		modal.remove();
		restoreFocus();
		announce('Dialog closed');
	};
	closeBtn?.addEventListener('click', close);
	modal.addEventListener('click', (e) => {
		if (e.target === modal) close();
	});
	document.addEventListener(
		'keydown',
		(e) => {
			if (e.key === 'Escape') close();
		},
		{ once: true }
	);
	announce('Keyboard shortcuts dialog opened');
}
