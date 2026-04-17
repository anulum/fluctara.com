// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — a11y Apply Pipeline + Reading Guide
//
// `applySettings()` propagates the settings bucket into root classes / data
// attributes / CSS variables, delegates colour-blind + stylesheet injection,
// and toggles the reading-guide overlay. The reading-guide overlay is a
// cursor-tracked highlight bar used by some WCAG-sensitive users to keep
// visual focus on a single line.

import { applyColorBlindMode } from './color-blind';
import { injectStylesheet } from './styles';
import type { AccessibilitySettings } from './types';

let readingGuideElement: HTMLElement | null = null;
let readingGuideListener: ((e: MouseEvent) => void) | null = null;

export function applySettings(settings: AccessibilitySettings): void {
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
	applyColorBlindMode(settings.colorBlindMode);
	if (settings.readingGuide) enableReadingGuide();
	else disableReadingGuide();
	injectStylesheet();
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
