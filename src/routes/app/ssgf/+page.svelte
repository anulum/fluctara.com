<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — SSGF (Sacred Spectral Geometry Framework — coupled oscillator simulation)
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { ssgfApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let ssgfState = $state<Record<string, unknown> | null>(null);
	let stepResult = $state<Record<string, unknown> | null>(null);
	let audioMapping = $state<Record<string, unknown> | null>(null);
	let loading = $state(true);
	let computing = $state('');
	let nOscillators = $state(16);
	let nSteps = $state(10);
	let totalSteps = $state(0);

	onMount(async () => {
		await Promise.allSettled([
			ssgfApi.state().then(r => { ssgfState = r; }).catch(() => {}),
		]);
		loading = false;
	});

	async function initialise() {
		computing = 'init';
		try {
			ssgfState = await ssgfApi.init({ n_oscillators: nOscillators });
			totalSteps = 0;
			stepResult = null;
			audioMapping = null;
			addToast(`SSGF initialised with ${nOscillators} oscillators`, 'success');
		} catch { addToast('Initialisation failed', 'error'); }
		computing = '';
	}

	async function step() {
		computing = 'step';
		try {
			stepResult = await ssgfApi.step(nSteps);
			totalSteps += nSteps;
			// Refresh state after stepping
			ssgfState = await ssgfApi.state();
			addToast(`${nSteps} steps computed (total: ${totalSteps})`, 'success');
		} catch { addToast('Step computation failed', 'error'); }
		computing = '';
	}

	async function loadAudioMapping() {
		computing = 'audio';
		try {
			audioMapping = await ssgfApi.audio();
			addToast('Audio mapping loaded', 'success');
		} catch { addToast('Audio mapping unavailable', 'info'); }
		computing = '';
	}

	async function reset() {
		computing = 'reset';
		try {
			await ssgfApi.reset();
			ssgfState = null;
			stepResult = null;
			audioMapping = null;
			totalSteps = 0;
			addToast('SSGF reset', 'info');
		} catch { addToast('Reset failed', 'error'); }
		computing = '';
	}
</script>

<svelte:head><title>SSGF Simulation — Fluctara</title></svelte:head>

<TierGate required="pro">
<div class="page">
	<h2>SSGF Simulation</h2>
	<p class="subtitle">Sacred Spectral Geometry Framework — coupled oscillator simulation and audio mapping</p>
	<div style="display:flex; gap:0.5rem; flex-wrap:wrap; margin-bottom:1rem;">
		<a href="/app/scpn"><Button variant="secondary" size="sm">SCPN</Button></a>
		<a href="/app/player"><Button variant="ghost" size="sm">Player</Button></a>
		<a href="/app/xr"><Button variant="ghost" size="sm">WebXR</Button></a>
		<a href="/app/vibrana"><Button variant="ghost" size="sm">VIBRANA</Button></a>
		<a href="/app/atlas"><Button variant="ghost" size="sm">Body Atlas</Button></a>
		<a href="/app/developer"><Button variant="ghost" size="sm">Developer</Button></a>
		<a href="/app/docs"><Button variant="ghost" size="sm">Docs</Button></a>
		<a href="/app/gamification"><Button variant="ghost" size="sm">Gamification</Button></a>
		<a href="/app/biometrics"><Button variant="ghost" size="sm">Biometrics</Button></a>
		<a href="/app/calibration"><Button variant="ghost" size="sm">Calibration</Button></a>
		<a href="/app/closedloop-dashboard"><Button variant="ghost" size="sm">Closed-Loop</Button></a>
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<!-- Controls -->
		<Card>
			<div class="control-panel">
				<h3>Simulation Controls</h3>
				<div class="controls-grid">
					<div class="form-row">
						<label for="nosc">Oscillators:</label>
						<input id="nosc" type="number" bind:value={nOscillators} min="2" max="64" />
					</div>
					<div class="form-row">
						<label for="nstep">Steps:</label>
						<input id="nstep" type="number" bind:value={nSteps} min="1" max="1000" />
					</div>
				</div>
				<div class="btn-row">
					<Button variant="primary" size="sm" onclick={initialise} loading={computing === 'init'}>Initialise</Button>
					<Button variant="secondary" size="sm" onclick={step} loading={computing === 'step'}>Step ({nSteps})</Button>
					<Button variant="secondary" size="sm" onclick={loadAudioMapping} loading={computing === 'audio'}>Audio Map</Button>
					<Button variant="secondary" size="sm" onclick={reset} loading={computing === 'reset'}>Reset</Button>
				</div>
				{#if totalSteps > 0}
					<div class="step-counter">
						<Badge variant="info">{totalSteps} total steps</Badge>
					</div>
				{/if}
			</div>
		</Card>

		<!-- State -->
		{#if ssgfState}
			<section>
				<h3>SSGF State</h3>
				<Card>
					<div class="state-panel">
						{#each Object.entries(ssgfState).filter(([k]) => !k.startsWith('_') && typeof ssgfState![k] !== 'object').slice(0, 10) as [key, val]}
							<div class="kv-row">
								<span class="kv-key">{key.replace(/_/g, ' ')}</span>
								<span class="kv-val">{typeof val === 'number' ? (val as number).toFixed(6) : String(val)}</span>
							</div>
						{/each}
						{#if ssgfState.phases}
							{@const phases = ssgfState.phases as number[]}
							<div class="phases-section">
								<h4>Oscillator Phases ({phases.length})</h4>
								<div class="phase-grid">
									{#each phases.slice(0, 16) as phase, i}
										<div class="phase-item">
											<span class="phase-idx">O{i}</span>
											<div class="phase-bar"><div class="phase-fill" style:width="{(phase / (2 * Math.PI)) * 100}%"></div></div>
											<span class="phase-val">{phase.toFixed(3)}</span>
										</div>
									{/each}
								</div>
							</div>
						{/if}
					</div>
				</Card>
			</section>
		{/if}

		<!-- Step Result -->
		{#if stepResult}
			<section>
				<h3>Step Result</h3>
				<Card>
					<div class="state-panel">
						{#each Object.entries(stepResult).filter(([k]) => !k.startsWith('_') && typeof stepResult![k] !== 'object').slice(0, 8) as [key, val]}
							<div class="kv-row">
								<span class="kv-key">{key.replace(/_/g, ' ')}</span>
								<span class="kv-val">{typeof val === 'number' ? (val as number).toFixed(6) : String(val)}</span>
							</div>
						{/each}
					</div>
				</Card>
			</section>
		{/if}

		<!-- Audio Mapping -->
		{#if audioMapping}
			<section>
				<h3>Audio Mapping</h3>
				<Card>
					<div class="state-panel">
						{#each Object.entries(audioMapping).filter(([k]) => !k.startsWith('_')).slice(0, 10) as [key, val]}
							<div class="kv-row">
								<span class="kv-key">{key.replace(/_/g, ' ')}</span>
								<span class="kv-val">{typeof val === 'number' ? (val as number).toFixed(3) : typeof val === 'object' ? JSON.stringify(val).slice(0, 60) : String(val)}</span>
							</div>
						{/each}
					</div>
				</Card>
			</section>
		{/if}
	{/if}
</div>
</TierGate>

<style>
	.page { max-width: 960px; }
	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 0.25rem; }
	h3 { font-size: 1rem; font-weight: 600; margin-bottom: 0.75rem; }
	h4 { font-size: 0.875rem; font-weight: 600; margin: 0.75rem 0 0.375rem; color: var(--text-secondary); }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; margin-bottom: 1.5rem; }
	section { margin-bottom: 2rem; }

	.control-panel { padding: 1.25rem; margin-bottom: 1rem; }
	.controls-grid { display: flex; gap: 1rem; margin-bottom: 0.75rem; }
	.form-row { display: flex; align-items: center; gap: 0.5rem; font-size: 0.8125rem; }
	.form-row label { color: var(--text-secondary); min-width: 80px; }
	.form-row input {
		width: 80px; padding: 0.375rem 0.5rem; border: 1px solid var(--border); border-radius: var(--radius-md);
		background: var(--bg-primary); color: var(--text-primary); font-size: 0.8125rem; font-family: monospace;
	}
	.btn-row { display: flex; gap: 0.5rem; }
	.step-counter { margin-top: 0.5rem; }

	.state-panel { padding: 1rem; display: flex; flex-direction: column; gap: 0.375rem; }
	.kv-row { display: flex; justify-content: space-between; font-size: 0.8125rem; text-transform: capitalize; }
	.kv-key { color: var(--text-muted); }
	.kv-val { font-weight: 600; font-family: monospace; max-width: 250px; overflow: hidden; text-overflow: ellipsis; }

	.phases-section { margin-top: 0.75rem; padding-top: 0.75rem; border-top: 1px solid var(--border); }
	.phase-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 0.375rem; }
	.phase-item { display: flex; align-items: center; gap: 0.375rem; font-size: 0.75rem; }
	.phase-idx { font-weight: 600; min-width: 24px; color: var(--text-muted); }
	.phase-bar { flex: 1; height: 4px; background: var(--bg-primary); border-radius: 2px; overflow: hidden; border: 1px solid var(--border); }
	.phase-fill { height: 100%; background: var(--accent-cyan); border-radius: 2px; }
	.phase-val { font-family: monospace; color: var(--text-secondary); min-width: 50px; text-align: right; }

	.center { display: flex; justify-content: center; padding: 3rem; }
</style>
