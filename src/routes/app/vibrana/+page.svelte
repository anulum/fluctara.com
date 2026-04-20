<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — VIBRANA Sacred Geometry
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { vibranaApi } from '$lib/api/endpoints';
	import { audioController } from '$lib/audio/controller';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let modes = $state<string[]>([]);
	let patterns = $state<string[]>([]);
	let selectedMode = $state('meditation');
	let selectedPattern = $state('flower_of_life');
	let geometry = $state<any>(null);
	let loading = $state(true);
	let generatingAudio = $state(false);
	const relatedStations = [
		{ href: '/app/cgp', label: 'Cosmogram' },
		{ href: '/app/cosmic', label: 'Cosmic' },
		{ href: '/app/crossmodal', label: 'Cross-Modal' },
		{ href: '/app/fnirs', label: 'fNIRS' },
		{ href: '/app/atlas', label: 'Body Atlas' },
		{ href: '/app/somatic', label: 'Somatic' },
		{ href: '/app/xr', label: 'WebXR' },
		{ href: '/app/player', label: 'Player' }
	];

	onMount(async () => {
		try {
			[modes, patterns] = await Promise.all([
				vibranaApi.modes(),
				vibranaApi.patterns()
			]);
			await updateConfig();
		} catch (err) {
			addToast('Failed to load VIBRANA configuration', 'error');
		} finally {
			loading = false;
		}
	});

	async function updateConfig() {
		try {
			await vibranaApi.configure(selectedMode, selectedPattern);
			geometry = await vibranaApi.geometry(selectedPattern);
		} catch {
			addToast('Failed to update VIBRANA state', 'error');
		}
	}

	async function generateAudio() {
		generatingAudio = true;
		try {
			const blob = await vibranaApi.audio(10);
			await audioController.playWav(blob);
			addToast('Resonance wave active', 'success');
		} catch {
			addToast('Audio generation failed', 'error');
		} finally {
			generatingAudio = false;
		}
	}

	function handleModeChange(e: Event) {
		selectedMode = (e.target as HTMLSelectElement).value;
		updateConfig();
	}

	function handlePatternChange(e: Event) {
		selectedPattern = (e.target as HTMLSelectElement).value;
		updateConfig();
	}
</script>

<svelte:head>
	<title>VIBRANA — Fluctara</title>
</svelte:head>

<TierGate required="premium">
	<div class="page">
	<header>
		<h2>VIBRANA</h2>
		<p class="subtitle">Sacred Geometry Resonance & Neuro-Aesthetic Navigation</p>
		<div class="top-actions">
			<a href="/app/xr"><Button variant="secondary" size="sm">WebXR</Button></a>
			{#each relatedStations as station}
				<a href={station.href}><Button variant="ghost" size="sm">{station.label}</Button></a>
			{/each}
			<a href="/app/ssgf"><Button variant="ghost" size="sm">SSGF</Button></a>
			<a href="/app/cymatics"><Button variant="ghost" size="sm">Cymatics</Button></a>
			<a href="/app/developer"><Button variant="ghost" size="sm">Developer</Button></a>
			<a href="/app/docs"><Button variant="ghost" size="sm">Docs</Button></a>
			<a href="/app/gamification"><Button variant="ghost" size="sm">Gamification</Button></a>
		</div>
	</header>

		{#if loading}
			<div class="center"><Spinner /></div>
		{:else}
			<div class="layout">
				<div class="controls">
					<Card>
						<div class="panel">
							<h3>Configuration</h3>
							<div class="field">
								<label for="mode">Entrainment Mode</label>
								<select id="mode" value={selectedMode} onchange={handleModeChange}>
									{#each modes as m}
										<option value={m}>{m.charAt(0).toUpperCase() + m.slice(1)}</option>
									{/each}
								</select>
							</div>
							<div class="field">
								<label for="pattern">Geometry Pattern</label>
								<select id="pattern" value={selectedPattern} onchange={handlePatternChange}>
									{#each patterns as p}
										<option value={p}>{p.replace(/_/g, ' ').charAt(0).toUpperCase() + p.replace(/_/g, ' ').slice(1)}</option>
									{/each}
								</select>
							</div>
							
							<div class="actions">
								<Button variant="primary" onclick={generateAudio} disabled={generatingAudio}>
									{#if generatingAudio}<Spinner size={16} />{:else}Generate Resonance Wave{/if}
								</Button>
							</div>
						</div>
					</Card>

					<Card>
						<div class="panel info">
							<h3>Active Parameters</h3>
							{#if geometry}
								<div class="stats">
									<div class="stat">
										<span class="label">Pattern</span>
										<span class="value">{geometry.pattern}</span>
									</div>
									{#if geometry.points}
										<div class="stat">
											<span class="label">Points</span>
											<span class="value">{geometry.points.length}</span>
										</div>
									{/if}
									{#if geometry.symmetry}
										<div class="stat">
											<span class="label">Symmetry</span>
											<span class="value">{geometry.symmetry}-fold</span>
										</div>
									{/if}
								</div>
							{/if}
						</div>
					</Card>
				</div>

				<div class="visualizer">
					<Card>
						<div class="viz-container">
							{#if geometry}
								<div class="placeholder-viz">
									<!-- Visual geometry would be rendered here via SVG or Canvas -->
									<div class="geometry-meta">
										<span class="pattern-name">{geometry.pattern.replace(/_/g, ' ')}</span>
										<span class="mode-tag">{selectedMode}</span>
									</div>
									<svg viewBox="0 0 100 100" class="geometry-svg">
										<circle cx="50" cy="50" r="45" class="outer-ring" />
										{#if geometry.pattern === 'flower_of_life'}
											<circle cx="50" cy="50" r="15" class="inner" />
											{#each Array(6) as _, i}
												<circle cx={50 + 15 * Math.cos(i * Math.PI / 3)} cy={50 + 15 * Math.sin(i * Math.PI / 3)} r="15" class="petal" />
											{/each}
										{/if}
									</svg>
								</div>
							{:else}
								<div class="center"><Spinner /></div>
							{/if}
						</div>
					</Card>
				</div>
			</div>
		{/if}
	</div>
</TierGate>

<style>
	.page { max-width: 1100px; }
	header { margin-bottom: 1.5rem; }
	h2 { font-size: 1.5rem; font-weight: 700; margin: 0; background: linear-gradient(135deg, var(--accent-cyan), var(--accent-purple)); background-clip: text; -webkit-background-clip: text; -webkit-text-fill-color: transparent; }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; }

	.layout { display: grid; grid-template-columns: 320px 1fr; gap: 1.5rem; }
	
	.panel { padding: 1.25rem; display: flex; flex-direction: column; gap: 1rem; }
	h3 { font-size: 0.875rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); margin: 0; }

	.field { display: flex; flex-direction: column; gap: 0.375rem; }
	label { font-size: 0.75rem; color: var(--text-secondary); }
	select { 
		background: var(--bg-primary); border: 1px solid var(--border); color: var(--text-primary);
		padding: 0.5rem; border-radius: var(--radius-md); font-size: 0.875rem;
	}

	.actions { margin-top: 0.5rem; }

	.stats { display: flex; flex-direction: column; gap: 0.75rem; }
	.stat { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid var(--border); padding-bottom: 0.5rem; }
	.stat .label { font-size: 0.8125rem; color: var(--text-muted); }
	.stat .value { font-size: 0.875rem; font-weight: 600; color: var(--accent-cyan); text-transform: capitalize; }

	.viz-container { height: 500px; display: flex; align-items: center; justify-content: center; position: relative; overflow: hidden; background: radial-gradient(circle at center, #1e2740 0%, #0f172a 100%); }
	.placeholder-viz { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; flex-direction: column; }
	
	.geometry-meta { position: absolute; top: 1.5rem; left: 1.5rem; display: flex; flex-direction: column; gap: 0.25rem; }
	.pattern-name { font-size: 1.25rem; font-weight: 700; color: var(--text-primary); text-transform: uppercase; letter-spacing: 0.1em; }
	.mode-tag { font-size: 0.75rem; color: var(--accent-purple); font-weight: 600; text-transform: uppercase; }

	.geometry-svg { width: 80%; height: 80%; max-width: 400px; }
	.outer-ring { fill: none; stroke: rgba(0, 212, 255, 0.2); stroke-width: 0.5; }
	.inner, .petal { fill: none; stroke: var(--accent-cyan); stroke-width: 1; opacity: 0.6; }

	.center { display: flex; justify-content: center; padding: 4rem; }

	@media (max-width: 900px) {
		.layout { grid-template-columns: 1fr; }
		.viz-container { height: 400px; }
	}
</style>
