// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Waveform Renderer
export function drawWaveform(
	canvas: HTMLCanvasElement,
	data: number[],
	color = '#00d4ff'
) {
	const ctx = canvas.getContext('2d');
	if (!ctx || data.length === 0) return;

	const { width, height } = canvas;
	const dpr = window.devicePixelRatio || 1;
	canvas.width = width * dpr;
	canvas.height = height * dpr;
	ctx.scale(dpr, dpr);

	ctx.clearRect(0, 0, width, height);

	const mid = height / 2;
	const step = width / data.length;

	ctx.beginPath();
	ctx.strokeStyle = color;
	ctx.lineWidth = 1.5;

	for (let i = 0; i < data.length; i++) {
		const x = i * step;
		const y = mid + data[i] * mid * 0.8;
		if (i === 0) ctx.moveTo(x, y);
		else ctx.lineTo(x, y);
	}
	ctx.stroke();
}
