<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Research Page
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { researchApi } from '$lib/api/endpoints';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let studies = $state<Record<string, unknown>[]>([]);
	let dashboard = $state<Record<string, unknown> | null>(null);
	let templates = $state<Record<string, unknown>[]>([]);
	let loading = $state(true);

	onMount(async () => {
		await Promise.allSettled([
			researchApi.studies().then(s => { studies = s; }),
			researchApi.dashboard().then(d => { dashboard = d; }),
			researchApi.templates().then(t => { templates = t; })
		]);
		loading = false;
	});
</script>

<svelte:head><title>Research — Fluctara</title></svelte:head>

<TierGate required="pro">
<div class="page">
	<h2>Research Platform</h2>
	<p class="subtitle">Manage clinical studies, export data, and track publications</p>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		{#if dashboard}
			<div class="stats">
				{#each Object.entries(dashboard).filter(([,v]) => typeof v === 'number').slice(0, 4) as [key, val]}
					<Card>
						<div class="stat">
							<span class="stat-label">{key.replace(/_/g, ' ')}</span>
							<span class="stat-value">{val}</span>
						</div>
					</Card>
				{/each}
			</div>
		{/if}

		<section>
			<h3>Studies ({studies.length})</h3>
			{#each studies as study}
				<Card>
					<div class="study-row">
						<div>
							<strong>{study.title ?? study.study_id}</strong>
							<p class="study-desc">{study.description ?? ''}</p>
						</div>
						<Badge>{study.status ?? 'draft'}</Badge>
					</div>
				</Card>
			{/each}
			{#if studies.length === 0}
				<Card><div class="empty">No studies yet. Create one from a template.</div></Card>
			{/if}
		</section>

		{#if templates.length > 0}
			<section>
				<h3>Templates</h3>
				<div class="template-grid">
					{#each templates as tmpl}
						<Card hover>
							<div class="tmpl-card">
								<strong>{tmpl.name ?? tmpl.template_id}</strong>
								<p class="tmpl-desc">{tmpl.description ?? ''}</p>
							</div>
						</Card>
					{/each}
				</div>
			</section>
		{/if}
	{/if}
</div>
</TierGate>

<style>
	.page { max-width: 960px; }
	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 0.25rem; }
	h3 { font-size: 1rem; font-weight: 600; margin-bottom: 0.75rem; }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; margin-bottom: 1.5rem; }
	section { margin-bottom: 2rem; }
	.stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 0.75rem; margin-bottom: 2rem; }
	.stat { padding: 1rem; text-align: center; }
	.stat-label { font-size: 0.6875rem; text-transform: uppercase; color: var(--text-muted); display: block; }
	.stat-value { font-size: 1.5rem; font-weight: 700; }
	.study-row { padding: 1rem; display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; }
	.study-desc, .tmpl-desc { font-size: 0.8125rem; color: var(--text-secondary); margin: 0.25rem 0 0; }
	.template-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 0.75rem; }
	.tmpl-card { padding: 0.75rem; }
	.empty { padding: 2rem; text-align: center; color: var(--text-muted); font-size: 0.875rem; }
	.center { display: flex; justify-content: center; padding: 3rem; }
</style>
