<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — AV Studio
-->
<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { immersiveApi } from '$lib/api/endpoints';
	import { multichannelAudio } from '$lib/audio/multichannel-engine';
	import { prepareMultichannelAudioSession, stopMultichannelAudioSession } from '$lib/audio/multichannel-session.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import { addToast } from '$lib/stores/toast.svelte';

	let journeys = $state<Record<string, unknown>[]>([]);
	let loading = $state(true);
	let multichannelActive = $state(false);
	let mode = $state<'binaural' | 'spatial' | 'soundscape'>('soundscape');
	let carrier = $state(400);
	let beat = $state(10);
	let amplitude = $state(0.55);

	onMount(async () => {
		await immersiveApi.journeys().then((data) => { journeys = data; }).catch(() => {});
		loading = false;
	});

	onDestroy(() => stopMultichannelAudioSession());

	async function start() {
		try {
			await prepareMultichannelAudioSession();
			if (mode === 'binaural') {
				multichannelAudio.createBinauralBeat('av-studio', { carrierHz: carrier, beatHz: beat, amplitude });
			} else if (mode === 'spatial') {
				multichannelAudio.createOscillator('av-studio', carrier, {
					gain: amplitude,
					spatial: { azimuth: 20, elevation: 0, distance: 1.4, rotationSpeed: 6, rotationAxis: 'orbit' }
				});
			} else {
				multichannelAudio.createLayeredSoundscape('av-studio', {
					baseFrequency: carrier,
					beatFrequency: beat,
					amplitude
				});
			}
			multichannelActive = true;
			addToast('AV Studio started', 'success');
		} catch {
			addToast('AV Studio failed', 'error');
		}
	}

	function stop() {
		multichannelAudio.stopAll();
		multichannelActive = false;
		addToast('AV Studio stopped', 'info');
	}
</script>

<svelte:head>
	<title>AV Studio — Fluctara</title>
</svelte:head>

<div class="page">
	<section class="hero">
		<div>
			<p class="eyebrow">AV Studio</p>
			<h1>Audio-visual studio</h1>
			<p class="lede">A dedicated launch surface for multichannel audio and immersive journeys.</p>
			<div style="display:flex; gap:0.5rem; flex-wrap:wrap; margin-top:0.75rem;">
				<a href="/app/audio"><Button variant="secondary">Audio Lab</Button></a>
				<a href="/app/crossmodal"><Button variant="primary">Cross-Modal</Button></a>
				<a href="/app/xr"><Button variant="secondary">WebXR</Button></a>
				<a href="/app/hardware"><Button variant="ghost">Hardware</Button></a>
				<a href="/app/vibrana"><Button variant="ghost">VIBRANA</Button></a>
				<a href="/app/ssgf"><Button variant="ghost">SSGF</Button></a>
				<a href="/app/immersive"><Button variant="ghost">Immersive</Button></a>
				<a href="/app/cymatics"><Button variant="ghost">Cymatics</Button></a>
				<a href="/app/scpn"><Button variant="ghost">SCPN</Button></a>
			</div>
		</div>
		<div class="hero-actions">
			<Button variant="secondary" onclick={multichannelActive ? stop : start}>{multichannelActive ? 'Stop lab' : 'Start lab'}</Button>
		</div>
	</section>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<section class="grid">
			<Card><div class="panel"><p class="eyebrow">Journeys</p><h2>{journeys.length}</h2><p>Available immersive journey presets.</p></div></Card>
			<Card><div class="panel"><p class="eyebrow">Lab</p><h2>{multichannelActive ? 'Active' : 'Idle'}</h2><p>Multichannel output is controlled from this page.</p></div></Card>
			<Card><div class="panel"><p class="eyebrow">Mode</p><h2>{mode}</h2><p>Switch between soundscape, binaural, and spatial styles.</p></div></Card>
		</section>

		<section class="block">
			<h2>Studio controls</h2>
			<Card>
				<div class="controls">
					<label>Mode
						<select bind:value={mode}>
							<option value="soundscape">Layered soundscape</option>
							<option value="binaural">Binaural pair</option>
							<option value="spatial">Spatial orbit</option>
						</select>
					</label>
					<label>Carrier <input type="range" min="120" max="1200" bind:value={carrier} /></label>
					<label>Beat <input type="range" min="1" max="40" step="0.1" bind:value={beat} /></label>
					<label>Amplitude <input type="range" min="0.1" max="1" step="0.01" bind:value={amplitude} /></label>
				</div>
			</Card>
		</section>

		<section class="block">
			<h2>Journeys</h2>
			<div class="list">
				{#each journeys.slice(0, 6) as journey}
					<Card hover={true}>
						<div class="journey-card">
							<strong>{journey.name ?? journey.journey_id ?? 'Journey'}</strong>
							<p>{journey.description ?? journey.environment ?? ''}</p>
							<Badge>{String(journey.category ?? journey.theme ?? 'immersive')}</Badge>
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
	.controls { padding: 1rem; display: grid; gap: 0.75rem; }
	label { display: grid; gap: 0.35rem; font-size: 0.85rem; color: var(--text-secondary); }
	input[type="range"], select { width: 100%; }
	.list { display: flex; flex-direction: column; gap: 0.5rem; }
	.journey-card { padding: 1rem; display: flex; flex-direction: column; gap: 0.35rem; }
	.center { display: flex; justify-content: center; padding: 3rem; }
	@media (max-width: 768px) {
		.hero { flex-direction: column; }
		.hero-actions { justify-content: flex-start; }
	}
</style>
