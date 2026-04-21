<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Voice AI Page
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { auth } from '$lib/stores/auth.svelte';
	import { voiceaiApi, advancedAiApi } from '$lib/api/endpoints';
	import { audioController } from '$lib/audio/controller';
	import { addToast } from '$lib/stores/toast.svelte';
	import { voiceForecastFamilyLinks } from '$lib/ccw/core/navigation/families';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let twin = $state<Record<string, unknown> | null>(null);
	let loading = $state(true);
	let voiceHistory = $state<Record<string, unknown>[]>([]);
	let soundscapeTypes = $state<Record<string, unknown>[]>([]);
	let analysisResult = $state<Record<string, unknown> | null>(null);
	let analysing = $state(false);
	let generatingSoundscape = $state(false);

	function soundscapeStyleFor(type: string): 'ambient' | 'nature' | 'cosmic' | 'minimal' | 'drone' | 'generative' {
		if (['rain', 'ocean', 'forest', 'wind'].includes(type)) return 'nature';
		if (type === 'fireplace') return 'ambient';
		if (type === 'singing_bowls') return 'minimal';
		if (type === 'drone') return 'drone';
		return 'generative';
	}

	function soundscapeMoodFor(type: string): 'calm' | 'focus' | 'energize' | 'meditative' | 'dreamy' {
		if (['rain', 'ocean', 'forest'].includes(type)) return 'calm';
		if (type === 'wind') return 'dreamy';
		if (type === 'fireplace' || type === 'singing_bowls') return 'meditative';
		if (type === 'drone') return 'focus';
		return 'calm';
	}

	const relatedSurfaces = voiceForecastFamilyLinks;
	const supportSurfaces = [
		{ href: '/app/fnirs', label: 'fNIRS' },
		{ href: '/app/lazarus', label: 'Lazarus' },
		{ href: '/app/education', label: 'Learn' },
		{ href: '/app/discoveries', label: 'Discoveries' },
		{ href: '/app/favorites', label: 'Favorites' }
	] as const;

	onMount(async () => {
		const userId = auth.user?.id;
		if (!userId) { loading = false; return; }
		await Promise.allSettled([
			voiceaiApi.getTwin(userId).then(t => { twin = t; }),
			voiceaiApi.voiceHistory(userId, 10).then(h => { voiceHistory = h; }),
			voiceaiApi.soundscapeTypes().then(t => { soundscapeTypes = t; })
		]);
		loading = false;
	});

	async function analyseVoice() {
		const userId = auth.user?.id;
		if (!userId) return;
		analysing = true;
		try {
			analysisResult = await voiceaiApi.analyzeVoice(userId);
			voiceHistory = await voiceaiApi.voiceHistory(userId, 10);
			addToast('Voice analysis complete', 'success');
		} catch { addToast('Analysis failed', 'error'); }
		analysing = false;
	}

	async function generateSoundscape(type: string) {
		generatingSoundscape = true;
		try {
			const blob = await voiceaiApi.generateSoundscapeWav({
				duration_minutes: 15,
				style: soundscapeStyleFor(type),
				mood: soundscapeMoodFor(type),
				evolution_rate: 0.5
			});
			await audioController.playWav(blob);
			addToast(`${type} soundscape playing`, 'success');
		} catch { addToast('Soundscape generation failed', 'error'); }
		generatingSoundscape = false;
	}

	async function updateTwin(key: string, value: number) {
		const userId = auth.user?.id;
		if (!userId) return;
		try {
			twin = await voiceaiApi.updateTwin(userId, { [key]: value });
		} catch { addToast('Twin update failed', 'error'); }
	}
</script>

<svelte:head><title>Voice AI — Fluctara</title></svelte:head>

<TierGate required="pro">
	<div class="page">
	<h2>Voice AI</h2>
	<p class="subtitle">Voice biomarkers, generative soundscapes, and digital twin</p>
	<div class="top-actions">
		{#each relatedSurfaces as surface}
			<a href={surface.href}><Button variant="secondary">Open {surface.label}</Button></a>
		{/each}
		{#each supportSurfaces as surface}
			<a href={surface.href}><Button variant="ghost">Open {surface.label}</Button></a>
		{/each}
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<div class="grid-2">
			<section>
				<h3>Voice Analysis</h3>
				<Card>
					<div class="voice-card">
						<p class="info">Analyse vocal biomarkers: pitch, jitter, shimmer, HNR, stress and fatigue indicators.</p>
						<Button variant="primary" size="sm" onclick={analyseVoice} loading={analysing}>Analyse Voice</Button>
						{#if analysisResult}
							<div class="analysis-result">
								<div class="result-header">
									<Badge variant={analysisResult.mood_estimate === 'relaxed' ? 'success' : analysisResult.mood_estimate === 'stressed' ? 'warning' : 'info'}>
										{analysisResult.mood_estimate}
									</Badge>
								</div>
								<div class="result-grid">
									<div class="result-item">
										<span class="result-label">Pitch</span>
										<span class="result-val">{Number(analysisResult.pitch_mean_hz ?? 0).toFixed(1)} Hz</span>
									</div>
									<div class="result-item">
										<span class="result-label">Jitter</span>
										<span class="result-val">{analysisResult.jitter_pct}%</span>
									</div>
									<div class="result-item">
										<span class="result-label">Shimmer</span>
										<span class="result-val">{analysisResult.shimmer_pct}%</span>
									</div>
									<div class="result-item">
										<span class="result-label">HNR</span>
										<span class="result-val">{analysisResult.hnr_db} dB</span>
									</div>
									<div class="result-item">
										<span class="result-label">Stress</span>
										<span class="result-val">{(Number(analysisResult.stress_indicator ?? 0) * 100).toFixed(0)}%</span>
									</div>
									<div class="result-item">
										<span class="result-label">Fatigue</span>
										<span class="result-val">{(Number(analysisResult.fatigue_indicator ?? 0) * 100).toFixed(0)}%</span>
									</div>
								</div>
							</div>
						{/if}
					</div>
				</Card>

				{#if voiceHistory.length > 0}
					<h3 class="mt">History</h3>
					<Card>
						<div class="history-list">
							{#each voiceHistory.slice(0, 5) as entry}
								<div class="history-row">
									<Badge variant={entry.mood_estimate === 'relaxed' ? 'success' : entry.mood_estimate === 'stressed' ? 'warning' : 'info'}>
										{entry.mood_estimate}
									</Badge>
									<span class="history-pitch">{Number(entry.pitch_mean_hz ?? 0).toFixed(0)} Hz</span>
									<span class="history-stress">Stress: {(Number(entry.stress_indicator ?? 0) * 100).toFixed(0)}%</span>
									<span class="history-date">{entry.analyzed_at ? new Date(entry.analyzed_at as string).toLocaleDateString() : ''}</span>
								</div>
							{/each}
						</div>
					</Card>
				{/if}
			</section>

			<section>
				<h3>Digital Twin</h3>
				<Card>
					<div class="twin-card">
						{#if twin}
							{#each ['stress_level', 'energy_level', 'focus_level', 'sleep_quality', 'coherence'] as key}
								<div class="twin-row">
									<span>{key.replace(/_/g, ' ').replace('level', '')}</span>
									<div class="twin-slider">
										<input type="range" min="0" max="1" step="0.05"
											value={Number(twin[key] ?? 0.5)}
											oninput={(e) => updateTwin(key.replace('_level', ''), parseFloat((e.target as HTMLInputElement).value))} />
										<span class="val">{(Number(twin[key] ?? 0.5) * 100).toFixed(0)}%</span>
									</div>
								</div>
							{/each}
							{#if twin.recommended_protocol}
								<div class="twin-recommend">
									<span class="rec-label">Recommended:</span>
									<Badge>{twin.recommended_protocol}</Badge>
								</div>
							{/if}
						{:else}
							<p class="empty">No digital twin data yet. Run a voice analysis to initialise.</p>
						{/if}
					</div>
				</Card>

				<h3 class="mt">Soundscapes</h3>
				<Card>
					<div class="soundscape-card">
						<p class="info">AI-generated ambient soundscapes for relaxation and focus.</p>
						<div class="soundscape-grid">
							{#each soundscapeTypes.length > 0 ? soundscapeTypes : [{type: 'rain'}, {type: 'ocean'}, {type: 'forest'}, {type: 'drone'}] as sc}
								<button class="sc-btn" onclick={() => generateSoundscape((sc.type ?? sc) as string)} disabled={generatingSoundscape}>
									{(sc.type ?? sc) as string}
								</button>
							{/each}
						</div>
					</div>
				</Card>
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
	.top-actions { display: flex; gap: 0.5rem; flex-wrap: wrap; margin-bottom: 1.25rem; }
	section { margin-bottom: 2rem; }
	.grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
	.center { display: flex; justify-content: center; padding: 3rem; }
	.twin-card, .voice-card, .soundscape-card { padding: 1rem; display: flex; flex-direction: column; gap: 0.75rem; }
	.twin-row { display: flex; justify-content: space-between; align-items: center; text-transform: capitalize; font-size: 0.875rem; gap: 0.5rem; }
	.twin-slider { display: flex; align-items: center; gap: 0.5rem; }
	.twin-slider input[type="range"] { width: 100px; accent-color: var(--accent-cyan); }
	.val { font-weight: 600; font-family: monospace; font-size: 0.8125rem; min-width: 2.5rem; text-align: right; }
	.twin-recommend { display: flex; align-items: center; gap: 0.5rem; margin-top: 0.5rem; padding-top: 0.5rem; border-top: 1px solid var(--border); }
	.rec-label { font-size: 0.8125rem; color: var(--text-secondary); }
	.info { font-size: 0.875rem; color: var(--text-secondary); margin: 0; }
	.empty { color: var(--text-muted); font-size: 0.8125rem; }
	.analysis-result { margin-top: 0.5rem; }
	.result-header { margin-bottom: 0.5rem; }
	.result-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.5rem; }
	.result-item { display: flex; flex-direction: column; gap: 0.125rem; }
	.result-label { font-size: 0.625rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); }
	.result-val { font-size: 0.875rem; font-weight: 600; font-family: monospace; }
	.history-list { padding: 0.75rem; display: flex; flex-direction: column; gap: 0.5rem; }
	.history-row { display: flex; align-items: center; gap: 0.5rem; font-size: 0.8125rem; }
	.history-pitch { font-family: monospace; }
	.history-stress { color: var(--text-secondary); }
	.history-date { color: var(--text-muted); font-size: 0.75rem; margin-left: auto; }
	.soundscape-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(100px, 1fr)); gap: 0.375rem; }
	.sc-btn {
		padding: 0.5rem; text-transform: capitalize; font-size: 0.8125rem;
		background: var(--bg-primary); border: 1px solid var(--border);
		border-radius: var(--radius-md); color: var(--text-primary);
		cursor: pointer; transition: border-color var(--transition-fast);
	}
	.sc-btn:hover { border-color: var(--accent-cyan); }
	.sc-btn:disabled { opacity: 0.5; cursor: not-allowed; }
	@media (max-width: 768px) {
		.grid-2 { grid-template-columns: 1fr; }
		.result-grid { grid-template-columns: repeat(2, 1fr); }
	}
</style>
