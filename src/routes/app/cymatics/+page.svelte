<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Cymatics (CCW-parity: pattern controls, m/n sliders, live canvas preview)
-->
<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { cymaticsApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import { audioController } from '$lib/audio/controller';
	import { AudioVisualSmoother } from '$lib/ccw/runtime/audio-visual-link/link';
	import type { VisualModulation } from '$lib/ccw/runtime/audio-visual-link/types';

	let types = $state<string[]>([]);
	let selectedType = $state('chladni');
	let mVal = $state(3);
	let nVal = $state(5);
	let freqX = $state(3.0);
	let freqY = $state(4.0);
	let loading = $state(true);
	let generating = $state(false);
	let patternData = $state<number[][] | null>(null);
	let lissajousData = $state<{ x: number[]; y: number[] } | null>(null);
	let spectrumData = $state<Record<string, unknown> | null>(null);
	let oscilloscopeData = $state<Record<string, unknown> | null>(null);
	let canvas = $state<HTMLCanvasElement | null>(null);

	// Audio → visual coupling: analyser frame drives hue, scale, brightness.
	let audioLinkEnabled = $state(false);
	const avSmoother = new AudioVisualSmoother();
	let visualMod = $state<VisualModulation | null>(null);
	let rafHandle = 0;

	function tickAudioVisual() {
		if (!audioLinkEnabled) return;
		const frame = audioController.getAnalyserFrame();
		if (frame) {
			visualMod = avSmoother.update(frame);
		}
		rafHandle = requestAnimationFrame(tickAudioVisual);
	}

	function toggleAudioVisualLink() {
		audioLinkEnabled = !audioLinkEnabled;
		if (audioLinkEnabled) {
			rafHandle = requestAnimationFrame(tickAudioVisual);
		} else {
			if (rafHandle) cancelAnimationFrame(rafHandle);
			rafHandle = 0;
			avSmoother.reset();
			visualMod = null;
		}
	}

	onMount(async () => {
		try {
			types = await cymaticsApi.types();
		} catch {}
		loading = false;
	});

	onDestroy(() => {
		if (rafHandle) cancelAnimationFrame(rafHandle);
	});

	async function generatePattern() {
		generating = true;
		try {
			if (selectedType === 'chladni') {
				const result = await cymaticsApi.chladni({ m: mVal, n: nVal });
				patternData = (result as Record<string, unknown>).data as number[][];
				lissajousData = null;
				drawGrid(patternData);
			} else if (selectedType === 'faraday') {
				const result = await cymaticsApi.faraday({ frequency: freqX, amplitude: 0.8 });
				patternData = (result as Record<string, unknown>).data as number[][];
				lissajousData = null;
				drawGrid(patternData);
			} else if (selectedType === 'lissajous') {
				const result = await cymaticsApi.lissajous({ freq_x: freqX, freq_y: freqY });
				const r = result as Record<string, unknown>;
				lissajousData = { x: r.x as number[], y: r.y as number[] };
				patternData = null;
				drawLissajous(lissajousData);
			} else if (selectedType === 'spectrum') {
				spectrumData = await cymaticsApi.spectrum({ frequencies: [freqX * 100, freqY * 100] });
				oscilloscopeData = null;
				patternData = null;
				lissajousData = null;
				addToast('Spectrum generated', 'success');
			} else if (selectedType === 'oscilloscope') {
				oscilloscopeData = await cymaticsApi.oscilloscope({ frequencies: [freqX * 100], duration_ms: 50 });
				spectrumData = null;
				patternData = null;
				lissajousData = null;
				addToast('Oscilloscope generated', 'success');
			}
		} catch { addToast('Generation failed', 'error'); }
		generating = false;
	}

	function drawGrid(data: number[][]) {
		if (!canvas || !data || data.length === 0) return;
		const ctx = canvas.getContext('2d');
		if (!ctx) return;
		const res = data.length;
		canvas.width = res;
		canvas.height = res;
		const img = ctx.createImageData(res, res);
		for (let y = 0; y < res; y++) {
			for (let x = 0; x < res; x++) {
				const val = Math.abs(data[y]?.[x] ?? 0);
				const idx = (y * res + x) * 4;
				const c = Math.round(val * 255);
				img.data[idx] = 0;
				img.data[idx + 1] = Math.round(c * 0.83);
				img.data[idx + 2] = c;
				img.data[idx + 3] = 255;
			}
		}
		ctx.putImageData(img, 0, 0);
	}

	function drawLissajous(data: { x: number[]; y: number[] }) {
		if (!canvas || !data) return;
		const ctx = canvas.getContext('2d');
		if (!ctx) return;
		const size = 256;
		canvas.width = size;
		canvas.height = size;
		ctx.fillStyle = '#0a0e1a';
		ctx.fillRect(0, 0, size, size);
		ctx.strokeStyle = '#00d4ff';
		ctx.lineWidth = 1.5;
		ctx.beginPath();
		for (let i = 0; i < data.x.length; i++) {
			const px = (data.x[i] + 1) * size / 2;
			const py = (data.y[i] + 1) * size / 2;
			if (i === 0) ctx.moveTo(px, py);
			else ctx.lineTo(px, py);
		}
		ctx.stroke();
	}
</script>

<svelte:head><title>Cymatics — Fluctara</title></svelte:head>

<TierGate required="premium">
<div class="page">
	<h2>Cymatics Lab</h2>
	<p class="subtitle">Chladni plates, Faraday waves, Lissajous figures, and spectral analysis</p>
	<div class="launcher-strip">
		<a href="/app/player"><Button variant="secondary" size="sm">Player</Button></a>
		<a href="/app/protocols"><Button variant="ghost" size="sm">Protocols</Button></a>
		<a href="/app/cosmic"><Button variant="ghost" size="sm">Cosmic</Button></a>
		<a href="/app/cgp"><Button variant="ghost" size="sm">CGP</Button></a>
		<a href="/app/crossmodal"><Button variant="ghost" size="sm">Cross-Modal</Button></a>
		<a href="/app/scpn"><Button variant="ghost" size="sm">SCPN</Button></a>
		<a href="/app/ssgf"><Button variant="ghost" size="sm">SSGF</Button></a>
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<div class="controls">
			<Card>
				<div class="control-panel">
					<div class="control-row">
						<label for="type">Pattern:</label>
						<select id="type" bind:value={selectedType}>
							{#each types.length > 0 ? types : ['chladni', 'faraday', 'lissajous', 'oscilloscope', 'spectrum'] as t}
								<option value={t}>{t}</option>
							{/each}
						</select>
					</div>

					{#if selectedType === 'chladni'}
						<div class="control-row">
							<label for="m">Mode m: {mVal}</label>
							<input id="m" type="range" min="1" max="12" bind:value={mVal} />
						</div>
						<div class="control-row">
							<label for="n">Mode n: {nVal}</label>
							<input id="n" type="range" min="1" max="12" bind:value={nVal} />
						</div>
					{:else if selectedType === 'lissajous'}
						<div class="control-row">
							<label for="fx">Freq X: {freqX.toFixed(1)}</label>
							<input id="fx" type="range" min="1" max="10" step="0.5" bind:value={freqX} />
						</div>
						<div class="control-row">
							<label for="fy">Freq Y: {freqY.toFixed(1)}</label>
							<input id="fy" type="range" min="1" max="10" step="0.5" bind:value={freqY} />
						</div>
					{:else}
						<div class="control-row">
							<label for="freq">Frequency: {freqX.toFixed(1)}</label>
							<input id="freq" type="range" min="1" max="100" step="1" bind:value={freqX} />
						</div>
					{/if}

					<Button variant="primary" onclick={generatePattern} loading={generating}>Generate</Button>
				</div>
			</Card>
		</div>

		<div class="preview">
			<Card>
				<div class="canvas-wrap">
					<div class="canvas-header">
						<label class="toggle">
							<input type="checkbox" checked={audioLinkEnabled} onchange={toggleAudioVisualLink} />
							<span>Audio → visual link</span>
						</label>
						{#if audioLinkEnabled && visualMod}
							<div class="av-meta">
								<Badge variant="info">{visualMod.dominantChakra}</Badge>
								<span class="av-key">hue {visualMod.hueDeg.toFixed(0)}°</span>
								<span class="av-key">×{visualMod.scale.toFixed(2)}</span>
								<span class="av-key">br {(visualMod.brightness * 100).toFixed(0)}%</span>
							</div>
						{/if}
					</div>
					<canvas
						bind:this={canvas}
						class="pattern-canvas"
						style:transform={audioLinkEnabled && visualMod ? `scale(${visualMod.scale.toFixed(3)})` : 'none'}
						style:filter={audioLinkEnabled && visualMod
							? `hue-rotate(${visualMod.hueDeg.toFixed(0)}deg) brightness(${(0.6 + 0.8 * visualMod.brightness).toFixed(2)})`
							: 'none'}
					></canvas>
					{#if audioLinkEnabled && visualMod}
						<div class="av-bands">
							{#each Object.entries(visualMod.bandEnergy) as [band, value]}
								<div class="av-band">
									<span class="av-band-label">{band}</span>
									<div class="av-band-bar">
										<div class="av-band-fill" style:width="{(value * 100).toFixed(1)}%"></div>
									</div>
								</div>
							{/each}
						</div>
					{/if}
					{#if spectrumData}
						<div class="data-panel">
							<h4>Spectrum</h4>
							{#each Object.entries(spectrumData).filter(([k]) => !k.startsWith('_')).slice(0, 8) as [key, val]}
								<div class="kv-row">
									<span class="kv-key">{key.replace(/_/g, ' ')}</span>
									<span class="kv-val">{typeof val === 'number' ? (val as number).toFixed(3) : Array.isArray(val) ? `[${(val as number[]).slice(0, 5).map(v => typeof v === 'number' ? v.toFixed(1) : v).join(', ')}${(val as unknown[]).length > 5 ? '...' : ''}]` : String(val)}</span>
								</div>
							{/each}
						</div>
					{:else if oscilloscopeData}
						<div class="data-panel">
							<h4>Oscilloscope</h4>
							{#each Object.entries(oscilloscopeData).filter(([k]) => !k.startsWith('_')).slice(0, 8) as [key, val]}
								<div class="kv-row">
									<span class="kv-key">{key.replace(/_/g, ' ')}</span>
									<span class="kv-val">{typeof val === 'number' ? (val as number).toFixed(3) : Array.isArray(val) ? `${(val as unknown[]).length} samples` : String(val)}</span>
								</div>
							{/each}
						</div>
					{:else if !patternData && !lissajousData}
						<p class="empty">Adjust parameters and click Generate to see the pattern.</p>
					{/if}
				</div>
			</Card>
		</div>

		{#if types.length > 0}
			<div class="type-grid">
				{#each types as t}
					<Badge variant={t === selectedType ? 'success' : 'default'}>{t}</Badge>
				{/each}
			</div>
		{/if}
	{/if}
</div>
</TierGate>

<style>
	.page { max-width: 700px; }
	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 0.25rem; }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; margin-bottom: 1.5rem; }
	.launcher-strip { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 1rem; }

	.controls { margin-bottom: 1rem; }
	.control-panel { padding: 1.25rem; display: flex; flex-direction: column; gap: 0.75rem; }
	.control-row { display: flex; align-items: center; gap: 0.75rem; }
	.control-row label { font-size: 0.8125rem; min-width: 100px; color: var(--text-secondary); }
	.control-row select, .control-row input[type="range"] { flex: 1; }
	.control-row select {
		padding: 0.375rem 0.5rem; border: 1px solid var(--border); border-radius: var(--radius-md);
		background: var(--bg-primary); color: var(--text-primary); font-size: 0.875rem;
	}
	.control-row input[type="range"] { accent-color: var(--accent-cyan); }

	.preview { margin-bottom: 1rem; }
	.canvas-wrap { padding: 1rem; display: flex; flex-direction: column; align-items: center; }
	.pattern-canvas {
		width: 256px; height: 256px; border: 1px solid var(--border);
		border-radius: var(--radius-md); background: var(--bg-card);
		image-rendering: pixelated;
		transition: transform 0.1s linear, filter 0.1s linear;
		transform-origin: center center;
	}
	.canvas-header {
		display: flex; justify-content: space-between; align-items: center;
		width: 256px; margin-bottom: 0.5rem; gap: 0.5rem;
	}
	.toggle { display: flex; align-items: center; gap: 0.35rem; font-size: 0.8rem; cursor: pointer; color: var(--text-secondary); }
	.av-meta { display: flex; align-items: center; gap: 0.35rem; font-size: 0.7rem; color: var(--text-muted); font-family: monospace; }
	.av-key { white-space: nowrap; }
	.av-bands { width: 256px; margin-top: 0.6rem; display: flex; flex-direction: column; gap: 0.2rem; }
	.av-band { display: grid; grid-template-columns: 70px 1fr; gap: 0.4rem; align-items: center; }
	.av-band-label { font-size: 0.7rem; color: var(--text-muted); text-transform: capitalize; font-family: monospace; }
	.av-band-bar { height: 5px; background: var(--bg-primary); border: 1px solid var(--border); border-radius: 3px; overflow: hidden; }
	.av-band-fill { height: 100%; background: var(--accent-cyan); transition: width 0.1s linear; }
	h4 { font-size: 0.875rem; font-weight: 600; margin: 0.75rem 0 0.375rem; color: var(--text-secondary); }
	.data-panel { padding: 1rem; display: flex; flex-direction: column; gap: 0.25rem; }
	.kv-row { display: flex; justify-content: space-between; font-size: 0.8125rem; text-transform: capitalize; }
	.kv-key { color: var(--text-muted); }
	.kv-val { font-weight: 600; font-family: monospace; max-width: 200px; overflow: hidden; text-overflow: ellipsis; }
	.empty { color: var(--text-muted); font-size: 0.875rem; text-align: center; padding: 2rem 0; }
	.type-grid { display: flex; gap: 0.375rem; flex-wrap: wrap; }
	.center { display: flex; justify-content: center; padding: 3rem; }
</style>
