// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — a11y Types + Defaults

export type CognitiveMode = 'standard' | 'simplified' | 'minimal';
export type ContrastLevel = 'normal' | 'high' | 'ultra';
export type ColorBlindMode =
	| 'none'
	| 'protanopia'
	| 'deuteranopia'
	| 'tritanopia'
	| 'achromatopsia';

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

export const DEFAULT_SETTINGS: AccessibilitySettings = {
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

export const STORAGE_KEY = 'fluctara:accessibility';

export interface Shortcut {
	key: string;
	description: string;
	handler: (e: KeyboardEvent) => void;
	ctrl?: boolean;
	alt?: boolean;
	shift?: boolean;
	meta?: boolean;
	category?: string;
}

export interface FocusTrapHandle {
	container: Element;
	first: HTMLElement | null;
	last: HTMLElement | null;
}
