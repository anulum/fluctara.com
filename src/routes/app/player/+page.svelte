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
	import EVSGauge from '$lib/components/player/EVSGauge.svelte';
	import SessionSummary from '$lib/components/player/SessionSummary.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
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

	function formatTime(s: number): string {
		const m = Math.floor(s / 60);
		const sec = Math.floor(s % 60);
		return `${m}:${sec.toString().padStart(2, '0')}`;
	}

	function formatProtocolDuration(s: number): string {
		const m = Math.floor(s / 60);
		return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m} min`;
	}

	let progress = $derived(() => {
		if (!session.protocol) return 0;
		return Math.min(100, (session.elapsed / session.protocol.duration_s) * 100);
	});

	let phaseInfo = $derived(() => {
		const p = session.phase;
		if (!p || typeof p !== 'object') return null;
		const phase = p as Record<string, unknown>;
		return {
			name: (phase.phase_name ?? phase.name ?? '') as string,
			targetHz: (phase.target_hz ?? 0) as number,
			intensity: (phase.intensity ?? 0) as number,
			progress: (phase.progress ?? 0) as number
		};
	});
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
			<!-- Protocol header -->
			<div class="session-header">
				<div>
					<h2>{session.protocol?.name ?? 'Session'}</h2>
					<span class="session-meta">
						{session.protocol?.category ?? ''} · {formatProtocolDuration(session.protocol?.duration_s ?? 0)}
					</span>
				</div>
				<Badge variant={state === 'playing' ? 'success' : 'warning'}>
					{state === 'playing' ? 'Playing' : 'Paused'}
				</Badge>
			</div>

			<!-- Transport -->
			<TransportBar onpause={pauseSession} onresume={resumeSession} onstop={stopSession} />

			<!-- Progress bar -->
			<div class="progress-container">
				<div class="progress-bar">
					<div class="progress-fill" style:width="{progress()}%"></div>
				</div>
				<div class="time-row">
					<span class="time">{formatTime(session.elapsed)}</span>
					<span class="time">{formatTime(session.protocol?.duration_s ?? 0)}</span>
				</div>
			</div>

			<!-- Main display grid -->
			<div class="display-grid">
				<!-- EVS -->
				<Card>
					<div class="metric-panel">
						<h3>EVS Score</h3>
						<div class="big-number" class:verified={session.evsVerified}>
							{session.evsScore > 0 ? session.evsScore.toFixed(0) : '—'}
						</div>
						<span class="metric-sub">
							{session.evsVerified ? 'Verified' : 'Measuring...'}
						</span>
					</div>
				</Card>

				<!-- Phase -->
				<Card>
					<div class="metric-panel">
						<h3>Current Phase</h3>
						{#if phaseInfo()}
							<div class="phase-name">{phaseInfo()?.name || 'Entraining'}</div>
							<div class="phase-details">
								<span>Target: {phaseInfo()?.targetHz?.toFixed(1)} Hz</span>
								<span>Intensity: {((phaseInfo()?.intensity ?? 0) * 100).toFixed(0)}%</span>
							</div>
						{:else}
							<div class="phase-name">Initialising</div>
							<p class="metric-sub">Waiting for engine data...</p>
						{/if}
					</div>
				</Card>

				<!-- Session stats -->
				<Card>
					<div class="metric-panel">
						<h3>Session</h3>
						<div class="stats-grid">
							<div class="stat">
								<span class="stat-label">Elapsed</span>
								<span class="stat-value">{formatTime(session.elapsed)}</span>
							</div>
							<div class="stat">
								<span class="stat-label">Progress</span>
								<span class="stat-value">{progress().toFixed(0)}%</span>
							</div>
							<div class="stat">
								<span class="stat-label">EVS Avg</span>
								<span class="stat-value">{session.evsScore > 0 ? session.evsScore.toFixed(1) : '—'}</span>
							</div>
							<div class="stat">
								<span class="stat-label">Status</span>
								<span class="stat-value">{state}</span>
							</div>
						</div>
					</div>
				</Card>
			</div>
		</div>

	{:else if state === 'stopped'}
		<SessionSummary onreset={onReset} />
	{/if}
</div>

<style>
	.player-page { max-width: 900px; }

	.center {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 1.5rem;
		padding: 4rem 0;
	}

	.loading-info {
		text-align: center;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		align-items: center;
	}

	.loading-info h3 { margin: 0; font-size: 1.125rem; color: var(--text-primary); }
	.protocol-name { font-size: 0.9375rem; font-weight: 600; color: var(--accent-cyan); margin: 0; }
	.protocol-detail { font-size: 0.8125rem; color: var(--text-muted); text-transform: capitalize; margin: 0; }

	.progress-steps { display: flex; flex-direction: column; gap: 0.375rem; margin-top: 0.5rem; }
	.step { font-size: 0.75rem; color: var(--text-muted); display: flex; align-items: center; gap: 0.375rem; }
	.step::before { content: '○'; font-size: 0.625rem; }
	.step.done { color: var(--accent-green); }
	.step.done::before { content: '●'; }
	.elapsed { font-size: 0.75rem; font-family: monospace; color: var(--text-muted); margin: 0.25rem 0 0; }

	.active { display: flex; flex-direction: column; gap: 1.25rem; }

	.session-header {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
	}

	.session-header h2 { margin: 0; font-size: 1.25rem; }
	.session-meta { font-size: 0.8125rem; color: var(--text-muted); text-transform: capitalize; }

	.progress-container { display: flex; flex-direction: column; gap: 0.375rem; }

	.progress-bar {
		height: 6px;
		background: var(--bg-card);
		border-radius: 3px;
		overflow: hidden;
		border: 1px solid var(--border);
	}

	.progress-fill {
		height: 100%;
		background: linear-gradient(90deg, var(--accent-cyan), var(--accent-purple));
		border-radius: 3px;
		transition: width 0.5s ease;
	}

	.time-row {
		display: flex;
		justify-content: space-between;
	}

	.time {
		font-size: 0.75rem;
		font-family: monospace;
		color: var(--text-muted);
	}

	.display-grid {
		display: grid;
		grid-template-columns: 1fr 1fr 1fr;
		gap: 1rem;
	}

	.metric-panel {
		padding: 1.25rem;
		text-align: center;
		min-height: 140px;
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: 0.5rem;
	}

	.metric-panel h3 {
		margin: 0;
		font-size: 0.6875rem;
		text-transform: uppercase;
		letter-spacing: 0.05em;
		color: var(--text-muted);
	}

	.big-number {
		font-size: 2.5rem;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
		color: var(--text-primary);
	}

	.big-number.verified {
		color: var(--accent-green);
	}

	.metric-sub {
		font-size: 0.75rem;
		color: var(--text-muted);
	}

	.phase-name {
		font-size: 1.125rem;
		font-weight: 600;
		text-transform: capitalize;
		color: var(--accent-cyan);
	}

	.phase-details {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		font-size: 0.75rem;
		color: var(--text-secondary);
	}

	.stats-grid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.5rem;
	}

	.stat { display: flex; flex-direction: column; gap: 0.125rem; }
	.stat-label { font-size: 0.625rem; text-transform: uppercase; color: var(--text-muted); }
	.stat-value { font-size: 0.875rem; font-weight: 600; font-variant-numeric: tabular-nums; }

	@media (max-width: 768px) {
		.display-grid { grid-template-columns: 1fr; }
	}
</style>
