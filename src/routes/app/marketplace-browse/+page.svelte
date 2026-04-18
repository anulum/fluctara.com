<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Marketplace (CCW-parity: search, install, featured, trending)
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { marketplaceApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import { categoryCounts, filterItems } from '$lib/ccw/runtime/library-filter/filter';
	import type { LibraryItem, SortField } from '$lib/ccw/runtime/library-filter/types';

	let featured = $state<Record<string, unknown>[]>([]);
	let trending = $state<Record<string, unknown>[]>([]);
	let searchResults = $state<Record<string, unknown>[] | null>(null);
	let searchQuery = $state('');
	let loading = $state(true);
	let installing = $state('');
	const relatedStations = [
		{ href: '/app/ai', label: 'AI Coach' },
		{ href: '/app/protocolgen', label: 'Protocol Generator' },
		{ href: '/app/presets', label: 'Presets' },
		{ href: '/app/protocols', label: 'Protocols' },
		{ href: '/app/community', label: 'Community' },
		{ href: '/app/docs', label: 'Docs' },
		{ href: '/app/smart', label: 'Smart' }
	];

	onMount(async () => {
		await Promise.allSettled([
			marketplaceApi.featured().then(f => {
				const d = f as unknown as Record<string, unknown>;
				featured = (d.plugins ?? f) as Record<string, unknown>[];
			}),
			marketplaceApi.trending().then(t => {
				const d = t as unknown as Record<string, unknown>;
				trending = (d.plugins ?? t) as Record<string, unknown>[];
			}),
		]);
		loading = false;
	});

	async function search() {
		if (!searchQuery.trim()) { searchResults = null; return; }
		try {
			const r = await marketplaceApi.search(searchQuery.trim());
			const d = r as unknown as Record<string, unknown>;
			searchResults = (d.plugins ?? d.results ?? r) as Record<string, unknown>[];
		} catch { addToast('Search failed', 'error'); }
	}

	async function install(pluginId: string) {
		installing = pluginId;
		try {
			await marketplaceApi.install(pluginId);
			addToast('Plugin installed', 'success');
		} catch { addToast('Install failed', 'error'); }
		installing = '';
	}

	let localFilter = $state('');
	let localCategory = $state<string | null>(null);
	let localSort = $state<SortField>('name');

	function pluginToLibraryItem(plugin: Record<string, unknown>): LibraryItem {
		const id = String(plugin.plugin_id ?? plugin.id ?? plugin.slug ?? 'plugin');
		return {
			id,
			name: typeof plugin.name === 'string' ? plugin.name : typeof plugin.slug === 'string' ? plugin.slug : undefined,
			description: typeof plugin.description === 'string' ? plugin.description : undefined,
			category: typeof plugin.category === 'string' ? plugin.category : undefined
		};
	}

	let combinedPool = $derived<LibraryItem[]>([
		...featured.map(pluginToLibraryItem),
		...trending.map(pluginToLibraryItem)
	]);
	let poolCounts = $derived(categoryCounts(combinedPool));
	let filteredPool = $derived(
		filterItems(combinedPool, {
			query: localFilter.trim() || undefined,
			categories: localCategory ? [localCategory] : undefined,
			sortBy: localSort,
			sortDirection: 'asc'
		})
	);
</script>

<svelte:head><title>Marketplace — Fluctara</title></svelte:head>

<TierGate required="premium">
<div class="page">
	<div class="page-header">
		<div>
			<h2>Marketplace</h2>
			<p class="subtitle">Browse, search, and install community plugins and protocols</p>
		</div>
	</div>
	<div class="header-actions">
		{#each relatedStations as station}
			<a href={station.href}><Button variant="ghost" size="sm">{station.label}</Button></a>
		{/each}
		<a href="/app/settings"><Button variant="secondary" size="sm">Settings</Button></a>
		<a href="/app/profile"><Button variant="secondary" size="sm">Profile</Button></a>
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<div class="search-row">
			<form class="search-form" onsubmit={(e) => { e.preventDefault(); search(); }}>
				<Input label="" placeholder="Search plugins (server)…" bind:value={searchQuery} />
				<Button variant="primary" size="sm">Search</Button>
			</form>
		</div>

		{#if combinedPool.length > 0}
			<Card>
				<div class="local-filter">
					<input
						class="lf-input"
						type="search"
						placeholder="Filter featured + trending ({combinedPool.length})…"
						bind:value={localFilter}
					/>
					<label class="lf-label">
						Sort
						<select bind:value={localSort}>
							<option value="name">name</option>
							<option value="category">category</option>
						</select>
					</label>
					<div class="lf-chips">
						<button class="lf-chip" class:active={localCategory === null} onclick={() => localCategory = null}>all</button>
						{#each poolCounts.slice(0, 6) as c}
							<button class="lf-chip" class:active={localCategory === c.category} onclick={() => localCategory = c.category}>
								{c.category} ({c.count})
							</button>
						{/each}
					</div>
				</div>
			</Card>
		{/if}

		{#if localFilter.trim().length > 0 || localCategory !== null}
			<section>
				<h3>Filtered ({filteredPool.length} of {combinedPool.length})</h3>
				{#if filteredPool.length === 0}
					<Card><div class="empty">No plugins match the current filter.</div></Card>
				{:else}
					<div class="plugin-grid">
						{#each filteredPool as item}
							<Card hover>
								<div class="plugin-card">
									<strong>{item.name ?? item.id}</strong>
									<p class="meta">{item.description ?? ''}</p>
									<div class="plugin-footer">
										{#if item.category}<Badge>{item.category}</Badge>{/if}
										<Button variant="primary" size="sm" loading={installing === item.id} onclick={() => install(item.id)}>Install</Button>
									</div>
								</div>
							</Card>
						{/each}
					</div>
				{/if}
			</section>
		{:else if searchResults}
			<section>
				<h3>Results ({searchResults.length})</h3>
				<div class="plugin-grid">
					{#each searchResults as plugin}
						<Card hover>
							<div class="plugin-card">
								<strong>{plugin.name ?? plugin.slug ?? plugin.plugin_id}</strong>
								<p class="meta">{plugin.description ?? ''}</p>
								<div class="plugin-footer">
									<Badge>{plugin.category ?? 'plugin'}</Badge>
									<Button variant="primary" size="sm" loading={installing === String(plugin.plugin_id ?? plugin.id)} onclick={() => install(String(plugin.plugin_id ?? plugin.id))}>Install</Button>
								</div>
							</div>
						</Card>
					{/each}
				</div>
			</section>
		{:else}
			{#if featured.length > 0}
				<section>
					<h3>Featured</h3>
					<div class="plugin-grid">
						{#each featured as plugin}
							<Card hover>
								<div class="plugin-card">
									<strong>{plugin.name ?? plugin.slug ?? plugin.plugin_id}</strong>
									<p class="meta">{plugin.description ?? ''}</p>
									<div class="plugin-footer">
										<Badge variant="info">Featured</Badge>
										<Button variant="primary" size="sm" loading={installing === String(plugin.plugin_id ?? plugin.id)} onclick={() => install(String(plugin.plugin_id ?? plugin.id))}>Install</Button>
									</div>
								</div>
							</Card>
						{/each}
					</div>
				</section>
			{/if}

			{#if trending.length > 0}
				<section>
					<h3>Trending</h3>
					<div class="plugin-grid">
						{#each trending as plugin}
							<Card hover>
								<div class="plugin-card">
									<strong>{plugin.name ?? plugin.slug ?? plugin.plugin_id}</strong>
									<p class="meta">{plugin.description ?? ''}</p>
									<Button variant="secondary" size="sm" loading={installing === String(plugin.plugin_id ?? plugin.id)} onclick={() => install(String(plugin.plugin_id ?? plugin.id))}>Install</Button>
								</div>
							</Card>
						{/each}
					</div>
				</section>
			{/if}
		{/if}
	{/if}
</div>
</TierGate>

<style>
	.page { max-width: 960px; }
	h2 { font-size: 1.375rem; font-weight: 600; margin: 0; }
	h3 { font-size: 1rem; font-weight: 600; margin-bottom: 0.75rem; }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; margin-bottom: 1.5rem; }
	.page-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; margin-bottom: 1.5rem; }
	.header-actions { display: flex; gap: 0.5rem; flex-wrap: wrap; justify-content: flex-end; margin-bottom: 1rem; }
	section { margin-bottom: 2rem; }
	.search-row { margin-bottom: 1.5rem; }
	.search-form { display: flex; gap: 0.5rem; align-items: flex-end; max-width: 400px; }
	.plugin-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 0.75rem; }
	.local-filter { padding: 0.8rem 1rem; display: flex; flex-wrap: wrap; gap: 0.6rem; align-items: center; }
	.lf-input { flex: 1 1 240px; padding: 0.35rem 0.65rem; border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--bg-primary); color: var(--text-primary); font-size: 0.85rem; }
	.lf-label { display: inline-flex; align-items: center; gap: 0.35rem; font-size: 0.78rem; color: var(--text-muted); }
	.lf-label select { padding: 0.22rem 0.45rem; border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--bg-primary); color: var(--text-primary); font-size: 0.8rem; }
	.lf-chips { display: flex; gap: 0.3rem; flex-wrap: wrap; }
	.lf-chip { background: none; border: 1px solid var(--border); border-radius: 999px; padding: 0.15rem 0.55rem; font-size: 0.7rem; font-family: monospace; color: var(--text-secondary); cursor: pointer; text-transform: capitalize; }
	.lf-chip.active { border-color: var(--accent-cyan); color: var(--accent-cyan); }
	.empty { padding: 1.5rem; text-align: center; color: var(--text-muted); font-size: 0.875rem; }
	.plugin-card { padding: 1rem; display: flex; flex-direction: column; gap: 0.5rem; }
	.plugin-footer { display: flex; justify-content: space-between; align-items: center; }
	.meta { font-size: 0.8125rem; color: var(--text-secondary); margin: 0; }
	.center { display: flex; justify-content: center; padding: 3rem; }
</style>
