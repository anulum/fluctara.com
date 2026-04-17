// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — a11y Store Facade
//
// Reactive Svelte 5 state + public API. All heavy lifting lives in submodules:
//   ./a11y/types            types + defaults
//   ./a11y/color-blind      SVG feColorMatrix filter application
//   ./a11y/audio-feedback   Web Audio feedback tones
//   ./a11y/live-regions     polite + assertive ARIA regions
//   ./a11y/focus-trap       Tab cycling + F6 region navigation
//   ./a11y/shortcuts        keyboard-shortcut registry + help modal
//   ./a11y/styles           stylesheet injection
//   ./a11y/system-prefs     prefers-* detection + watchers + skip links
//   ./a11y/apply            reactive application of settings to DOM

import { playFeedbackSound } from './a11y/audio-feedback';
import { writeAnnouncement } from './a11y/live-regions';
import {
	focusRegion,
	handleTabTrap,
	isTrapped,
	pushFocusHistory,
	releaseFocusTrap,
	restoreFocus,
	setFocusTrap
} from './a11y/focus-trap';
import {
	handleKeydown as dispatchShortcut,
	register,
	shortcutHelp,
	showShortcutHelp as showShortcutHelpModal
} from './a11y/shortcuts';
import { applySettings } from './a11y/apply';
import { createSkipLinks, detectSystemPreferences, watchPreferences } from './a11y/system-prefs';
import {
	DEFAULT_SETTINGS,
	STORAGE_KEY,
	type AccessibilitySettings,
	type Shortcut
} from './a11y/types';

// ---- Reactive state ----

let settings = $state<AccessibilitySettings>(loadSettings());
let initialised = $state(false);
let isOnline = $state(true);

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
		/* ignore quota exhaustion */
	}
}

function announce(message: string, urgent: boolean = false): void {
	writeAnnouncement(message, urgent);
	if (settings.soundFeedback && !settings.screenReaderMode) {
		playFeedbackSound(urgent ? 'alert' : 'info');
	}
}

function formatName(key: string): string {
	return key.replace(/([A-Z])/g, ' $1').replace(/^./, (s) => s.toUpperCase());
}

function formatValue(value: unknown): string {
	if (typeof value === 'boolean') return value ? 'on' : 'off';
	if (typeof value === 'number') return value.toString();
	return String(value);
}

function setupFocusManagement(): void {
	if (typeof document === 'undefined') return;
	document.addEventListener('focusin', (e) => pushFocusHistory(e.target as Element));
	document.addEventListener('mousedown', () => document.body.classList.add('using-mouse'));
	document.addEventListener('keydown', (e) => {
		if (e.key === 'Tab') document.body.classList.remove('using-mouse');
	});
	document.addEventListener('keydown', (e) => {
		if (e.key === 'Tab' && isTrapped()) handleTabTrap(e);
	});
	document.addEventListener('keydown', (e) => {
		dispatchShortcut(e, () => {
			if (settings.soundFeedback) playFeedbackSound('click');
		});
	});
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
		register(`Digit${i}`, `Load preset ${i}`, () => dispatch('load_preset', { preset: i }), {
			category: 'Presets',
			alt: true
		});
	}
	register('ArrowUp', 'Volume up', () => dispatch('volume_up'), { category: 'Audio' });
	register('ArrowDown', 'Volume down', () => dispatch('volume_down'), { category: 'Audio' });
	register('KeyM', 'Toggle mute', () => dispatch('toggle_mute'), { category: 'Audio' });
	register('F1', 'Show keyboard shortcuts', () => showShortcutHelpModal(announce), {
		category: 'Accessibility'
	});
	register('KeyH', 'Toggle high contrast', () => a11y.set('highContrast', !settings.highContrast), {
		category: 'Accessibility',
		alt: true
	});
	register('KeyR', 'Toggle reading guide', () => a11y.set('readingGuide', !settings.readingGuide), {
		category: 'Accessibility',
		alt: true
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
		detectSystemPreferences(settings);
		registerDefaultShortcuts();
		setupFocusManagement();
		applySettings(settings);
		createSkipLinks();
		watchPreferences({
			onReducedMotionChange: (matches) => {
				settings.reducedMotion = matches;
				applySettings(settings);
				persistSettings();
			},
			onContrastChange: (matches) => {
				settings.highContrast = matches;
				applySettings(settings);
				persistSettings();
			},
			onOnline: (value) => {
				isOnline = value;
			}
		});
		persistSettings();
		initialised = true;
		announce('Accessibility features loaded');
	},

	set<K extends keyof AccessibilitySettings>(key: K, value: AccessibilitySettings[K]): void {
		settings[key] = value;
		persistSettings();
		applySettings(settings);
		announce(`${formatName(key)} set to ${formatValue(value)}`);
	},

	reset(): void {
		settings = { ...DEFAULT_SETTINGS };
		persistSettings();
		applySettings(settings);
		announce('Accessibility settings reset to defaults');
	},

	announce,

	announceSessionState(state: 'playing' | 'paused' | 'stopped' | 'recording' | 'recordingStopped'): void {
		const messages = {
			playing: 'Session playing',
			paused: 'Session paused',
			stopped: 'Session stopped',
			recording: 'Recording started',
			recordingStopped: 'Recording stopped'
		};
		announce(messages[state], state === 'recording');
	},

	announceCoherence(level: 'low' | 'medium' | 'high' | 'optimal', value: number): void {
		if (!settings.audioDescriptions) return;
		const desc = {
			low: `Coherence low at ${value}%`,
			medium: `Coherence moderate at ${value}%`,
			high: `Coherence high at ${value}%`,
			optimal: `Optimal coherence achieved at ${value}%`
		};
		announce(desc[level]);
	},

	announceLayerChange(layer: number): void {
		if (!settings.audioDescriptions) return;
		announce(`Now on SCPN Layer ${layer}`);
	},

	registerShortcut(
		key: string,
		description: string,
		handler: (e: KeyboardEvent) => void,
		options: Partial<Shortcut> = {}
	): () => void {
		return register(key, description, handler, options);
	},

	showShortcutHelp(): void {
		showShortcutHelpModal(announce);
	},

	setFocusTrap,
	releaseFocusTrap,
	restoreFocus,

	focusNextRegion(): void {
		focusRegion(1, announce);
	},

	focusPreviousRegion(): void {
		focusRegion(-1, announce);
	},

	shortcutsForHelp(): ReadonlyArray<{ key: string; description: string; category: string }> {
		return shortcutHelp();
	}
};
