<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — EEG Band Chart Component (canvas-rendered spectral bar chart)
-->
<script lang="ts">
	import { onMount } from 'svelte';

	interface BandData {
		name: string;
		value: number;
		color: string;
	}

	interface Props {
		bands: BandData[];
		height?: number;
		showFreqRanges?: boolean;
	}

	let { bands, height = 180, showFreqRanges = true }: Props = $props();

	let canvas: HTMLCanvasElement;

	const FREQ_RANGES: Record<string, string> = {
		'Delta': '0.5–4 Hz',
		'Theta': '4–8 Hz',
		'Alpha': '8–13 Hz',
		'Beta': '15–30 Hz',
		'Gamma': '30–100 Hz',
	};

	$effect(() => {
		// Trigger redraw whenever bands data changes
		void bands;
		draw();
	});

	onMount(() => { draw(); });

	function draw() {
		if (!canvas) return;
		const ctx = canvas.getContext('2d');
		if (!ctx) return;

		const dpr = window.devicePixelRatio || 1;
		const w = canvas.clientWidth;
		const h = canvas.clientHeight;
		canvas.width = w * dpr;
		canvas.height = h * dpr;
		ctx.scale(dpr, dpr);

		// Background
		const bgColour = getComputedStyle(canvas).getPropertyValue('--bg-card').trim() || '#0d1117';
		ctx.fillStyle = bgColour;
		ctx.fillRect(0, 0, w, h);

		if (bands.length === 0) return;

		const pad = { top: 16, right: 12, bottom: showFreqRanges ? 36 : 24, left: 40 };
		const chartW = w - pad.left - pad.right;
		const chartH = h - pad.top - pad.bottom;
		const maxVal = Math.max(...bands.map(b => b.value), 1);

		// Y-axis grid and labels
		const ySteps = 4;
		for (let i = 0; i <= ySteps; i++) {
			const y = pad.top + (i / ySteps) * chartH;
			const val = maxVal * (1 - i / ySteps);
			ctx.strokeStyle = '#1e293b';
			ctx.lineWidth = 0.5;
			ctx.beginPath();
			ctx.moveTo(pad.left, y);
			ctx.lineTo(pad.left + chartW, y);
			ctx.stroke();
			ctx.fillStyle = '#64748b';
			ctx.font = '9px monospace';
			ctx.textAlign = 'right';
			ctx.fillText(val.toFixed(0), pad.left - 4, y + 3);
		}

		// Bars
		const barGap = 12;
		const totalGap = barGap * (bands.length - 1);
		const barW = Math.min(60, (chartW - totalGap) / bands.length);
		const totalBarsW = barW * bands.length + totalGap;
		const barStartX = pad.left + (chartW - totalBarsW) / 2;

		for (let i = 0; i < bands.length; i++) {
			const b = bands[i];
			const x = barStartX + i * (barW + barGap);
			const barH = (b.value / maxVal) * chartH;
			const y = pad.top + chartH - barH;

			// Bar fill with gradient
			const grad = ctx.createLinearGradient(x, y, x, y + barH);
			grad.addColorStop(0, b.color);
			grad.addColorStop(1, b.color + '66');
			ctx.fillStyle = grad;
			ctx.beginPath();
			ctx.roundRect(x, y, barW, barH, [3, 3, 0, 0]);
			ctx.fill();

			// Highlight glow for dominant band
			const isDominant = b.value === Math.max(...bands.map(bb => bb.value));
			if (isDominant && b.value > 0) {
				ctx.shadowColor = b.color;
				ctx.shadowBlur = 8;
				ctx.fillStyle = b.color + '33';
				ctx.fillRect(x - 2, y - 2, barW + 4, barH + 4);
				ctx.shadowBlur = 0;
			}

			// Value on top of bar
			ctx.fillStyle = '#e2e8f0';
			ctx.font = 'bold 10px monospace';
			ctx.textAlign = 'center';
			ctx.fillText(b.value.toFixed(1), x + barW / 2, y - 4);

			// Band name label
			ctx.fillStyle = isDominant ? '#e2e8f0' : '#94a3b8';
			ctx.font = isDominant ? 'bold 10px sans-serif' : '10px sans-serif';
			ctx.fillText(b.name, x + barW / 2, pad.top + chartH + 14);

			// Frequency range
			if (showFreqRanges && FREQ_RANGES[b.name]) {
				ctx.fillStyle = '#64748b';
				ctx.font = '8px monospace';
				ctx.fillText(FREQ_RANGES[b.name], x + barW / 2, pad.top + chartH + 26);
			}
		}

		// Axis line
		ctx.strokeStyle = '#334155';
		ctx.lineWidth = 1;
		ctx.beginPath();
		ctx.moveTo(pad.left, pad.top + chartH);
		ctx.lineTo(pad.left + chartW, pad.top + chartH);
		ctx.stroke();
	}
</script>

<div class="chart-container" style:height="{height}px" role="img" aria-label="EEG band power distribution">
	<canvas bind:this={canvas} class="band-canvas"></canvas>
	<!-- Screen-reader fallback -->
	{#each bands as band}
		<span class="sr-only">{band.name}: {band.value.toFixed(1)}</span>
	{/each}
</div>

<style>
	.chart-container {
		position: relative;
		width: 100%;
	}
	.band-canvas {
		width: 100%;
		height: 100%;
		border-radius: var(--radius-md);
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		padding: 0;
		margin: -1px;
		overflow: hidden;
		clip: rect(0, 0, 0, 0);
		border: 0;
	}
</style>
