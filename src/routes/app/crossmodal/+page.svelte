<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Cross-Modal Page
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { auth } from '$lib/stores/auth.svelte';
	import { crossmodalApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let data = $state<Record<string, unknown>>({});
	let loading = $state(true);

	onMount(async () => {
		await Promise.allSettled([
			crossmodalApi.patterns().then((r: Record<string, unknown>[]) => { data.modes = r; }).catch(() => {}),
			crossmodalApi.solfeggio().then((r: Record<string, unknown>[]) => { data.mappings = r; }).catch(() => {}),
		]);
		loading = false;
	});

	async function do_start() {
		try {
			const res = await crossmodalApi.register({ mode: 'audio_visual' });
			addToast('Start Session done', 'success');
		} catch { addToast('Start Session failed', 'error'); }
	}
</script>

<svelte:head><title>Cross-Modal — Fluctara</title></svelte:head>

<TierGate required="pro">
<div class="page">
	<h2>Cross-Modal</h2>
	<p class="subtitle">Cross-modal entrainment — synchronised audio, visual, and haptic stimuli</p>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<section>
			<h3>Actions</h3>
			<div class="actions-row">
				<Button variant="primary" size="sm" onclick={do_start}>Start Session</Button>
			</div>
		</section>
		<section>
			<h3>Modes</h3>
			<div class="item-grid">
				{#each ((data.modes ?? []) as Record<string, unknown>[]) as item}
					<Card>
						<div class="item-card">
							<strong>{(item as Record<string, unknown>).name ?? (item as Record<string, unknown>).id ?? '—'}</strong>
							<p class="meta">{(item as Record<string, unknown>).description ?? ''}</p>
						</div>
					</Card>
				{/each}
				{#if !(data.modes as Record<string, unknown>[] | undefined)?.length}
					<Card><div class="empty">No data yet.</div></Card>
				{/if}
			</div>
		</section>
		<section>
			<h3>Mappings</h3>
			<div class="item-grid">
				{#each ((data.mappings ?? []) as Record<string, unknown>[]) as item}
					<Card>
						<div class="item-card">
							<strong>{(item as Record<string, unknown>).source ?? (item as Record<string, unknown>).name ?? (item as Record<string, unknown>).id ?? '—'}</strong>
							<p class="meta">{(item as Record<string, unknown>).target ?? ''}</p>
						</div>
					</Card>
				{/each}
				{#if !(data.mappings as Record<string, unknown>[] | undefined)?.length}
					<Card><div class="empty">No data yet.</div></Card>
				{/if}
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
