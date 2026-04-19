<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Protocols Page
-->
<script lang="ts">
import { onMount } from 'svelte';
import { goto } from '$app/navigation';
import type { Protocol } from '$lib/types/api';
import { entrainmentApi, protocolsApi } from '$lib/api/endpoints';
import Card from '$lib/components/ui/Card.svelte';
import Button from '$lib/components/ui/Button.svelte';
import Input from '$lib/components/ui/Input.svelte';
import Badge from '$lib/components/ui/Badge.svelte';
import Spinner from '$lib/components/ui/Spinner.svelte';
import { standaloneShortcuts } from '$lib/ccw/core/navigation/standalone-map';
import { favorites } from '$lib/stores/favorites.svelte';

	let protocols = $state<Protocol[]>([]);
	let clinicalTypes = $state<string[]>([]);
	let loading = $state(true);
	let search = $state('');
	let categoryFilter = $state('');

	onMount(async () => {
		await Promise.allSettled([
			entrainmentApi.protocols().then(p => { protocols = p; }),
			protocolsApi.types().then(t => { clinicalTypes = t; })
		]);
		loading = false;
	});

	let categories = $derived([...new Set(protocols.map((p) => p.category))].sort());

	let filtered = $derived(() => {
		let result = protocols;
		if (categoryFilter) {
			result = result.filter((p) => p.category === categoryFilter);
		}
		if (search.trim()) {
			const q = search.toLowerCase();
			result = result.filter(
				(p) => p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q)
			);
		}
		return result;
	});

	function formatDuration(s: number) {
		const m = Math.floor(s / 60);
		return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m} min`;
	}

	function startProtocol(id: string) {
		goto(`/app/player?protocol=${id}`);
	}
</script>

<svelte:head>
	<title>Protocols — Fluctara</title>
</svelte:head>

<div class="page">
	<h2>Protocols</h2>
	<p class="subtitle">Browse and start entrainment protocols</p>
	<div class="launcher-strip">
		<a href="/app/player"><Button variant="secondary" size="sm">Player</Button></a>
		<a href="/app/workflows"><Button variant="secondary" size="sm">Workflows</Button></a>
		<a href="/app/audio"><Button variant="secondary" size="sm">Audio Lab</Button></a>
		<a href="/app/brain-health"><Button variant="ghost" size="sm">Brain Health</Button></a>
		<a href="/app/cosmic"><Button variant="ghost" size="sm">Cosmic</Button></a>
		<a href="/app/cgp"><Button variant="ghost" size="sm">CGP</Button></a>
		<a href="/app/crossmodal"><Button variant="ghost" size="sm">Cross-Modal</Button></a>
		<a href="/app/cymatics"><Button variant="ghost" size="sm">Cymatics</Button></a>
	</div>
	<div style="display:flex; gap:0.5rem; flex-wrap:wrap; margin-bottom:1rem;">
		<a href="/app/smart"><Button variant="secondary" size="sm">Smart</Button></a>
		<a href="/app/protocolgen"><Button variant="ghost" size="sm">Protocol Generator</Button></a>
		<a href="/app/studies"><Button variant="ghost" size="sm">Studies</Button></a>
		<a href="/app/therapy"><Button variant="ghost" size="sm">Therapy</Button></a>
		<a href="/app/biometrics"><Button variant="ghost" size="sm">Biometrics</Button></a>
	</div>

	<section class="parity-block">
		<div class="section-head">
			<div>
				<p class="eyebrow">Standalone parity shortcuts</p>
				<h3>Frequencies, modulation, layers, safety</h3>
			</div>
			<p class="section-copy">Standalone labels now resolve into these existing Fluctara surfaces.</p>
		</div>
		<div class="shortcut-grid">
			{#each standaloneShortcuts as shortcut}
				<a href={shortcut.href} class="shortcut-card">
					<div class="shortcut-top">
						<span class="shortcut-icon" aria-hidden="true">{shortcut.icon}</span>
						<Badge>{shortcut.group}</Badge>
					</div>
					<strong>{shortcut.label}</strong>
					<small>{shortcut.labelHint}</small>
					<p>{shortcut.description}</p>
				</a>
			{/each}
		</div>
	</section>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<div class="toolbar">
			<div class="search-wrap">
				<Input
					label=""
					value={search}
					oninput={(e) => (search = (e.target as HTMLInputElement).value)}
					placeholder="Search protocols…"
				/>
			</div>
			<div class="filter-chips" role="group" aria-label="Category filter">
				<button
					class="chip"
					class:active={categoryFilter === ''}
					onclick={() => (categoryFilter = '')}
				>All</button>
				{#each categories as cat}
					<button
						class="chip"
						class:active={categoryFilter === cat}
						onclick={() => (categoryFilter = categoryFilter === cat ? '' : cat)}
					>{cat}</button>
				{/each}
			</div>
		</div>

		{#if filtered().length === 0}
			<Card>
				<div class="empty">
					<p>No protocols match your search.</p>
				</div>
			</Card>
		{:else}
			<div class="protocol-grid" role="list" aria-label="Protocol list">
				{#each filtered() as proto}
					<Card>
						<div class="proto-card" role="listitem">
							<div class="proto-header">
								<h3>{proto.name}</h3>
								<Badge>{proto.category}</Badge>
							</div>
							<div class="proto-meta">
								<span>{formatDuration(proto.duration_s)}</span>
								<span>{proto.phase_count} phases</span>
							</div>
							<div class="proto-actions">
								<Button variant="primary" size="sm" onclick={() => startProtocol(proto.id)}>
									Start
								</Button>
								<Button
									variant="secondary"
									size="sm"
									onclick={() => favorites.toggle(proto.id)}
								>
									{favorites.isFavorite(proto.id) ? 'Unsave' : 'Save'}
								</Button>
							</div>
						</div>
					</Card>
				{/each}
			</div>
		{/if}
	{/if}
</div>

<style>
	.page { max-width: 960px; }
	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 0.25rem; }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; margin-bottom: 1.5rem; }
	h3 { font-size: 0.9375rem; font-weight: 600; }
	.eyebrow {
		font-size: 0.7rem;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--accent-cyan);
	}
	.section-head { display: flex; justify-content: space-between; gap: 1rem; align-items: flex-end; margin-bottom: 0.75rem; }
	.section-copy { color: var(--text-secondary); font-size: 0.875rem; max-width: 28rem; }
	.launcher-strip { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 1rem; }
	.parity-block { margin-bottom: 1.5rem; }
	.shortcut-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
		gap: 0.75rem;
	}
	.shortcut-card {
		padding: 0.95rem;
		border-radius: var(--radius-lg);
		border: 1px solid var(--border);
		background: var(--bg-card);
		color: var(--text-primary);
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		text-decoration: none;
	}
	.shortcut-card:hover { border-color: var(--accent-cyan); text-decoration: none; }
	.shortcut-top { display: flex; justify-content: space-between; gap: 0.5rem; align-items: center; }
	.shortcut-icon { color: var(--accent-cyan); font-size: 1.1rem; }
	.shortcut-card small { color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.06em; }

	.toolbar {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		margin-bottom: 1.5rem;
	}

	.search-wrap { max-width: 320px; }

	.filter-chips {
		display: flex;
		flex-wrap: wrap;
		gap: 0.375rem;
	}

	.chip {
		padding: 0.375rem 0.75rem;
		border-radius: var(--radius-full);
		border: 1px solid var(--border);
		background: transparent;
		color: var(--text-secondary);
		font-size: 0.75rem;
		cursor: pointer;
		text-transform: capitalize;
		transition: all var(--transition-fast);
	}

	.chip:hover { border-color: var(--accent-cyan); color: var(--text-primary); }
	.chip.active {
		border-color: var(--accent-cyan);
		background: color-mix(in srgb, var(--accent-cyan) 15%, transparent);
		color: var(--accent-cyan);
	}

	.protocol-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
		gap: 0.75rem;
	}

	.proto-card {
		padding: 1.25rem;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}

	.proto-header {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: 0.5rem;
	}

	.proto-meta {
		display: flex;
		gap: 1rem;
		font-size: 0.8125rem;
		color: var(--text-muted);
	}

	.proto-actions { margin-top: auto; }

	.empty {
		padding: 3rem;
		text-align: center;
		color: var(--text-muted);
		font-size: 0.875rem;
	}

	.center { display: flex; justify-content: center; padding: 3rem; }

	@media (max-width: 768px) {
		.protocol-grid { grid-template-columns: 1fr; }
	}
</style>
