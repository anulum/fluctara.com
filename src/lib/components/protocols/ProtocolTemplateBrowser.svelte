<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Protocol Template Browser
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { protocolsApi } from '$lib/api/endpoints';
	import type {
		ProtocolTemplate,
		ProtocolTemplateCategory,
		ProtocolTemplateSession
	} from '$lib/types/api';
	import {
		playSharedAudioBlob,
		stopSharedAudioPlayback
	} from '$lib/ccw/runtime/audio-feed/audio-playback.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let templates = $state<ProtocolTemplate[]>([]);
	let categories = $state<ProtocolTemplateCategory[]>([]);
	let popular = $state<ProtocolTemplate[]>([]);
	let selectedCategory = $state('');
	let search = $state('');
	let loading = $state(true);
	let busyProtocolId = $state<string | null>(null);
	let lifecycleBusy = $state(false);
	let error = $state<string | null>(null);
	let activeSession = $state<ProtocolTemplateSession | null>(null);
	const templateAudioSegmentSeconds = 30;

	onMount(async () => {
		await loadInitial();
	});

	async function loadInitial() {
		loading = true;
		error = null;
		try {
			const [templateList, categoryList, popularList] = await Promise.all([
				protocolsApi.templateList(),
				protocolsApi.templateCategories(),
				protocolsApi.templatePopular(5)
			]);
			templates = templateList;
			categories = categoryList;
			popular = popularList;
		} catch (caught) {
			error = `Protocol templates unavailable: ${(caught as Error).message ?? 'request failed'}`;
			templates = [];
			categories = [];
			popular = [];
		} finally {
			loading = false;
		}
	}

	async function selectCategory(category: string) {
		selectedCategory = selectedCategory === category ? '' : category;
		search = '';
		error = null;
		if (!selectedCategory) {
			await loadInitial();
			return;
		}
		try {
			templates = await protocolsApi.templateByCategory(selectedCategory);
		} catch (caught) {
			error = `Category unavailable: ${(caught as Error).message ?? 'request failed'}`;
		}
	}

	async function searchTemplates() {
		selectedCategory = '';
		const q = search.trim();
		error = null;
		if (q.length === 0) {
			await loadInitial();
			return;
		}
		try {
			templates = await protocolsApi.templateSearch(q);
		} catch (caught) {
			error = `Search unavailable: ${(caught as Error).message ?? 'request failed'}`;
		}
	}

	async function startAndPlay(template: ProtocolTemplate) {
		if (busyProtocolId) return;
		busyProtocolId = template.id;
		error = null;
		try {
			const [session, wav] = await Promise.all([
				protocolsApi.templateSessionStart(template.id),
				protocolsApi.templateAudio(template.id, {
					duration_s: templateAudioSegmentSeconds,
					sample_rate: 44100,
					bit_depth: 16,
					amplitude_scale: 0.8
				})
			]);
			activeSession = session;
			await playSharedAudioBlob(wav, `protocol template: ${template.name}`);
		} catch (caught) {
			error = `Unable to start protocol: ${(caught as Error).message ?? 'request failed'}`;
		} finally {
			busyProtocolId = null;
		}
	}

	async function advanceSession() {
		if (!activeSession || lifecycleBusy) return;
		lifecycleBusy = true;
		error = null;
		try {
			activeSession = await protocolsApi.templateSessionNext(activeSession.session_id);
		} catch (caught) {
			error = `Unable to advance phase: ${(caught as Error).message ?? 'request failed'}`;
		} finally {
			lifecycleBusy = false;
		}
	}

	async function stopSession() {
		if (!activeSession || lifecycleBusy) return;
		lifecycleBusy = true;
		error = null;
		try {
			activeSession = await protocolsApi.templateSessionStop(activeSession.session_id);
			stopSharedAudioPlayback();
		} catch (caught) {
			error = `Unable to stop session: ${(caught as Error).message ?? 'request failed'}`;
		} finally {
			lifecycleBusy = false;
		}
	}

	function formatMinutes(minutes: number): string {
		return `${Math.round(minutes)} min`;
	}

	function phaseSummary(template: ProtocolTemplate): string {
		return template.phases.map((phase) => phase.name).join(' → ');
	}
</script>

<section class="template-panel" aria-labelledby="template-heading">
	<div class="section-head">
		<div>
			<p class="eyebrow">Pre-built audio protocols</p>
			<h3 id="template-heading">CCW protocol templates</h3>
		</div>
		<p class="section-copy">
			Backend-rendered phase-scheduled WAV generation with retained session phase control.
		</p>
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<div class="template-controls">
			<div class="search-wrap">
				<Input
					label=""
					value={search}
					oninput={(event) => {
						search = (event.target as HTMLInputElement).value;
						void searchTemplates();
					}}
					placeholder="Search pre-built protocols…"
				/>
			</div>
			<div class="filter-chips" role="group" aria-label="Pre-built protocol category filter">
				<button
					class="chip"
					class:active={selectedCategory === ''}
					onclick={() => void selectCategory('')}
				>
					All
				</button>
				{#each categories as category}
					<button
						class="chip"
						class:active={selectedCategory === category.id}
						onclick={() => void selectCategory(category.id)}
					>
						{category.name}
					</button>
				{/each}
			</div>
		</div>

		{#if error}
			<div class="error-box" role="alert">{error}</div>
		{/if}

		{#if activeSession}
			<Card padding="1rem">
				<div class="active-session">
					<div>
						<p class="eyebrow">Active template session</p>
						<strong>{activeSession.protocol_name}</strong>
						<span>
							{activeSession.current_phase.name} · phase {activeSession.current_phase_index + 1}
							of {activeSession.total_phases} · {activeSession.status}
						</span>
					</div>
					<div class="session-actions">
						<Button
							variant="secondary"
							size="sm"
							onclick={advanceSession}
							loading={lifecycleBusy}
							disabled={activeSession.status !== 'active'}
						>
							Next Phase
						</Button>
						<Button
							variant="danger"
							size="sm"
							onclick={stopSession}
							loading={lifecycleBusy}
							disabled={activeSession.status === 'stopped'}
						>
							Stop
						</Button>
					</div>
				</div>
			</Card>
		{/if}

		{#if popular.length > 0}
			<div class="popular-strip" aria-label="Popular pre-built protocols">
				{#each popular as template}
					<button class="popular-chip" onclick={() => void startAndPlay(template)}>
						{template.name}
					</button>
				{/each}
			</div>
		{/if}

		<div class="template-grid" role="list" aria-label="Pre-built protocol templates">
			{#each templates as template}
				<Card>
					<div class="template-card" role="listitem">
						<div class="template-top">
							<div>
								<h4>{template.name}</h4>
								<p>{phaseSummary(template)}</p>
							</div>
							<Badge>{template.category}</Badge>
						</div>
						<div class="template-meta">
							<span>{formatMinutes(template.total_duration_minutes)}</span>
							<span>{template.phases.length} phases</span>
							<span>{template.difficulty}</span>
						</div>
						<div class="phase-list">
							{#each template.phases as phase}
								<span>{phase.name}</span>
							{/each}
						</div>
						<Button
							variant="primary"
							size="sm"
							onclick={() => void startAndPlay(template)}
							loading={busyProtocolId === template.id}
						>
							Start + Play
						</Button>
					</div>
				</Card>
			{/each}
		</div>
	{/if}
</section>

<style>
	.template-panel {
		margin-bottom: 1.5rem;
	}

	.section-head {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
		align-items: flex-end;
		margin-bottom: 0.75rem;
	}

	.eyebrow {
		font-size: 0.7rem;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--accent-cyan);
	}

	h3,
	h4 {
		font-size: 0.9375rem;
		font-weight: 600;
	}

	.section-copy,
	.template-card p,
	.active-session span {
		color: var(--text-secondary);
		font-size: 0.875rem;
	}

	.template-controls {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		margin-bottom: 1rem;
	}

	.search-wrap {
		max-width: 320px;
	}

	.filter-chips,
	.popular-strip,
	.template-meta,
	.phase-list,
	.session-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}

	.chip,
	.popular-chip {
		padding: 0.375rem 0.75rem;
		border-radius: var(--radius-full);
		border: 1px solid var(--border);
		background: transparent;
		color: var(--text-secondary);
		font-size: 0.75rem;
		cursor: pointer;
		text-transform: capitalize;
	}

	.chip:hover,
	.popular-chip:hover {
		border-color: var(--accent-cyan);
		color: var(--text-primary);
	}

	.chip.active {
		border-color: var(--accent-cyan);
		background: color-mix(in srgb, var(--accent-cyan) 15%, transparent);
		color: var(--accent-cyan);
	}

	.popular-strip {
		margin-bottom: 1rem;
	}

	.template-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
		gap: 0.75rem;
	}

	.template-card,
	.active-session {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}

	.template-top {
		display: flex;
		justify-content: space-between;
		gap: 0.75rem;
		align-items: flex-start;
	}

	.template-meta span,
	.phase-list span {
		color: var(--text-secondary);
		font-size: 0.75rem;
	}

	.error-box {
		margin-bottom: 1rem;
		padding: 0.75rem;
		border: 1px solid var(--accent-red);
		border-radius: var(--radius-md);
		color: var(--accent-red);
	}

	.center {
		display: flex;
		justify-content: center;
		padding: 1.5rem;
	}

	@media (min-width: 720px) {
		.active-session {
			flex-direction: row;
			justify-content: space-between;
			align-items: center;
		}
	}
</style>
