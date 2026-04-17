// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — a11y Stylesheet Injection
//
// Injects (idempotently) the accessibility stylesheet covering: screen-reader
// only utility, skip links, focus indicator, high-contrast theme, reduced
// motion, reduced transparency, text scale variable, large click targets,
// reading guide, cognitive-mode visibility gates, and keyboard-shortcut
// modal styles.

const STYLE_ID = 'fluctara-a11y-styles';

const STYLES = `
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
	:root[data-cognitive-mode="minimal"] .sidebar { display: none !important; }
	.a11y-modal { position: fixed; inset: 0; background: rgba(0,0,0,0.8);
		display: flex; align-items: center; justify-content: center; z-index: 10000; }
	.a11y-modal-content { background: var(--bg-color, #0f172a);
		color: var(--text-color, #e2e8f0); padding: 24px; border-radius: 12px;
		max-width: 600px; max-height: 80vh; overflow-y: auto; position: relative; }
	.a11y-modal-close { position: absolute; top: 12px; right: 12px;
		background: none; border: none; color: inherit; font-size: 24px;
		cursor: pointer; padding: 4px 8px; }
	.shortcut-list { display: grid; gap: 8px; }
	.shortcut-item { display: flex; justify-content: space-between; align-items: center;
		padding: 8px; background: rgba(255,255,255,0.05); border-radius: 4px; }
	.shortcut-item kbd { background: rgba(255,255,255,0.1);
		padding: 4px 8px; border-radius: 4px; font-family: monospace; font-size: 0.9em; }
	.shortcut-item dd { margin: 0; color: rgba(255,255,255,0.7); }`;

export function injectStylesheet(): void {
	if (typeof document === 'undefined') return;
	if (document.getElementById(STYLE_ID)) return;
	const style = document.createElement('style');
	style.id = STYLE_ID;
	style.textContent = STYLES;
	document.head.appendChild(style);
}
