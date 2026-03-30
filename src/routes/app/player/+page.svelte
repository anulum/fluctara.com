<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Player Page
-->
<script lang="ts">
	import type { Protocol } from '$lib/types/api';
	import { session } from '$lib/stores/session.svelte';
	import { startSession, pauseSession, resumeSession, stopSession } from '$lib/player/session-controller.svelte';
	import ProtocolPicker from '$lib/components/player/ProtocolPicker.svelte';
	import TransportBar from '$lib/components/player/TransportBar.svelte';
	import WaveformCanvas from '$lib/components/player/WaveformCanvas.svelte';
	import EVSGauge from '$lib/components/player/EVSGauge.svelte';
	import PhaseIndicator from '$lib/components/player/PhaseIndicator.svelte';
	import SessionSummary from '$lib/components/player/SessionSummary.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import ReadinessCard from '$lib/components/readiness/ReadinessCard.svelte';

	let state = $derived(session.playbackState);
	let loadingStart = $state(0);
	let loadingElapsed = $state(0);
	let loadingTimer: ReturnType<typeof setInterval> | null = null;

	function onSelect(p: Protocol) {
		loadingStart = Date.now();
		loadingElapsed = 0;
		loadingTimer = setInterval(() => {
			loadingElapsed = Math.round((Date.now() - loadingStart) / 1000);
		}, 200);
		startSession(p).finally(() => {
			if (loadingTimer) { clearInterval(loadingTimer); loadingTimer = null; }
		});
	}

	function onReset() {
		session.reset();
	}

	function formatProtocolDuration(s: number): string {
		const m = Math.floor(s / 60);
		return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m} min`;
	}
</script>

<svelte:head>
	<title>Player — Fluctara</title>
</svelte:head>

<div class="player-page">
	{#if state === 'idle'}
		<ReadinessCard />
		<ProtocolPicker onselect={onSelect} />

	{:else if state === 'loading'}
		<div class="center">
			<Spinner size={40} />
			<div class="loading-info">
				<h3>Preparing session</h3>
				{#if session.protocol}
					<p class="protocol-name">{session.protocol.name}</p>
					<p class="protocol-detail">
						{session.protocol.category} · {formatProtocolDuration(session.protocol.duration_s)}
					</p>
				{/if}
				<div class="progress-steps">
					<span class="step" class:done={loadingElapsed >= 1}>Generating audio</span>
					<span class="step" class:done={loadingElapsed >= 2}>Creating session</span>
					<span class="step" class:done={loadingElapsed >= 3}>Connecting engine</span>
				</div>
				<p class="elapsed">{loadingElapsed}s</p>
			</div>
		</div>

	{:else if state === 'playing' || state === 'paused'}
		<div class="active">
			<TransportBar onpause={pauseSession} onresume={resumeSession} onstop={stopSession} />
			<div class="viz-row">
				<div class="waveform-col">
					<WaveformCanvas />
					<PhaseIndicator />
				</div>
				<EVSGauge />
			</div>
		</div>

	{:else if state === 'stopped'}
		<SessionSummary onreset={onReset} />
	{/if}
</div>

<style>
	.player-page { max-width: 800px; }

	.center {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 1.5rem;
		padding: 4rem 0;
		color: var(--text-secondary);
	}

	.loading-info {
		text-align: center;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		align-items: center;
	}

	.loading-info h3 {
		margin: 0;
		font-size: 1.125rem;
		color: var(--text-primary);
	}

	.protocol-name {
		font-size: 0.9375rem;
		font-weight: 600;
		color: var(--accent-cyan);
		margin: 0;
	}

	.protocol-detail {
		font-size: 0.8125rem;
		color: var(--text-muted);
		text-transform: capitalize;
		margin: 0;
	}

	.progress-steps {
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
		margin-top: 0.5rem;
	}

	.step {
		font-size: 0.75rem;
		color: var(--text-muted);
		display: flex;
		align-items: center;
		gap: 0.375rem;
	}

	.step::before {
		content: '○';
		font-size: 0.625rem;
	}

	.step.done {
		color: var(--accent-green);
	}

	.step.done::before {
		content: '●';
	}

	.elapsed {
		font-size: 0.75rem;
		font-family: monospace;
		color: var(--text-muted);
		margin: 0.25rem 0 0;
	}

	.active {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	.viz-row {
		display: flex;
		gap: 1.5rem;
		align-items: flex-start;
	}

	.waveform-col {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
</style>
