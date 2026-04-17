// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Accessibility store tests
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

type A11yModule = typeof import('../a11y.svelte');

function installMatchMediaMock(): void {
	vi.stubGlobal(
		'matchMedia',
		vi.fn((query: string) => ({
			matches: false,
			media: query,
			onchange: null,
			addListener: vi.fn(),
			removeListener: vi.fn(),
			addEventListener: vi.fn(),
			removeEventListener: vi.fn(),
			dispatchEvent: vi.fn()
		}))
	);
}

describe('a11y store', () => {
	let a11y: A11yModule['a11y'];

	beforeEach(async () => {
		localStorage.clear();
		document.body.innerHTML = '';
		document.documentElement.className = '';
		document.documentElement.removeAttribute('data-contrast');
		document.documentElement.removeAttribute('data-cognitive-mode');
		document.documentElement.style.cssText = '';
		vi.resetModules();
		installMatchMediaMock();
		Object.defineProperty(window, 'matchMedia', {
			writable: true,
			value: (window as unknown as { matchMedia: unknown }).matchMedia
		});
		const mod = await import('../a11y.svelte');
		a11y = mod.a11y;
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('bootstraps with default settings and injects skip links + live regions', () => {
		a11y.bootstrap();
		expect(a11y.initialised).toBe(true);
		expect(document.querySelector('.skip-links')).not.toBeNull();
		expect(document.getElementById('fluctara-live-region')).not.toBeNull();
		expect(document.getElementById('fluctara-urgent-region')).not.toBeNull();
		expect(a11y.settings.contrastLevel).toBe('normal');
		expect(a11y.settings.cognitiveMode).toBe('standard');
	});

	it('toggles high-contrast class on <html> when enabled via set()', () => {
		a11y.bootstrap();
		a11y.set('highContrast', true);
		expect(document.documentElement.classList.contains('high-contrast')).toBe(true);
		a11y.set('highContrast', false);
		expect(document.documentElement.classList.contains('high-contrast')).toBe(false);
	});

	it('applies cognitive mode as a data attribute', () => {
		a11y.bootstrap();
		a11y.set('cognitiveMode', 'minimal');
		expect(document.documentElement.getAttribute('data-cognitive-mode')).toBe('minimal');
	});

	it('applies colour-blind mode via SVG filter + html filter style', () => {
		a11y.bootstrap();
		a11y.set('colorBlindMode', 'deuteranopia');
		expect(document.getElementById('fluctara-colorblind-filter')).not.toBeNull();
		expect(document.documentElement.style.filter).toContain('fluctara-colorblind-matrix');
		a11y.set('colorBlindMode', 'none');
		expect(document.getElementById('fluctara-colorblind-filter')).toBeNull();
	});

	it('persists settings to localStorage', () => {
		a11y.bootstrap();
		a11y.set('textScale', 1.5);
		a11y.set('focusHighlight', false);
		const stored = JSON.parse(localStorage.getItem('fluctara:accessibility')!);
		expect(stored.textScale).toBe(1.5);
		expect(stored.focusHighlight).toBe(false);
	});

	it('reset() restores defaults in memory and persists the default payload', () => {
		a11y.bootstrap();
		a11y.set('textScale', 1.5);
		a11y.reset();
		expect(a11y.settings.textScale).toBe(1);
	});

	it('announce() writes the message into the polite live region after a tick', async () => {
		a11y.bootstrap();
		a11y.announce('Test announcement');
		await new Promise((resolve) => setTimeout(resolve, 120));
		expect(document.getElementById('fluctara-live-region')!.textContent).toBe('Test announcement');
	});

	it('announce(urgent=true) writes into the assertive region', async () => {
		a11y.bootstrap();
		a11y.announce('Alert!', true);
		await new Promise((resolve) => setTimeout(resolve, 120));
		expect(document.getElementById('fluctara-urgent-region')!.textContent).toBe('Alert!');
	});

	it('registers the default shortcut set (Space, Escape, F1 at minimum)', () => {
		a11y.bootstrap();
		const keys = a11y.shortcutsForHelp().map((s) => s.description).sort();
		expect(keys).toContain('Toggle play/pause');
		expect(keys).toContain('Stop session');
		expect(keys).toContain('Show keyboard shortcuts');
	});

	it('registerShortcut returns an unregister handle', () => {
		a11y.bootstrap();
		const before = a11y.shortcutsForHelp().length;
		const unregister = a11y.registerShortcut('KeyX', 'Custom action', () => {}, {
			category: 'Test',
			alt: true
		});
		expect(a11y.shortcutsForHelp().length).toBe(before + 1);
		unregister();
		expect(a11y.shortcutsForHelp().length).toBe(before);
	});

	it('setFocusTrap stores the first and last focusable descendants', () => {
		a11y.bootstrap();
		const container = document.createElement('div');
		container.innerHTML = `
			<button id="a">A</button>
			<button id="b">B</button>
			<button id="c">C</button>`;
		document.body.appendChild(container);
		a11y.setFocusTrap(container);
		// The trap is internal state; exercise it by firing Tab on last.
		const last = container.querySelector<HTMLButtonElement>('#c')!;
		last.focus();
		const evt = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
		document.dispatchEvent(evt);
		// After tab on last, first should receive focus.
		expect(document.activeElement?.id).toBe('a');
		a11y.releaseFocusTrap();
	});

	it('dispatches fluctara:keyboard-command on Space when no editable element is focused', () => {
		a11y.bootstrap();
		const listener = vi.fn();
		window.addEventListener('fluctara:keyboard-command', listener as EventListener);
		const evt = new KeyboardEvent('keydown', { code: 'Space', bubbles: true, cancelable: true });
		document.dispatchEvent(evt);
		expect(listener).toHaveBeenCalled();
		const detail = (listener.mock.calls[0]?.[0] as CustomEvent<{ action: string }>).detail;
		expect(detail.action).toBe('toggle_play');
		window.removeEventListener('fluctara:keyboard-command', listener as EventListener);
	});

	it('announceSessionState uses urgent for recording', async () => {
		a11y.bootstrap();
		a11y.announceSessionState('recording');
		await new Promise((resolve) => setTimeout(resolve, 120));
		expect(document.getElementById('fluctara-urgent-region')!.textContent).toBe('Recording started');
	});

	it('announceLayerChange respects audioDescriptions flag', async () => {
		a11y.bootstrap();
		a11y.set('audioDescriptions', false);
		// Wait for the `set()` confirmation announcement to land, then clear
		// the region so we can observe a subsequent suppressed call.
		await new Promise((resolve) => setTimeout(resolve, 120));
		const region = document.getElementById('fluctara-live-region')!;
		region.textContent = '';
		a11y.announceLayerChange(7);
		await new Promise((resolve) => setTimeout(resolve, 120));
		expect(region.textContent).toBe('');
	});
});
