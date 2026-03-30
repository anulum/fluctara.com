<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Glucose Monitor Page
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { auth } from '$lib/stores/auth.svelte';
	import { cgmApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let data = $state<Record<string, unknown>>({});
	let loading = $state(true);

	onMount(async () => {
		await Promise.allSettled([
		]);
		loading = false;
	});

	async function do_hourly() {
		try {
			const res = await cgmApi.hourly({ user_id: auth.user?.id });
			addToast('Hourly Summary done', 'success');
		} catch { addToast('Hourly Summary failed', 'error'); }
	}
</script>

<svelte:head><title>Glucose Monitor — Fluctara</title></svelte:head>

<TierGate required="pro">
<div class="page">
	<h2>Glucose Monitor</h2>
	<p class="subtitle">Continuous glucose monitoring integration — metabolic state correlation</p>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<section>
			<h3>Actions</h3>
			<div class="actions-row">
				<Button variant="primary" size="sm" onclick={do_hourly}>Hourly Summary</Button>
			</div>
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
