<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — AI Generator Studio
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { auth } from '$lib/stores/auth.svelte';
	import { addToast } from '$lib/stores/toast.svelte';
	import { advancedAiApi, protocolGenApi } from '$lib/api/endpoints';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import { intelligenceFamilyLinks } from '$lib/ccw/core/navigation/families';

	type Entity = Record<string, unknown>;

	let loading = $state(true);
	let generating = $state(false);
	let recommending = $state(false);
	let goals = $state<Entity[]>([]);
	let templates = $state<Entity[]>([]);
	let blueprints = $state<Entity[]>([]);
	let outcomes = $state<Entity[]>([]);
	let protocolRecommendations = $state<Entity[]>([]);
	let aiRecommendations = $state<Entity[]>([]);
	let selectedGoal = $state('');
	let contextJson = $state('{"goal":"relaxation","mode":"personalised"}');
	let recommendationGoal = $state('relaxation');
	let biometricJson = $state('{"heart_rate":72,"hrv":48,"coherence":0.84}');
	let generationResult = $state<Entity | null>(null);
	let selectedBlueprint = $state<Entity | null>(null);
	let statusMessage = $state('Ready');

	function detail(errorLike: unknown): string {
		return errorLike instanceof Error ? errorLike.message : 'AI generator request failed';
	}

	function entityId(entity: Entity | null | undefined): string {
		return String(entity?.id ?? entity?.blueprint_id ?? entity?.template_id ?? entity?.name ?? '');
	}

	function entityTitle(entity: Entity): string {
		return String(entity.name ?? entity.title ?? entity.blueprint_id ?? entity.template_id ?? 'Item');
	}

	function entityMeta(entity: Entity): string {
		const pieces = [
			entity.goal,
			entity.status,
			entity.description,
			entity.reason
		].filter(Boolean);
		return pieces.map((piece) => String(piece)).join(' • ');
	}

	function parseJson(value: string): Record<string, unknown> {
		try {
			const parsed = JSON.parse(value);
			return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
		} catch {
			return { raw: value };
		}
	}

	async function loadAll() {
		const userId = auth.user?.id;
		try {
			await Promise.allSettled([
				protocolGenApi.goals().then((data) => {
					const payload = data as unknown as { goals?: Entity[] };
					goals = payload.goals ?? data;
					if (!selectedGoal && goals.length > 0) {
						selectedGoal = String(goals[0].id ?? goals[0].name ?? '');
					}
				}),
				protocolGenApi.templates().then((data) => {
					const payload = data as unknown as { templates?: Entity[] };
					templates = payload.templates ?? data;
				}),
				protocolGenApi.blueprints().then((data) => {
					const payload = data as unknown as { blueprints?: Entity[] };
					blueprints = payload.blueprints ?? data;
				}),
				protocolGenApi.outcomes().then((data) => {
					const payload = data as unknown as { outcomes?: Entity[] };
					outcomes = payload.outcomes ?? data;
				}),
				userId ? protocolGenApi.recommendations(userId).then((data) => {
					const payload = data as unknown as { recommendations?: Entity[] };
					protocolRecommendations = payload.recommendations ?? data;
				}) : Promise.resolve(),
				userId ? advancedAiApi.recommend({ user_id: userId, goal: recommendationGoal, biometric_state: parseJson(biometricJson) })
					.then((data) => {
						const payload = data as unknown as { recommendations?: Entity[] };
						aiRecommendations = payload.recommendations ?? [data];
					}) : Promise.resolve()
			]);
		} finally {
			loading = false;
		}
	}

	onMount(loadAll);

	async function generateProtocol() {
		if (!selectedGoal) {
			addToast('Choose a goal first', 'error');
			return;
		}
		generating = true;
		try {
			generationResult = await advancedAiApi.generateProtocol({
				user_id: auth.user?.id,
				goal: selectedGoal,
				context: parseJson(contextJson)
			});
			statusMessage = `Generated protocol for ${selectedGoal}`;
			addToast(statusMessage, 'success');
		} catch (errorLike) {
			addToast(detail(errorLike), 'error');
		} finally {
			generating = false;
		}
	}

	async function loadBlueprint(blueprint: Entity) {
		try {
			selectedBlueprint = blueprint;
			statusMessage = `Loaded blueprint ${entityTitle(blueprint)}`;
			addToast(statusMessage, 'success');
		} catch (errorLike) {
			addToast(detail(errorLike), 'error');
		}
	}

	async function refreshRecommendations() {
		const userId = auth.user?.id;
		if (!userId) return;
		recommending = true;
		try {
			const [protocolData, aiData] = await Promise.all([
				protocolGenApi.recommendations(userId),
				advancedAiApi.recommend({ user_id: userId, goal: recommendationGoal, biometric_state: parseJson(biometricJson) })
			]);
			protocolRecommendations = protocolData;
			const payload = aiData as unknown as { recommendations?: Entity[] };
			aiRecommendations = payload.recommendations ?? [aiData];
			statusMessage = 'Recommendations refreshed';
			addToast(statusMessage, 'success');
		} catch (errorLike) {
			addToast(detail(errorLike), 'error');
		} finally {
			recommending = false;
		}
	}
</script>

<svelte:head>
	<title>AI Generator — Fluctara</title>
</svelte:head>

<TierGate required="pro">
	<div class="page">
		<section class="hero">
			<div>
				<p class="eyebrow">AI generator</p>
				<h1>AI Generator Studio</h1>
				<p class="lede">
					Generate protocols, inspect blueprints and templates, and compare AI recommendations against the
					current biometric context.
				</p>
				<div class="hero-links">
					{#each intelligenceFamilyLinks as station}
						<a href={station.href}><Button variant="ghost" size="sm">{station.label}</Button></a>
					{/each}
					<a href="/app/protocolgen"><Button variant="ghost" size="sm">Protocol Generator</Button></a>
					<a href="/app/presets"><Button variant="ghost" size="sm">Presets</Button></a>
					<a href="/app/protocols"><Button variant="ghost" size="sm">Protocols</Button></a>
					<a href="/app/studies"><Button variant="ghost" size="sm">Studies</Button></a>
					<a href="/app/therapy"><Button variant="ghost" size="sm">Therapy</Button></a>
					<a href="/app/biometrics"><Button variant="ghost" size="sm">Biometrics</Button></a>
					<a href="/app/reporting"><Button variant="ghost" size="sm">Reporting</Button></a>
					<a href="/app/research"><Button variant="ghost" size="sm">Research</Button></a>
					<a href="/app/docs"><Button variant="ghost" size="sm">Docs</Button></a>
				</div>
			</div>
			<div class="hero-actions">
				<Badge variant={generationResult ? 'success' : 'default'}>{statusMessage}</Badge>
				<Button variant="secondary" onclick={refreshRecommendations} loading={recommending}>Refresh recommendations</Button>
				<Button variant="primary" onclick={generateProtocol} loading={generating}>Generate protocol</Button>
			</div>
		</section>

		{#if loading}
			<div class="center"><Spinner /></div>
		{:else}
			<section class="stats">
				<Card><div class="metric"><p class="eyebrow">Goals</p><h2>{goals.length}</h2></div></Card>
				<Card><div class="metric"><p class="eyebrow">Blueprints</p><h2>{blueprints.length}</h2></div></Card>
				<Card><div class="metric"><p class="eyebrow">Templates</p><h2>{templates.length}</h2></div></Card>
				<Card><div class="metric"><p class="eyebrow">Outcomes</p><h2>{outcomes.length}</h2></div></Card>
			</section>

			<section class="grid">
				<Card>
					<div class="panel">
						<h2>Generate</h2>
						<label>
							<span>Goal</span>
							<select bind:value={selectedGoal}>
								{#each goals as goal}
									<option value={String(goal.id ?? goal.name ?? '')}>{entityTitle(goal)}</option>
								{/each}
							</select>
						</label>
						<label>
							<span>Context JSON</span>
							<textarea bind:value={contextJson} rows="6"></textarea>
						</label>
						<div class="panel-actions">
							<Button variant="primary" onclick={generateProtocol} loading={generating}>Generate</Button>
							<a href="/app/protocolgen"><Button variant="ghost">Open Protocol Generator</Button></a>
						</div>
						{#if generationResult}
							<div class="result">
								<h3>Generated Result</h3>
								{#each Object.entries(generationResult).slice(0, 10) as [key, value]}
									<div class="kv-row">
										<span>{key.replace(/_/g, ' ')}</span>
										<span>{typeof value === 'object' ? JSON.stringify(value).slice(0, 80) : String(value)}</span>
									</div>
								{/each}
							</div>
						{/if}
					</div>
				</Card>

				<Card>
					<div class="panel">
						<h2>Recommendation Input</h2>
						<label>
							<span>Goal</span>
							<Input label="" bind:value={recommendationGoal} />
						</label>
						<label>
							<span>Biometric context</span>
							<textarea bind:value={biometricJson} rows="6"></textarea>
						</label>
						<div class="panel-actions">
							<Button variant="secondary" onclick={refreshRecommendations} loading={recommending}>Re-run recommendations</Button>
							<a href="/app/smart"><Button variant="ghost">Open Smart</Button></a>
						</div>
					</div>
				</Card>
			</section>

			<section class="grid-2">
				<Card>
					<div class="list-panel">
						<h2>Blueprints</h2>
						{#if blueprints.length > 0}
							<div class="stack">
								{#each blueprints as blueprint}
									<button class="entity-card" onclick={() => loadBlueprint(blueprint)}>
										<strong>{entityTitle(blueprint)}</strong>
										<span>{entityMeta(blueprint) || 'Blueprint'}</span>
									</button>
								{/each}
							</div>
						{:else}
							<p class="empty">No blueprints returned.</p>
						{/if}
					</div>
				</Card>

				<Card>
					<div class="list-panel">
						<h2>Templates</h2>
						{#if templates.length > 0}
							<div class="stack">
								{#each templates as template}
									<div class="entity-card">
										<strong>{entityTitle(template)}</strong>
										<span>{entityMeta(template) || 'Template'}</span>
									</div>
								{/each}
							</div>
						{:else}
							<p class="empty">No templates returned.</p>
						{/if}
					</div>
				</Card>
			</section>

			<section class="grid-2">
				<Card>
					<div class="list-panel">
						<h2>Protocol recommendations</h2>
						{#if protocolRecommendations.length > 0}
							<div class="stack">
								{#each protocolRecommendations.slice(0, 8) as rec}
									<div class="entity-card">
										<strong>{entityTitle(rec)}</strong>
										<span>{entityMeta(rec) || 'Recommendation'}</span>
									</div>
								{/each}
							</div>
						{:else}
							<p class="empty">No protocol recommendations returned.</p>
						{/if}
					</div>
				</Card>

				<Card>
					<div class="list-panel">
						<h2>AI recommendations</h2>
						{#if aiRecommendations.length > 0}
							<div class="stack">
								{#each aiRecommendations.slice(0, 8) as rec}
									<div class="entity-card">
										<strong>{entityTitle(rec)}</strong>
										<span>{entityMeta(rec) || 'AI recommendation'}</span>
									</div>
								{/each}
							</div>
						{:else}
							<p class="empty">No AI recommendations returned.</p>
						{/if}
					</div>
				</Card>
			</section>

			<section class="grid-2">
				<Card>
					<div class="list-panel">
						<h2>Outcomes</h2>
						{#if outcomes.length > 0}
							<div class="stack">
								{#each outcomes.slice(0, 8) as outcome}
									<div class="entity-card">
										<strong>{entityTitle(outcome)}</strong>
										<span>{entityMeta(outcome) || 'Outcome'}</span>
									</div>
								{/each}
							</div>
						{:else}
							<p class="empty">No outcomes returned.</p>
						{/if}
					</div>
				</Card>

				<Card>
					<div class="list-panel">
						<h2>Blueprint detail</h2>
						{#if selectedBlueprint}
							<div class="stack">
								{#each Object.entries(selectedBlueprint).slice(0, 10) as [key, value]}
									<div class="kv-row">
										<span>{key.replace(/_/g, ' ')}</span>
										<span>{typeof value === 'object' ? JSON.stringify(value).slice(0, 80) : String(value)}</span>
									</div>
								{/each}
							</div>
						{:else}
							<p class="empty">Choose a blueprint to inspect details.</p>
						{/if}
					</div>
				</Card>
			</section>
		{/if}
	</div>
</TierGate>

<style>
	.page { max-width: 1100px; display: flex; flex-direction: column; gap: 1.25rem; }
	.hero {
		padding: 1.5rem;
		border-radius: 1.35rem;
		border: 1px solid rgba(0, 212, 255, 0.16);
		background: linear-gradient(180deg, rgba(20, 26, 46, 0.92), rgba(10, 14, 26, 0.86));
		display: flex;
		justify-content: space-between;
		gap: 1rem;
	}
	.eyebrow { font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.08em; color: var(--accent-cyan); }
	h1 { font-size: clamp(2rem, 4vw, 2.6rem); line-height: 1.05; margin-top: 0.3rem; }
	h2 { font-size: 1.05rem; margin-bottom: 0.5rem; }
	.lede, .empty, p, span { color: var(--text-muted); line-height: 1.5; }
	.hero-links, .hero-actions { display: flex; flex-wrap: wrap; gap: 0.6rem; align-items: flex-start; }
	.hero-actions { justify-content: flex-end; }
	.stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 0.75rem; }
	.metric { padding: 1rem; }
	.grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; }
	.grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; }
	.panel, .list-panel { padding: 1rem; display: flex; flex-direction: column; gap: 0.8rem; }
	.panel-actions { display: flex; flex-wrap: wrap; gap: 0.5rem; }
	label { display: flex; flex-direction: column; gap: 0.35rem; font-size: 0.875rem; color: var(--text-secondary); }
	select, textarea {
		background: var(--bg-primary);
		border: 1px solid var(--border);
		color: var(--text-primary);
		border-radius: var(--radius-md);
		padding: 0.65rem 0.8rem;
	}
	textarea { resize: vertical; }
	.result, .stack { display: flex; flex-direction: column; gap: 0.5rem; }
	.entity-card {
		padding: 0.8rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: var(--bg-primary);
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		text-align: left;
	}
	.entity-card strong { color: var(--text-primary); }
	.kv-row {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
		font-size: 0.82rem;
	}
	.kv-row span:last-child { text-align: right; overflow-wrap: anywhere; }
	.center { display: flex; justify-content: center; padding: 3rem; }
	@media (max-width: 900px) {
		.hero, .grid, .grid-2 { grid-template-columns: 1fr; }
	}
	@media (max-width: 768px) {
		.hero, .hero-actions { flex-direction: column; align-items: flex-start; }
		.hero-actions { justify-content: flex-start; }
	}
</style>
