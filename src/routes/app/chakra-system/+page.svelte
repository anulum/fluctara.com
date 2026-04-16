<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Chakra System
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { atlasApi, cymaticsApi } from '$lib/api/endpoints';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let chakras = $state<Record<string, unknown>[]>([]);
	let loadedChakra = $state<Record<string, unknown> | null>(null);
	let previewData = $state<Record<string, unknown> | null>(null);
	let loading = $state(true);

	onMount(async () => {
		await atlasApi.chakras().then((data) => { chakras = data; }).catch(() => {});
		loading = false;
	});

	async function loadChakra(id: string) {
		try {
			loadedChakra = await atlasApi.chakra(id);
		} catch {
			loadedChakra = null;
		}
	}

	async function previewChakra(id: string) {
		try {
			const layerValue = (loadedChakra?.scpn_layers as number[] | undefined)?.[0] ?? Number(id);
			const layer = Number(layerValue) || 1;
			previewData = await cymaticsApi.scpnLayer(layer);
		} catch {
			previewData = null;
		}
	}
</script>

<svelte:head>
	<title>Chakra System — Fluctara</title>
</svelte:head>

<div class="page">
	<section class="hero">
		<div>
			<p class="eyebrow">Standalone chakra system</p>
			<h1>Atlas chakra mapping</h1>
			<p class="lede">This is the dedicated chakra surface that the standalone app treated as a top-level tab.</p>
			<div style="display:flex; gap:0.5rem; flex-wrap:wrap; margin-top:0.75rem;">
				<a href="/app/atlas"><Button variant="primary">Atlas</Button></a>
				<a href="/app/cymatics"><Button variant="secondary">Cymatics</Button></a>
				<a href="/app/biometrics"><Button variant="ghost">Biometrics</Button></a>
				<a href="/app/cgm"><Button variant="ghost">CGM</Button></a>
				<a href="/app/calibration"><Button variant="ghost">Calibration</Button></a>
			</div>
		</div>
		<div class="hero-actions">
			<a href="/app/atlas"><Button variant="primary">Open atlas</Button></a>
			<a href="/app/cymatics"><Button variant="secondary">Open cymatics</Button></a>
		</div>
	</section>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<section class="grid">
			<Card>
				<div class="panel">
					<p class="eyebrow">Chakras</p>
					<h2>{chakras.length}</h2>
					<p>Loaded from the atlas API.</p>
				</div>
			</Card>
			<Card>
				<div class="panel">
					<p class="eyebrow">Atlas link</p>
					<h2>Live</h2>
					<p>Interactive chakra and meridian data is available in the atlas.</p>
				</div>
			</Card>
		</section>

		<section class="block">
			<h2>Chakras</h2>
			<div class="list">
				{#each chakras as chakra}
					<Card hover={true}>
						<button class="chakra-card" onclick={() => loadChakra(String(chakra.id ?? chakra.chakra_id))}>
							<div class="chakra-head">
								<div>
									<strong>{chakra.name ?? chakra.english ?? chakra.id}</strong>
									<p>{chakra.sanskrit ?? chakra.location ?? ''}</p>
								</div>
								<Badge>{String(chakra.frequency_hz ?? chakra.frequency ?? '')} Hz</Badge>
							</div>
							<div class="meta-row">
								<span>{chakra.element ?? chakra.color ?? 'chakra'}</span>
								<span>{(chakra.scpn_layers as number[] | undefined)?.map((layer) => `L${layer}`).join(', ') ?? 'layer map'}</span>
							</div>
						</button>
					</Card>
				{/each}
			</div>
		</section>

		{#if loadedChakra}
			{@const chakra = loadedChakra}
			<section class="block">
				<h2>Selected chakra</h2>
				<Card>
					<div class="detail">
						<div class="detail-head">
							<strong>{chakra.name ?? chakra.english ?? 'Chakra'}</strong>
							<Button variant="secondary" size="sm" onclick={() => previewChakra(String(chakra.id ?? chakra.chakra_id))}>Preview</Button>
						</div>
						{#each Object.entries(chakra).slice(0, 12) as [key, value]}
							<div class="row">
								<span>{key.replace(/_/g, ' ')}</span>
								<span>{typeof value === 'object' ? JSON.stringify(value).slice(0, 90) : String(value)}</span>
							</div>
						{/each}
					</div>
				</Card>
			</section>
		{/if}

		{#if previewData}
			<section class="block">
				<h2>Preview mapping</h2>
				<Card>
					<div class="detail">
						{#each Object.entries(previewData).slice(0, 10) as [key, value]}
							<div class="row">
								<span>{key.replace(/_/g, ' ')}</span>
								<span>{typeof value === 'object' ? JSON.stringify(value).slice(0, 90) : String(value)}</span>
							</div>
						{/each}
					</div>
				</Card>
			</section>
		{/if}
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
	.list { display: flex; flex-direction: column; gap: 0.5rem; }
	.chakra-card { width: 100%; text-align: left; background: none; border: none; color: var(--text-primary); cursor: pointer; padding: 1rem; display: flex; flex-direction: column; gap: 0.45rem; }
	.chakra-head, .detail-head { display: flex; justify-content: space-between; gap: 1rem; align-items: center; }
	.chakra-head p { margin: 0.2rem 0 0; }
	.meta-row, .row { display: flex; justify-content: space-between; gap: 1rem; font-size: 0.82rem; }
	.meta-row { color: var(--text-muted); }
	.row span:last-child { color: var(--text-secondary); text-align: right; overflow-wrap: anywhere; }
	.detail { padding: 1rem; display: flex; flex-direction: column; gap: 0.35rem; }
	.center { display: flex; justify-content: center; padding: 3rem; }
	@media (max-width: 768px) {
		.hero, .chakra-head, .detail-head, .meta-row, .row { flex-direction: column; align-items: flex-start; }
		.hero-actions { justify-content: flex-start; }
		.row span:last-child { text-align: left; }
	}
</style>
