<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Natural Language Hub
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import { addToast } from '$lib/stores/toast.svelte';
	import { knowledgeApi, intelligenceApi, naturalLanguageApi } from '$lib/api/endpoints';

	type Entity = Record<string, unknown>;

	const relatedSurfaces = [
		{ href: '/app/ai', label: 'AI Coach' },
		{ href: '/app/ai-gen', label: 'AI Generator' },
		{ href: '/app/voice-commands', label: 'Voice Commands' },
		{ href: '/app/protocols', label: 'Protocols' },
		{ href: '/app/player', label: 'Player' },
		{ href: '/app/docs', label: 'Docs' },
		{ href: '/app/smart', label: 'Smart' },
		{ href: '/app/discoveries', label: 'Discoveries' }
	] as const;

	const prompts = [
		'Help me focus',
		'Play 10 Hz alpha',
		'What is my coherence?',
		'Explain binaural beats',
		'Find protocols for sleep'
	] as const;

	let loading = $state(true);
	let submitting = $state(false);
	let scoring = $state(false);
	let searching = $state(false);
	let inputText = $state('Help me focus');
	let knowledgeQuery = $state('binaural beats');
	let effectivenessGoal = $state('focus');
	let effectivenessJson = $state('{"score":0.82,"samples":12,"duration_min":30}');
	let nlpResult = $state<Entity | null>(null);
	let searchResults = $state<Entity[]>([]);
	let effectivenessResult = $state<Entity | null>(null);
	let recommendation = $state<Entity | null>(null);

	function detail(errorLike: unknown): string {
		return errorLike instanceof Error ? errorLike.message : 'Natural language request failed';
	}

	function parseJson(value: string): Record<string, unknown> {
		try {
			const parsed = JSON.parse(value);
			return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
		} catch {
			return { raw: value };
		}
	}

	onMount(async () => {
		await Promise.allSettled([
			intelligenceApi.recommend().then((data) => {
				recommendation = data[0] ?? null;
			}).catch(() => { recommendation = null; })
		]);
		loading = false;
	});

	async function processInput(text = inputText) {
		if (!text.trim()) return;
		submitting = true;
		try {
			nlpResult = await naturalLanguageApi.process(text.trim());
			addToast('Natural language processed', 'success');
		} catch (errorLike) {
			addToast(detail(errorLike), 'error');
		} finally {
			submitting = false;
		}
	}

	async function searchKnowledge() {
		if (!knowledgeQuery.trim()) return;
		searching = true;
		try {
			searchResults = await knowledgeApi.search(knowledgeQuery.trim());
			addToast('Knowledge search loaded', 'success');
		} catch (errorLike) {
			addToast(detail(errorLike), 'error');
		} finally {
			searching = false;
		}
	}

	async function scoreEffectiveness() {
		scoring = true;
		try {
			effectivenessResult = await intelligenceApi.effectiveness({
				goal: effectivenessGoal.trim(),
				metrics: parseJson(effectivenessJson)
			});
			addToast('Effectiveness score loaded', 'success');
		} catch (errorLike) {
			addToast(detail(errorLike), 'error');
		} finally {
			scoring = false;
		}
	}
</script>

<svelte:head>
	<title>Natural Language — Fluctara</title>
</svelte:head>

<div class="page">
	<section class="hero">
		<div>
			<p class="eyebrow">Standalone natural language parity</p>
			<h1>Natural Language Hub</h1>
			<p class="lede">Translate plain language into session control, fetch knowledge, and score outcome effectiveness in one workspace.</p>
			<div class="hero-links">
				{#each relatedSurfaces as surface}
					<a href={surface.href}><Button variant="ghost" size="sm">{surface.label}</Button></a>
				{/each}
			</div>
		</div>
		<div class="hero-actions">
			<Badge variant={recommendation ? 'success' : 'warning'}>{recommendation ? 'recommendation loaded' : 'no recommendation'}</Badge>
		</div>
	</section>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<section class="prompt-row">
			{#each prompts as prompt}
				<button class="prompt-chip" onclick={() => { inputText = prompt; void processInput(prompt); }}>{prompt}</button>
			{/each}
		</section>

		<section class="grid">
			<Card>
				<div class="panel">
					<h2>Process input</h2>
					<Input label="Message or command" bind:value={inputText} />
					<div class="actions">
						<Button variant="primary" onclick={() => void processInput()} loading={submitting}>Process</Button>
					</div>
					{#if nlpResult}
						<div class="stack">
							{#each Object.entries(nlpResult).slice(0, 10) as [key, value]}
								<div class="row">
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
					<h2>Knowledge lookup</h2>
					<Input label="Query" bind:value={knowledgeQuery} />
					<div class="actions">
						<Button variant="secondary" onclick={searchKnowledge} loading={searching}>Search</Button>
					</div>
					{#if searchResults.length > 0}
						<div class="stack">
							{#each searchResults.slice(0, 8) as result}
								<div class="row">
									<div>
										<strong>{String(result.title ?? result.name ?? result.id ?? 'Entry')}</strong>
										<p class="muted">{String(result.summary ?? result.description ?? result.snippet ?? '')}</p>
									</div>
									<Badge>{String(result.score ?? result.relevance ?? '')}</Badge>
								</div>
							{/each}
						</div>
					{:else}
						<p class="empty">No knowledge results yet.</p>
					{/if}
				</div>
			</Card>

			<Card>
				<div class="panel">
					<h2>Effectiveness</h2>
					<Input label="Goal" bind:value={effectivenessGoal} />
					<textarea bind:value={effectivenessJson} rows="6"></textarea>
					<div class="actions">
						<Button variant="secondary" onclick={scoreEffectiveness} loading={scoring}>Score effectiveness</Button>
					</div>
					{#if effectivenessResult}
						<div class="stack">
							{#each Object.entries(effectivenessResult).slice(0, 10) as [key, value]}
								<div class="row">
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
					<h2>Recommendation</h2>
					{#if recommendation}
						{#each Object.entries(recommendation).slice(0, 10) as [key, value]}
							<div class="row">
								<span>{key.replace(/_/g, ' ')}</span>
								<span>{typeof value === 'object' ? JSON.stringify(value).slice(0, 80) : String(value)}</span>
							</div>
						{/each}
					{:else}
						<p class="empty">No recommendation data loaded.</p>
					{/if}
				</div>
			</Card>
		</section>
	{/if}
</div>

<style>
	.page { display: flex; flex-direction: column; gap: 1.25rem; max-width: 1100px; }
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
	.lede, .muted, p { color: var(--text-muted); line-height: 1.5; }
	.hero-links, .hero-actions { display: flex; flex-wrap: wrap; gap: 0.6rem; align-items: flex-start; }
	.hero-actions { justify-content: flex-end; }
	.prompt-row { display: flex; flex-wrap: wrap; gap: 0.5rem; }
	.prompt-chip {
		padding: 0.5rem 0.8rem;
		border-radius: 999px;
		border: 1px solid var(--border);
		background: var(--bg-card);
		color: var(--text-secondary);
	}
	.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 0.75rem; }
	.panel { padding: 1rem; display: flex; flex-direction: column; gap: 0.75rem; }
	.actions { display: flex; flex-wrap: wrap; gap: 0.5rem; }
	.stack { display: flex; flex-direction: column; gap: 0.5rem; }
	.row { display: flex; justify-content: space-between; gap: 1rem; font-size: 0.82rem; }
	.row span:last-child { text-align: right; overflow-wrap: anywhere; color: var(--text-secondary); }
	.center { display: flex; justify-content: center; padding: 3rem; }
	.empty { padding: 1rem; text-align: center; color: var(--text-muted); }
	textarea {
		width: 100%;
		min-height: 9rem;
		padding: 0.75rem;
		border-radius: var(--radius-md);
		border: 1px solid var(--border);
		background: var(--bg-card);
		color: var(--text-primary);
		font: inherit;
	}
	@media (max-width: 768px) {
		.hero { flex-direction: column; }
		.hero-actions { justify-content: flex-start; }
		.row { flex-direction: column; align-items: flex-start; }
		.row span:last-child { text-align: left; }
	}
</style>
