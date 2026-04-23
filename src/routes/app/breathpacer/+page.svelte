<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Breath Pacer Page
-->
<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import { breathPacerApi } from '$lib/api/endpoints';
	import { auth } from '$lib/stores/auth.svelte';
	import { experienceFamilyLinks } from '$lib/ccw/core/navigation/families';
	import { devicesRuntime } from '$lib/ccw/runtime/devices/devices-runtime.svelte';
	import { attachDevicesLiveStream } from '$lib/ccw/runtime/devices/live-stream.svelte';
	import { breath } from '$lib/ccw/runtime/breath/breath-runtime.svelte';
	import {
		BUILT_IN_BREATH_PATTERNS,
		breathsPerMinute,
		getBuiltInPattern,
		resonanceFrequencyHz
	} from '$lib/ccw/runtime/breath/patterns';
	import { buildLiveBreathTelemetry } from '$lib/ccw/runtime/breath/live-telemetry';
	import type { BreathPattern } from '$lib/ccw/runtime/breath/types';
	import {
		breathToAudio,
		cycleMeanAmplitude
	} from '$lib/ccw/runtime/breath-audio-link/link';
	import { audioFeed } from '$lib/ccw/runtime/audio-feed/audio-feed.svelte';

	const relatedSurfaces = experienceFamilyLinks;

	type BreathStatus = {
		service: string;
		status: string;
		version: string;
		available_patterns: string[];
		default_resonance_hz: number;
	};
	type ResonanceEnvelope = {
		user_id: string;
		resonance_frequency_hz: number;
		breaths_per_minute: number;
		inhale_seconds: number;
		exhale_seconds: number;
		is_default: boolean;
	};
	type RecommendationEnvelope = {
		recommended_pattern: BreathPattern & { id: string };
		reason: string;
		user_resonance_applied: boolean;
	};
	type HrvUpdateEnvelope = {
		coherence: number;
		coherence_avg: number;
		coherence_level: string;
		sample_count: number;
	};

	let serviceStatus = $state<BreathStatus | null>(null);
	let recommendation = $state<RecommendationEnvelope | null>(null);
	let resonance = $state<ResonanceEnvelope | null>(null);
	let hrvUpdate = $state<HrvUpdateEnvelope | null>(null);
	let error = $state('');
	let loading = $state(true);
	let refreshing = $state(false);

	let userId = $state(auth.user?.id ?? '');
	let goal = $state('stress relief');
	let selectedPatternId = $state<string>('coherence');
	let durationMinutes = $state('6');
	let resonanceFrequency = $state('0.10');
	let audioCuesEnabled = $state(true);
	let hapticCuesEnabled = $state(false);
	let rrIntervals = $state('860, 845, 830, 818, 804, 790, 776, 764, 750, 738');
	let hrvHeartRate = $state('66');
	let serverSessionId = $state('');
	let liveTelemetryEnabled = $state(true);
	let attachedStream = $state(false);

	const patternList = Object.values(BUILT_IN_BREATH_PATTERNS);

	function detail(errorLike: unknown): string {
		return errorLike instanceof Error ? errorLike.message : 'Breath pacer request failed';
	}

	function numericValue(value: string): number | undefined {
		const trimmed = value.trim();
		return trimmed ? Number(trimmed) : undefined;
	}

	function metric(value: unknown, digits = 2): string {
		return typeof value === 'number' ? value.toFixed(digits) : 'n/a';
	}

	function parseIntervals(value: string): number[] {
		return value
			.split(/[,\s]+/)
			.map((item) => Number(item.trim()))
			.filter((item) => Number.isFinite(item));
	}

	function selectedPattern(): BreathPattern {
		return getBuiltInPattern(selectedPatternId) ?? patternList[0];
	}

	function syncFromDevices() {
		if (!liveTelemetryEnabled) return;
		const live = buildLiveBreathTelemetry({
			heartRate: devicesRuntime.heartRate,
			hrvRmssd: devicesRuntime.hrvRmssd,
			hrvSdnn: devicesRuntime.hrvSdnn
		});
		hrvHeartRate = live.heartRate;
		rrIntervals = live.rrIntervals;
	}

	async function loadStatus() {
		try {
			serviceStatus = (await breathPacerApi.status()) as BreathStatus;
		} catch {
			serviceStatus = null; // server offline — local pacer still works
		}
	}

	async function loadResonance() {
		if (!userId) {
			resonance = null;
			return;
		}
		try {
			resonance = (await breathPacerApi.userResonance(userId)) as ResonanceEnvelope;
			resonanceFrequency = String(resonance.resonance_frequency_hz ?? resonanceFrequency);
		} catch {
			resonance = null;
		}
	}

	async function loadPage() {
		loading = true;
		error = '';
		try {
			await Promise.all([loadStatus(), loadResonance()]);
		} finally {
			loading = false;
		}
	}

	async function refreshBreathPacer() {
		refreshing = true;
		error = '';
		try {
			await Promise.all([loadStatus(), loadResonance()]);
		} finally {
			refreshing = false;
		}
	}

	async function saveResonance() {
		if (!userId) {
			error = 'Sign in to save resonance settings';
			return;
		}
		error = '';
		try {
			resonance = (await breathPacerApi.setUserResonance(
				userId,
				Number(resonanceFrequency)
			)) as ResonanceEnvelope;
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function recommendPattern() {
		if (!userId) {
			error = 'Sign in to get a personalised pattern';
			return;
		}
		error = '';
		try {
			recommendation = (await breathPacerApi.recommend(
				goal,
				userId
			)) as RecommendationEnvelope;
			const nextId = recommendation.recommended_pattern.id;
			if (getBuiltInPattern(nextId)) selectedPatternId = nextId;
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	function startLocalSession() {
		error = '';
		breath.start({
			pattern: selectedPattern(),
			durationSec: Math.max(30, Number(durationMinutes) * 60),
			audioCuesEnabled,
			hapticCuesEnabled
		});
		if (userId) {
			void breathPacerApi
				.startSession(
					{
						pattern_id: selectedPatternId,
						duration_minutes: Number(durationMinutes),
						enable_audio_cues: audioCuesEnabled,
						enable_haptic_cues: hapticCuesEnabled
					},
					userId
				)
				.then((result) => {
					serverSessionId = String((result as Record<string, unknown>).session_id ?? '');
				})
				.catch(() => {
					// server logging is best-effort; local pacer keeps running
				});
		}
	}

	function pauseLocalSession() {
		breath.pause();
		if (serverSessionId) {
			void breathPacerApi.pauseSession(serverSessionId).catch(() => {});
		}
	}

	function resumeLocalSession() {
		breath.resume();
		if (serverSessionId) {
			void breathPacerApi.resumeSession(serverSessionId).catch(() => {});
		}
	}

	function stopLocalSession() {
		breath.stop();
		if (serverSessionId) {
			void breathPacerApi.stopSession(serverSessionId).catch(() => {});
			serverSessionId = '';
		}
	}

	async function updateHrv() {
		if (!serverSessionId) return;
		error = '';
		try {
			hrvUpdate = (await breathPacerApi.updateHrv(
				serverSessionId,
				parseIntervals(rrIntervals),
				numericValue(hrvHeartRate)
			)) as HrvUpdateEnvelope;
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	function toggleAudioCues() {
		audioCuesEnabled = !audioCuesEnabled;
		breath.setAudioCuesEnabled(audioCuesEnabled);
	}

	function toggleHapticCues() {
		hapticCuesEnabled = !hapticCuesEnabled;
		breath.setHapticCuesEnabled(hapticCuesEnabled);
	}

	let audioLinkEnabled = $state(false);
	let audioDriveEnabled = $state(false);
	let masterVolume = $state(0.8);
	let lastDrivenVolume = $state<number | null>(null);

	let audioModulation = $derived.by(() => {
		if (!audioLinkEnabled) return null;
		const pos = breath.position;
		const pat = breath.pattern;
		if (!pos || !pat) return null;
		return breathToAudio(pos, pat);
	});

	$effect(() => {
		if (!audioDriveEnabled) {
			if (lastDrivenVolume !== null) {
				audioFeed.setVolume(masterVolume);
				lastDrivenVolume = null;
			}
			return;
		}
		const mod = audioModulation;
		if (!mod) return;
		const next = Math.max(0, Math.min(1, masterVolume * mod.amplitudeScale));
		if (lastDrivenVolume === null || Math.abs(next - lastDrivenVolume) > 0.005) {
			audioFeed.setVolume(next);
			lastDrivenVolume = next;
		}
	});

	$effect(() => {
		if (!liveTelemetryEnabled) return;
		devicesRuntime.heartRate;
		devicesRuntime.hrvRmssd;
		devicesRuntime.hrvSdnn;
		syncFromDevices();
	});

	function toggleAudioDrive() {
		audioDriveEnabled = !audioDriveEnabled;
		if (!audioDriveEnabled) {
			audioFeed.setVolume(masterVolume);
			lastDrivenVolume = null;
		}
	}

	let patternMeanBoost = $derived(cycleMeanAmplitude(selectedPattern()));

	function formatClock(sec: number): string {
		const total = Math.max(0, Math.floor(sec));
		const m = Math.floor(total / 60);
		const s = total % 60;
		return `${m}:${String(s).padStart(2, '0')}`;
	}

	function phaseLabel(phase: string): string {
		switch (phase) {
			case 'inhale':
				return 'Inhale';
			case 'hold_in':
				return 'Hold';
			case 'exhale':
				return 'Exhale';
			case 'hold_out':
				return 'Rest';
			default:
				return phase;
		}
	}

	const amplitudeScale = $derived(0.35 + 0.65 * breath.amplitude);

	onMount(() => {
		let mounted = true;
		let releaseStream: (() => void) | null = null;

		void attachDevicesLiveStream().then((release) => {
			releaseStream = release;
			if (!mounted) return;
			syncFromDevices();
			attachedStream = true;
		});
		void loadPage();
		return () => {
			mounted = false;
			releaseStream?.();
			releaseStream = null;
			attachedStream = false;
		};
	});

	onDestroy(() => {
		breath.stop();
	});
</script>

<svelte:head><title>Breath Pacer — Fluctara</title></svelte:head>

<TierGate required="premium">
	<div class="page">
		<div class="page-header">
			<div>
				<h2>Breath Pacer</h2>
				<p class="lead">
					Client-side breath pacing driven by a local state machine — the visual pacer and
					audio cues keep running even if the server is offline. The server is consulted
					for pattern recommendations and HRV analytics when signed in.
				</p>
			</div>
			<Button variant="secondary" onclick={refreshBreathPacer} loading={loading || refreshing}>
				{#snippet children()}Refresh{/snippet}
			</Button>
		</div>
		<div class="header-actions">
			{#each relatedSurfaces as surface}
				<a href={surface.href}><Button variant="secondary" size="sm">{surface.label}</Button></a>
			{/each}
		</div>

		{#if error}
			<Card>
				<p class="error">{error}</p>
			</Card>
		{/if}

		<Card>
			<div class="pacer-panel">
				<div class="pacer-visual" aria-hidden="true">
					<div
						class="breath-circle"
						style:transform="scale({amplitudeScale})"
						class:inhale={breath.position?.phase === 'inhale'}
						class:hold={breath.position?.phase === 'hold_in' || breath.position?.phase === 'hold_out'}
						class:exhale={breath.position?.phase === 'exhale'}
					></div>
					<div class="breath-label">
						<p class="phase">{breath.position ? phaseLabel(breath.position.phase) : 'Idle'}</p>
						<p class="muted">
							{#if breath.playing && breath.position}
								cycle {breath.position.cycleIndex + 1} · {formatClock(breath.position.remainingSec)} left
							{:else}
								Select a pattern and start
							{/if}
						</p>
					</div>
				</div>
				<div class="pacer-controls">
					<label class="field">
						<span class="label">Pattern</span>
						<select bind:value={selectedPatternId} disabled={breath.playing}>
							{#each patternList as pattern}
								<option value={pattern.id}>{pattern.name}</option>
							{/each}
						</select>
					</label>
					<Input label="Duration minutes" bind:value={durationMinutes} type="number" />
					<div class="cue-toggles">
						<label class="toggle">
							<input type="checkbox" checked={audioCuesEnabled} onchange={toggleAudioCues} />
							<span>Audio cues</span>
						</label>
						<label class="toggle">
							<input type="checkbox" checked={hapticCuesEnabled} onchange={toggleHapticCues} />
							<span>Haptic cues</span>
						</label>
						<label class="toggle">
							<input type="checkbox" bind:checked={audioLinkEnabled} />
							<span>Audio-link (breath → volume envelope)</span>
						</label>
						<label class="toggle">
							<input
								type="checkbox"
								checked={audioDriveEnabled}
								onchange={toggleAudioDrive}
								disabled={!audioLinkEnabled}
							/>
							<span>Drive audio volume</span>
						</label>
					</div>

					{#if audioLinkEnabled}
						<div class="audio-link-panel">
							<div class="al-head">
								<span class="al-label">Audio coupling preview</span>
								<span class="al-mean">mean boost × {patternMeanBoost.toFixed(2)}</span>
							</div>
							<label class="al-master">
								<span class="al-key">Master volume</span>
								<input
									type="range"
									min="0"
									max="1"
									step="0.01"
									bind:value={masterVolume}
								/>
								<span class="al-master-val">{(masterVolume * 100).toFixed(0)}%</span>
							</label>
							{#if audioDriveEnabled && audioModulation}
								<p class="al-drive">
									Driving output at {((masterVolume * audioModulation.amplitudeScale) * 100).toFixed(0)}%
									= master × amplitude.
								</p>
							{/if}
							{#if audioModulation}
								<div class="al-grid">
									<div>
										<span class="al-key">Phase</span>
										<strong>{audioModulation.phase.replace('_', ' ')}</strong>
									</div>
									<div>
										<span class="al-key">Amplitude</span>
										<strong>× {audioModulation.amplitudeScale.toFixed(2)}</strong>
									</div>
									<div>
										<span class="al-key">Beat hint</span>
										<strong>
											{audioModulation.beatHintHz !== undefined
												? `${audioModulation.beatHintHz.toFixed(2)} Hz`
												: '—'}
										</strong>
									</div>
									<div>
										<span class="al-key">Depth</span>
										<strong>{audioModulation.recommendedDepth}</strong>
									</div>
								</div>
								<div class="al-bar">
									<div class="al-bar-fill" style:width="{(audioModulation.amplitudeScale * 100).toFixed(1)}%"></div>
								</div>
							{:else}
								<p class="al-empty">Start the pacer to see the live coupling envelope.</p>
							{/if}
						</div>
					{/if}
					<div class="action-row">
						{#if !breath.playing}
							<Button variant="primary" onclick={startLocalSession}>
								{#snippet children()}Start{/snippet}
							</Button>
						{:else if breath.paused}
							<Button variant="primary" onclick={resumeLocalSession}>
								{#snippet children()}Resume{/snippet}
							</Button>
							<Button variant="danger" onclick={stopLocalSession}>
								{#snippet children()}Stop{/snippet}
							</Button>
						{:else}
							<Button variant="secondary" onclick={pauseLocalSession}>
								{#snippet children()}Pause{/snippet}
							</Button>
							<Button variant="danger" onclick={stopLocalSession}>
								{#snippet children()}Stop{/snippet}
							</Button>
						{/if}
					</div>
				</div>
			</div>
			{#if breath.pattern}
				<div class="pattern-summary">
					<div class="kv"><span>Rhythm</span>
						<strong>
							{metric(breath.pattern.inhale, 1)} / {metric(breath.pattern.holdIn, 1)} /
							{metric(breath.pattern.exhale, 1)} / {metric(breath.pattern.holdOut, 1)} s
						</strong>
					</div>
					<div class="kv"><span>Cycle</span>
						<strong>{metric(breath.cycleDurationSec, 1)} s</strong></div>
					<div class="kv"><span>bpm</span>
						<strong>{metric(breathsPerMinute(breath.pattern), 1)}</strong></div>
					<div class="kv"><span>Resonance</span>
						<strong>{metric(resonanceFrequencyHz(breath.pattern), 3)} Hz</strong></div>
				</div>
			{/if}
		</Card>

		<div class="hero-grid">
			<Card>
				<p class="eyebrow">Service</p>
				<p class="metric">{serviceStatus?.status ?? 'local-only'}</p>
				<p class="muted">
					{serviceStatus ? `${serviceStatus.service} v${serviceStatus.version}` : 'Server offline — pacer runs locally.'}
				</p>
			</Card>
			<Card>
				<p class="eyebrow">Local patterns</p>
				<p class="metric">{patternList.length}</p>
				<p class="muted">Built-in patterns available offline.</p>
			</Card>
			<Card>
				<p class="eyebrow">Resonance</p>
				<p class="metric">{metric(resonance?.breaths_per_minute, 1)}</p>
				<p class="muted">{metric(resonance?.resonance_frequency_hz, 3)} Hz target frequency</p>
			</Card>
		</div>

		<div class="content-grid">
			<Card>
				<h3>User Resonance</h3>
				<div class="stack">
					<Input label="User ID" bind:value={userId} placeholder="default" />
					<Input
						label="Resonance frequency"
						bind:value={resonanceFrequency}
						type="number"
						step="0.001"
					/>
					<Button variant="primary" onclick={saveResonance}>
						{#snippet children()}Save resonance{/snippet}
					</Button>
					<div class="kv-list">
						<div class="kv"><span>Breaths per minute</span>
							<strong>{metric(resonance?.breaths_per_minute, 1)}</strong></div>
						<div class="kv"><span>Inhale / exhale</span>
							<strong>{metric(resonance?.inhale_seconds, 1)}s / {metric(resonance?.exhale_seconds, 1)}s</strong></div>
						<div class="kv"><span>Preset</span>
							<strong>{resonance?.is_default ? 'default' : 'custom'}</strong></div>
					</div>
				</div>
			</Card>

			<Card>
				<h3>Recommendation</h3>
				<div class="stack">
					<Input label="Goal" bind:value={goal} placeholder="stress relief" />
					<Button variant="secondary" onclick={recommendPattern}>
						{#snippet children()}Recommend pattern{/snippet}
					</Button>
					{#if recommendation}
						<div class="recommendation">
							<p class="alert-title">{recommendation.recommended_pattern.name}</p>
							<p class="muted">{recommendation.reason}</p>
							<p class="muted">
								Resonance adjusted: {recommendation.user_resonance_applied ? 'yes' : 'no'}
							</p>
						</div>
					{:else}
						<p class="muted">Ask the server for a goal-matched pattern.</p>
					{/if}
				</div>
			</Card>

			<Card>
				<h3>HRV Update</h3>
				<div class="stack">
					<Input label="RR intervals" bind:value={rrIntervals} placeholder="860, 845, ..." />
					<Input label="Heart rate" bind:value={hrvHeartRate} type="number" />
					<label class="toggle">
						<input type="checkbox" bind:checked={liveTelemetryEnabled} />
						<span>Live telemetry from devices</span>
					</label>
					<Button variant="ghost" size="sm" onclick={syncFromDevices}>Sync from devices</Button>
					<Button variant="ghost" size="sm" onclick={() => devicesRuntime.captureCurrentSnapshot()}>Capture Snapshot</Button>
					<Button variant="secondary" onclick={updateHrv} disabled={!serverSessionId}>
						{#snippet children()}Update HRV{/snippet}
					</Button>
					{#if hrvUpdate}
						<div class="kv-list">
							<div class="kv"><span>Instant coherence</span>
								<strong>{metric(hrvUpdate.coherence, 3)}</strong></div>
							<div class="kv"><span>Rolling average</span>
								<strong>{metric(hrvUpdate.coherence_avg, 3)}</strong></div>
							<div class="kv"><span>Level</span>
								<strong>{hrvUpdate.coherence_level}</strong></div>
						</div>
					{:else}
						<p class="muted">
							Start a session while signed in to log HRV samples against the server.
						</p>
					{/if}
				</div>
			</Card>
		</div>
	</div>
</TierGate>

<style>
	.page { display: flex; flex-direction: column; gap: 1.5rem; }
	.page-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; }
	.page-header h2 { margin: 0 0 0.35rem; }
	.lead { margin: 0; color: var(--text-secondary); max-width: 72ch; }
	.header-actions { display: flex; flex-wrap: wrap; gap: 0.5rem; }
	.pacer-panel { display: grid; grid-template-columns: minmax(0, 1fr) minmax(240px, 340px); gap: 1.5rem; align-items: center; padding: 1rem; }
	.pacer-visual {
		position: relative;
		aspect-ratio: 1;
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.breath-circle {
		width: min(60vh, 300px);
		height: min(60vh, 300px);
		border-radius: 50%;
		background: radial-gradient(circle, rgba(0, 212, 255, 0.35), rgba(0, 212, 255, 0.06));
		border: 1px solid rgba(0, 212, 255, 0.4);
		transition: transform 100ms linear, background 300ms ease;
	}
	.breath-circle.inhale { background: radial-gradient(circle, rgba(52, 211, 153, 0.45), rgba(52, 211, 153, 0.08)); }
	.breath-circle.hold { background: radial-gradient(circle, rgba(250, 204, 21, 0.4), rgba(250, 204, 21, 0.08)); }
	.breath-circle.exhale { background: radial-gradient(circle, rgba(96, 165, 250, 0.4), rgba(96, 165, 250, 0.08)); }
	.breath-label { position: absolute; text-align: center; }
	.breath-label .phase { margin: 0; font-size: 1.6rem; font-weight: 600; color: var(--text-primary); }
	.breath-label .muted { margin: 0.3rem 0 0; color: var(--text-secondary); }
	.pacer-controls { display: flex; flex-direction: column; gap: 0.8rem; }
	.cue-toggles { display: flex; gap: 1rem; flex-wrap: wrap; }
	.toggle { display: flex; align-items: center; gap: 0.4rem; font-size: 0.85rem; cursor: pointer; }
	.audio-link-panel { background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius-md); padding: 0.8rem 1rem; display: flex; flex-direction: column; gap: 0.55rem; margin-top: 0.8rem; }
	.al-head { display: flex; justify-content: space-between; align-items: baseline; }
	.al-label { font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.06em; color: var(--text-muted); }
	.al-mean { font-family: monospace; font-size: 0.78rem; color: var(--text-secondary); }
	.al-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 0.5rem; font-size: 0.8rem; }
	.al-grid > div { display: flex; flex-direction: column; gap: 0.15rem; }
	.al-key { font-size: 0.64rem; text-transform: uppercase; letter-spacing: 0.06em; color: var(--text-muted); }
	.al-bar { height: 8px; background: var(--bg-primary); border: 1px solid var(--border); border-radius: 4px; overflow: hidden; }
	.al-bar-fill { height: 100%; background: var(--accent-cyan); transition: width 0.18s linear; }
	.al-empty { font-size: 0.78rem; color: var(--text-muted); margin: 0; }
	.al-master { display: grid; grid-template-columns: 110px 1fr 40px; gap: 0.5rem; align-items: center; font-size: 0.78rem; }
	.al-master input[type="range"] { accent-color: var(--accent-cyan); }
	.al-master-val { font-family: monospace; font-size: 0.72rem; color: var(--text-muted); text-align: right; }
	.al-drive { font-size: 0.72rem; color: var(--accent-cyan); margin: 0; font-style: italic; }
	.action-row { display: flex; gap: 0.6rem; flex-wrap: wrap; }
	.pattern-summary {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
		gap: 0.5rem;
		padding: 1rem;
		border-top: 1px solid var(--border);
	}
	.hero-grid, .content-grid { display: grid; gap: 1rem; }
	.hero-grid { grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); }
	.content-grid { grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); align-items: start; }
	.stack { display: flex; flex-direction: column; gap: 0.85rem; }
	.eyebrow, .label {
		margin: 0;
		font-size: 0.75rem;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--text-muted);
	}
	.metric { margin: 0.35rem 0 0; font-size: clamp(1.9rem, 3vw, 2.4rem); font-weight: 700; }
	.field { display: flex; flex-direction: column; gap: 0.35rem; }
	.field select {
		padding: 0.75rem 0.9rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: var(--bg-secondary);
		color: inherit;
	}
	.muted { margin: 0; color: var(--text-secondary); }
	.error { margin: 0; color: var(--accent-red, #ef4444); }
	.kv-list { display: flex; flex-direction: column; gap: 0.6rem; }
	.kv, .recommendation {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 1rem;
		padding: 0.8rem 0.95rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: color-mix(in srgb, var(--bg-tertiary) 76%, transparent);
	}
	.recommendation { flex-direction: column; align-items: flex-start; }
	.alert-title { margin: 0; font-weight: 700; }
	@media (max-width: 760px) {
		.pacer-panel { grid-template-columns: 1fr; }
		.page-header { flex-direction: column; }
	}
</style>
