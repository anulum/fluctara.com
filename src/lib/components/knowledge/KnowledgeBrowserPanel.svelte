<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Knowledge Browser Panel
-->
<script lang="ts">
	import { scpnApi } from '$lib/api/endpoints';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Card from '$lib/components/ui/Card.svelte';

	let query = $state('theta gamma coupling');
	let syncPath = $state('');
	let result = $state('');
	let resultQuery = $state('');
	let syncStatus = $state('');
	let loadedCount = $state<number | null>(null);
	let busy = $state('');
	let error = $state('');

	function valueText(value: unknown): string {
		return typeof value === 'string' && value.trim() ? value : 'No result';
	}

	async function search() {
		const cleanQuery = query.trim();
		if (!cleanQuery) return;
		busy = 'search';
		error = '';
		try {
			const response = await scpnApi.knowledgeSearch(cleanQuery);
			result = valueText(response.result);
			resultQuery = valueText(response.query ?? cleanQuery);
		} catch {
			error = 'Knowledge search failed';
			result = '';
		}
		busy = '';
	}

	async function sync() {
		busy = 'sync';
		error = '';
		try {
			const path = syncPath.trim() || undefined;
			const response = await scpnApi.knowledgeSync(path);
			syncStatus = valueText(response.status);
			loadedCount = typeof response.parameters_loaded === 'number' ? response.parameters_loaded : null;
		} catch {
			error = 'Knowledge sync failed';
		}
		busy = '';
	}
</script>

<div class="page">
	<section class="hero">
		<div>
			<p class="eyebrow">Knowledge catalogue</p>
			<h1>Knowledge Browser</h1>
		</div>
		<div class="hero-actions">
			<Button variant="secondary" onclick={sync} loading={busy === 'sync'}>Sync</Button>
			<Button variant="primary" onclick={search} loading={busy === 'search'}>Search</Button>
		</div>
	</section>

	{#if error}
		<Card><div class="notice">{error}</div></Card>
	{/if}

	<div class="control-grid">
		<Card>
			<form class="control-panel" onsubmit={(event) => { event.preventDefault(); void search(); }}>
				<label>
					<span>Query</span>
					<input bind:value={query} />
				</label>
				<Button variant="primary" type="submit" loading={busy === 'search'}>Search</Button>
			</form>
		</Card>

		<Card>
			<div class="control-panel">
				<label>
					<span>Catalogue Path</span>
					<input bind:value={syncPath} />
				</label>
				<Button variant="secondary" onclick={sync} loading={busy === 'sync'}>Sync Catalogue</Button>
			</div>
		</Card>
	</div>

	<div class="metrics-grid">
		<Card>
			<div class="metric">
				<span>Status</span>
				<strong>{syncStatus || 'Idle'}</strong>
			</div>
		</Card>
		<Card>
			<div class="metric">
				<span>Parameters</span>
				<strong>{loadedCount ?? '—'}</strong>
			</div>
		</Card>
		<Card>
			<div class="metric">
				<span>Last Query</span>
				<strong>{resultQuery || '—'}</strong>
			</div>
		</Card>
	</div>

	<Card>
		<div class="result-panel">
			<div class="result-head">
				<p class="eyebrow">Result</p>
				<Badge variant={result ? 'success' : 'info'}>{result ? 'ready' : 'empty'}</Badge>
			</div>
			<p class="result-text">{result || '—'}</p>
		</div>
	</Card>
</div>

<style>
	.page {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		padding: 1.25rem;
	}

	.hero,
	.control-grid,
	.metrics-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
		gap: 1rem;
		align-items: stretch;
	}

	.hero {
		align-items: end;
	}

	h1,
	p {
		margin: 0;
	}

	h1 {
		font-size: 2rem;
		line-height: 1.1;
	}

	.eyebrow,
	.metric span,
	label span {
		color: var(--muted);
		font-size: 0.78rem;
		font-weight: 700;
		text-transform: uppercase;
	}

	.hero-actions,
	.result-head {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		align-items: center;
	}

	.hero-actions {
		justify-content: flex-end;
	}

	.control-panel,
	.metric,
	.result-panel {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}

	label {
		display: grid;
		gap: 0.35rem;
	}

	input {
		width: 100%;
		min-height: 2.5rem;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--surface-2);
		color: var(--text);
		padding: 0 0.75rem;
	}

	.metric strong {
		font-size: 1.35rem;
		overflow-wrap: anywhere;
	}

	.result-head {
		justify-content: space-between;
	}

	.result-text {
		min-height: 8rem;
		padding: 1rem;
		border-radius: 8px;
		background: var(--surface-2);
		line-height: 1.55;
		white-space: pre-wrap;
	}

	.notice {
		display: flex;
		min-height: 5rem;
		align-items: center;
		justify-content: center;
		color: var(--muted);
	}

	@media (max-width: 700px) {
		.page {
			padding: 1rem;
		}

		.hero-actions {
			justify-content: flex-start;
		}
	}
</style>
