<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Voice AI Page
-->
<script lang="ts">
	import { auth } from '$lib/stores/auth.svelte';
	import { advancedAiApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let twin = $state<Record<string, unknown> | null>(null);
	let loading = $state(false);

	async function loadTwin() {
		const userId = auth.user?.id;
		if (!userId) return;
		loading = true;
		try {
			twin = await advancedAiApi.biorhythm(userId);
		} catch { /* no twin yet */ }
		loading = false;
	}
</script>

<svelte:head><title>Voice AI — Fluctara</title></svelte:head>

<TierGate required="pro">
<div class="page">
	<h2>Voice AI</h2>
	<p class="subtitle">Voice analysis, digital twin, and biorhythm tracking</p>

	<div class="grid-2">
		<section>
			<h3>Digital Twin</h3>
			<Card>
				<div class="twin-card">
					{#if loading}
						<Spinner />
					{:else if twin}
						{#each Object.entries(twin).filter(([k]) => k !== 'user_id') as [key, val]}
							<div class="twin-row">
								<span>{key.replace(/_/g, ' ')}</span>
								<span class="val">{typeof val === 'number' ? val.toFixed(2) : val}</span>
							</div>
						{/each}
					{:else}
						<p class="empty">No digital twin data yet.</p>
						<Button variant="primary" size="sm" onclick={loadTwin}>Load Twin</Button>
					{/if}
				</div>
			</Card>
		</section>

		<section>
			<h3>Voice Analysis</h3>
			<Card>
				<div class="voice-card">
					<p class="info">Record a voice sample to analyse emotional markers, stress indicators, and vocal biomarkers.</p>
					<Button variant="secondary" size="sm" disabled>Coming Soon</Button>
				</div>
			</Card>
		</section>
	</div>
</div>
</TierGate>

<style>
	.page { max-width: 960px; }
	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 0.25rem; }
	h3 { font-size: 1rem; font-weight: 600; margin-bottom: 0.75rem; }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; margin-bottom: 1.5rem; }
	section { margin-bottom: 2rem; }
	.grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
	.twin-card, .voice-card { padding: 1rem; display: flex; flex-direction: column; gap: 0.5rem; }
	.twin-row { display: flex; justify-content: space-between; text-transform: capitalize; font-size: 0.875rem; }
	.val { font-weight: 600; font-family: monospace; }
	.info { font-size: 0.875rem; color: var(--text-secondary); }
	.empty { color: var(--text-muted); font-size: 0.8125rem; }
	@media (max-width: 768px) { .grid-2 { grid-template-columns: 1fr; } }
</style>
