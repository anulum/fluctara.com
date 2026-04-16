<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Presets (browse, search, select, load into player)
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { presetsApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let userPresets = $state<Record<string, unknown>[]>([]);
	let builtinPresets = $state<Record<string, unknown>[]>([]);
	let searchResults = $state<Record<string, unknown>[] | null>(null);
	let searchQuery = $state('');
	let selectedPreset = $state<Record<string, unknown> | null>(null);
	let loading = $state(true);
	const relatedStations = [
		{ href: '/app/player', label: 'Player' },
		{ href: '/app/protocols', label: 'Protocols' },
		{ href: '/app/protocolgen', label: 'Protocol Generator' },
		{ href: '/app/ai', label: 'AI Coach' },
		{ href: '/app/marketplace-browse', label: 'Marketplace' },
		{ href: '/app/smart', label: 'Smart' }
	];

	onMount(async () => {
		await Promise.allSettled([
			presetsApi.list().then(p => {
				const d = p as unknown as Record<string, unknown>;
				userPresets = (d.presets ?? p) as Record<string, unknown>[];
			}),
			presetsApi.builtin().then(b => {
				const d = b as unknown as Record<string, unknown>;
				builtinPresets = Object.values(d.presets ?? d ?? {}) as Record<string, unknown>[];
			}),
		]);
		loading = false;
	});

	async function searchPresets() {
		if (!searchQuery.trim()) { searchResults = null; return; }
		try {
			const r = await presetsApi.search(searchQuery.trim());
			const d = r as unknown as Record<string, unknown>;
			searchResults = (d.presets ?? d.results ?? r) as Record<string, unknown>[];
		} catch { addToast('Search failed', 'error'); }
	}

	async function selectPreset(presetId: string) {
		try {
			selectedPreset = await presetsApi.get(presetId);
		} catch { addToast('Failed to load preset', 'error'); }
	}

	function closePreset() { selectedPreset = null; }

	function loadInPlayer() {
		if (selectedPreset) {
			addToast(`Preset loaded — go to Player to start`, 'success');
		}
	}
</script>

<svelte:head><title>Presets — Fluctara</title></svelte:head>

<div class="page">
	<h2>Presets</h2>
	<p class="subtitle">Browse and load session configurations — built-in and custom</p>
	<div class="header-actions">
		{#each relatedStations as station}
			<a href={station.href}><Button variant="ghost" size="sm">{station.label}</Button></a>
		{/each}
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<!-- Search -->
		<div class="search-row">
			<form class="search-form" onsubmit={(e) => { e.preventDefault(); searchPresets(); }}>
				<Input label="" placeholder="Search presets…" bind:value={searchQuery} />
				<Button variant="primary" size="sm">Search</Button>
			</form>
		</div>

		<!-- Selected preset detail -->
		{#if selectedPreset}
			<Card>
				<div class="preset-detail">
					<div class="detail-header">
						<h3>{selectedPreset.name ?? selectedPreset.preset_id ?? 'Preset'}</h3>
						<button class="close-btn" onclick={closePreset}>×</button>
					</div>
					{#each Object.entries(selectedPreset).filter(([k]) => k !== 'preset_id' && k !== 'id').slice(0, 10) as [key, val]}
						<div class="kv-row">
							<span class="kv-key">{key.replace(/_/g, ' ')}</span>
							<span class="kv-val">{typeof val === 'number' ? val.toFixed(2) : typeof val === 'object' ? JSON.stringify(val).slice(0, 60) : String(val)}</span>
						</div>
					{/each}
					<Button variant="primary" size="sm" onclick={loadInPlayer}>Load in Player</Button>
				</div>
			</Card>
		{/if}

		<!-- Search results -->
		{#if searchResults}
			<section>
				<h3>Results ({searchResults.length})</h3>
				<div class="preset-grid">
					{#each searchResults as preset}
						<Card hover>
							<button class="preset-card" onclick={() => selectPreset(String(preset.preset_id ?? preset.id ?? preset.name))}>
								<strong>{preset.name ?? preset.preset_id ?? '—'}</strong>
								<p class="meta">{preset.category ?? preset.description ?? ''}</p>
							</button>
						</Card>
					{/each}
				</div>
			</section>
		{:else}
			<!-- Built-in presets -->
			{#if builtinPresets.length > 0}
				<section>
					<h3>Built-in ({builtinPresets.length})</h3>
					<div class="preset-grid">
						{#each builtinPresets as preset}
							<Card hover>
								<button class="preset-card" onclick={() => selectPreset(String(preset.preset_id ?? preset.id ?? preset.name))}>
									<strong>{preset.name ?? preset.preset_id ?? '—'}</strong>
									<p class="meta">{preset.category ?? ''}</p>
									<Badge>Built-in</Badge>
								</button>
							</Card>
						{/each}
					</div>
				</section>
			{/if}

			<!-- User presets -->
			{#if userPresets.length > 0}
				<section>
					<h3>My Presets ({userPresets.length})</h3>
					<div class="preset-grid">
						{#each userPresets as preset}
							<Card hover>
								<button class="preset-card" onclick={() => selectPreset(String(preset.preset_id ?? preset.id ?? preset.name))}>
									<strong>{preset.name ?? preset.preset_id ?? '—'}</strong>
									<p class="meta">{preset.category ?? ''}</p>
								</button>
							</Card>
						{/each}
					</div>
				</section>
			{/if}
		{/if}
	{/if}
</div>

<style>
	.page { max-width: 960px; }
	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 0.25rem; }
	h3 { font-size: 1rem; font-weight: 600; margin-bottom: 0.75rem; }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; margin-bottom: 1.5rem; }
	.header-actions { display: flex; gap: 0.5rem; flex-wrap: wrap; margin-bottom: 1rem; }
	section { margin-bottom: 2rem; }
	.search-row { margin-bottom: 1.5rem; }
	.search-form { display: flex; gap: 0.5rem; align-items: flex-end; max-width: 400px; }
	.preset-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 0.75rem; }
	.preset-card { padding: 0.75rem; width: 100%; text-align: left; background: none; border: none; cursor: pointer; font: inherit; color: var(--text-primary); display: flex; flex-direction: column; gap: 0.375rem; }
	.preset-detail { padding: 1.5rem; margin-bottom: 1rem; }
	.detail-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.75rem; }
	.detail-header h3 { margin: 0; }
	.close-btn { background: none; border: none; color: var(--text-muted); cursor: pointer; font-size: 1.25rem; }
	.kv-row { display: flex; justify-content: space-between; font-size: 0.8125rem; text-transform: capitalize; padding: 0.125rem 0; }
	.kv-key { color: var(--text-muted); }
	.kv-val { font-weight: 600; font-family: monospace; font-size: 0.8125rem; max-width: 60%; text-align: right; }
	.meta { font-size: 0.8125rem; color: var(--text-secondary); margin: 0; text-transform: capitalize; }
	.center { display: flex; justify-content: center; padding: 3rem; }
</style>
