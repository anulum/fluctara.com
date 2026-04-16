<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Protocol Generator (goal select, generate, blueprints, templates)
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { auth } from '$lib/stores/auth.svelte';
	import { protocolGenApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let goals = $state<Record<string, unknown>[]>([]);
	let templates = $state<Record<string, unknown>[]>([]);
	let blueprints = $state<Record<string, unknown>[]>([]);
	let recommendations = $state<Record<string, unknown>[]>([]);
	let efficacyResult = $state<Record<string, unknown> | null>(null);
	let selectedBlueprint = $state<Record<string, unknown> | null>(null);
	let loading = $state(true);
	let selectedGoal = $state('');
	let generating = $state(false);
	const relatedStations = [
		{ href: '/app/ai', label: 'AI Coach' },
		{ href: '/app/ai-gen', label: 'AI Generator' },
		{ href: '/app/presets', label: 'Presets' },
		{ href: '/app/marketplace-browse', label: 'Marketplace' },
		{ href: '/app/protocols', label: 'Protocols' },
		{ href: '/app/smart', label: 'Smart' },
		{ href: '/app/studies', label: 'Studies' },
		{ href: '/app/therapy', label: 'Therapy' },
		{ href: '/app/biometrics', label: 'Biometrics' },
		{ href: '/app/docs', label: 'Docs' }
	];

	onMount(async () => {
		const userId = auth.user?.id;
		await Promise.allSettled([
			protocolGenApi.goals().then(g => {
				const d = g as unknown as Record<string, unknown>;
				goals = (d.goals ?? g) as Record<string, unknown>[];
				if (goals.length > 0) selectedGoal = String(goals[0].id ?? goals[0].name ?? goals[0]);
			}),
			protocolGenApi.templates().then(t => {
				const d = t as unknown as Record<string, unknown>;
				templates = (d.templates ?? t) as Record<string, unknown>[];
			}),
			protocolGenApi.blueprints().then(b => {
				const d = b as unknown as Record<string, unknown>;
				blueprints = (d.blueprints ?? b) as Record<string, unknown>[];
			}),
			userId ? protocolGenApi.recommendations(userId).then(r => {
				const d = r as unknown as Record<string, unknown>;
				recommendations = (d.recommendations ?? r) as Record<string, unknown>[];
			}) : Promise.resolve(),
		]);
		loading = false;
	});

	async function generateProtocol() {
		if (!selectedGoal) return;
		generating = true;
		try {
			efficacyResult = await protocolGenApi.efficacy(selectedGoal);
			addToast(`Protocol generated for ${selectedGoal}`, 'success');
			// Refresh blueprints
			const b = await protocolGenApi.blueprints();
			const d = b as unknown as Record<string, unknown>;
			blueprints = (d.blueprints ?? b) as Record<string, unknown>[];
		} catch { addToast('Generation failed', 'error'); }
		generating = false;
	}

	async function viewBlueprint(blueprintId: string) {
		try {
			selectedBlueprint = await protocolGenApi.blueprint(blueprintId);
			addToast('Blueprint loaded', 'success');
		} catch { addToast('Blueprint unavailable', 'error'); }
	}
</script>

<svelte:head><title>Protocol Generator — Fluctara</title></svelte:head>

<TierGate required="pro">
<div class="page">
	<h2>Protocol Generator</h2>
	<p class="subtitle">AI-powered custom protocol generation from goals and biometric data</p>
	<div class="header-actions">
		{#each relatedStations as station}
			<a href={station.href}><Button variant={station.label === 'Protocols' ? 'secondary' : 'ghost'} size="sm">{station.label}</Button></a>
		{/each}
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<!-- Generate -->
		<Card>
			<div class="gen-panel">
				<h3>Generate Protocol</h3>
				<div class="gen-row">
					<label for="goal">Goal:</label>
					<select id="goal" bind:value={selectedGoal}>
						{#each goals as g}
							<option value={String(g.id ?? g.name ?? g)}>{String(g.name ?? g.id ?? g)}</option>
						{/each}
					</select>
					<Button variant="primary" size="sm" onclick={generateProtocol} loading={generating}>Generate</Button>
				</div>
			</div>
		</Card>

		<!-- Efficacy result -->
		{#if efficacyResult}
			<Card>
				<div class="gen-panel">
					<h3>Efficacy Analysis — {selectedGoal}</h3>
					{#each Object.entries(efficacyResult).filter(([k]) => !k.startsWith('_')).slice(0, 8) as [key, val]}
						<div class="kv-row">
							<span class="kv-key">{key.replace(/_/g, ' ')}</span>
							<span class="kv-val">{typeof val === 'number' ? (val as number).toFixed(3) : String(val)}</span>
						</div>
					{/each}
				</div>
			</Card>
		{/if}

		<!-- Blueprint detail -->
		{#if selectedBlueprint}
			<Card>
				<div class="gen-panel">
					<h3>{selectedBlueprint.name ?? 'Blueprint Detail'}</h3>
					{#each Object.entries(selectedBlueprint).filter(([k]) => k !== 'name' && !k.startsWith('_')).slice(0, 10) as [key, val]}
						<div class="kv-row">
							<span class="kv-key">{key.replace(/_/g, ' ')}</span>
							<span class="kv-val">{typeof val === 'number' ? (val as number).toFixed(3) : typeof val === 'object' ? JSON.stringify(val).slice(0, 60) : String(val)}</span>
						</div>
					{/each}
				</div>
			</Card>
		{/if}

		<div class="grid-2">
			<!-- Blueprints -->
			<section>
				<h3>Blueprints ({blueprints.length})</h3>
				{#if blueprints.length > 0}
					{#each blueprints as bp}
						<Card hover>
							<button class="bp-card" onclick={() => viewBlueprint(String(bp.blueprint_id ?? bp.id))}>
								<strong>{bp.name ?? bp.blueprint_id ?? '—'}</strong>
								<p class="meta">{bp.goal ?? bp.description ?? ''}</p>
								<Badge variant={bp.status === 'ready' ? 'success' : 'info'}>{String(bp.status ?? 'draft')}</Badge>
							</button>
						</Card>
					{/each}
				{:else}
					<p class="empty">No blueprints yet. Generate one above.</p>
				{/if}
			</section>

			<!-- Templates + Recommendations -->
			<section>
				{#if recommendations.length > 0}
					<h3>Recommendations</h3>
					{#each recommendations.slice(0, 5) as rec}
						<Card>
							<div class="rec-card">
								<strong>{rec.protocol_id ?? rec.name ?? 'Recommendation'}</strong>
								<p class="meta">{rec.reason ?? rec.description ?? ''}</p>
							</div>
						</Card>
					{/each}
				{/if}

				{#if templates.length > 0}
					<h3 class="mt">Templates</h3>
					{#each templates as tpl}
						<Card>
							<div class="rec-card">
								<strong>{tpl.name ?? tpl.template_id ?? '—'}</strong>
								<p class="meta">{tpl.description ?? ''}</p>
							</div>
						</Card>
					{/each}
				{/if}
			</section>
		</div>
	{/if}
</div>
</TierGate>

<style>
	.page { max-width: 960px; }
	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 0.25rem; }
	h3 { font-size: 1rem; font-weight: 600; margin-bottom: 0.75rem; }
	.mt { margin-top: 1.5rem; }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; margin-bottom: 1.5rem; }
	.header-actions { display: flex; gap: 0.5rem; flex-wrap: wrap; margin-bottom: 1rem; }
	section { margin-bottom: 2rem; }
	.grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
	.gen-panel { padding: 1.25rem; margin-bottom: 1rem; }
	.gen-row { display: flex; align-items: center; gap: 0.75rem; }
	.gen-row label { font-size: 0.8125rem; color: var(--text-secondary); }
	.gen-row select { flex: 1; padding: 0.375rem 0.5rem; border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--bg-primary); color: var(--text-primary); font-size: 0.875rem; text-transform: capitalize; }
	.bp-card { padding: 0.75rem; width: 100%; text-align: left; background: none; border: none; cursor: pointer; font: inherit; color: var(--text-primary); display: flex; flex-direction: column; gap: 0.375rem; }
	.rec-card { padding: 0.75rem; }
	.rec-card strong { font-size: 0.875rem; text-transform: capitalize; }
	.meta { font-size: 0.8125rem; color: var(--text-secondary); margin: 0.125rem 0 0; }
	.kv-row { display: flex; justify-content: space-between; font-size: 0.8125rem; text-transform: capitalize; padding: 0.125rem 0; }
	.kv-key { color: var(--text-muted); }
	.kv-val { font-weight: 600; font-family: monospace; max-width: 250px; overflow: hidden; text-overflow: ellipsis; }
	.empty { color: var(--text-muted); font-size: 0.875rem; text-align: center; padding: 1rem; }
	.center { display: flex; justify-content: center; padding: 3rem; }
	@media (max-width: 768px) { .grid-2 { grid-template-columns: 1fr; } }
</style>
