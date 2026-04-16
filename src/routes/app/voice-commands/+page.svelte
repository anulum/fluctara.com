<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Voice Command Center
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import { addToast } from '$lib/stores/toast.svelte';
	import { voiceCommandApi } from '$lib/api/endpoints';

	type Entity = Record<string, unknown>;

	const relatedSurfaces = [
		{ href: '/app/voice', label: 'Voice AI' },
		{ href: '/app/player', label: 'Session Runtime' },
		{ href: '/app/ai', label: 'AI Coach' },
		{ href: '/app/smart', label: 'Smart' },
		{ href: '/app/protocols', label: 'Protocols' },
		{ href: '/app/docs', label: 'Docs' }
	] as const;

	let loading = $state(true);
	let commandText = $state('start focus session');
	let wakeText = $state('fluctara');
	let suggestionText = $state('');
	let commandResult = $state<Entity | null>(null);
	let detectResult = $state<Entity | null>(null);
	let categories = $state<Entity[]>([]);
	let intents = $state<Entity[]>([]);
	let history = $state<Entity[]>([]);
	let submitting = $state(false);
	let detecting = $state(false);
	let suggesting = $state(false);

	function detail(errorLike: unknown): string {
		return errorLike instanceof Error ? errorLike.message : 'Voice command request failed';
	}

	function labelOf(entity: Entity): string {
		return String(entity.name ?? entity.label ?? entity.command ?? entity.intent ?? entity.id ?? 'entry');
	}

	onMount(async () => {
		await Promise.allSettled([
			voiceCommandApi.categories().then((data) => { categories = data; }).catch(() => { categories = []; }),
			voiceCommandApi.intents().then((data) => { intents = data; }).catch(() => { intents = []; }),
			voiceCommandApi.history().then((data) => { history = data; }).catch(() => { history = []; })
		]);
		loading = false;
	});

	async function submitCommand() {
		if (!commandText.trim()) return;
		submitting = true;
		try {
			commandResult = await voiceCommandApi.command({
				command: commandText.trim(),
				source: 'voice-command-center'
			});
			history = await voiceCommandApi.history();
			addToast('Voice command submitted', 'success');
		} catch (errorLike) {
			addToast(detail(errorLike), 'error');
		} finally {
			submitting = false;
		}
	}

	async function suggestCommand() {
		if (!suggestionText.trim()) return;
		suggesting = true;
		try {
			commandResult = await voiceCommandApi.suggest({
				query: suggestionText.trim(),
				context: 'voice-command-center'
			});
			addToast('Voice command suggestion loaded', 'success');
		} catch (errorLike) {
			addToast(detail(errorLike), 'error');
		} finally {
			suggesting = false;
		}
	}

	async function detectWake() {
		if (!wakeText.trim()) return;
		detecting = true;
		try {
			detectResult = await voiceCommandApi.detectWake({
				text: wakeText.trim(),
				source: 'voice-command-center'
			});
			addToast('Wake detection analysed', 'success');
		} catch (errorLike) {
			addToast(detail(errorLike), 'error');
		} finally {
			detecting = false;
		}
	}
</script>

<svelte:head>
	<title>Voice Commands — Fluctara</title>
</svelte:head>

<div class="page">
	<section class="hero">
		<div>
			<p class="eyebrow">Standalone voice command parity</p>
			<h1>Voice Command Center</h1>
			<p class="lede">Submit commands, inspect intents, request suggestions, and test wake-word detection in one place.</p>
			<div class="hero-links">
				{#each relatedSurfaces as surface}
					<a href={surface.href}><Button variant="ghost" size="sm">{surface.label}</Button></a>
				{/each}
			</div>
		</div>
		<div class="hero-actions">
			<Badge variant={history.length > 0 ? 'success' : 'warning'}>{history.length} recent</Badge>
		</div>
	</section>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<section class="grid">
			<Card>
				<div class="panel">
					<h2>Command</h2>
					<Input label="Command text" bind:value={commandText} />
					<div class="actions">
						<Button variant="primary" onclick={submitCommand} loading={submitting}>Submit command</Button>
					</div>
					{#if commandResult}
						<div class="stack">
							{#each Object.entries(commandResult).slice(0, 8) as [key, value]}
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
					<h2>Wake Detection</h2>
					<Input label="Phrase" bind:value={wakeText} />
					<div class="actions">
						<Button variant="secondary" onclick={detectWake} loading={detecting}>Detect wake word</Button>
					</div>
					{#if detectResult}
						<div class="stack">
							{#each Object.entries(detectResult).slice(0, 8) as [key, value]}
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
					<h2>Suggestions</h2>
					<Input label="Prompt" bind:value={suggestionText} />
					<div class="actions">
						<Button variant="secondary" onclick={suggestCommand} loading={suggesting}>Suggest command</Button>
					</div>
					{#if commandResult}
						<p class="muted">Latest suggestion loaded from the voice command API.</p>
					{/if}
				</div>
			</Card>

			<Card>
				<div class="panel">
					<h2>Categories</h2>
					{#if categories.length > 0}
						<div class="stack">
							{#each categories as entry}
								<div class="row">
									<strong>{labelOf(entry)}</strong>
									<span>{String(entry.description ?? entry.group ?? entry.intent ?? '')}</span>
								</div>
							{/each}
						</div>
					{:else}
						<p class="empty">No categories returned.</p>
					{/if}
				</div>
			</Card>

			<Card>
				<div class="panel">
					<h2>Intents</h2>
					{#if intents.length > 0}
						<div class="stack">
							{#each intents as entry}
								<div class="row">
									<strong>{labelOf(entry)}</strong>
									<span>{String(entry.command ?? entry.description ?? entry.action ?? '')}</span>
								</div>
							{/each}
						</div>
					{:else}
						<p class="empty">No intents returned.</p>
					{/if}
				</div>
			</Card>

			<Card>
				<div class="panel">
					<h2>History</h2>
					{#if history.length > 0}
						<div class="stack">
							{#each history.slice(0, 8) as entry}
								<div class="row">
									<div>
										<strong>{labelOf(entry)}</strong>
										<p class="muted">{String(entry.text ?? entry.command ?? '')}</p>
									</div>
									<span>{entry.created_at ? new Date(String(entry.created_at)).toLocaleString() : ''}</span>
								</div>
							{/each}
						</div>
					{:else}
						<p class="empty">No command history yet.</p>
					{/if}
				</div>
			</Card>
		</section>
	{/if}
</div>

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
	.lede, .muted, p { color: var(--text-muted); line-height: 1.5; }
	.hero-links, .hero-actions { display: flex; flex-wrap: wrap; gap: 0.6rem; align-items: flex-start; }
	.hero-actions { justify-content: flex-end; }
	.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 0.75rem; }
	.panel { padding: 1rem; display: flex; flex-direction: column; gap: 0.8rem; }
	.actions { display: flex; flex-wrap: wrap; gap: 0.5rem; }
	.stack { display: flex; flex-direction: column; gap: 0.5rem; }
	.row { display: flex; justify-content: space-between; gap: 1rem; font-size: 0.82rem; }
	.row span:last-child { text-align: right; overflow-wrap: anywhere; color: var(--text-secondary); }
	.center { display: flex; justify-content: center; padding: 3rem; }
	.empty { padding: 1rem; text-align: center; color: var(--text-muted); }
	@media (max-width: 768px) {
		.hero { flex-direction: column; }
		.hero-actions { justify-content: flex-start; }
		.row { flex-direction: column; align-items: flex-start; }
	}
</style>
