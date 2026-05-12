<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Audio Laboratory
-->
<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { audioApi } from '$lib/api/endpoints';
	import { audioFeed } from '$lib/ccw/runtime/audio-feed/audio-feed.svelte';
	import { playSharedAudioBlob, stopSharedAudioPlayback } from '$lib/ccw/runtime/audio-feed/audio-playback.svelte';
	import { audio as sessionAudio } from '$lib/ccw/runtime/audio/audio-runtime.svelte';
	import {
		pauseSessionAudioPlan,
		resumeSessionAudioPlan,
		startSessionAudioPlan,
		stopAllAudioTransport,
		stopSessionAudioPlan
	} from '$lib/ccw/runtime/audio-session/audio-session.svelte';
	import { BUILT_IN_PLANS } from '$lib/ccw/runtime/audio/session-plans';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import { audioLabFamilyLinks } from '$lib/ccw/core/navigation/families';

	type AudioMode = 'binaural' | 'isochronic' | 'noise' | 'mix' | 'multichannel' | 'chaos' | 'binaural-chaos' | 'isochronic-chaos' | 'generative';

	const modeMeta: Record<AudioMode, { label: string; description: string }> = {
		binaural: {
			label: 'Binaural',
			description: 'Carrier and beat frequency pair for the standard entrainment runtime.'
		},
		isochronic: {
			label: 'Isochronic',
			description: 'Pulsed carrier stimulation with explicit duty cycle and edge shaping.'
		},
		noise: {
			label: 'Noise',
			description: 'Coloured-noise synthesis for masking, ambience, and protocol layers.'
		},
		mix: {
			label: 'Mix',
			description: 'Backend mixer for multi-carrier WAV rendering with master ramp control.'
		},
		multichannel: {
			label: 'Multichannel',
			description: 'Backend multichannel renderer returning a ZIP of channel-specific WAV files.'
		},
		chaos: {
			label: 'Chaos',
			description: 'Chaotic attractor based signal generation for experimental audio studies.'
		},
		'binaural-chaos': {
			label: 'Binaural Chaos',
			description: 'Binaural carrier with chaos modulation for adaptive stimulation.'
		},
		'isochronic-chaos': {
			label: 'Isochronic Chaos',
			description: 'Pulsed entrainment with chaotic envelope shaping.'
		},
		generative: {
			label: 'Generative',
			description: 'Model-driven audio synthesis using the current carrier and beat parameters.'
		}
	};

	let mode = $state<AudioMode>('binaural');
	let carrierHz = $state(528);
	let beatHz = $state(8);
	let durationS = $state(12);
	let amplitude = $state(0.8);
	let sampleRate = $state(44100);
	let bitDepth = $state<16 | 24 | 32>(16);
	let chaosType = $state('lorenz');
	let chaosIntensity = $state(0.65);
	let dutyCycle = $state(0.5);
	let edgeSamples = $state(220);
	let noiseColor = $state<'white' | 'pink' | 'brown' | 'blue' | 'violet'>('pink');
	let noiseSeed = $state(42);
	let masterAmplitude = $state(0.85);
	let rampSeconds = $state(2);
	let mixCarriers = $state('[{"carrier_hz":528,"beat_hz":8,"amplitude":0.5},{"carrier_hz":396,"beat_hz":4,"amplitude":0.35}]');
	let modelPath = $state('');
	let latentDim = $state(32);
	let volume = $state(0.8);
	let running = $state(false);
	let loading = $state(true);
	let lastStatus = $state<Record<string, unknown> | null>(null);
	let archiveUrl = $state<string | null>(null);
	let archiveName = $state<string | null>(null);

	const planIds = Object.keys(BUILT_IN_PLANS);
	let selectedPlanId = $state(planIds[0] ?? 'alpha-focus-20');
	let planBusy = $state(false);

	onMount(async () => {
		audioFeed.setVolume(volume);
		loading = false;
	});

	onDestroy(() => {
		if (archiveUrl) URL.revokeObjectURL(archiveUrl);
		stopAllAudioTransport();
	});

	async function startSessionPlan() {
		if (planBusy) return;
		planBusy = true;
		try {
			const plan = await startSessionAudioPlan(selectedPlanId);
			addToast(`Started ${plan.name}`, 'success');
		} catch (error) {
			addToast(
				`Unable to start plan: ${(error as Error).message ?? 'unknown error'}`,
				'error'
			);
		} finally {
			planBusy = false;
		}
	}

	function pauseSessionPlan() {
		pauseSessionAudioPlan();
		addToast('Session plan paused', 'info');
	}

	function resumeSessionPlan() {
		resumeSessionAudioPlan();
		addToast('Session plan resumed', 'info');
	}

	function stopSessionPlan() {
		stopSessionAudioPlan();
		addToast('Session plan stopped', 'info');
	}

	function formatDurationMs(ms: number): string {
		const total = Math.max(0, Math.floor(ms / 1000));
		const m = Math.floor(total / 60);
		const s = total % 60;
		return `${m}:${String(s).padStart(2, '0')}`;
	}

	function modeLabel(current: AudioMode): string {
		return modeMeta[current].label;
	}

	function modeDescription(current: AudioMode): string {
		return modeMeta[current].description;
	}

	function selectMode(nextMode: AudioMode) {
		mode = nextMode;
		lastStatus = null;
		clearArchive();
	}

	function applyVolume() {
		audioFeed.setVolume(volume);
	}

	async function stopAudio() {
		stopSharedAudioPlayback();
		addToast('Audio stopped', 'info');
	}

	function clearArchive() {
		if (archiveUrl) URL.revokeObjectURL(archiveUrl);
		archiveUrl = null;
		archiveName = null;
	}

	async function playAudioBlob(blob: Blob, status: Record<string, unknown>) {
		clearArchive();
		await playSharedAudioBlob(blob, `audio lab: ${modeLabel(mode)}`);
		lastStatus = status;
	}

	function parsedMixCarriers(): Record<string, unknown>[] {
		const parsed = JSON.parse(mixCarriers) as unknown;
		if (!Array.isArray(parsed)) throw new Error('Mix carriers must be a JSON array');
		return parsed.map((entry) => {
			if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
				throw new Error('Each mix carrier must be an object');
			}
			return entry as Record<string, unknown>;
		});
	}

	function exposeArchive(blob: Blob, status: Record<string, unknown>) {
		stopSharedAudioPlayback();
		clearArchive();
		archiveName = `fluctara-${mode}-${Date.now()}.zip`;
		archiveUrl = URL.createObjectURL(blob);
		lastStatus = status;
	}

	async function generateAudio() {
		running = true;
		try {
			audioFeed.setVolume(volume);
			if (mode === 'binaural') {
				const blob = await audioApi.binaural({ carrier_hz: carrierHz, beat_hz: beatHz, duration_s: durationS, amplitude });
				await playAudioBlob(blob, { mode, carrier_hz: carrierHz, beat_hz: beatHz, duration_s: durationS });
			} else if (mode === 'isochronic') {
				const blob = await audioApi.isochronic({
					carrier_hz: carrierHz,
					pulse_hz: beatHz,
					amplitude,
					duty_cycle: dutyCycle,
					edge_samples: edgeSamples,
					duration_s: durationS,
					sample_rate: sampleRate,
					bit_depth: bitDepth
				});
				await playAudioBlob(blob, { mode, carrier_hz: carrierHz, pulse_hz: beatHz, duty_cycle: dutyCycle, edge_samples: edgeSamples, duration_s: durationS });
			} else if (mode === 'noise') {
				const blob = await audioApi.noise({
					color: noiseColor,
					amplitude,
					duration_s: durationS,
					sample_rate: sampleRate,
					bit_depth: bitDepth,
					seed: noiseSeed
				});
				await playAudioBlob(blob, { mode, color: noiseColor, seed: noiseSeed, duration_s: durationS, sample_rate: sampleRate, bit_depth: bitDepth });
			} else if (mode === 'mix') {
				const carriers = parsedMixCarriers();
				const blob = await audioApi.mix({
					carriers,
					master_amplitude: masterAmplitude,
					ramp_seconds: rampSeconds,
					duration_s: durationS,
					sample_rate: sampleRate,
					bit_depth: bitDepth
				});
				await playAudioBlob(blob, { mode, carriers: carriers.length, master_amplitude: masterAmplitude, ramp_seconds: rampSeconds, duration_s: durationS });
			} else if (mode === 'multichannel') {
				const carriers = parsedMixCarriers();
				const blob = await audioApi.multichannel({
					carriers,
					master_amplitude: masterAmplitude,
					ramp_seconds: rampSeconds,
					duration_s: durationS,
					sample_rate: sampleRate,
					bit_depth: bitDepth
				});
				exposeArchive(blob, { mode, carriers: carriers.length, master_amplitude: masterAmplitude, ramp_seconds: rampSeconds, duration_s: durationS, archive: 'zip' });
			} else if (mode === 'chaos') {
				const blob = await audioApi.chaos({
					attractor_type: chaosType,
					dt: 0.01,
					duration_s: durationS,
					sample_rate: sampleRate,
					bit_depth: bitDepth
				});
				await playAudioBlob(blob, { mode, attractor_type: chaosType, duration_s: durationS, sample_rate: sampleRate, bit_depth: bitDepth });
			} else if (mode === 'binaural-chaos') {
				const blob = await audioApi.binauralChaos({
					carrier_hz: carrierHz,
					beat_hz: beatHz,
					duration_s: durationS,
					amplitude,
					chaos_type: chaosType,
					chaos_intensity: chaosIntensity,
					bit_depth: bitDepth
				});
				await playAudioBlob(blob, { mode, carrier_hz: carrierHz, beat_hz: beatHz, duration_s: durationS, chaos_type: chaosType, chaos_intensity: chaosIntensity });
			} else if (mode === 'isochronic-chaos') {
				const blob = await audioApi.isochronicChaos({
					carrier_hz: carrierHz,
					pulse_hz: beatHz,
					amplitude,
					duty_cycle: dutyCycle,
					duration_s: durationS,
					sample_rate: sampleRate,
					bit_depth: bitDepth
				});
				await playAudioBlob(blob, { mode, carrier_hz: carrierHz, pulse_hz: beatHz, duration_s: durationS, duty_cycle: dutyCycle });
			} else {
				const blob = await audioApi.generative({
					model_path: modelPath || undefined,
					latent_dim: latentDim,
					carrier_hz: carrierHz,
					beat_hz: beatHz,
					duration_s: durationS,
					sample_rate: sampleRate,
					bit_depth: bitDepth
				});
				await playAudioBlob(blob, { mode, model_path: modelPath || null, latent_dim: latentDim, carrier_hz: carrierHz, beat_hz: beatHz, duration_s: durationS });
			}
			addToast(`Generated ${modeLabel(mode)} audio`, 'success');
		} catch {
			addToast('Audio generation failed', 'error');
		} finally {
			running = false;
		}
	}

	function stringifyStatus(): Array<{ key: string; value: string }> {
		if (!lastStatus) return [];
		return Object.entries(lastStatus)
			.filter(([, value]) => ['string', 'number', 'boolean'].includes(typeof value))
			.slice(0, 12)
			.map(([key, value]) => ({ key, value: String(value) }));
	}

	const launcherLinks = audioLabFamilyLinks;
</script>

<svelte:head>
	<title>Audio Lab — Fluctara</title>
</svelte:head>

<TierGate required="pro">
<div class="page">
	<section class="hero">
		<div>
			<p class="eyebrow">Audio lab</p>
			<h1>Audio Lab</h1>
			<p class="lede">
				Generate binaural, chaotic, isochronic, and generative audio from the same runtime used by the
				player, atlas, immersive, and AV Studio surfaces.
			</p>
			<div class="launcher-strip">
				{#each launcherLinks as link}
					<a href={link.href}><Button variant="ghost" size="sm">{link.label}</Button></a>
				{/each}
			</div>
		</div>
		<div class="hero-actions">
			<Badge variant={running ? 'success' : 'default'}>{running ? 'Playing' : 'Idle'}</Badge>
			<Button variant="secondary" onclick={stopAudio}>Stop</Button>
			<Button variant="primary" onclick={generateAudio} loading={running}>Generate</Button>
		</div>
	</section>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<Card>
			<div class="panel">
				<div class="panel-head">
					<div>
						<p class="eyebrow">Session plans</p>
						<h2>Multi-scene sessions</h2>
						<p class="muted">
							Drive a timed sequence of scenes (warmup → peak → taper) via the audio runtime.
							Transitions crossfade automatically; plan status is reactive and the current scene
							is reported live.
						</p>
					</div>
					<Badge variant={sessionAudio.playing ? 'success' : 'default'}>
						{sessionAudio.playing
							? `Playing — ${sessionAudio.currentScene?.label ?? 'scene'}`
							: 'Idle'}
					</Badge>
				</div>
				<div class="plan-controls">
					<label>
						<span>Plan</span>
						<select bind:value={selectedPlanId} disabled={sessionAudio.playing}>
							{#each planIds as id}
								{@const p = BUILT_IN_PLANS[id]()}
								<option value={id}>{p.name} — {p.description}</option>
							{/each}
						</select>
					</label>
					<div class="plan-actions">
						{#if !sessionAudio.plan}
							<Button variant="primary" onclick={startSessionPlan} loading={planBusy}>Start</Button>
						{:else if sessionAudio.playing}
							<Button variant="secondary" onclick={pauseSessionPlan}>Pause</Button>
							<Button variant="ghost" onclick={stopSessionPlan}>Stop</Button>
						{:else}
							<Button variant="primary" onclick={resumeSessionPlan}>Resume</Button>
							<Button variant="ghost" onclick={stopSessionPlan}>Stop</Button>
						{/if}
					</div>
				</div>
				{#if sessionAudio.plan && sessionAudio.position}
					<div class="plan-status">
						<div>
							<span class="eyebrow">Scene</span>
							<strong>{sessionAudio.currentScene?.label ?? '—'}</strong>
						</div>
						<div>
							<span class="eyebrow">Elapsed</span>
							<strong>{formatDurationMs(sessionAudio.position.totalElapsedMs)}</strong>
						</div>
						<div>
							<span class="eyebrow">Next</span>
							<strong>{sessionAudio.nextScene?.label ?? 'end'}</strong>
						</div>
						<div>
							<span class="eyebrow">Transition</span>
							<strong>
								{sessionAudio.position.isInTransition
									? `${Math.round(sessionAudio.position.transitionProgress * 100)}%`
									: 'stable'}
							</strong>
						</div>
					</div>
				{/if}
				<div class="scene-toggles">
					<span class="eyebrow">Scene layers (engage / disengage)</span>
					<div class="toggle-row">
						{#each sessionAudio.sceneTypes as sceneType}
							<label class="toggle">
								<input
									type="checkbox"
									checked={sessionAudio.enabledSceneTypes[sceneType]}
									onchange={() => sessionAudio.toggleSceneType(sceneType)}
								/>
								<span>{sceneType}</span>
							</label>
						{/each}
					</div>
				</div>
			</div>
		</Card>

		<section class="mode-grid" aria-label="Audio mode selector">
			{#each Object.keys(modeMeta) as key}
				{@const current = key as AudioMode}
				<button class="mode-card" class:active={mode === current} onclick={() => selectMode(current)}>
					<strong>{modeLabel(current)}</strong>
					<p>{modeDescription(current)}</p>
				</button>
			{/each}
		</section>

		<section class="controls">
			<Card>
				<div class="panel">
					<div class="panel-head">
						<div>
							<p class="eyebrow">Core controls</p>
							<h2>{modeLabel(mode)}</h2>
							<p class="muted">{modeDescription(mode)}</p>
						</div>
						<Badge variant="info">{mode}</Badge>
					</div>
					<div class="control-grid">
						<label>
							<span>Carrier Hz</span>
							<input type="number" bind:value={carrierHz} min="40" max="2000" step="1" />
						</label>
						<label>
							<span>Beat Hz</span>
							<input type="number" bind:value={beatHz} min="0.1" max="40" step="0.1" />
						</label>
						<label>
							<span>Duration (s)</span>
							<input type="number" bind:value={durationS} min="1" max="600" step="1" />
						</label>
						<label>
							<span>Amplitude</span>
							<input type="range" bind:value={amplitude} min="0.05" max="1" step="0.01" oninput={applyVolume} />
						</label>
						<label>
							<span>Volume</span>
							<input type="range" bind:value={volume} min="0" max="1" step="0.01" oninput={applyVolume} />
						</label>
						<label>
							<span>Sample rate</span>
							<input type="number" bind:value={sampleRate} min="22050" max="96000" step="1000" />
						</label>
						<label>
							<span>Bit depth</span>
							<select bind:value={bitDepth}>
								<option value={16}>16 bit</option>
								<option value={24}>24 bit</option>
								<option value={32}>32 bit</option>
							</select>
						</label>
						<label>
							<span>Chaos type</span>
							<input bind:value={chaosType} placeholder="lorenz" />
						</label>
						<label>
							<span>Chaos intensity</span>
							<input type="range" bind:value={chaosIntensity} min="0" max="1" step="0.01" />
						</label>
						<label>
							<span>Duty cycle</span>
							<input type="range" bind:value={dutyCycle} min="0.05" max="0.95" step="0.01" />
						</label>
						<label>
							<span>Edge samples</span>
							<input type="number" bind:value={edgeSamples} min="0" max="4410" step="1" />
						</label>
						<label>
							<span>Noise colour</span>
							<select bind:value={noiseColor}>
								<option value="white">white</option>
								<option value="pink">pink</option>
								<option value="brown">brown</option>
								<option value="blue">blue</option>
								<option value="violet">violet</option>
							</select>
						</label>
						<label>
							<span>Noise seed</span>
							<input type="number" bind:value={noiseSeed} min="0" step="1" />
						</label>
						<label>
							<span>Master amplitude</span>
							<input type="range" bind:value={masterAmplitude} min="0" max="1" step="0.01" />
						</label>
						<label>
							<span>Ramp seconds</span>
							<input type="number" bind:value={rampSeconds} min="0" max="30" step="0.1" />
						</label>
						<label class="wide">
							<span>Mix carriers JSON</span>
							<textarea bind:value={mixCarriers} rows="4"></textarea>
						</label>
						<label>
							<span>Model path</span>
							<input bind:value={modelPath} placeholder="/models/ccw-audio.onnx" />
						</label>
						<label>
							<span>Latent dim</span>
							<input type="number" bind:value={latentDim} min="4" max="128" step="1" />
						</label>
					</div>
				</div>
			</Card>

			<Card>
				<div class="panel">
					<div class="panel-head">
						<div>
							<p class="eyebrow">Runtime state</p>
							<h2>Playback Summary</h2>
						</div>
					</div>
					{#if stringifyStatus().length > 0}
						<div class="status-grid">
							{#each stringifyStatus() as item}
								<div class="status-card">
									<span>{item.key.replace(/_/g, ' ')}</span>
									<strong>{item.value}</strong>
								</div>
							{/each}
						</div>
						{#if archiveUrl && archiveName}
							<a class="archive-link" href={archiveUrl} download={archiveName}>Open multichannel ZIP</a>
						{/if}
					{:else}
						<div class="empty">Generate a signal to inspect the last payload.</div>
					{/if}
				</div>
			</Card>
		</section>

	{/if}
</div>
</TierGate>

<style>
	.page { max-width: 1100px; display: flex; flex-direction: column; gap: 1rem; }
	.hero {
		padding: 1.4rem;
		border-radius: 1.35rem;
		border: 1px solid rgba(0, 212, 255, 0.16);
		background: linear-gradient(180deg, rgba(20, 26, 46, 0.92), rgba(10, 14, 26, 0.86));
		display: flex;
		justify-content: space-between;
		gap: 1rem;
	}
	.eyebrow { font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.08em; color: var(--accent-cyan); }
	h1 { font-size: clamp(2rem, 4vw, 2.5rem); margin: 0.15rem 0 0.35rem; }
	h2 { font-size: 1.1rem; margin: 0; }
	.lede, .muted, p, span { color: var(--text-muted); line-height: 1.5; }
	.launcher-strip, .hero-actions { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; }
	.hero-actions { justify-content: flex-end; }
	.mode-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
		gap: 0.75rem;
	}
	.mode-card {
		padding: 0.95rem;
		border-radius: var(--radius-lg);
		border: 1px solid var(--border);
		background: var(--bg-card);
		color: var(--text-primary);
		text-align: left;
		cursor: pointer;
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}
	.mode-card.active { border-color: var(--accent-cyan); box-shadow: 0 0 0 1px rgba(0, 212, 255, 0.18) inset; }
	.mode-card p { margin: 0; font-size: 0.82rem; color: var(--text-secondary); }
	.controls { display: grid; grid-template-columns: 1.35fr 1fr; gap: 0.75rem; }
	.panel { padding: 1rem; display: flex; flex-direction: column; gap: 0.9rem; }
	.panel-head { display: flex; justify-content: space-between; gap: 1rem; align-items: center; }
	.control-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
		gap: 0.75rem;
	}
	label { display: flex; flex-direction: column; gap: 0.35rem; font-size: 0.82rem; color: var(--text-secondary); }
	input, select, textarea {
		background: var(--bg-card);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		color: var(--text-primary);
		padding: 0.55rem 0.65rem;
	}
	textarea { min-height: 6rem; resize: vertical; font-family: monospace; }
	label.wide { grid-column: 1 / -1; }
	.archive-link { color: var(--accent-cyan); font-weight: 600; }
	input[type='range'] { padding: 0; }
	.status-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
		gap: 0.5rem;
	}
	.status-card {
		padding: 0.75rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: rgba(255, 255, 255, 0.02);
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}
	.status-card span { font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.04em; }
	.status-card strong { color: var(--text-primary); font-family: monospace; font-size: 0.86rem; }
	.empty { padding: 1rem; color: var(--text-muted); }
	.center { display: flex; justify-content: center; padding: 3rem; }
	.plan-controls {
		display: flex;
		gap: 0.75rem;
		align-items: flex-end;
		flex-wrap: wrap;
	}
	.plan-controls select { min-width: 260px; }
	.plan-actions { display: flex; gap: 0.5rem; }
	.plan-status {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
		gap: 0.5rem;
		padding-top: 0.75rem;
		border-top: 1px solid var(--border);
	}
	.plan-status div { display: flex; flex-direction: column; gap: 0.2rem; }
	.plan-status strong { color: var(--text-primary); font-family: monospace; font-size: 0.9rem; }
	.scene-toggles {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
		padding-top: 0.75rem;
		border-top: 1px solid var(--border);
	}
	.toggle-row { display: flex; flex-wrap: wrap; gap: 0.75rem; }
	.toggle {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		font-size: 0.82rem;
		color: var(--text-primary);
		text-transform: capitalize;
		cursor: pointer;
	}
	.toggle input[type='checkbox'] { margin: 0; }
	@media (max-width: 960px) { .hero, .controls { grid-template-columns: 1fr; flex-direction: column; } }
</style>
