<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Presets (local-first with server augmentation)
-->
<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { presetsApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import { presets } from '$lib/ccw/runtime/presets/preset-runtime.svelte';
	import type { PresetKind, SessionPreset } from '$lib/ccw/runtime/presets/types';

	let serverPresets = $state<Record<string, unknown>[]>([]);
	let searchQuery = $state('');

	let newName = $state('');
	let newDescription = $state('');
	let newKind = $state<PresetKind>('binaural');
	let newCarrierHz = $state(200);
	let newBeatHz = $state(10);
	let newAmplitude = $state(0.7);
	let newDurationSec = $state(600);
	let newNoiseColor = $state<'white' | 'pink' | 'brown'>('pink');
	let newTags = $state('');

	const relatedStations = [
		{ href: '/app/player', label: 'Player' },
		{ href: '/app/audio', label: 'Audio Lab' },
		{ href: '/app/protocols', label: 'Protocols' },
		{ href: '/app/protocolgen', label: 'Protocol Generator' },
		{ href: '/app/ai', label: 'AI Coach' }
	];

	onMount(async () => {
		try {
			const remote = (await presetsApi.list()) as unknown as {
				presets?: Record<string, unknown>[];
			};
			serverPresets = remote.presets ?? [];
		} catch {
			serverPresets = [];
		}
	});

	onDestroy(() => {
		presets.stop();
	});

	function filtered(): ReadonlyArray<SessionPreset> {
		return presets.search(searchQuery);
	}

	function playPreset(preset: SessionPreset) {
		try {
			presets.play(preset.id);
			addToast(`Playing ${preset.name}`, 'success');
		} catch (error) {
			addToast((error as Error).message, 'error');
		}
	}

	function stopPreset() {
		presets.stop();
	}

	function savePreset() {
		if (!newName.trim()) {
			addToast('Name required', 'error');
			return;
		}
		const tags = newTags
			.split(/[,\s]+/)
			.map((t) => t.trim())
			.filter(Boolean);
		const saved = presets.save({
			name: newName.trim(),
			description: newDescription.trim(),
			kind: newKind,
			carrierHz: newCarrierHz,
			beatHz: newBeatHz,
			amplitude: newAmplitude,
			durationSec: newDurationSec,
			noiseColor: newNoiseColor,
			tags
		});
		addToast(`Saved ${saved.name}`, 'success');
		newName = '';
		newDescription = '';
		newTags = '';
	}

	function removePreset(preset: SessionPreset) {
		if (preset.source !== 'user') return;
		presets.remove(preset.id);
		addToast(`Removed ${preset.name}`, 'info');
	}

	function formatDuration(sec: number): string {
		const m = Math.floor(sec / 60);
		const s = Math.floor(sec % 60);
		return `${m}:${String(s).padStart(2, '0')}`;
	}
</script>

<svelte:head><title>Presets — Fluctara</title></svelte:head>

<div class="page">
	<h2>Presets</h2>
	<p class="subtitle">
		Local preset library with server augmentation. Built-ins + your saved presets play locally
		via the audio runtime — server presets render as reference cards.
	</p>
	<div class="header-actions">
		{#each relatedStations as station}
			<a href={station.href}><Button variant="ghost" size="sm">{station.label}</Button></a>
		{/each}
	</div>

	{#if presets.active}
		<Card>
			<div class="active-panel">
				<div>
					<p class="eyebrow">Playing</p>
					<h3>{presets.active.name}</h3>
					<p class="muted">
						{presets.active.kind} · {presets.active.carrierHz} Hz ·
						{formatDuration(presets.active.durationSec)}
					</p>
				</div>
				<Button variant="danger" size="sm" onclick={stopPreset}>
					{#snippet children()}Stop{/snippet}
				</Button>
			</div>
		</Card>
	{/if}

	<Card>
		<div class="search-panel">
			<Input label="Search" bind:value={searchQuery} placeholder="alpha, sleep, 528…" />
			<p class="muted">
				{filtered().length} preset{filtered().length === 1 ? '' : 's'} match
				{searchQuery ? ` "${searchQuery}"` : ''} ({presets.user.length} user,
				{presets.builtins.length} built-in)
			</p>
		</div>
	</Card>

	<section class="block">
		<h3>Library</h3>
		<div class="preset-list">
			{#each filtered() as preset}
				<Card hover={true}>
					<div class="preset-card">
						<div class="preset-head">
							<div>
								<strong>{preset.name}</strong>
								<p class="muted">{preset.description}</p>
							</div>
							<Badge variant={preset.source === 'user' ? 'info' : 'default'}>
								{preset.source}
							</Badge>
						</div>
						<div class="preset-meta">
							<span>{preset.kind}</span>
							{#if preset.kind !== 'noise'}
								<span>{preset.carrierHz} Hz</span>
							{/if}
							{#if preset.kind === 'binaural' || preset.kind === 'isochronic'}
								<span>beat {preset.beatHz} Hz</span>
							{/if}
							{#if preset.kind === 'noise'}
								<span>{preset.noiseColor}</span>
							{/if}
							<span>{formatDuration(preset.durationSec)}</span>
							<span>amp {(preset.amplitude * 100).toFixed(0)}%</span>
						</div>
						{#if preset.tags.length > 0}
							<div class="tag-row">
								{#each preset.tags as tag}
									<span class="tag-chip">#{tag}</span>
								{/each}
							</div>
						{/if}
						<div class="preset-actions">
							<Button variant="primary" size="sm" onclick={() => playPreset(preset)}>
								{#snippet children()}Play{/snippet}
							</Button>
							{#if preset.source === 'user'}
								<Button variant="ghost" size="sm" onclick={() => removePreset(preset)}>
									{#snippet children()}Delete{/snippet}
								</Button>
							{/if}
						</div>
					</div>
				</Card>
			{/each}
			{#if filtered().length === 0}
				<p class="empty">No presets match your search.</p>
			{/if}
		</div>
	</section>

	<section class="block">
		<h3>Save a custom preset</h3>
		<Card>
			<div class="new-preset">
				<div class="field-row">
					<Input label="Name" bind:value={newName} placeholder="My custom focus" />
					<label class="field">
						<span class="label">Kind</span>
						<select bind:value={newKind}>
							{#each presets.kinds() as kind}
								<option value={kind}>{kind}</option>
							{/each}
						</select>
					</label>
				</div>
				<Input
					label="Description"
					bind:value={newDescription}
					placeholder="Optional description"
				/>
				<div class="field-row">
					<Input label="Carrier Hz" bind:value={newCarrierHz} type="number" />
					<Input label="Beat Hz" bind:value={newBeatHz} type="number" />
					<Input
						label="Duration (s)"
						bind:value={newDurationSec}
						type="number"
					/>
				</div>
				<div class="field-row">
					<Input
						label="Amplitude"
						bind:value={newAmplitude}
						type="number"
					/>
					<label class="field">
						<span class="label">Noise colour</span>
						<select bind:value={newNoiseColor}>
							<option value="white">white</option>
							<option value="pink">pink</option>
							<option value="brown">brown</option>
						</select>
					</label>
				</div>
				<Input label="Tags (comma-separated)" bind:value={newTags} placeholder="focus, alpha" />
				<Button variant="primary" onclick={savePreset}>
					{#snippet children()}Save preset{/snippet}
				</Button>
			</div>
		</Card>
	</section>

	{#if serverPresets.length > 0}
		<section class="block">
			<h3>Server presets ({serverPresets.length})</h3>
			<div class="preset-list">
				{#each serverPresets as preset}
					<Card>
						<div class="preset-card">
							<strong>{String(preset.name ?? preset.id ?? '—')}</strong>
							<p class="muted">{String(preset.description ?? '')}</p>
						</div>
					</Card>
				{/each}
			</div>
		</section>
	{/if}
</div>

<style>
	.page { display: flex; flex-direction: column; gap: 1.25rem; max-width: 1000px; }
	h2 { font-size: 1.5rem; font-weight: 700; color: var(--accent-cyan); margin: 0; }
	h3 { font-size: 1rem; font-weight: 600; margin: 0 0 0.5rem; }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; max-width: 72ch; }
	.header-actions { display: flex; flex-wrap: wrap; gap: 0.5rem; }
	.eyebrow { font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.08em; color: var(--accent-cyan); }
	.muted { margin: 0; color: var(--text-secondary); font-size: 0.875rem; }
	.active-panel {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 1rem;
		padding: 1rem 1.25rem;
	}
	.search-panel { padding: 1rem 1.25rem; display: flex; flex-direction: column; gap: 0.5rem; }
	.preset-list { display: flex; flex-direction: column; gap: 0.6rem; }
	.preset-card {
		padding: 0.85rem 1rem;
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}
	.preset-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; }
	.preset-head strong { font-size: 0.95rem; }
	.preset-meta {
		display: flex;
		gap: 1rem;
		font-size: 0.8rem;
		color: var(--text-secondary);
		font-family: monospace;
		flex-wrap: wrap;
	}
	.tag-row { display: flex; flex-wrap: wrap; gap: 0.3rem; }
	.tag-chip {
		padding: 0.15rem 0.45rem;
		background: var(--bg-card);
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		font-size: 0.7rem;
		color: var(--text-muted);
	}
	.preset-actions { display: flex; gap: 0.4rem; margin-top: 0.3rem; }
	.empty { color: var(--text-muted); font-size: 0.875rem; padding: 1rem; text-align: center; }
	.new-preset { padding: 1rem 1.25rem; display: flex; flex-direction: column; gap: 0.85rem; }
	.field-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 0.75rem; }
	.field { display: flex; flex-direction: column; gap: 0.35rem; }
	.label { font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-muted); }
	.field select {
		padding: 0.65rem 0.8rem;
		background: var(--bg-secondary);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		color: inherit;
	}
	.block { display: flex; flex-direction: column; gap: 0.75rem; }
</style>
