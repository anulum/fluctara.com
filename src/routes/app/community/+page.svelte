<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Community Page
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { communityApi, knowledgeApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let protocols = $state<Record<string, unknown>[]>([]);
	let activeSessions = $state<Record<string, unknown>[]>([]);
	let challenges = $state<Record<string, unknown>[]>([]);
	let experts = $state<Record<string, unknown>[]>([]);
	let loading = $state(true);

	let kbCategories = $state<Record<string, unknown>[]>([]);
	let kbSearch = $state('');
	let kbSearchResults = $state<Record<string, unknown>[] | null>(null);
	let kbSearching = $state(false);
	let selectedEntry = $state<Record<string, unknown> | null>(null);
	const relatedStations = [
		{ href: '/app/group', label: 'Group' },
		{ href: '/app/messages', label: 'Messages' },
		{ href: '/app/sessions', label: 'Sessions' },
		{ href: '/app/research-collab', label: 'Research Collab' },
		{ href: '/app/export', label: 'Export' },
		{ href: '/app/enterprise', label: 'Enterprise' },
		{ href: '/app/partners', label: 'Partners' }
	];

	onMount(async () => {
		await Promise.allSettled([
			communityApi.browseProtocols({ limit: 12 }).then(p => { protocols = p; }),
			communityApi.activeSessions().then(s => { activeSessions = s; }),
			communityApi.challenges().then(c => { challenges = c; }),
			communityApi.experts().then(e => { experts = e; }),
			knowledgeApi.categories().then(c => { kbCategories = c; })
		]);
		loading = false;
	});

	async function searchKnowledge() {
		if (!kbSearch.trim()) {
			kbSearchResults = null;
			return;
		}
		kbSearching = true;
		try {
			kbSearchResults = await knowledgeApi.search(kbSearch.trim());
		} catch { addToast('Search failed', 'error'); }
		kbSearching = false;
	}

	async function openEntry(entryId: string) {
		try {
			selectedEntry = await knowledgeApi.entry(entryId);
		} catch { addToast('Failed to load entry', 'error'); }
	}

	function closeEntry() {
		selectedEntry = null;
	}
</script>

<svelte:head><title>Community — Fluctara</title></svelte:head>

<TierGate required="premium">
<div class="page">
	<h2>Community</h2>
	<p class="subtitle">Protocol marketplace, group sessions, challenges, and expert network</p>
	<div class="quick-links">
		<a href="/app/group"><Button variant="secondary">Open Group</Button></a>
		{#each relatedStations as station}
			<a href={station.href}><Button variant="ghost">Open {station.label}</Button></a>
		{/each}
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		{#if activeSessions.length > 0}
			<section>
				<h3>Live Group Sessions</h3>
				<div class="session-grid">
					{#each activeSessions as s}
						<Card hover>
							<div class="session-card">
								<div class="session-header">
									<strong>{s.protocol_id ?? 'Session'}</strong>
									<Badge variant="success">Live</Badge>
								</div>
								<p class="meta">{s.participant_count ?? 0} participants</p>
								<a href="/app/group"><Button variant="primary" size="sm">Join</Button></a>
							</div>
						</Card>
					{/each}
				</div>
			</section>
		{/if}

		<section>
			<h3>Protocol Marketplace</h3>
			<div class="protocol-grid">
				{#each protocols as proto}
					<Card hover>
						<div class="proto-card">
							<strong>{proto.name ?? proto.protocol_id}</strong>
							<p class="meta">{proto.creator_id ?? 'Community'} · {proto.download_count ?? 0} downloads</p>
							<div class="proto-footer">
								<Badge>{proto.visibility ?? 'public'}</Badge>
								<span class="rating">{proto.avg_rating ? `${Number(proto.avg_rating).toFixed(1)} ★` : '—'}</span>
							</div>
						</div>
					</Card>
				{/each}
				{#if protocols.length === 0}
					<Card><div class="empty">No shared protocols yet.</div></Card>
				{/if}
			</div>
		</section>

		{#if challenges.length > 0}
			<section>
				<h3>Active Challenges</h3>
				<div class="challenge-grid">
					{#each challenges as ch}
						<Card hover>
							<div class="challenge-card">
								<strong>{ch.title ?? ch.challenge_type}</strong>
								<p class="meta">{ch.participant_count ?? 0} joined · ends {ch.end_date ?? '—'}</p>
								<Badge variant="warning">{ch.challenge_type ?? 'challenge'}</Badge>
							</div>
						</Card>
					{/each}
				</div>
			</section>
		{/if}

		{#if experts.length > 0}
			<section>
				<h3>Expert Network</h3>
				<div class="expert-grid">
					{#each experts as ex}
						<Card>
							<div class="expert-card">
								<strong>{ex.display_name ?? ex.user_id}</strong>
								<p class="meta">{ex.specialisation ?? ''}</p>
							</div>
						</Card>
					{/each}
				</div>
			</section>
		{/if}

		<section>
			<h3>Knowledge Base</h3>
			<div class="kb-search">
				<form class="kb-search-form" onsubmit={(e) => { e.preventDefault(); searchKnowledge(); }}>
					<Input label="" placeholder="Search articles…" bind:value={kbSearch} />
					<Button variant="primary" size="sm" loading={kbSearching}>Search</Button>
				</form>
			</div>

			{#if selectedEntry}
				<Card>
					<div class="article-detail">
						<div class="article-detail-header">
							<h4>{selectedEntry.title ?? selectedEntry.key ?? 'Entry'}</h4>
							<button class="close-btn" onclick={closeEntry}>Close</button>
						</div>
						<div class="article-body">
							{selectedEntry.content ?? selectedEntry.body ?? selectedEntry.summary ?? ''}
						</div>
						{#if selectedEntry.tags}
							<div class="article-tags">
								{#each (selectedEntry.tags as string[]) as tag}
									<Badge>{tag}</Badge>
								{/each}
							</div>
						{/if}
					</div>
				</Card>
			{:else}
				<div class="kb-grid">
					{#each (kbSearchResults ?? kbCategories).slice(0, 12) as entry}
						<Card hover>
							<button class="kb-card" onclick={() => openEntry((entry.id ?? entry.entry_id ?? entry.key) as string)}>
								<strong>{entry.title ?? entry.name ?? entry.key ?? 'Untitled'}</strong>
								<p class="meta">{entry.summary ?? entry.description ?? ''}</p>
							</button>
						</Card>
					{/each}
					{#if (kbSearchResults ?? kbCategories).length === 0}
						<Card><div class="empty">{kbSearchResults ? 'No results found.' : 'No entries yet.'}</div></Card>
					{/if}
				</div>
			{/if}
		</section>
	{/if}
</div>
</TierGate>

<style>
	.page { max-width: 960px; }
	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 0.25rem; }
	h3 { font-size: 1rem; font-weight: 600; margin-bottom: 0.75rem; }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; margin-bottom: 1.5rem; }
	.quick-links { display: flex; gap: 0.5rem; flex-wrap: wrap; margin-bottom: 1.25rem; }
	section { margin-bottom: 2rem; }
	.session-grid, .protocol-grid, .challenge-grid, .expert-grid {
		display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 0.75rem;
	}
	.session-card, .proto-card, .challenge-card, .expert-card { padding: 1rem; display: flex; flex-direction: column; gap: 0.5rem; }
	.session-header { display: flex; justify-content: space-between; align-items: center; }
	.proto-footer { display: flex; justify-content: space-between; align-items: center; }
	.rating { font-size: 0.875rem; color: var(--accent-amber); }
	.meta { font-size: 0.8125rem; color: var(--text-secondary); margin: 0; }
	.empty { padding: 2rem; text-align: center; color: var(--text-muted); font-size: 0.875rem; }
	.center { display: flex; justify-content: center; padding: 3rem; }
	@media (max-width: 768px) {
		.quick-links { justify-content: flex-start; }
	}

	.kb-search { margin-bottom: 1rem; }
	.kb-search-form { display: flex; gap: 0.5rem; align-items: flex-end; max-width: 400px; }
	.kb-grid {
		display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 0.75rem;
	}
	.kb-card {
		padding: 1rem; display: flex; flex-direction: column; gap: 0.375rem;
		background: none; border: none; text-align: left; cursor: pointer; width: 100%;
		color: var(--text-primary); font: inherit;
	}
	.article-detail { padding: 1.25rem; }
	.article-detail-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 1rem; }
	.article-detail h4 { margin: 0; font-size: 1.125rem; }
	.close-btn {
		background: none; border: none; color: var(--text-muted); cursor: pointer;
		font-size: 0.8125rem; padding: 0.25rem;
	}
	.close-btn:hover { color: var(--text-primary); }
	.article-body { font-size: 0.875rem; color: var(--text-secondary); line-height: 1.6; white-space: pre-wrap; }
	.article-tags { display: flex; gap: 0.375rem; margin-top: 1rem; flex-wrap: wrap; }
</style>
