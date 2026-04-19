// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — a11y Apply Pipeline + Colour-Blind + Audio-Feedback Tests

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyColorBlindMode, COLOR_MATRICES } from '../color-blind';
import { applySettings } from '../apply';
import { playFeedbackSound } from '../audio-feedback';
import { DEFAULT_SETTINGS, type AccessibilitySettings } from '../types';

describe('colour-blind — applyColorBlindMode', () => {
	beforeEach(() => {
		document.body.innerHTML = '';
		document.documentElement.style.filter = '';
	});

	it('installs an SVG filter for protanopia and sets html.filter', () => {
		applyColorBlindMode('protanopia');
		const svg = document.getElementById('fluctara-colorblind-filter');
		expect(svg).toBeTruthy();
		expect(svg?.innerHTML).toContain('feColorMatrix');
		expect(svg?.innerHTML).toContain(COLOR_MATRICES.protanopia.join(' '));
		// jsdom may or may not wrap the URL in quotes — match either form
		expect(document.documentElement.style.filter).toMatch(
			/url\(["']?#fluctara-colorblind-matrix["']?\)/
		);
	});

	it('removes the filter and clears html.filter on mode="none"', () => {
		applyColorBlindMode('protanopia');
		applyColorBlindMode('none');
		expect(document.getElementById('fluctara-colorblind-filter')).toBeNull();
		expect(document.documentElement.style.filter).toBe('');
	});

	it('replaces an existing filter when switching modes', () => {
		applyColorBlindMode('protanopia');
		applyColorBlindMode('deuteranopia');
		const svg = document.getElementById('fluctara-colorblind-filter');
		expect(svg?.innerHTML).toContain(COLOR_MATRICES.deuteranopia.join(' '));
		expect(document.querySelectorAll('#fluctara-colorblind-filter').length).toBe(1);
	});

	it('is a no-op for an unknown mode (matrix absent)', () => {
		applyColorBlindMode('banana' as unknown as 'protanopia');
		// matrix lookup returned undefined — no svg installed, filter left as-is
		expect(document.getElementById('fluctara-colorblind-filter')).toBeNull();
	});

	it('covers every CIECAM-derived matrix with correct length', () => {
		for (const mode of ['protanopia', 'deuteranopia', 'tritanopia', 'achromatopsia'] as const) {
			expect(COLOR_MATRICES[mode]).toHaveLength(20);
		}
	});
});

describe('apply — applySettings', () => {
	beforeEach(() => {
		document.body.innerHTML = '';
		document.documentElement.className = '';
		document.documentElement.removeAttribute('data-contrast');
		document.documentElement.removeAttribute('data-cognitive-mode');
		document.documentElement.style.filter = '';
		document.documentElement.style.removeProperty('--text-scale');
		// Reset module-level readingGuideElement so prior tests don't leak state.
		applySettings({ ...DEFAULT_SETTINGS, readingGuide: false });
		document.body.innerHTML = '';
	});

	it('toggles every root class from the settings bucket', () => {
		const s: AccessibilitySettings = {
			...DEFAULT_SETTINGS,
			highContrast: true,
			reducedMotion: true,
			reducedTransparency: true,
			screenReaderMode: true,
			keyboardOnly: true,
			focusHighlight: true,
			largeClickTargets: true
		};
		applySettings(s);
		const cl = document.documentElement.classList;
		expect(cl.contains('high-contrast')).toBe(true);
		expect(cl.contains('reduced-motion')).toBe(true);
		expect(cl.contains('reduced-transparency')).toBe(true);
		expect(cl.contains('screen-reader-mode')).toBe(true);
		expect(cl.contains('keyboard-only')).toBe(true);
		expect(cl.contains('focus-highlight')).toBe(true);
		expect(cl.contains('large-targets')).toBe(true);
	});

	it('propagates data-contrast, data-cognitive-mode, and --text-scale', () => {
		const s: AccessibilitySettings = {
			...DEFAULT_SETTINGS,
			contrastLevel: 'ultra',
			cognitiveMode: 'simplified',
			textScale: 1.5
		};
		applySettings(s);
		expect(document.documentElement.getAttribute('data-contrast')).toBe('ultra');
		expect(document.documentElement.getAttribute('data-cognitive-mode')).toBe('simplified');
		expect(document.documentElement.style.getPropertyValue('--text-scale')).toBe('1.5');
	});

	it('enables the reading guide when settings.readingGuide=true', () => {
		applySettings({ ...DEFAULT_SETTINGS, readingGuide: true });
		expect(document.querySelector('.reading-guide')).toBeTruthy();
	});

	it('disables the reading guide when settings.readingGuide=false', () => {
		applySettings({ ...DEFAULT_SETTINGS, readingGuide: true });
		expect(document.querySelector('.reading-guide')).toBeTruthy();
		applySettings({ ...DEFAULT_SETTINGS, readingGuide: false });
		expect(document.querySelector('.reading-guide')).toBeNull();
	});

	it('reading guide follows mouseY via the mousemove listener', () => {
		applySettings({ ...DEFAULT_SETTINGS, readingGuide: true });
		const guide = document.querySelector('.reading-guide') as HTMLElement;
		document.dispatchEvent(new MouseEvent('mousemove', { clientY: 123 }));
		expect(guide.style.top).toBe('123px');
		document.dispatchEvent(new MouseEvent('mousemove', { clientY: 456 }));
		expect(guide.style.top).toBe('456px');
		applySettings({ ...DEFAULT_SETTINGS, readingGuide: false });
	});

	it('does not double-install the reading guide on repeated calls', () => {
		applySettings({ ...DEFAULT_SETTINGS, readingGuide: true });
		applySettings({ ...DEFAULT_SETTINGS, readingGuide: true });
		expect(document.querySelectorAll('.reading-guide').length).toBe(1);
		applySettings({ ...DEFAULT_SETTINGS, readingGuide: false });
	});

	it('delegates colour-blind mode through applyColorBlindMode', () => {
		applySettings({ ...DEFAULT_SETTINGS, colorBlindMode: 'tritanopia' });
		expect(document.getElementById('fluctara-colorblind-filter')).toBeTruthy();
		applySettings({ ...DEFAULT_SETTINGS, colorBlindMode: 'none' });
		expect(document.getElementById('fluctara-colorblind-filter')).toBeNull();
	});

	it('injects the stylesheet on every apply', () => {
		applySettings(DEFAULT_SETTINGS);
		expect(document.getElementById('fluctara-a11y-styles')).toBeTruthy();
	});
});

describe('audio-feedback — playFeedbackSound', () => {
	let originalCtor: typeof AudioContext | undefined;
	let oscillatorCount = 0;
	let gainCount = 0;

	class MockOsc {
		frequency = { setValueAtTime: () => {} };
		type: OscillatorType = 'sine';
		connect() {}
		start() {}
		stop() {}
	}
	class MockGain {
		gain = { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} };
		connect() {}
	}
	class MockCtx {
		currentTime = 0;
		destination = {};
		createOscillator() {
			oscillatorCount++;
			return new MockOsc();
		}
		createGain() {
			gainCount++;
			return new MockGain();
		}
	}

	beforeEach(() => {
		oscillatorCount = 0;
		gainCount = 0;
		originalCtor = (window as unknown as { AudioContext?: typeof AudioContext }).AudioContext;
		(window as unknown as { AudioContext: unknown }).AudioContext = MockCtx;
	});

	afterEach(() => {
		if (originalCtor) {
			(window as unknown as { AudioContext: typeof AudioContext }).AudioContext = originalCtor;
		} else {
			delete (window as unknown as { AudioContext?: typeof AudioContext }).AudioContext;
		}
	});

	it('creates an oscillator for each known feedback tone', () => {
		playFeedbackSound('click');
		playFeedbackSound('info');
		playFeedbackSound('alert');
		playFeedbackSound('success');
		playFeedbackSound('error');
		expect(oscillatorCount).toBe(5);
		expect(gainCount).toBe(5);
	});

	it('falls back to "click" spec when tone is unknown', () => {
		playFeedbackSound('mystery' as unknown as 'click');
		expect(oscillatorCount).toBe(1);
	});

	it('falls back gracefully when neither AudioContext nor webkitAudioContext exists', () => {
		const w = window as unknown as {
			AudioContext?: typeof AudioContext;
			webkitAudioContext?: typeof AudioContext;
		};
		delete w.AudioContext;
		delete w.webkitAudioContext;
		expect(() => playFeedbackSound('click')).not.toThrow();
		expect(oscillatorCount).toBe(0);
	});

	it('swallows AudioContext constructor exceptions without crashing', () => {
		class ThrowingCtx {
			constructor() {
				throw new Error('audio blocked');
			}
		}
		(window as unknown as { AudioContext: unknown }).AudioContext = ThrowingCtx;
		expect(() => playFeedbackSound('click')).not.toThrow();
	});

	it('bails early when the context lacks createOscillator', () => {
		class LameCtx {
			currentTime = 0;
			destination = {};
		}
		(window as unknown as { AudioContext: unknown }).AudioContext = LameCtx;
		expect(() => playFeedbackSound('click')).not.toThrow();
		expect(oscillatorCount).toBe(0);
	});

	it('falls back to webkitAudioContext when AudioContext is missing', () => {
		delete (window as unknown as { AudioContext?: unknown }).AudioContext;
		(window as unknown as { webkitAudioContext: unknown }).webkitAudioContext = MockCtx;
		playFeedbackSound('click');
		expect(oscillatorCount).toBe(1);
		delete (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext;
	});
});
