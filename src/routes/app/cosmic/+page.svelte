<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Cosmic Entrainment (positions, bodies, frequencies, alignments, chart)
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { cosmicApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let positions = $state<Record<string, unknown> | null>(null);
	let bodies = $state<Record<string, unknown>>({});
	let frequencies = $state<Record<string, unknown>>({});
	let alignments = $state<Record<string, unknown>[]>([]);
	let loading = $state(true);
	let selectedBody = $state<Record<string, unknown> | null>(null);

	onMount(async () => {
		await Promise.allSettled([
			cosmicApi.positions().then(p => { positions = p; }),
			cosmicApi.bodies().then(b => {
				const d = b as unknown as Record<string, unknown>;
				bodies = (d.bodies ?? d) as unknown as Record<string, unknown>;
			}),
			cosmicApi.frequencies().then(f => {
				const d = f as unknown as Record<string, unknown>;
				frequencies = (d.frequencies ?? d) as unknown as Record<string, unknown>;
			}),
			cosmicApi.alignments().then(a => {
				const d = a as unknown as Record<string, unknown>;
				alignments = (d.alignments ?? a) as Record<string, unknown>[];
			}),
		]);
		loading = false;
	});

	async function refreshPositions() {
		try {
			positions = await cosmicApi.positions();
			addToast('Positions refreshed', 'success');
		} catch { addToast('Refresh failed', 'error'); }
	}

	async function viewBody(name: string) {
		try {
			selectedBody = await cosmicApi.body(name);
		} catch { addToast('Body data unavailable', 'error'); }
	}

	async function loadChart() {
		try {
			const chart = await cosmicApi.chart();
			addToast('Natal chart computed', 'info');
		} catch { addToast('Chart unavailable', 'info'); }
	}

	async function getPulsarFreqs() {
		try {
			const pulsars = await cosmicApi.pulsarBrainwave();
			addToast(`Pulsar frequencies loaded`, 'info');
		} catch { addToast('Pulsar data unavailable', 'info'); }
	}

	function closeBody() { selectedBody = null; }

	let positionEntries = $derived(() => {
		if (!positions) return [];
		return Object.entries(positions).filter(([k]) => !k.startsWith('_') && k !== 'timestamp');
	});
</script>

<svelte:head><title>Cosmic Entrainment — Fluctara</title></svelte:head>

<TierGate required="pro">
<div class="page">
	<div class="page-header">
		<div>
			<h2>Cosmic Entrainment</h2>
			<p class="subtitle">Planetary positions, stellar frequencies, and cosmic rhythm entrainment</p>
		</div>
		<div class="header-actions">
			<Button variant="primary" size="sm" onclick={refreshPositions}>Refresh</Button>
			<Button variant="secondary" size="sm" onclick={loadChart}>Natal Chart</Button>
			<Button variant="secondary" size="sm" onclick={getPulsarFreqs}>Pulsars</Button>
		</div>
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<!-- Body detail -->
		{#if selectedBody}
			<Card>
				<div class="body-detail">
					<div class="detail-header">
						<h3>{selectedBody.name ?? '—'}</h3>
						<button class="close-btn" onclick={closeBody}>×</button>
					</div>
					{#each Object.entries(selectedBody).filter(([k]) => k !== 'name').slice(0, 8) as [key, val]}
						<div class="kv-row">
							<span class="kv-key">{key.replace(/_/g, ' ')}</span>
							<span class="kv-val">{typeof val === 'number' ? val.toFixed(3) : typeof val === 'object' ? JSON.stringify(val).slice(0, 50) : String(val)}</span>
						</div>
					{/each}
				</div>
			</Card>
		{/if}

		<div class="grid-2">
			<!-- Positions -->
			<section>
				<h3>Current Positions</h3>
				{#if positionEntries().length > 0}
					<Card>
						<div class="positions-panel">
							{#each positionEntries() as [planet, data]}
								{@const d = data as Record<string, unknown>}
								<div class="pos-row">
									<span class="planet">{planet}</span>
									<span class="lon">{typeof d.longitude === 'number' ? (d.longitude as number).toFixed(1) + '°' : d.sign ?? String(data)}</span>
									<span class="sign">{d.sign ?? ''}</span>
								</div>
							{/each}
						</div>
					</Card>
				{:else}
					<Card><div class="empty">No position data.</div></Card>
				{/if}
			</section>

			<!-- Bodies catalog -->
			<section>
				<h3>Celestial Bodies</h3>
				<div class="body-grid">
					{#each Object.entries(bodies).slice(0, 16) as [name, body]}
						{@const b = body as Record<string, unknown>}
						<Card hover>
							<button class="body-card" onclick={() => viewBody(name)}>
								<strong>{name}</strong>
								<span class="freq">{b.frequency_hz ? `${b.frequency_hz} Hz` : ''}</span>
							</button>
						</Card>
					{/each}
				</div>
			</section>
		</div>

		<!-- Frequencies -->
		{#if Object.keys(frequencies).length > 0}
			<section>
				<h3>Entrainment Frequencies</h3>
				<div class="freq-grid">
					{#each Object.entries(frequencies) as [name, hz]}
						<span class="freq-chip">{name}: {typeof hz === 'number' ? hz.toFixed(1) : hz} Hz</span>
					{/each}
				</div>
			</section>
		{/if}

		<!-- Alignments -->
		{#if alignments.length > 0}
			<section>
				<h3>Current Alignments</h3>
				{#each alignments as align}
					<Card>
						<div class="align-row">
							<strong>{align.body ?? align.planet ?? '—'}</strong>
							<Badge>{align.aspect ?? 'conjunction'}</Badge>
							<span class="align-sig">{typeof align.significance === 'number' ? (align.significance as number * 100).toFixed(0) + '%' : ''}</span>
						</div>
					</Card>
				{/each}
			</section>
		{/if}
	{/if}
</div>
</TierGate>

<style>
	.page { max-width: 960px; }
	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 0.25rem; }
	h3 { font-size: 1rem; font-weight: 600; margin-bottom: 0.75rem; }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; }
	section { margin-bottom: 2rem; }
	.page-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 1.5rem; }
	.header-actions { display: flex; gap: 0.5rem; }
	.grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; margin-bottom: 1rem; }
	.body-detail { padding: 1.5rem; margin-bottom: 1rem; }
	.detail-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.75rem; }
	.detail-header h3 { margin: 0; text-transform: capitalize; }
	.close-btn { background: none; border: none; color: var(--text-muted); cursor: pointer; font-size: 1.25rem; }
	.positions-panel { padding: 1rem; display: flex; flex-direction: column; gap: 0.375rem; }
	.pos-row { display: flex; align-items: center; gap: 0.75rem; font-size: 0.8125rem; text-transform: capitalize; }
	.planet { font-weight: 600; min-width: 80px; }
	.lon { font-family: monospace; min-width: 60px; }
	.sign { color: var(--text-secondary); }
	.body-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 0.5rem; }
	.body-card { padding: 0.5rem; width: 100%; text-align: center; background: none; border: none; cursor: pointer; font: inherit; color: var(--text-primary); text-transform: capitalize; }
	.body-card .freq { font-size: 0.75rem; color: var(--accent-cyan); display: block; }
	.kv-row { display: flex; justify-content: space-between; font-size: 0.8125rem; text-transform: capitalize; padding: 0.125rem 0; }
	.kv-key { color: var(--text-muted); }
	.kv-val { font-weight: 600; font-family: monospace; }
	.freq-grid { display: flex; flex-wrap: wrap; gap: 0.375rem; }
	.freq-chip { font-size: 0.75rem; padding: 0.25rem 0.5rem; background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius-sm); font-family: monospace; text-transform: capitalize; }
	.align-row { padding: 0.75rem; display: flex; align-items: center; gap: 0.75rem; text-transform: capitalize; }
	.align-sig { font-size: 0.75rem; color: var(--accent-cyan); margin-left: auto; }
	.empty { padding: 1.5rem; text-align: center; color: var(--text-muted); font-size: 0.875rem; }
	.center { display: flex; justify-content: center; padding: 3rem; }
	@media (max-width: 768px) { .grid-2 { grid-template-columns: 1fr; } .page-header { flex-direction: column; gap: 0.5rem; } }
</style>
