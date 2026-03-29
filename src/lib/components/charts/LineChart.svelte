<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Line Chart Component
-->
<script lang="ts">
	import type { DataPoint } from '$lib/types/charts';

	interface Props {
		data: DataPoint[];
		color?: string;
		height?: number;
		yLabel?: string;
		showDots?: boolean;
	}

	let { data, color = 'var(--accent-cyan)', height = 160, yLabel = '', showDots = true }: Props = $props();
	let canvas: HTMLCanvasElement;

	$effect(() => {
		if (canvas && data.length > 0) draw();
	});

	function draw() {
		const ctx = canvas.getContext('2d');
		if (!ctx) return;

		const dpr = window.devicePixelRatio || 1;
		const w = canvas.clientWidth;
		const h = height;
		canvas.width = w * dpr;
		canvas.height = h * dpr;
		ctx.scale(dpr, dpr);
		ctx.clearRect(0, 0, w, h);

		const pad = { top: 12, right: 12, bottom: 28, left: 40 };
		const plotW = w - pad.left - pad.right;
		const plotH = h - pad.top - pad.bottom;

		const values = data.map((d) => d.value);
		const minV = Math.min(...values);
		const maxV = Math.max(...values);
		const range = maxV - minV || 1;

		// Grid lines
		ctx.strokeStyle = getComputedStyle(canvas).getPropertyValue('--border').trim() || '#1e2740';
		ctx.lineWidth = 0.5;
		for (let i = 0; i <= 4; i++) {
			const y = pad.top + (plotH / 4) * i;
			ctx.beginPath();
			ctx.moveTo(pad.left, y);
			ctx.lineTo(w - pad.right, y);
			ctx.stroke();
		}

		// Y-axis labels
		ctx.fillStyle = getComputedStyle(canvas).getPropertyValue('--text-muted').trim() || '#6b7094';
		ctx.font = '10px Inter, system-ui';
		ctx.textAlign = 'right';
		for (let i = 0; i <= 4; i++) {
			const v = maxV - (range / 4) * i;
			const y = pad.top + (plotH / 4) * i;
			ctx.fillText(v.toFixed(0), pad.left - 6, y + 3);
		}

		// X-axis labels
		ctx.textAlign = 'center';
		const step = plotW / Math.max(data.length - 1, 1);
		const labelEvery = Math.max(1, Math.floor(data.length / 6));
		for (let i = 0; i < data.length; i += labelEvery) {
			const x = pad.left + i * step;
			ctx.fillText(data[i].label, x, h - 6);
		}

		// Line
		const resolvedColor = color.startsWith('var(')
			? getComputedStyle(canvas).getPropertyValue(color.slice(4, -1)).trim() || '#00d4ff'
			: color;

		ctx.beginPath();
		ctx.strokeStyle = resolvedColor;
		ctx.lineWidth = 2;
		ctx.lineJoin = 'round';

		const points: [number, number][] = [];
		for (let i = 0; i < data.length; i++) {
			const x = pad.left + i * step;
			const y = pad.top + plotH - ((data[i].value - minV) / range) * plotH;
			points.push([x, y]);
			if (i === 0) ctx.moveTo(x, y);
			else ctx.lineTo(x, y);
		}
		ctx.stroke();

		// Gradient fill
		const grad = ctx.createLinearGradient(0, pad.top, 0, pad.top + plotH);
		grad.addColorStop(0, resolvedColor + '30');
		grad.addColorStop(1, resolvedColor + '00');
		ctx.beginPath();
		for (let i = 0; i < points.length; i++) {
			if (i === 0) ctx.moveTo(points[i][0], points[i][1]);
			else ctx.lineTo(points[i][0], points[i][1]);
		}
		ctx.lineTo(points[points.length - 1][0], pad.top + plotH);
		ctx.lineTo(points[0][0], pad.top + plotH);
		ctx.closePath();
		ctx.fillStyle = grad;
		ctx.fill();

		// Dots
		if (showDots && data.length <= 30) {
			for (const [x, y] of points) {
				ctx.beginPath();
				ctx.arc(x, y, 3, 0, Math.PI * 2);
				ctx.fillStyle = resolvedColor;
				ctx.fill();
			}
		}
	}
</script>

<div class="chart-wrapper">
	{#if yLabel}
		<span class="y-label">{yLabel}</span>
	{/if}
	<canvas bind:this={canvas} style:height="{height}px" aria-label="Line chart"></canvas>
</div>

<style>
	.chart-wrapper {
		position: relative;
		width: 100%;
	}

	canvas {
		width: 100%;
		background: var(--bg-card);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
	}

	.y-label {
		position: absolute;
		top: 4px;
		left: 4px;
		font-size: 0.625rem;
		color: var(--text-muted);
		text-transform: uppercase;
		letter-spacing: 0.05em;
	}
</style>
