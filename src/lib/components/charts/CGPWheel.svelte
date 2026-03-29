<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — CGP Wheel Component
-->
<script lang="ts">
	interface Props {
		size?: number;
	}

	let { size = 200 }: Props = $props();
	let canvas: HTMLCanvasElement;

	const PLANETS = [
		{ name: 'Sun', symbol: '\u2609', color: '#f59e0b', orbit: 0.15, speed: 1 },
		{ name: 'Moon', symbol: '\u263D', color: '#a0a4b8', orbit: 0.22, speed: 13.4 },
		{ name: 'Mercury', symbol: '\u263F', color: '#8b5cf6', orbit: 0.30, speed: 4.15 },
		{ name: 'Venus', symbol: '\u2640', color: '#10b981', orbit: 0.38, speed: 1.62 },
		{ name: 'Mars', symbol: '\u2642', color: '#ef4444', orbit: 0.46, speed: 0.53 },
		{ name: 'Jupiter', symbol: '\u2643', color: '#00d4ff', orbit: 0.56, speed: 0.084 },
		{ name: 'Saturn', symbol: '\u2644', color: '#6b7094', orbit: 0.66, speed: 0.034 },
	];

	function dayOfYear(): number {
		const now = new Date();
		const start = new Date(now.getFullYear(), 0, 0);
		return (now.getTime() - start.getTime()) / 86400000;
	}

	$effect(() => {
		if (canvas) draw();
	});

	function draw() {
		const ctx = canvas.getContext('2d');
		if (!ctx) return;

		const dpr = window.devicePixelRatio || 1;
		canvas.width = size * dpr;
		canvas.height = size * dpr;
		ctx.scale(dpr, dpr);
		ctx.clearRect(0, 0, size, size);

		const cx = size / 2;
		const cy = size / 2;
		const day = dayOfYear();

		// Orbit rings
		for (const p of PLANETS) {
			const r = p.orbit * size / 2;
			ctx.beginPath();
			ctx.arc(cx, cy, r, 0, Math.PI * 2);
			ctx.strokeStyle = getComputedStyle(canvas).getPropertyValue('--border').trim() || '#1e2740';
			ctx.lineWidth = 0.5;
			ctx.stroke();
		}

		// Zodiac ring (outer)
		const zodiacR = size * 0.44;
		ctx.beginPath();
		ctx.arc(cx, cy, zodiacR, 0, Math.PI * 2);
		ctx.strokeStyle = getComputedStyle(canvas).getPropertyValue('--border').trim() || '#1e2740';
		ctx.lineWidth = 1;
		ctx.stroke();

		// 12 zodiac divisions
		const signs = ['\u2648','\u2649','\u264A','\u264B','\u264C','\u264D','\u264E','\u264F','\u2650','\u2651','\u2652','\u2653'];
		for (let i = 0; i < 12; i++) {
			const angle = (2 * Math.PI * i) / 12 - Math.PI / 2;
			const x1 = cx + zodiacR * Math.cos(angle);
			const y1 = cy + zodiacR * Math.sin(angle);
			const x2 = cx + (zodiacR + 8) * Math.cos(angle);
			const y2 = cy + (zodiacR + 8) * Math.sin(angle);
			ctx.beginPath();
			ctx.moveTo(x1, y1);
			ctx.lineTo(x2, y2);
			ctx.strokeStyle = getComputedStyle(canvas).getPropertyValue('--border').trim() || '#1e2740';
			ctx.lineWidth = 0.5;
			ctx.stroke();

			// Sign symbol
			const midAngle = (2 * Math.PI * (i + 0.5)) / 12 - Math.PI / 2;
			const sx = cx + (zodiacR + 16) * Math.cos(midAngle);
			const sy = cy + (zodiacR + 16) * Math.sin(midAngle);
			ctx.fillStyle = getComputedStyle(canvas).getPropertyValue('--text-muted').trim() || '#6b7094';
			ctx.font = '10px serif';
			ctx.textAlign = 'center';
			ctx.textBaseline = 'middle';
			ctx.fillText(signs[i], sx, sy);
		}

		// Planet positions
		for (const p of PLANETS) {
			const r = p.orbit * size / 2;
			const angle = (2 * Math.PI * day * p.speed / 365.25) - Math.PI / 2;
			const x = cx + r * Math.cos(angle);
			const y = cy + r * Math.sin(angle);

			ctx.beginPath();
			ctx.arc(x, y, 6, 0, Math.PI * 2);
			ctx.fillStyle = p.color;
			ctx.fill();

			ctx.fillStyle = '#000';
			ctx.font = 'bold 8px serif';
			ctx.textAlign = 'center';
			ctx.textBaseline = 'middle';
			ctx.fillText(p.symbol, x, y);
		}
	}
</script>

<canvas bind:this={canvas} class="cgp-wheel" style:width="{size}px" style:height="{size}px"
	aria-label="Cosmic Geometry Protocol wheel — current planetary positions"
></canvas>

<style>
	.cgp-wheel {
		border-radius: var(--radius-lg);
	}
</style>
