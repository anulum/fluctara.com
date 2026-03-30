<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Space Weather Page
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { auth } from '$lib/stores/auth.svelte';
	import { spaceweatherApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let data = $state<Record<string, unknown>>({});
	let loading = $state(true);

	onMount(async () => {
		const promises = [
			spaceweatherApi.current().then(c => { data.current = c; }),
			spaceweatherApi.history(30).then(h => { data.history = h; })
		];
		const userId = auth.user?.id;
		if (userId) {
			promises.push(
				spaceweatherApi.correlations(userId).then(c => { data.correlations = c; }),
				spaceweatherApi.recommendations(userId).then(r => { data.recommendations = r; })
			);
		}
		await Promise.allSettled(promises);
		loading = false;
	});

</script>

<svelte:head><title>Space Weather — Fluctara</title></svelte:head>

<TierGate required="pro">
<div class="page">
	<h2>Space Weather</h2>
	<p class="subtitle">Geomagnetic activity and Schumann resonance correlation with HRV</p>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<section>
			<h3>Current</h3>
			<Card>
				<div class="object-view">
					{#if data.current}
						{#each Object.entries(data.current).filter(([k]) => k !== 'user_id') as [key, val]}
							<div class="kv-row">
								<span class="kv-key">{key.replace(/_/g, ' ')}</span>
								<span class="kv-val">{typeof val === 'number' ? val.toFixed(2) : String(val)}</span>
							</div>
						{/each}
					{:else}
						<p class="empty">No data.</p>
					{/if}
				</div>
			</Card>
		</section>
	{/if}
</div>
</TierGate>

<style>
	.page { max-width: 960px; }
	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 0.25rem; }
	h3 { font-size: 1rem; font-weight: 600; margin-bottom: 0.75rem; }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; margin-bottom: 1.5rem; }
	section { margin-bottom: 2rem; }
	.item-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 0.75rem; }
	.item-card { padding: 1rem; display: flex; flex-direction: column; gap: 0.375rem; }
	.meta { font-size: 0.8125rem; color: var(--text-secondary); margin: 0; }
	.object-view { padding: 1rem; display: flex; flex-direction: column; gap: 0.5rem; }
	.kv-row { display: flex; justify-content: space-between; align-items: center; text-transform: capitalize; font-size: 0.875rem; }
	.kv-key { color: var(--text-muted); }
	.kv-val { font-weight: 600; font-family: monospace; font-size: 0.8125rem; }
	.actions-row { display: flex; gap: 0.5rem; flex-wrap: wrap; }
	.empty { padding: 2rem; text-align: center; color: var(--text-muted); font-size: 0.875rem; }
	.center { display: flex; justify-content: center; padding: 3rem; }
</style>
