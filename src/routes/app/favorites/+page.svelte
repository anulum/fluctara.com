<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Favorites Hub
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { entrainmentApi } from '$lib/api/endpoints';
	import type { Protocol } from '$lib/types/api';
	import { favorites } from '$lib/stores/favorites.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let protocols = $state<Protocol[]>([]);
	let loading = $state(true);

	onMount(async () => {
		await entrainmentApi.protocols().then((data) => { protocols = data; }).catch(() => {});
		loading = false;
	});

	function protocolId(protocol: Protocol) {
		return String(protocol.id ?? protocol.name ?? '');
	}

	function protocolName(protocol: Protocol) {
		return String(protocol.name ?? 'Protocol');
	}
</script>

<svelte:head>
	<title>Favorites — Fluctara</title>
</svelte:head>

<div class="page">
	<section class="hero">
		<div>
			<p class="eyebrow">Standalone favorites tab</p>
			<h1>Favorite protocols</h1>
			<p class="lede">This is a persistent launcher list for the sessions and presets you keep returning to.</p>
			<div style="display:flex; gap:0.5rem; flex-wrap:wrap; margin-top:0.75rem;">
				<a href="/app/protocols"><Button variant="primary">Protocols</Button></a>
				<a href="/app/player"><Button variant="secondary">Player</Button></a>
				<a href="/app/presets"><Button variant="ghost">Presets</Button></a>
				<a href="/app/protocolgen"><Button variant="ghost">Protocol Gen</Button></a>
				<a href="/app/ai"><Button variant="ghost">AI Coach</Button></a>
				<a href="/app/marketplace-browse"><Button variant="ghost">Marketplace</Button></a>
				<a href="/app/smart"><Button variant="ghost">Smart</Button></a>
			</div>
		</div>
		<div class="hero-actions">
			<a href="/app/protocols"><Button variant="primary">Open protocols</Button></a>
			<a href="/app/player"><Button variant="secondary">Open player</Button></a>
		</div>
	</section>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<section class="grid">
			<Card>
				<div class="panel">
					<p class="eyebrow">Saved IDs</p>
					<h2>{favorites.ids.length}</h2>
					<p>Persistent favorites stored locally for quick launch.</p>
				</div>
			</Card>
			<Card>
				<div class="panel">
					<p class="eyebrow">Library</p>
					<h2>{protocols.length}</h2>
					<p>Available protocols from the backend library.</p>
				</div>
			</Card>
		</section>

		<section class="block">
			<div class="section-head">
				<h2>Favorite launchers</h2>
				<Button variant="ghost" size="sm" onclick={() => favorites.reset()} disabled={favorites.ids.length === 0}>Clear all</Button>
			</div>
			{#if favorites.ids.length > 0}
				<div class="list">
					{#each favorites.ids as id}
						{@const protocol = protocols.find((item) => protocolId(item) === id)}
						<Card hover={true}>
							<div class="fav-card">
								<div class="fav-head">
									<div>
										<strong>{protocol ? protocolName(protocol) : id}</strong>
							<p>{protocol?.category ?? 'Saved launcher'}</p>
									</div>
									<Badge>{protocol ? String(protocol.category ?? 'protocol') : 'saved'}</Badge>
								</div>
								<div class="fav-actions">
									<a href={protocol ? `/app/player?protocol=${encodeURIComponent(id)}` : '/app/player'}><Button variant="primary" size="sm">Launch</Button></a>
									<Button variant="secondary" size="sm" onclick={() => favorites.remove(id)}>Remove</Button>
								</div>
							</div>
						</Card>
					{/each}
				</div>
			{:else}
				<Card><div class="empty">No favorites saved yet. Add one from Protocols.</div></Card>
			{/if}
		</section>

		<section class="block">
			<h2>Protocol library</h2>
			<div class="list">
				{#each protocols.slice(0, 12) as protocol}
					<Card hover={true}>
						<div class="library-row">
							<div>
								<strong>{protocolName(protocol)}</strong>
							<p>{protocol.category ?? ''}</p>
							</div>
							<div class="library-actions">
								<Badge>{String(protocol.duration_s ?? 0)}s</Badge>
								<Button variant="ghost" size="sm" onclick={() => favorites.toggle(protocolId(protocol))}>
									{favorites.isFavorite(protocolId(protocol)) ? 'Unsave' : 'Save'}
								</Button>
							</div>
						</div>
					</Card>
				{/each}
			</div>
		</section>
	{/if}
</div>

<style>
	.page { display: flex; flex-direction: column; gap: 1.25rem; max-width: 1000px; }
	.hero { padding: 1.5rem; border-radius: 1.35rem; border: 1px solid rgba(0, 212, 255, 0.16); background: linear-gradient(180deg, rgba(20, 26, 46, 0.92), rgba(10, 14, 26, 0.86)); display: flex; justify-content: space-between; gap: 1rem; }
	.eyebrow { font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.08em; color: var(--accent-cyan); }
	h1 { font-size: clamp(2rem, 4vw, 2.6rem); line-height: 1.05; margin-top: 0.3rem; }
	h2 { font-size: 1.05rem; margin-bottom: 0.5rem; }
	.lede, p { color: var(--text-muted); line-height: 1.5; }
	.hero-actions { display: flex; flex-wrap: wrap; gap: 0.6rem; align-items: flex-start; justify-content: flex-end; }
	.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 0.75rem; }
	.panel { padding: 1rem; }
	.block { display: flex; flex-direction: column; gap: 0.75rem; }
	.section-head { display: flex; justify-content: space-between; align-items: center; gap: 1rem; }
	.list { display: flex; flex-direction: column; gap: 0.5rem; }
	.fav-card, .library-row { padding: 1rem; }
	.fav-head, .library-row { display: flex; justify-content: space-between; gap: 1rem; align-items: center; }
	.fav-head p, .library-row p { margin: 0.25rem 0 0; }
	.fav-actions, .library-actions { display: flex; gap: 0.5rem; align-items: center; }
	.empty { padding: 2rem; text-align: center; color: var(--text-muted); }
	.center { display: flex; justify-content: center; padding: 3rem; }
	@media (max-width: 768px) {
		.hero, .fav-head, .library-row, .section-head { flex-direction: column; align-items: flex-start; }
		.hero-actions { justify-content: flex-start; }
	}
</style>
