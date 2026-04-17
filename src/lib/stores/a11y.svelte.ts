// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Accessibility Store (parity with CCW Standalone accessibility.js)

/**
 * Accessibility runtime with:
 *   - WCAG-oriented settings (contrast, colour-blind mode, text scale,
 *     reduced motion / transparency, cognitive mode, focus indicator,
 *     large click targets, reading guide, sticky keys, confirm actions,
 *     pause on focus loss, screen-reader mode, audio descriptions,
 *     sound feedback, keyboard-only)
 *   - System-preference detection (prefers-reduced-motion, prefers-contrast,
 *     prefers-reduced-transparency, prefers-color-scheme)
 *   - ARIA live regions (polite + assertive) with `announce()`
 *   - Keyboard-shortcut registry with modifier chords and F1 help modal
 *   - Focus trap + history + restore
 *   - Colour-blind simulation via SVG feColorMatrix
 *   - Reading guide (cursor-tracked highlight bar)
 *   - Skip links injected on bootstrap
 *   - Web-Audio feedback tones (click, info, alert, success, error)
 *   - Persisted to localStorage as `fluctara:accessibility`
 *
 * Namespaced under `a11y.*` (Svelte 5 runes proxy) so Svelte components
 * can read and update reactive settings, and any page can call
 * `a11y.announce(...)`, `a11y.setFocusTrap(...)`, etc.
 */

type CognitiveMode = 'standard' | 'simplified' | 'minimal';
type ContrastLevel = 'normal' | 'high' | 'ultra';
type ColorBlindMode = 'none' | 'protanopia' | 'deuteranopia' | 'tritanopia' | 'achromatopsia';

export interface AccessibilitySettings {
	// Visual
	highContrast: boolean;
	contrastLevel: ContrastLevel;
	colorBlindMode: ColorBlindMode;
	textScale: number;
	reducedMotion: boolean;
	reducedTransparency: boolean;
	// Audio
	screenReaderMode: boolean;
	audioDescriptions: boolean;
	soundFeedback: boolean;
	// Interaction
	keyboardOnly: boolean;
	stickyKeys: boolean;
	focusHighlight: boolean;
	largeClickTargets: boolean;
	// Cognitive
	cognitiveMode: CognitiveMode;
	readingGuide: boolean;
	autoTimeout: number;
	// Session-specific
	pauseOnFocusLoss: boolean;
	confirmActions: boolean;
}

const DEFAULT_SETTINGS: AccessibilitySettings = {
	highContrast: false,
	contrastLevel: 'normal',
	colorBlindMode: 'none',
	textScale: 1.0,
	reducedMotion: false,
	reducedTransparency: false,
	screenReaderMode: false,
	audioDescriptions: true,
	soundFeedback: true,
	keyboardOnly: false,
	stickyKeys: false,
	focusHighlight: true,
	largeClickTargets: false,
	cognitiveMode: 'standard',
	readingGuide: false,
	autoTimeout: 0,
	pauseOnFocusLoss: true,
	confirmActions: false
};

const STORAGE_KEY = 'fluctara:accessibility';

// CIECAM-derived 5×4 colour-vision-deficiency simulation matrices.
const COLOR_MATRICES: Record<Exclude<ColorBlindMode, 'none'>, number[]> = {
	protanopia: [0.567, 0.433, 0, 0, 0, 0.558, 0.442, 0, 0, 0, 0, 0.242, 0.758, 0, 0, 0, 0, 0, 1, 0],
	deuteranopia: [0.625, 0.375, 0, 0, 0, 0.7, 0.3, 0, 0, 0, 0, 0.3, 0.7, 0, 0, 0, 0, 0, 1, 0],
	tritanopia: [0.95, 0.05, 0, 0, 0, 0, 0.433, 0.567, 0, 0, 0, 0.475, 0.525, 0, 0, 0, 0, 0, 1, 0],
	achromatopsia: [
		0.299, 0.587, 0.114, 0, 0, 0.299, 0.587, 0.114, 0, 0, 0.299, 0.587, 0.114, 0, 0, 0, 0, 0, 1, 0
	]
};

interface Shortcut {
	key: string;
	description: string;
	handler: (e: KeyboardEvent) => void;
	ctrl?: boolean;
	alt?: boolean;
	shift?: boolean;
	meta?: boolean;
	category?: string;
}

// ---- Reactive state ----

let settings = $state<AccessibilitySettings>(loadSettings());
let initialised = $state(false);
let isOnline = $state(true);

let liveRegion: HTMLElement | null = null;
let urgentRegion: HTMLElement | null = null;
const focusHistory: Element[] = [];
let focusTrap: { container: Element; first: HTMLElement | null; last: HTMLElement | null } | null = null;
const shortcuts = new Map<string, Shortcut>();
const shortcutHelp: Array<{ key: string; description: string; category: string }> = [];
let readingGuideElement: HTMLElement | null = null;
let readingGuideListener: ((e: MouseEvent) => void) | null = null;

function loadSettings(): AccessibilitySettings {
	if (typeof localStorage === 'undefined') return { ...DEFAULT_SETTINGS };
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		if (!raw) return { ...DEFAULT_SETTINGS };
		return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<AccessibilitySettings>) };
	} catch {
		return { ...DEFAULT_SETTINGS };
	}
}

function persistSettings(): void {
	if (typeof localStorage === 'undefined') return;
	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
	} catch {
		/* ignore quota */
	}
}

function detectSystemPreferences(): void {
	if (typeof window === 'undefined') return;
	if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) settings.reducedMotion = true;
	if (window.matchMedia('(prefers-contrast: more)').matches) settings.highContrast = true;
	if (window.matchMedia('(prefers-reduced-transparency: reduce)').matches) {
		settings.reducedTransparency = true;
	}
}

function watchPreferences(): void {
	if (typeof window === 'undefined') return;
	window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', (e) => {
		settings.reducedMotion = e.matches;
		apply();
		persistSettings();
	});
	window.matchMedia('(prefers-contrast: more)').addEventListener('change', (e) => {
		settings.highContrast = e.matches;
		apply();
		persistSettings();
	});
	window.addEventListener('online', () => (isOnline = true));
	window.addEventListener('offline', () => (isOnline = false));
	isOnline = navigator.onLine;
}

function createLiveRegions(): void {
	if (typeof document === 'undefined') return;
	if (liveRegion) return;
	liveRegion = document.createElement('div');
	liveRegion.id = 'fluctara-live-region';
	liveRegion.setAttribute('role', 'status');
	liveRegion.setAttribute('aria-live', 'polite');
	liveRegion.setAttribute('aria-atomic', 'true');
	liveRegion.className = 'sr-only';
	document.body.appendChild(liveRegion);

	urgentRegion = document.createElement('div');
	urgentRegion.id = 'fluctara-urgent-region';
	urgentRegion.setAttribute('role', 'alert');
	urgentRegion.setAttribute('aria-live', 'assertive');
	urgentRegion.setAttribute('aria-atomic', 'true');
	urgentRegion.className = 'sr-only';
	document.body.appendChild(urgentRegion);
}

function createSkipLinks(): void {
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

function injectStylesheet(): void {
	if (typeof document === 'undefined') return;
	if (document.getElementById('fluctara-a11y-styles')) return;
	const style = document.createElement('style');
	style.id = 'fluctara-a11y-styles';
	style.textContent = `
		.sr-only { position: absolute !important; width: 1px !important; height: 1px !important;
			padding: 0 !important; margin: -1px !important; overflow: hidden !important;
			clip: rect(0,0,0,0) !important; white-space: nowrap !important; border: 0 !important; }
		.skip-links { position: absolute; top: 0; left: 0; z-index: 10000; }
		.skip-link { position: absolute; top: -100px; left: 0; padding: 12px 24px;
			background: var(--primary-color, #6366f1); color: white;
			text-decoration: none; font-weight: 600; transition: top 0.2s; }
		.skip-link:focus { top: 0; }
		:root.focus-highlight *:focus-visible {
			outline: 3px solid var(--focus-color, #ff6b35) !important; outline-offset: 2px; }
		body.using-mouse *:focus { outline: none !important; }
		:root.high-contrast { --bg-color: #000; --text-color: #fff;
			--primary-color: #ffff00; --secondary-color: #00ffff; --border-color: #fff; }
		:root.high-contrast body { background: var(--bg-color) !important; color: var(--text-color) !important; }
		:root[data-contrast="ultra"] { filter: contrast(1.5); }
		:root.reduced-motion *, :root.reduced-motion *::before, :root.reduced-motion *::after {
			animation-duration: 0.001ms !important; animation-iteration-count: 1 !important;
			transition-duration: 0.001ms !important; }
		:root.reduced-transparency * { opacity: 1 !important; }
		:root { font-size: calc(16px * var(--text-scale, 1)); }
		:root.large-targets button, :root.large-targets a,
		:root.large-targets input, :root.large-targets select {
			min-height: 48px; min-width: 48px; padding: 12px 16px; }
		.reading-guide { position: fixed; left: 0; right: 0; height: 2em;
			background: rgba(255,255,0,0.1); border-top: 2px solid rgba(255,255,0,0.5);
			border-bottom: 2px solid rgba(255,255,0,0.5); pointer-events: none;
			z-index: 9999; transform: translateY(-50%); }
		:root[data-cognitive-mode="simplified"] .advanced-controls,
		:root[data-cognitive-mode="simplified"] .secondary-options { display: none !important; }
		:root[data-cognitive-mode="minimal"] .advanced-controls,
		:root[data-cognitive-mode="minimal"] .secondary-options,
		:root[data-cognitive-mode="minimal"] .tertiary-controls,
		:root[data-cognitive-mode="minimal"] .sidebar { display: none !important; }`;
	document.head.appendChild(style);
}

function apply(): void {
	if (typeof document === 'undefined') return;
	const root = document.documentElement;
	root.classList.toggle('high-contrast', settings.highContrast);
	root.setAttribute('data-contrast', settings.contrastLevel);
	root.style.setProperty('--text-scale', String(settings.textScale));
	root.classList.toggle('reduced-motion', settings.reducedMotion);
	root.classList.toggle('reduced-transparency', settings.reducedTransparency);
	root.classList.toggle('screen-reader-mode', settings.screenReaderMode);
	root.classList.toggle('keyboard-only', settings.keyboardOnly);
	root.classList.toggle('focus-highlight', settings.focusHighlight);
	root.classList.toggle('large-targets', settings.largeClickTargets);
	root.setAttribute('data-cognitive-mode', settings.cognitiveMode);
	applyColorBlindMode();
	if (settings.readingGuide) enableReadingGuide();
	else disableReadingGuide();
	injectStylesheet();
}

function applyColorBlindMode(): void {
	if (typeof document === 'undefined') return;
	const existing = document.getElementById('fluctara-colorblind-filter');
	if (existing) existing.remove();
	if (settings.colorBlindMode === 'none') {
		document.documentElement.style.filter = '';
		return;
	}
	const matrix = COLOR_MATRICES[settings.colorBlindMode];
	if (!matrix) return;
	const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
	svg.id = 'fluctara-colorblind-filter';
	svg.setAttribute('style', 'position:absolute;width:0;height:0');
	svg.innerHTML = `<defs><filter id="fluctara-colorblind-matrix">
		<feColorMatrix type="matrix" values="${matrix.join(' ')}" /></filter></defs>`;
	document.body.appendChild(svg);
	document.documentElement.style.filter = 'url(#fluctara-colorblind-matrix)';
}

function enableReadingGuide(): void {
	if (typeof document === 'undefined' || readingGuideElement) return;
	readingGuideElement = document.createElement('div');
	readingGuideElement.className = 'reading-guide';
	readingGuideElement.setAttribute('aria-hidden', 'true');
	document.body.appendChild(readingGuideElement);
	readingGuideListener = (e) => {
		if (readingGuideElement) readingGuideElement.style.top = `${e.clientY}px`;
	};
	document.addEventListener('mousemove', readingGuideListener);
}

function disableReadingGuide(): void {
	if (readingGuideElement) {
		readingGuideElement.remove();
		readingGuideElement = null;
	}
	if (readingGuideListener && typeof document !== 'undefined') {
		document.removeEventListener('mousemove', readingGuideListener);
		readingGuideListener = null;
	}
}

function playFeedbackSound(type: 'click' | 'info' | 'alert' | 'success' | 'error'): void {
	if (!settings.soundFeedback || typeof window === 'undefined') return;
	const w = window as unknown as {
		AudioContext?: typeof AudioContext;
		webkitAudioContext?: typeof AudioContext;
	};
	const Ctor = w.AudioContext ?? w.webkitAudioContext;
	if (!Ctor) return;
	// jsdom provides `AudioContext` as a stub without `createOscillator`, so
	// guard the whole pipeline — feedback tones are nice-to-have, never required.
	try {
		const ctx = new Ctor();
		if (typeof ctx.createOscillator !== 'function' || typeof ctx.createGain !== 'function') return;
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.connect(gain);
		gain.connect(ctx.destination);
		const sounds = {
			click: { freq: 800, duration: 0.05, type: 'sine' as OscillatorType },
			info: { freq: 600, duration: 0.1, type: 'sine' as OscillatorType },
			alert: { freq: 400, duration: 0.2, type: 'triangle' as OscillatorType },
			success: { freq: 880, duration: 0.15, type: 'sine' as OscillatorType },
			error: { freq: 200, duration: 0.3, type: 'sawtooth' as OscillatorType }
		};
		const s = sounds[type] ?? sounds.click;
		osc.type = s.type;
		osc.frequency.setValueAtTime(s.freq, ctx.currentTime);
		gain.gain.setValueAtTime(0.1, ctx.currentTime);
		gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + s.duration);
		osc.start();
		osc.stop(ctx.currentTime + s.duration);
	} catch {
		/* no-op — user agent lacks Web Audio (e.g. jsdom, locked context) */
	}
}

function isEditableElement(el: EventTarget | null): boolean {
	if (!el || !(el as HTMLElement).tagName) return false;
	const tag = (el as HTMLElement).tagName.toLowerCase();
	return tag === 'input' || tag === 'textarea' || tag === 'select' || (el as HTMLElement).isContentEditable;
}

function shortcutId(key: string, opts: Partial<Shortcut> = {}): string {
	const parts: string[] = [];
	if (opts.ctrl) parts.push('ctrl');
	if (opts.alt) parts.push('alt');
	if (opts.shift) parts.push('shift');
	if (opts.meta) parts.push('meta');
	parts.push(key);
	return parts.join('+');
}

function formatShortcut(key: string, opts: Partial<Shortcut> = {}): string {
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

function handleKeydown(e: KeyboardEvent): void {
	if (isEditableElement(e.target)) return;
	const id = shortcutId(e.code, {
		ctrl: e.ctrlKey,
		alt: e.altKey,
		shift: e.shiftKey,
		meta: e.metaKey
	});
	const shortcut = shortcuts.get(id);
	if (!shortcut) return;
	e.preventDefault();
	shortcut.handler(e);
	if (settings.soundFeedback) playFeedbackSound('click');
}

function handleTabTrap(e: KeyboardEvent): void {
	if (!focusTrap) return;
	const { first, last } = focusTrap;
	if (!first || !last) return;
	if (e.shiftKey && document.activeElement === first) {
		e.preventDefault();
		last.focus();
	} else if (!e.shiftKey && document.activeElement === last) {
		e.preventDefault();
		first.focus();
	}
}

function setupFocusManagement(): void {
	if (typeof document === 'undefined') return;
	document.addEventListener('focusin', (e) => {
		focusHistory.push(e.target as Element);
		if (focusHistory.length > 10) focusHistory.shift();
	});
	document.addEventListener('mousedown', () => document.body.classList.add('using-mouse'));
	document.addEventListener('keydown', (e) => {
		if (e.key === 'Tab') document.body.classList.remove('using-mouse');
	});
	document.addEventListener('keydown', (e) => {
		if (e.key === 'Tab' && focusTrap) handleTabTrap(e);
	});
	document.addEventListener('keydown', handleKeydown);
}

function registerDefaultShortcuts(): void {
	const dispatch = (action: string, extra: Record<string, unknown> = {}) => {
		if (typeof window === 'undefined') return;
		window.dispatchEvent(new CustomEvent('fluctara:keyboard-command', { detail: { action, ...extra } }));
	};
	register('Space', 'Toggle play/pause', () => dispatch('toggle_play'), { category: 'Session' });
	register('Escape', 'Stop session', () => dispatch('stop'), { category: 'Session' });
	register('ArrowUp', 'Next SCPN layer', () => dispatch('layer_up'), { category: 'Navigation', ctrl: true });
	register('ArrowDown', 'Previous SCPN layer', () => dispatch('layer_down'), { category: 'Navigation', ctrl: true });
	for (let i = 1; i <= 9; i++) {
		register(
			`Digit${i}`,
			`Load preset ${i}`,
			() => dispatch('load_preset', { preset: i }),
			{ category: 'Presets', alt: true }
		);
	}
	register('ArrowUp', 'Volume up', () => dispatch('volume_up'), { category: 'Audio' });
	register('ArrowDown', 'Volume down', () => dispatch('volume_down'), { category: 'Audio' });
	register('KeyM', 'Toggle mute', () => dispatch('toggle_mute'), { category: 'Audio' });
	register('F1', 'Show keyboard shortcuts', () => a11y.showShortcutHelp(), { category: 'Accessibility' });
	register('KeyH', 'Toggle high contrast', () => a11y.set('highContrast', !settings.highContrast), {
		category: 'Accessibility',
		alt: true
	});
	register('KeyR', 'Toggle reading guide', () => a11y.set('readingGuide', !settings.readingGuide), {
		category: 'Accessibility',
		alt: true
	});
}

function register(
	key: string,
	description: string,
	handler: (e: KeyboardEvent) => void,
	options: Partial<Shortcut> = {}
): void {
	const id = shortcutId(key, options);
	shortcuts.set(id, { key, description, handler, ...options });
	shortcutHelp.push({
		key: formatShortcut(key, options),
		description,
		category: options.category ?? 'General'
	});
}

// ---- Public API ----

export const a11y = {
	get settings() {
		return settings;
	},
	get initialised() {
		return initialised;
	},
	get isOnline() {
		return isOnline;
	},

	bootstrap(): void {
		if (initialised) return;
		detectSystemPreferences();
		createLiveRegions();
		registerDefaultShortcuts();
		setupFocusManagement();
		apply();
		createSkipLinks();
		watchPreferences();
		persistSettings();
		initialised = true;
		this.announce('Accessibility features loaded');
	},

	set<K extends keyof AccessibilitySettings>(key: K, value: AccessibilitySettings[K]): void {
		settings[key] = value;
		persistSettings();
		apply();
		this.announce(`${formatName(key)} set to ${formatValue(value)}`);
	},

	reset(): void {
		settings = { ...DEFAULT_SETTINGS };
		persistSettings();
		apply();
		this.announce('Accessibility settings reset to defaults');
	},

	announce(message: string, urgent: boolean = false): void {
		const region = urgent ? urgentRegion : liveRegion;
		if (!region) return;
		region.textContent = '';
		setTimeout(() => {
			region.textContent = message;
		}, 100);
		if (settings.soundFeedback && !settings.screenReaderMode) {
			playFeedbackSound(urgent ? 'alert' : 'info');
		}
	},

	announceSessionState(state: 'playing' | 'paused' | 'stopped' | 'recording' | 'recordingStopped'): void {
		const messages = {
			playing: 'Session playing',
			paused: 'Session paused',
			stopped: 'Session stopped',
			recording: 'Recording started',
			recordingStopped: 'Recording stopped'
		};
		this.announce(messages[state], state === 'recording');
	},

	announceCoherence(level: 'low' | 'medium' | 'high' | 'optimal', value: number): void {
		if (!settings.audioDescriptions) return;
		const desc = {
			low: `Coherence low at ${value}%`,
			medium: `Coherence moderate at ${value}%`,
			high: `Coherence high at ${value}%`,
			optimal: `Optimal coherence achieved at ${value}%`
		};
		this.announce(desc[level]);
	},

	announceLayerChange(layer: number): void {
		if (!settings.audioDescriptions) return;
		this.announce(`Now on SCPN Layer ${layer}`);
	},

	registerShortcut(
		key: string,
		description: string,
		handler: (e: KeyboardEvent) => void,
		options: Partial<Shortcut> = {}
	): () => void {
		register(key, description, handler, options);
		const id = shortcutId(key, options);
		return () => {
			shortcuts.delete(id);
			const idx = shortcutHelp.findIndex(
				(s) => s.key === formatShortcut(key, options) && s.description === description
			);
			if (idx !== -1) shortcutHelp.splice(idx, 1);
		};
	},

	showShortcutHelp(): void {
		if (typeof document === 'undefined') return;
		// Group by category.
		const categories: Record<string, typeof shortcutHelp> = {};
		for (const entry of shortcutHelp) {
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
		a11y.setFocusTrap(modal);
		const closeBtn = modal.querySelector<HTMLButtonElement>('.a11y-modal-close');
		closeBtn?.focus();
		const close = () => {
			a11y.releaseFocusTrap();
			modal.remove();
			a11y.restoreFocus();
			a11y.announce('Dialog closed');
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
		a11y.announce('Keyboard shortcuts dialog opened');
	},

	setFocusTrap(container: Element): void {
		focusHistory.push(document.activeElement ?? document.body);
		const focusable = container.querySelectorAll<HTMLElement>(
			'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
		);
		focusTrap = {
			container,
			first: focusable[0] ?? null,
			last: focusable[focusable.length - 1] ?? null
		};
	},

	releaseFocusTrap(): void {
		focusTrap = null;
	},

	restoreFocus(): void {
		const previous = focusHistory.pop();
		if (previous && document.contains(previous) && previous instanceof HTMLElement) {
			previous.focus();
		}
	},

	focusNextRegion(): void {
		focusRegionByDirection(1);
	},

	focusPreviousRegion(): void {
		focusRegionByDirection(-1);
	},

	// ---- Settings bucket helpers ----

	shortcutsForHelp(): ReadonlyArray<{ key: string; description: string; category: string }> {
		return shortcutHelp;
	}
};

function focusRegionByDirection(direction: 1 | -1): void {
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
	const focusable = next.querySelector<HTMLElement>(
		'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
	);
	(focusable ?? next).focus();
	a11y.announce(`Moved to ${next.getAttribute('aria-label') ?? next.tagName.toLowerCase()}`);
}

function formatName(key: string): string {
	return key.replace(/([A-Z])/g, ' $1').replace(/^./, (s) => s.toUpperCase());
}

function formatValue(value: unknown): string {
	if (typeof value === 'boolean') return value ? 'on' : 'off';
	if (typeof value === 'number') return value.toString();
	return String(value);
}
