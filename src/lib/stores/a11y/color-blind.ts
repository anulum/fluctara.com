// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — a11y Colour-Vision-Deficiency Simulation
//
// CIECAM-derived 5×4 feColorMatrix values for protanopia, deuteranopia,
// tritanopia, and achromatopsia. Applied as an SVG filter on `<html>` so every
// pixel in the viewport (including WebGL/Canvas overlays) is tinted.

import type { ColorBlindMode } from './types';

export const COLOR_MATRICES: Record<Exclude<ColorBlindMode, 'none'>, number[]> = {
	protanopia: [
		0.567, 0.433, 0, 0, 0,
		0.558, 0.442, 0, 0, 0,
		0, 0.242, 0.758, 0, 0,
		0, 0, 0, 1, 0
	],
	deuteranopia: [
		0.625, 0.375, 0, 0, 0,
		0.7, 0.3, 0, 0, 0,
		0, 0.3, 0.7, 0, 0,
		0, 0, 0, 1, 0
	],
	tritanopia: [
		0.95, 0.05, 0, 0, 0,
		0, 0.433, 0.567, 0, 0,
		0, 0.475, 0.525, 0, 0,
		0, 0, 0, 1, 0
	],
	achromatopsia: [
		0.299, 0.587, 0.114, 0, 0,
		0.299, 0.587, 0.114, 0, 0,
		0.299, 0.587, 0.114, 0, 0,
		0, 0, 0, 1, 0
	]
};

const FILTER_ID = 'fluctara-colorblind-filter';
const MATRIX_ID = 'fluctara-colorblind-matrix';

/**
 * Install (or remove) the colour-vision-deficiency SVG filter on `<html>`.
 * No-op when `mode` is `'none'` or there is no matrix for the given mode.
 */
export function applyColorBlindMode(mode: ColorBlindMode): void {
	if (typeof document === 'undefined') return;
	const existing = document.getElementById(FILTER_ID);
	if (existing) existing.remove();
	if (mode === 'none') {
		document.documentElement.style.filter = '';
		return;
	}
	const matrix = COLOR_MATRICES[mode];
	if (!matrix) return;
	const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
	svg.id = FILTER_ID;
	svg.setAttribute('style', 'position:absolute;width:0;height:0');
	svg.innerHTML = `<defs><filter id="${MATRIX_ID}">
		<feColorMatrix type="matrix" values="${matrix.join(' ')}" /></filter></defs>`;
	document.body.appendChild(svg);
	document.documentElement.style.filter = `url(#${MATRIX_ID})`;
}
