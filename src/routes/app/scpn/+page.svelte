<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — SCPN Explorer Page
-->
<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import { scpnApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import type { SCPNState, SCPNAudioMapping } from '$lib/types/api';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import { scpnFamilyLinks } from '$lib/ccw/core/navigation/families';

	type ButtonVariant = 'secondary' | 'ghost';

	let scpnState = $state<SCPNState | null>(null);
	let audioMap = $state<SCPNAudioMapping | null>(null);
	let running = $state(false);
	let initialized = $state(false);
	let error = $state('');
	let dt = $state(0.01);
	let fieldPressure = $state(0.1);
	let noiseAmplitude = $state(0.05);
	let searchQuery = $state('');
	let searchResult = $state<string | null>(null);
	let syncing = $state(false);
	let canvas = $state<HTMLCanvasElement | null>(null);
	let interval: ReturnType<typeof setInterval> | null = null;

	async function initialize() {
		error = '';
		try {
			await scpnApi.init({
				dt,
				field_pressure: fieldPressure,
				noise_amplitude: noiseAmplitude
			});
			scpnState = await scpnApi.state();
			audioMap = await scpnApi.audio();
			initialized = true;
			drawRing();
		} catch (err: unknown) {
			error = err instanceof Error ? err.message : 'Failed to initialize SCPN';
		}
	}

	async function step() {
		try {
			scpnState = await scpnApi.step(10);
			audioMap = await scpnApi.audio();
			drawRing();
		} catch { /* ignore step errors while running */ }
	}

	function startRunning() {
		running = true;
		interval = setInterval(step, 200);
	}

	function stopRunning() {
		running = false;
		if (interval) clearInterval(interval);
		interval = null;
	}

	function drawRing() {
		if (!canvas || !scpnState) return;
		const ctx = canvas.getContext('2d');
		if (!ctx) return;

		const dpr = window.devicePixelRatio || 1;
		const size = canvas.clientWidth;
		canvas.width = size * dpr;
		canvas.height = size * dpr;
		ctx.scale(dpr, dpr);
		ctx.clearRect(0, 0, size, size);

		const cx = size / 2;
		const cy = size / 2;
		const radius = size * 0.38;
		const phases = scpnState.theta;
		const n = phases.length;

		// Ring background
		ctx.beginPath();
		ctx.arc(cx, cy, radius, 0, Math.PI * 2);
		ctx.strokeStyle = getComputedStyle(canvas).getPropertyValue('--border').trim() || '#1e2740';
		ctx.lineWidth = 1;
		ctx.stroke();

		// Oscillator nodes
		for (let i = 0; i < n; i++) {
			const angle = (2 * Math.PI * i) / n - Math.PI / 2;
			const x = cx + radius * Math.cos(angle);
			const y = cy + radius * Math.sin(angle);

			// Phase-to-color mapping (phase → hue)
			const phase = ((phases[i] % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
			const hue = (phase / (2 * Math.PI)) * 360;

			ctx.beginPath();
			ctx.arc(x, y, 8, 0, Math.PI * 2);
			ctx.fillStyle = `hsl(${hue}, 80%, 60%)`;
			ctx.fill();
			ctx.strokeStyle = `hsl(${hue}, 80%, 40%)`;
			ctx.lineWidth = 1.5;
			ctx.stroke();

			// Label
			const lx = cx + (radius + 20) * Math.cos(angle);
			const ly = cy + (radius + 20) * Math.sin(angle);
			ctx.fillStyle = getComputedStyle(canvas).getPropertyValue('--text-muted').trim() || '#6b7094';
			ctx.font = '9px Inter, system-ui';
			ctx.textAlign = 'center';
			ctx.textBaseline = 'middle';
			ctx.fillText(`${i + 1}`, lx, ly);
		}

		// Coupling lines (connect adjacent oscillators)
		ctx.strokeStyle = getComputedStyle(canvas).getPropertyValue('--border').trim() || '#1e2740';
		ctx.lineWidth = 0.5;
		ctx.globalAlpha = 0.3;
		for (let i = 0; i < n; i++) {
			const a1 = (2 * Math.PI * i) / n - Math.PI / 2;
			const a2 = (2 * Math.PI * ((i + 1) % n)) / n - Math.PI / 2;
			ctx.beginPath();
			ctx.moveTo(cx + radius * Math.cos(a1), cy + radius * Math.sin(a1));
			ctx.lineTo(cx + radius * Math.cos(a2), cy + radius * Math.sin(a2));
			ctx.stroke();
		}
		ctx.globalAlpha = 1;

		// Center: order parameter
		ctx.fillStyle = getComputedStyle(canvas).getPropertyValue('--text-primary').trim() || '#f0f0f5';
		ctx.font = 'bold 18px Inter, system-ui';
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		ctx.fillText(`r = ${scpnState.r_global.toFixed(3)}`, cx, cy - 8);

		ctx.fillStyle = getComputedStyle(canvas).getPropertyValue('--text-muted').trim() || '#6b7094';
		ctx.font = '11px Inter, system-ui';
		ctx.fillText(`step ${scpnState.step_count}`, cx, cy + 12);
	}

	
	async function searchKnowledge() {
		if (!searchQuery) return;
		try {
			const res = await scpnApi.knowledgeSearch(searchQuery);
			searchResult = res.result;
		} catch { searchResult = 'Search failed'; }
	}

	async function syncCatalogue() {
		syncing = true;
		try {
			const res = await scpnApi.knowledgeSync();
			addToast(`Synced ${res.parameters_loaded} parameters`, 'success');
		} catch { addToast('Sync failed', 'error'); }
		syncing = false;
	}

	function launcherVariant(href: string): ButtonVariant {
		return href === '/app/ssgf' ? 'secondary' : 'ghost';
	}

	onMount(initialize);
	onDestroy(stopRunning);
</script>

<svelte:head>
	<title>SCPN Explorer — Fluctara</title>
</svelte:head>

<TierGate required="pro">
<div class="page">
	<h2>SCPN Phase Explorer</h2>
	<p class="subtitle">16-layer coupled oscillator network — real-time phase dynamics</p>
	<div style="display:flex; gap:0.5rem; flex-wrap:wrap; margin-bottom:1rem;">
		{#each scpnFamilyLinks as link}
			<a href={link.href}><Button variant={launcherVariant(link.href)} size="sm">{link.label}</Button></a>
		{/each}
	</div>

	{#if error}
		<Card>
			<div class="error-panel">
				<p>{error}</p>
				<Button variant="secondary" onclick={initialize}>Retry</Button>
			</div>
		</Card>
	{:else if !initialized}
		<div class="center"><Spinner /></div>
	{:else}
		<div class="layout">
			<Card>
				<div class="viz-panel">
					<canvas bind:this={canvas} class="ring-canvas" aria-label="SCPN oscillator ring"></canvas>
					<div class="controls">
						<label class="inline-control">
							<span>dt</span>
							<input type="number" bind:value={dt} min="0.0001" max="1" step="0.001" onchange={initialize} />
						</label>
						<label class="inline-control">
							<span>Field pressure</span>
							<input type="number" bind:value={fieldPressure} min="0" max="10" step="0.01" onchange={initialize} />
						</label>
						<label class="inline-control">
							<span>Noise amplitude</span>
							<input type="number" bind:value={noiseAmplitude} min="0" max="10" step="0.01" onchange={initialize} />
						</label>
						{#if running}
							<Button variant="secondary" onclick={stopRunning}>Pause</Button>
						{:else}
							<Button variant="primary" onclick={startRunning}>Run</Button>
							<Button variant="secondary" onclick={step}>Step +10</Button>
						{/if}
						<Button variant="ghost" onclick={initialize}>Reset</Button>
					</div>
				</div>
			</Card>

			<div class="side-panels">
				<Card>
					<div class="info-panel">
						<h3>State</h3>
						<dl>
							<dt>Order parameter (r)</dt>
							<dd class="accent">{scpnState?.r_global.toFixed(4) ?? '—'}</dd>
							<dt>Time (t)</dt>
							<dd>{scpnState?.t.toFixed(3) ?? '—'}</dd>
							<dt>Steps</dt>
							<dd>{scpnState?.step_count ?? 0}</dd>
							<dt>Layers</dt>
							<dd>{scpnState?.theta.length ?? 0}</dd>
						</dl>
					</div>
				</Card>

				{#if audioMap}
					<Card>
						<div class="info-panel">
							<h3>Audio Mapping</h3>
							<dl>
								<dt>Beat frequency</dt>
								<dd>{audioMap.beat_hz.toFixed(2)} Hz</dd>
								<dt>Intensity</dt>
								<dd>{(audioMap.intensity * 100).toFixed(0)}%</dd>
								<dt>Spatial angle</dt>
								<dd>{audioMap.spatial_angle.toFixed(1)}&deg;</dd>
								<dt>Theurgic mode</dt>
								<dd>{audioMap.theurgic_mode ? 'Active' : 'Off'}</dd>
							</dl>
						</div>
					</Card>
				{/if}
			</div>
		</div>
	{/if}
</div>
</TierGate>

<style>
	.page { max-width: 960px; }
	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 0.25rem; }
	h3 { font-size: 0.9375rem; font-weight: 600; margin-bottom: 0.75rem; }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; margin-bottom: 1.5rem; }

	.layout {
		display: grid;
		grid-template-columns: 1.2fr 1fr;
		gap: 1rem;
	}

	.viz-panel {
		padding: 1.5rem;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 1rem;
	}

	.ring-canvas {
		width: 320px;
		height: 320px;
	}

	.controls {
		display: flex;
		gap: 0.5rem;
		flex-wrap: wrap;
		align-items: flex-end;
	}

	.inline-control {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		color: var(--text-secondary);
		font-size: 0.78rem;
	}

	.inline-control input {
		width: 7.5rem;
		background: var(--bg-card);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		color: var(--text-primary);
		padding: 0.45rem 0.55rem;
	}

	.side-panels {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	.info-panel {
		padding: 1.25rem;
	}

	dl {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 0.375rem 1rem;
	}
        dt { font-size: 0.8125rem; color: var(--text-muted); }
	dd { font-size: 0.875rem; font-variant-numeric: tabular-nums; }
	dd.accent { color: var(--accent-cyan); font-weight: 600; }

	.error-panel {
		padding: 2rem;
		text-align: center;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 1rem;
		color: var(--text-secondary);
	}

	.center { display: flex; justify-content: center; padding: 3rem; }

	@media (max-width: 768px) {
		.layout { grid-template-columns: 1fr; }
		.ring-canvas { width: 260px; height: 260px; }
	}
</style>
