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
	import { onDestroy, onMount } from 'svelte';
	import { atlasApi, cymaticsApi } from '$lib/api/endpoints';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import { chakra } from '$lib/ccw/runtime/chakra/chakra-runtime.svelte';
	import { CHAKRAS, type ChakraEntry } from '$lib/ccw/runtime/chakra/catalogue';
	import { audioFeed } from '$lib/ccw/runtime/audio-feed/audio-feed.svelte';
	import { AudioVisualSmoother } from '$lib/ccw/runtime/audio-visual-link/link';
	import { chakraSystemFamilyLinks } from '$lib/ccw/core/navigation/families';
	import type {
		ChakraId,
		VisualModulation
	} from '$lib/ccw/runtime/audio-visual-link/types';

	type ButtonVariant = 'primary' | 'secondary' | 'ghost';

	let serverChakras = $state<Record<string, unknown>[]>([]);
	let previewData = $state<Record<string, unknown> | null>(null);
	let loading = $state(true);
	let durationMinutes = $state(3);

	// Audio → chakra coupling
	let audioLinkEnabled = $state(false);
	const avSmoother = new AudioVisualSmoother();
	let visualMod = $state<VisualModulation | null>(null);
	let rafHandle = 0;

	// Map catalogue ids to the audio-visual-link ChakraId set.
	const CATALOGUE_TO_AV: Record<string, ChakraId> = {
		muladhara: 'root',
		svadhisthana: 'sacral',
		manipura: 'solar',
		anahata: 'heart',
		vishuddha: 'throat',
		ajna: 'thirdEye',
		sahasrara: 'crown',
		root: 'root',
		sacral: 'sacral',
		solar: 'solar',
		heart: 'heart',
		throat: 'throat',
		thirdEye: 'thirdEye',
		third_eye: 'thirdEye',
		crown: 'crown'
	};

	function avIdFor(entryId: string): ChakraId | null {
		return CATALOGUE_TO_AV[entryId] ?? null;
	}

	function activationFor(entryId: string): number {
		if (!visualMod) return 0;
		const avId = avIdFor(entryId);
		return avId ? visualMod.chakraActivation[avId] : 0;
	}

	function isDominant(entryId: string): boolean {
		if (!visualMod) return false;
		const avId = avIdFor(entryId);
		return avId === visualMod.dominantChakra;
	}

	function tickAudioVisual() {
		if (!audioLinkEnabled) return;
		const frame = audioFeed.getAnalyserFrame();
		if (frame) visualMod = avSmoother.update(frame);
		rafHandle = requestAnimationFrame(tickAudioVisual);
	}

	function toggleAudioVisualLink() {
		audioLinkEnabled = !audioLinkEnabled;
		if (audioLinkEnabled) {
			rafHandle = requestAnimationFrame(tickAudioVisual);
		} else {
			if (rafHandle) cancelAnimationFrame(rafHandle);
			rafHandle = 0;
			avSmoother.reset();
			visualMod = null;
		}
	}

	const localById: Map<string, ChakraEntry> = new Map(CHAKRAS.map((c) => [c.id, c]));

	onMount(async () => {
		try {
			serverChakras = await atlasApi.chakras();
		} catch {
			// server offline — local catalogue already renders
		}
		loading = false;
	});

	onDestroy(() => {
		chakra.stop();
		if (rafHandle) cancelAnimationFrame(rafHandle);
	});

	function mergedList(): ChakraEntry[] {
		if (serverChakras.length === 0) return [...CHAKRAS];
		return serverChakras
			.map((raw) => {
				const id = String(raw.id ?? raw.chakra_id ?? '');
				const local = localById.get(id);
				if (!local) return null;
				return {
					...local,
					english: String(raw.name ?? raw.english ?? local.english),
					sanskrit: String(raw.sanskrit ?? local.sanskrit),
					location: String(raw.location ?? local.location),
					frequencyHz: Number(raw.frequency_hz ?? raw.frequency ?? local.frequencyHz)
				};
			})
			.filter((item): item is ChakraEntry => item !== null);
	}

	function startMeditation(entry: ChakraEntry) {
		chakra.start(entry.id, durationMinutes * 60);
	}

	async function previewChakra(entry: ChakraEntry) {
		const layer = entry.scpnLayers[0] ?? 1;
		try {
			previewData = await cymaticsApi.scpnLayer(layer);
		} catch {
			previewData = null;
		}
	}

	function formatClock(sec: number): string {
		const total = Math.max(0, Math.floor(sec));
		const m = Math.floor(total / 60);
		const s = total % 60;
		return `${m}:${String(s).padStart(2, '0')}`;
	}

	const progressPct = $derived(Math.round(chakra.progress * 100));

	function launcherVariant(href: string): ButtonVariant {
		if (href === '/app/atlas') return 'primary';
		if (href === '/app/cymatics' || href === '/app/audio') return 'secondary';
		return 'ghost';
	}
</script>

<svelte:head>
	<title>Chakra System — Fluctara</title>
</svelte:head>

<div class="page">
	<section class="hero">
		<div>
			<p class="eyebrow">Chakra system</p>
			<h1>Atlas chakra mapping</h1>
			<p class="lede">
				Tap a chakra to start a solfeggio meditation at its resonant frequency. Seven built-in
				chakras (with SCPN layer mapping) work offline; the atlas API enriches them when
				available.
			</p>
			<div style="display:flex; gap:0.5rem; flex-wrap:wrap; margin-top:0.75rem;">
				{#each chakraSystemFamilyLinks as link}
					<a href={link.href}><Button variant={launcherVariant(link.href)}>{link.label}</Button></a>
				{/each}
			</div>
		</div>
		<div class="hero-actions">
			<label class="duration-field">
				<span>Duration</span>
				<input
					type="number"
					min="1"
					max="30"
					step="1"
					bind:value={durationMinutes}
					disabled={chakra.playing}
				/>
				<span>min</span>
			</label>
			<label class="duration-field">
				<input type="checkbox" checked={audioLinkEnabled} onchange={toggleAudioVisualLink} />
				<span>Audio reactive</span>
			</label>
			{#if chakra.playing}
				<Button variant="danger" onclick={() => chakra.stop()}>Stop meditation</Button>
			{/if}
		</div>
	</section>

	{#if chakra.active}
		<Card>
			<div class="meditation-panel">
				<div
					class="aura"
					style:background="radial-gradient(circle, {chakra.active.color}40, {chakra.active
						.color}05)"
					style:border-color={chakra.active.color}
				>
					<div class="aura-label">
						<p class="phase">{chakra.active.english}</p>
						<p class="muted">{chakra.active.sanskrit} · {chakra.active.frequencyHz} Hz</p>
					</div>
				</div>
				<div class="timer">
					<div class="timer-head">
						<div>
							<p class="eyebrow">Elapsed</p>
							<p class="metric">{formatClock(chakra.elapsedSec)}</p>
						</div>
						<div>
							<p class="eyebrow">Remaining</p>
							<p class="metric">{formatClock(chakra.remainingSec)}</p>
						</div>
					</div>
					<div class="progress-track">
						<div
							class="progress-bar"
							style:width="{progressPct}%"
							style:background={chakra.active.color}
						></div>
					</div>
				</div>
			</div>
		</Card>
	{/if}

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<section class="grid">
			<Card>
				<div class="panel">
					<p class="eyebrow">Chakras</p>
					<h2>{mergedList().length}</h2>
					<p>{serverChakras.length > 0 ? 'Live atlas + local fallback' : 'Local catalogue'}</p>
				</div>
			</Card>
			<Card>
				<div class="panel">
					<p class="eyebrow">Active</p>
					<h2>{chakra.active?.english ?? 'Idle'}</h2>
					<p>{chakra.playing ? `Meditating · ${progressPct}%` : 'Tap a chakra to begin'}</p>
				</div>
			</Card>
		</section>

		<section class="block">
			<h2>Chakras</h2>
			<div class="list">
				{#each mergedList() as entry}
					<Card hover={true}>
						<div
							class="chakra-card"
							class:av-dominant={audioLinkEnabled && isDominant(entry.id)}
							style:border-left="4px solid {entry.color}"
							style:--av-activation={audioLinkEnabled ? activationFor(entry.id) : 0}
							style:--chakra-colour={entry.color}
						>
							<div class="chakra-head">
								<div>
									<strong>{entry.english}</strong>
									<p>{entry.sanskrit} · {entry.location}</p>
								</div>
								<div class="chakra-head-right">
									<Badge>{entry.frequencyHz} Hz</Badge>
									{#if audioLinkEnabled && visualMod}
										<span class="av-act">act {(activationFor(entry.id) * 100).toFixed(0)}%</span>
									{/if}
								</div>
							</div>
							{#if audioLinkEnabled && visualMod}
								<div class="av-activation-bar" aria-label="Audio activation">
									<div
										class="av-activation-fill"
										style:width="{(activationFor(entry.id) * 100).toFixed(1)}%"
										style:background={entry.color}
									></div>
								</div>
							{/if}
							<p class="meta">{entry.description}</p>
							<div class="meta-row">
								<span>{entry.element}</span>
								<span>
									{entry.scpnLayers.map((layer) => `L${layer}`).join(', ')}
								</span>
							</div>
							<div class="action-row">
								<Button
									variant="primary"
									size="sm"
									onclick={() => startMeditation(entry)}
									disabled={chakra.active?.id === entry.id && chakra.playing}
								>
									{#snippet children()}
										{chakra.active?.id === entry.id && chakra.playing
											? 'Active'
											: 'Meditate'}
									{/snippet}
								</Button>
								<Button variant="ghost" size="sm" onclick={() => previewChakra(entry)}>
									{#snippet children()}Preview layer{/snippet}
								</Button>
							</div>
						</div>
					</Card>
				{/each}
			</div>
		</section>

		{#if previewData}
			<section class="block">
				<h2>Layer preview</h2>
				<Card>
					<div class="detail">
						{#each Object.entries(previewData).slice(0, 10) as [key, value]}
							<div class="row">
								<span>{key.replace(/_/g, ' ')}</span>
								<span>
									{typeof value === 'object' ? JSON.stringify(value).slice(0, 120) : String(value)}
								</span>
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
	.lede, p { color: var(--text-muted); line-height: 1.5; }
	.hero-actions {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
		align-items: flex-end;
	}
	.duration-field {
		display: flex;
		gap: 0.4rem;
		align-items: center;
		font-size: 0.85rem;
		color: var(--text-secondary);
	}
	.duration-field input {
		width: 4rem;
		padding: 0.4rem 0.6rem;
		background: var(--bg-secondary);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		color: inherit;
	}
	.meditation-panel {
		display: grid;
		grid-template-columns: minmax(180px, 260px) 1fr;
		gap: 1.5rem;
		align-items: center;
		padding: 1rem;
	}
	.aura {
		position: relative;
		aspect-ratio: 1;
		border-radius: 50%;
		border: 2px solid transparent;
		display: flex;
		align-items: center;
		justify-content: center;
		animation: pulse 4s ease-in-out infinite;
	}
	@keyframes pulse {
		0%, 100% { transform: scale(1); opacity: 0.85; }
		50% { transform: scale(1.04); opacity: 1; }
	}
	.aura-label { text-align: center; }
	.aura-label .phase { margin: 0; font-size: 1.4rem; font-weight: 600; color: var(--text-primary); }
	.aura-label .muted { margin: 0.25rem 0 0; color: var(--text-secondary); }
	.timer { display: flex; flex-direction: column; gap: 0.75rem; }
	.timer-head { display: flex; justify-content: space-between; gap: 1rem; }
	.metric { margin: 0.25rem 0 0; font-size: 1.6rem; font-family: monospace; }
	.progress-track {
		width: 100%;
		height: 6px;
		background: var(--border);
		border-radius: 999px;
		overflow: hidden;
	}
	.progress-bar {
		height: 100%;
		transition: width 200ms linear;
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
		gap: 0.75rem;
	}
	.panel { padding: 1rem; }
	.block { display: flex; flex-direction: column; gap: 0.75rem; }
	.list { display: flex; flex-direction: column; gap: 0.5rem; }
	.chakra-card {
		width: 100%;
		text-align: left;
		padding: 1rem;
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		transition: box-shadow 0.2s linear, background 0.2s linear;
	}
	.chakra-card.av-dominant {
		box-shadow: 0 0 calc(12px + 20px * var(--av-activation, 0)) color-mix(in srgb, var(--chakra-colour) 80%, transparent);
	}
	.chakra-head-right { display: flex; align-items: center; gap: 0.5rem; }
	.av-act { font-size: 0.72rem; font-family: monospace; color: var(--text-muted); }
	.av-activation-bar { height: 4px; background: var(--bg-primary); border: 1px solid var(--border); border-radius: 3px; overflow: hidden; }
	.av-activation-fill { height: 100%; transition: width 0.1s linear; opacity: calc(0.5 + 0.5 * var(--av-activation, 0)); }
	.chakra-head {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
		align-items: center;
	}
	.chakra-head p, .meta { margin: 0.2rem 0 0; color: var(--text-secondary); }
	.meta-row, .row {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
		font-size: 0.82rem;
	}
	.meta-row { color: var(--text-muted); }
	.row span:last-child {
		color: var(--text-secondary);
		text-align: right;
		overflow-wrap: anywhere;
	}
	.action-row { display: flex; gap: 0.5rem; margin-top: 0.4rem; }
	.detail { padding: 1rem; display: flex; flex-direction: column; gap: 0.35rem; }
	.center { display: flex; justify-content: center; padding: 3rem; }
	@media (max-width: 768px) {
		.hero, .meditation-panel, .chakra-head, .meta-row, .row {
			flex-direction: column;
			align-items: flex-start;
			grid-template-columns: 1fr;
		}
		.hero-actions { align-items: flex-start; }
	}
</style>
