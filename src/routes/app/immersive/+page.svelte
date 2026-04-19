<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Immersive Audio (journeys, noise gen, spatial, session lifecycle)
-->
<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { immersiveApi } from '$lib/api/endpoints';
	import { audioController } from '$lib/audio/controller';
	import { multichannelAudio } from '$lib/audio/multichannel-engine';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let journeys = $state<Record<string, unknown>[]>([]);
	let noiseTypes = $state<Record<string, unknown>[]>([]);
	let selectedJourney = $state<Record<string, unknown> | null>(null);
	let activeSession = $state<Record<string, unknown> | null>(null);
	let selectedNoise = $state('pink');
	let spatialResult = $state<Record<string, unknown> | null>(null);
	let azimuth = $state(45);
	let elevation = $state(0);
	let distance = $state(2.0);
	let multichannelCarrier = $state(400);
	let multichannelBeat = $state(10);
	let multichannelAmplitude = $state(0.55);
	let multichannelPreset = $state<'pure' | 'warm' | 'bright' | 'ethereal' | 'tibetan' | 'crystal' | 'om' | 'schumann'>('warm');
	let multichannelAzimuth = $state(0);
	let multichannelElevation = $state(0);
	let multichannelDistance = $state(1.3);
	let multichannelSpeed = $state(8);
	let multichannelActive = $state(false);
	let loading = $state(true);
	let generating = $state(false);
	let computing = $state(false);
	let multichannelBusy = $state(false);

	onMount(async () => {
		await Promise.allSettled([
			immersiveApi.journeys().then(j => {
				const d = j as unknown as Record<string, unknown>;
				journeys = (d.journeys ?? j) as Record<string, unknown>[];
			}),
			immersiveApi.noiseTypes().then(n => {
				const d = n as unknown as Record<string, unknown>;
				noiseTypes = (d.types ?? n) as Record<string, unknown>[];
				if (noiseTypes.length > 0) selectedNoise = String(noiseTypes[0].name ?? noiseTypes[0].type ?? noiseTypes[0]);
			}),
		]);
		loading = false;
	});

	onDestroy(() => {
		multichannelAudio.stopAll();
	});

	async function viewJourney(journeyId: string) {
		try {
			selectedJourney = await immersiveApi.journey(journeyId);
		} catch { addToast('Failed to load journey', 'error'); }
	}

	async function startSession(journeyId: string) {
		try {
			activeSession = await immersiveApi.start({ journey_id: journeyId });
			addToast('Immersive session started', 'success');
		} catch { addToast('Failed to start', 'error'); }
	}

	async function stopSession() {
		if (!activeSession) return;
		const sid = String(activeSession.session_id ?? activeSession.id ?? '');
		try {
			await immersiveApi.stop(sid);
			activeSession = null;
			addToast('Session stopped', 'info');
		} catch { addToast('Failed to stop', 'error'); }
	}

	async function generateNoise() {
		generating = true;
		try {
			const blob = await immersiveApi.coloredNoiseWav({
				duration_minutes: 1,
				noise_color: selectedNoise,
				volume: 0.6
			});
			await audioController.playWav(blob);
			addToast(`${selectedNoise} noise playing`, 'success');
		} catch { addToast('Generation failed', 'error'); }
		generating = false;
	}

	async function startMultichannel(mode: 'binaural' | 'spatial' | 'soundscape') {
		multichannelBusy = true;
		try {
			await multichannelAudio.initialize();
			multichannelAudio.stopAll();

			if (mode === 'binaural') {
				multichannelAudio.createBinauralBeat('immersive-lab', {
					carrierHz: multichannelCarrier,
					beatHz: multichannelBeat,
					amplitude: multichannelAmplitude,
					harmonicPreset: multichannelPreset
				});
			} else if (mode === 'spatial') {
				multichannelAudio.createOscillator('immersive-lab:spatial', multichannelCarrier, {
					gain: multichannelAmplitude,
					harmonicPreset: multichannelPreset,
					spatial: {
						azimuth: multichannelAzimuth,
						elevation: multichannelElevation,
						distance: multichannelDistance,
						rotationSpeed: multichannelSpeed,
						rotationAxis: 'orbit'
					}
				});
				multichannelAudio.startSpatialRotation('immersive-lab:spatial', {
					azimuth: multichannelAzimuth,
					elevation: multichannelElevation,
					distance: multichannelDistance,
					rotationSpeed: multichannelSpeed,
					rotationAxis: 'orbit'
				});
			} else {
				multichannelAudio.createLayeredSoundscape('immersive-lab', {
					baseFrequency: multichannelCarrier,
					beatFrequency: multichannelBeat,
					amplitude: multichannelAmplitude,
					harmonicPreset: multichannelPreset,
					rotationSpeed: multichannelSpeed
				});
			}

			multichannelActive = true;
			addToast(`Multichannel ${mode} started`, 'success');
		} catch {
			addToast('Multichannel audio failed', 'error');
		}
		multichannelBusy = false;
	}

	function stopMultichannel() {
		multichannelAudio.stopAll();
		multichannelActive = false;
		addToast('Multichannel audio stopped', 'info');
	}

	async function computeSpatial() {
		computing = true;
		try {
			spatialResult = await immersiveApi.spatialCompute({ azimuth, elevation, distance });
			addToast('Spatial HRTF computed', 'success');
		} catch { addToast('Spatial compute failed', 'error'); }
		computing = false;
	}

	function closeJourney() { selectedJourney = null; }
</script>

<svelte:head><title>Immersive Audio — Fluctara</title></svelte:head>

<TierGate required="pro">
<div class="page">
	<h2>Immersive Audio</h2>
	<p class="subtitle">3D spatial soundscapes, HRTF positioning, and therapeutic journeys</p>
	<div class="top-actions">
		<a href="/app/audio"><Button variant="secondary">Open Audio Lab</Button></a>
		<a href="/app/av-studio"><Button variant="secondary">Open AV Studio</Button></a>
		<a href="/app/cymatics"><Button variant="ghost">Open Cymatics</Button></a>
		<a href="/app/xr"><Button variant="ghost">Open WebXR</Button></a>
		<a href="/app/vibrana"><Button variant="ghost">Open VIBRANA</Button></a>
		<a href="/app/crossmodal"><Button variant="ghost">Open Cross-Modal</Button></a>
		<a href="/app/ssgf"><Button variant="ghost">Open SSGF</Button></a>
		<a href="/app/scpn"><Button variant="ghost">Open SCPN</Button></a>
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<!-- Active session -->
		{#if activeSession}
			<Card>
				<div class="active-panel">
					<Badge variant="success">Session Active</Badge>
					<p>{activeSession.journey_id ?? 'Immersive session'}</p>
					<Button variant="secondary" size="sm" onclick={stopSession}>Stop</Button>
				</div>
			</Card>
		{/if}

		<!-- Journey detail -->
		{#if selectedJourney}
			<Card>
				<div class="journey-detail">
					<div class="detail-header">
						<h3>{selectedJourney.name ?? selectedJourney.journey_id ?? 'Journey'}</h3>
						<button class="close-btn" onclick={closeJourney}>×</button>
					</div>
					<p class="desc">{selectedJourney.description ?? ''}</p>
					{#each Object.entries(selectedJourney).filter(([k]) => k !== 'name' && k !== 'description' && k !== 'journey_id').slice(0, 6) as [key, val]}
						<div class="kv-row">
							<span class="kv-key">{key.replace(/_/g, ' ')}</span>
							<span class="kv-val">{typeof val === 'number' ? val.toFixed(1) : String(val)}</span>
						</div>
					{/each}
					<Button variant="primary" size="sm" onclick={() => startSession(String(selectedJourney!.journey_id ?? selectedJourney!.id))}>Start Journey</Button>
				</div>
			</Card>
		{/if}

		<div class="grid-2">
			<!-- Journeys -->
			<section>
				<h3>Journeys ({journeys.length})</h3>
				{#if journeys.length > 0}
					<div class="journey-list">
						{#each journeys as j}
							<Card hover>
								<button class="journey-card" onclick={() => viewJourney(String(j.journey_id ?? j.id))}>
									<strong>{j.name ?? j.journey_id ?? '—'}</strong>
									<p class="meta">{j.description ?? j.environment ?? ''}</p>
								</button>
							</Card>
						{/each}
					</div>
				{:else}
					<p class="empty">No journeys available.</p>
				{/if}
			</section>

			<!-- Noise + Spatial -->
			<section>
				<h3>Multichannel Lab</h3>
				<Card>
					<div class="noise-panel">
						<div class="form-row">
							<span class="status-label">Status:</span>
							<span class="mode-note">{multichannelActive ? `active · ${multichannelAudio.activeCount} sources` : 'idle'}</span>
						</div>
						<div class="btn-row">
							<Button variant="primary" size="sm" onclick={() => startMultichannel('binaural')} loading={multichannelBusy}>Binaural Pair</Button>
							<Button variant="secondary" size="sm" onclick={() => startMultichannel('spatial')} loading={multichannelBusy}>Spatial Orbit</Button>
							<Button variant="secondary" size="sm" onclick={() => startMultichannel('soundscape')} loading={multichannelBusy}>Layered Soundscape</Button>
						</div>
						<div class="form-row">
							<label for="mc-carrier">Carrier:</label>
							<input id="mc-carrier" type="range" min="120" max="1200" step="1" bind:value={multichannelCarrier} />
							<span class="range-val">{multichannelCarrier} Hz</span>
						</div>
						<div class="form-row">
							<label for="mc-beat">Beat:</label>
							<input id="mc-beat" type="range" min="1" max="40" step="0.1" bind:value={multichannelBeat} />
							<span class="range-val">{multichannelBeat} Hz</span>
						</div>
						<div class="form-row">
							<label for="mc-amp">Amp:</label>
							<input id="mc-amp" type="range" min="0.1" max="1" step="0.01" bind:value={multichannelAmplitude} />
							<span class="range-val">{multichannelAmplitude.toFixed(2)}</span>
						</div>
						<div class="form-row">
							<label for="mc-preset">Preset:</label>
							<select id="mc-preset" bind:value={multichannelPreset}>
								{#each ['pure', 'warm', 'bright', 'ethereal', 'tibetan', 'crystal', 'om', 'schumann'] as preset}
									<option value={preset}>{preset}</option>
								{/each}
							</select>
						</div>
						<div class="form-row">
							<label for="mc-az">Azimuth:</label>
							<input id="mc-az" type="range" min="-180" max="180" bind:value={multichannelAzimuth} />
							<span class="range-val">{multichannelAzimuth}°</span>
						</div>
						<div class="form-row">
							<label for="mc-el">Elevation:</label>
							<input id="mc-el" type="range" min="-90" max="90" bind:value={multichannelElevation} />
							<span class="range-val">{multichannelElevation}°</span>
						</div>
						<div class="form-row">
							<label for="mc-dist">Radius:</label>
							<input id="mc-dist" type="range" min="0.5" max="4" step="0.1" bind:value={multichannelDistance} />
							<span class="range-val">{multichannelDistance.toFixed(1)}m</span>
						</div>
						<div class="form-row">
							<label for="mc-speed">Speed:</label>
							<input id="mc-speed" type="range" min="1" max="20" step="0.1" bind:value={multichannelSpeed} />
							<span class="range-val">{multichannelSpeed.toFixed(1)}</span>
						</div>
						<div class="btn-row">
							<Button variant="ghost" size="sm" onclick={stopMultichannel}>Stop All</Button>
						</div>
					</div>
				</Card>

				<h3>Noise Generator</h3>
				<Card>
					<div class="noise-panel">
						<div class="form-row">
							<label for="noise">Type:</label>
							<select id="noise" bind:value={selectedNoise}>
								{#each noiseTypes as nt}
									<option value={String(nt.name ?? nt.type ?? nt)}>{String(nt.name ?? nt.type ?? nt)}</option>
								{/each}
								{#if noiseTypes.length === 0}
									{#each ['white', 'pink', 'brown', 'blue', 'violet'] as n}
										<option value={n}>{n}</option>
									{/each}
								{/if}
							</select>
						</div>
						<Button variant="primary" size="sm" onclick={generateNoise} loading={generating}>Generate &amp; Play</Button>
					</div>
				</Card>

				<h3>Spatial HRTF</h3>
				<Card>
					<div class="noise-panel">
						<div class="form-row">
							<label for="az">Azimuth:</label>
							<input id="az" type="range" min="-180" max="180" bind:value={azimuth} />
							<span class="range-val">{azimuth}°</span>
						</div>
						<div class="form-row">
							<label for="el">Elevation:</label>
							<input id="el" type="range" min="-90" max="90" bind:value={elevation} />
							<span class="range-val">{elevation}°</span>
						</div>
						<div class="form-row">
							<label for="dist">Distance:</label>
							<input id="dist" type="range" min="0.5" max="10" step="0.5" bind:value={distance} />
							<span class="range-val">{distance}m</span>
						</div>
						<Button variant="secondary" size="sm" onclick={computeSpatial} loading={computing}>Compute HRTF</Button>
						{#if spatialResult}
							<div class="spatial-result">
								{#each Object.entries(spatialResult).filter(([k]) => !k.startsWith('_')).slice(0, 6) as [key, val]}
									<div class="kv-row">
										<span class="kv-key">{key.replace(/_/g, ' ')}</span>
										<span class="kv-val">{typeof val === 'number' ? (val as number).toFixed(3) : String(val)}</span>
									</div>
								{/each}
							</div>
						{/if}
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
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; margin-bottom: 1.5rem; }
	.top-actions { display: flex; gap: 0.5rem; flex-wrap: wrap; margin-bottom: 1.25rem; }
	section { margin-bottom: 2rem; }
	.grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
	.active-panel { padding: 1.25rem; display: flex; align-items: center; gap: 0.75rem; margin-bottom: 1rem; }
	.journey-detail { padding: 1.5rem; margin-bottom: 1rem; }
	.detail-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.75rem; }
	.detail-header h3 { margin: 0; }
	.close-btn { background: none; border: none; color: var(--text-muted); cursor: pointer; font-size: 1.25rem; }
	.desc { font-size: 0.875rem; color: var(--text-secondary); margin-bottom: 0.75rem; }
	.kv-row { display: flex; justify-content: space-between; font-size: 0.8125rem; text-transform: capitalize; padding: 0.125rem 0; }
	.kv-key { color: var(--text-muted); }
	.kv-val { font-weight: 600; font-family: monospace; }
	.journey-list { display: flex; flex-direction: column; gap: 0.5rem; }
	.journey-card { padding: 0.75rem; width: 100%; text-align: left; background: none; border: none; cursor: pointer; font: inherit; color: var(--text-primary); }
	.noise-panel { padding: 1rem; display: flex; flex-direction: column; gap: 0.75rem; }
	.form-row { display: flex; align-items: center; gap: 0.5rem; font-size: 0.8125rem; }
	.form-row label { min-width: 50px; color: var(--text-secondary); }
	.status-label { min-width: 50px; color: var(--text-secondary); }
	.form-row select { flex: 1; padding: 0.375rem 0.5rem; border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--bg-primary); color: var(--text-primary); font-size: 0.8125rem; text-transform: capitalize; }
	.btn-row { display: flex; gap: 0.5rem; }
	.mode-note { color: var(--text-secondary); font-size: 0.8125rem; text-transform: lowercase; }
	.meta { font-size: 0.8125rem; color: var(--text-secondary); margin: 0.125rem 0 0; }
	.range-val { font-weight: 700; font-family: monospace; min-width: 40px; text-align: right; font-size: 0.8125rem; }
	.spatial-result { margin-top: 0.75rem; padding-top: 0.75rem; border-top: 1px solid var(--border); display: flex; flex-direction: column; gap: 0.25rem; }
	.empty { color: var(--text-muted); font-size: 0.875rem; text-align: center; padding: 1rem; }
	.center { display: flex; justify-content: center; padding: 3rem; }
	@media (max-width: 768px) { .grid-2 { grid-template-columns: 1fr; } }
</style>
