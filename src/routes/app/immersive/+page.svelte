<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Immersive Audio (journeys, noise gen, spatial, session lifecycle)
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { immersiveApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let journeys = $state<Record<string, unknown>[]>([]);
	let noiseTypes = $state<Record<string, unknown>[]>([]);
	let selectedJourney = $state<Record<string, unknown> | null>(null);
	let activeSession = $state<Record<string, unknown> | null>(null);
	let selectedNoise = $state('pink');
	let loading = $state(true);
	let generating = $state(false);

	onMount(async () => {
		await Promise.allSettled([
			immersiveApi.journeys().then(j => {
				const d = j as unknown as Record<string, unknown>;
				journeys = (d.journeys ?? j) as Record<string, unknown>[];
			}),
			immersiveApi.noiseTypes().then(n => {
				const d = n as unknown as Record<string, unknown>;
				noiseTypes = (d.types ?? n) as Record<string, unknown>[];
				if (noiseTypes.length > 0) selectedNoise = String(noiseTypes[0].name ?? noiseTypes[0].type ?? noiseTypes[0]);
			}),
		]);
		loading = false;
	});

	async function viewJourney(journeyId: string) {
		try {
			selectedJourney = await immersiveApi.journey(journeyId);
		} catch { addToast('Failed to load journey', 'error'); }
	}

	async function startSession(journeyId: string) {
		try {
			activeSession = await immersiveApi.start({ journey_id: journeyId });
			addToast('Immersive session started', 'success');
		} catch { addToast('Failed to start', 'error'); }
	}

	async function stopSession() {
		if (!activeSession) return;
		const sid = String(activeSession.session_id ?? activeSession.id ?? '');
		try {
			await immersiveApi.stop(sid);
			activeSession = null;
			addToast('Session stopped', 'info');
		} catch { addToast('Failed to stop', 'error'); }
	}

	async function generateNoise() {
		generating = true;
		try {
			await immersiveApi.noiseGenerate({ noise_type: selectedNoise, duration_s: 10, intensity: 0.6 });
			addToast(`${selectedNoise} noise generated`, 'success');
		} catch { addToast('Generation failed', 'error'); }
		generating = false;
	}

	async function computeSpatial() {
		try {
			const result = await immersiveApi.spatialCompute({ azimuth: 45, elevation: 0, distance: 2.0 });
			addToast('Spatial processing complete', 'info');
		} catch { addToast('Spatial compute failed', 'error'); }
	}

	function closeJourney() { selectedJourney = null; }
</script>

<svelte:head><title>Immersive Audio — Fluctara</title></svelte:head>

<TierGate required="pro">
<div class="page">
	<h2>Immersive Audio</h2>
	<p class="subtitle">3D spatial soundscapes, HRTF positioning, and therapeutic journeys</p>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<!-- Active session -->
		{#if activeSession}
			<Card>
				<div class="active-panel">
					<Badge variant="success">Session Active</Badge>
					<p>{activeSession.journey_id ?? 'Immersive session'}</p>
					<Button variant="secondary" size="sm" onclick={stopSession}>Stop</Button>
				</div>
			</Card>
		{/if}

		<!-- Journey detail -->
		{#if selectedJourney}
			<Card>
				<div class="journey-detail">
					<div class="detail-header">
						<h3>{selectedJourney.name ?? selectedJourney.journey_id ?? 'Journey'}</h3>
						<button class="close-btn" onclick={closeJourney}>×</button>
					</div>
					<p class="desc">{selectedJourney.description ?? ''}</p>
					{#each Object.entries(selectedJourney).filter(([k]) => k !== 'name' && k !== 'description' && k !== 'journey_id').slice(0, 6) as [key, val]}
						<div class="kv-row">
							<span class="kv-key">{key.replace(/_/g, ' ')}</span>
							<span class="kv-val">{typeof val === 'number' ? val.toFixed(1) : String(val)}</span>
						</div>
					{/each}
					<Button variant="primary" size="sm" onclick={() => startSession(String(selectedJourney!.journey_id ?? selectedJourney!.id))}>Start Journey</Button>
				</div>
			</Card>
		{/if}

		<div class="grid-2">
			<!-- Journeys -->
			<section>
				<h3>Journeys ({journeys.length})</h3>
				{#if journeys.length > 0}
					<div class="journey-list">
						{#each journeys as j}
							<Card hover>
								<button class="journey-card" onclick={() => viewJourney(String(j.journey_id ?? j.id))}>
									<strong>{j.name ?? j.journey_id ?? '—'}</strong>
									<p class="meta">{j.description ?? j.environment ?? ''}</p>
								</button>
							</Card>
						{/each}
					</div>
				{:else}
					<p class="empty">No journeys available.</p>
				{/if}
			</section>

			<!-- Noise + Spatial -->
			<section>
				<h3>Noise Generator</h3>
				<Card>
					<div class="noise-panel">
						<div class="form-row">
							<label for="noise">Type:</label>
							<select id="noise" bind:value={selectedNoise}>
								{#each noiseTypes as nt}
									<option value={String(nt.name ?? nt.type ?? nt)}>{String(nt.name ?? nt.type ?? nt)}</option>
								{/each}
								{#if noiseTypes.length === 0}
									{#each ['white', 'pink', 'brown', 'blue', 'violet'] as n}
										<option value={n}>{n}</option>
									{/each}
								{/if}
							</select>
						</div>
						<div class="btn-row">
							<Button variant="primary" size="sm" onclick={generateNoise} loading={generating}>Generate</Button>
							<Button variant="secondary" size="sm" onclick={computeSpatial}>Spatial Compute</Button>
						</div>
					</div>
				</Card>
			</section>
		</div>
	{/if}
</div>
</TierGate>

<style>
	.page { max-width: 960px; }
	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 0.25rem; }
	h3 { font-size: 1rem; font-weight: 600; margin-bottom: 0.75rem; }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; margin-bottom: 1.5rem; }
	section { margin-bottom: 2rem; }
	.grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
	.active-panel { padding: 1.25rem; display: flex; align-items: center; gap: 0.75rem; margin-bottom: 1rem; }
	.journey-detail { padding: 1.5rem; margin-bottom: 1rem; }
	.detail-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.75rem; }
	.detail-header h3 { margin: 0; }
	.close-btn { background: none; border: none; color: var(--text-muted); cursor: pointer; font-size: 1.25rem; }
	.desc { font-size: 0.875rem; color: var(--text-secondary); margin-bottom: 0.75rem; }
	.kv-row { display: flex; justify-content: space-between; font-size: 0.8125rem; text-transform: capitalize; padding: 0.125rem 0; }
	.kv-key { color: var(--text-muted); }
	.kv-val { font-weight: 600; font-family: monospace; }
	.journey-list { display: flex; flex-direction: column; gap: 0.5rem; }
	.journey-card { padding: 0.75rem; width: 100%; text-align: left; background: none; border: none; cursor: pointer; font: inherit; color: var(--text-primary); }
	.noise-panel { padding: 1rem; display: flex; flex-direction: column; gap: 0.75rem; }
	.form-row { display: flex; align-items: center; gap: 0.5rem; font-size: 0.8125rem; }
	.form-row label { min-width: 50px; color: var(--text-secondary); }
	.form-row select { flex: 1; padding: 0.375rem 0.5rem; border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--bg-primary); color: var(--text-primary); font-size: 0.8125rem; text-transform: capitalize; }
	.btn-row { display: flex; gap: 0.5rem; }
	.meta { font-size: 0.8125rem; color: var(--text-secondary); margin: 0.125rem 0 0; }
	.empty { color: var(--text-muted); font-size: 0.875rem; text-align: center; padding: 1rem; }
	.center { display: flex; justify-content: center; padding: 3rem; }
	@media (max-width: 768px) { .grid-2 { grid-template-columns: 1fr; } }
</style>
