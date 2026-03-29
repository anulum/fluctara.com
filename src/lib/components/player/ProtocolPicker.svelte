<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Protocol Picker Component
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import type { Protocol } from '$lib/types/api';
	import { protocols } from '$lib/stores/protocols.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	interface Props {
		onselect: (p: Protocol) => void;
	}

	let { onselect }: Props = $props();

	onMount(() => { protocols.fetch(); });
</script>

<div class="picker">
	<h3>Select Protocol</h3>
	{#if protocols.loading}
		<div class="center"><Spinner /></div>
	{:else if protocols.items.length === 0}
		<p class="empty">No protocols available. Check API connection.</p>
	{:else}
		<div class="grid">
			{#each protocols.items as p}
				<button class="proto-card" onclick={() => onselect(p)}>
					<span class="cat">{p.category}</span>
					<span class="name">{p.name}</span>
					<span class="dur">{Math.round(p.duration_s / 60)} min</span>
				</button>
			{/each}
		</div>
	{/if}
</div>

<style>
	.picker h3 { font-size: 0.9375rem; font-weight: 600; margin-bottom: 1rem; }

	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
		gap: 0.75rem;
	}

	.proto-card {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		padding: 1rem;
		background: var(--bg-card);
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		text-align: left;
		transition: all var(--transition-fast);
		color: var(--text-primary);
	}

	.proto-card:hover {
		border-color: var(--accent-cyan);
		background: var(--bg-card-hover);
	}

	.cat { font-size: 0.6875rem; color: var(--accent-cyan); text-transform: uppercase; letter-spacing: 0.04em; }
	.name { font-size: 0.9375rem; font-weight: 500; }
	.dur { font-size: 0.75rem; color: var(--text-muted); }

	.center { display: flex; justify-content: center; padding: 2rem; }
	.empty { font-size: 0.875rem; color: var(--text-muted); }
</style>
