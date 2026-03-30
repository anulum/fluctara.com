<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Personalisation Page
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { auth } from '$lib/stores/auth.svelte';
	import { personalizationApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let data = $state<Record<string, unknown>>({});
	let loading = $state(true);

	onMount(async () => {
		const userId = auth.user?.id;
		if (userId) {
			await Promise.allSettled([
				personalizationApi.profile(userId).then(p => { data.profile = p; }),
				personalizationApi.recommend(userId).then(r => { data.recommendations = r; }),
				personalizationApi.preferences(userId).then(p => { data.preferences = p; })
			]);
		}
		loading = false;
	});

</script>

<svelte:head><title>Personalisation — Fluctara</title></svelte:head>

<TierGate required="premium">
<div class="page">
	<h2>Personalisation</h2>
	<p class="subtitle">Personalised entrainment profiles — learned preferences and adaptive protocols</p>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		{#each Object.entries(data).filter(([,v]) => v != null) as [key, val]}
			<section>
				<h3>{key.replace(/_/g, ' ')}</h3>
				<Card>
					<div class="object-view">
						{#if Array.isArray(val)}
							{#each val as item}
								<div class="kv-row">
									<span class="kv-val">{JSON.stringify(item).slice(0, 120)}</span>
								</div>
							{/each}
						{:else if typeof val === 'object'}
							{#each Object.entries(val ?? {}).filter(([k]) => k !== 'user_id') as [k, v]}
								<div class="kv-row">
									<span class="kv-key">{k.replace(/_/g, ' ')}</span>
									<span class="kv-val">{typeof v === 'number' ? v.toFixed(2) : String(v)}</span>
								</div>
							{/each}
						{:else}
							<p>{String(val)}</p>
						{/if}
					</div>
				</Card>
			</section>
		{/each}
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
