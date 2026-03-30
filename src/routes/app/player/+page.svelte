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
	import { onMount, onDestroy } from 'svelte';
	import type { Protocol } from '$lib/types/api';
	import { session } from '$lib/stores/session.svelte';
	import { auth } from '$lib/stores/auth.svelte';
	import { audioController } from '$lib/audio/controller';
	import { startSession, pauseSession, resumeSession, stopSession } from '$lib/player/session-controller.svelte';
	import { voiceCommandApi, orchestratorApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import ProtocolPicker from '$lib/components/player/ProtocolPicker.svelte';
	import TransportBar from '$lib/components/player/TransportBar.svelte';
	import SessionSummary from '$lib/components/player/SessionSummary.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import ReadinessCard from '$lib/components/readiness/ReadinessCard.svelte';

	let pbState = $derived(session.playbackState);
	let loadingStart = $state(0);
	let loadingElapsed = $state(0);
	let loadingTimer: ReturnType<typeof setInterval> | null = null;
	let scopeCanvas: HTMLCanvasElement;
	let spectrumCanvas: HTMLCanvasElement;
	let animFrame: number | null = null;
	let vol = $state(0.8);

	// Voice commands
	let voiceHistory = $state<Record<string, unknown>[]>([]);
	let voiceCategories = $state<Record<string, unknown>[]>([]);

	// Orchestrator
	let orchestratorStatus = $state<Record<string, unknown> | null>(null);

	onMount(async () => {
		await Promise.allSettled([
			voiceCommandApi.history().then(h => { voiceHistory = h; }),
			voiceCommandApi.categories().then(c => { voiceCategories = c; }),
			orchestratorApi.status().then(s => { orchestratorStatus = s; })
		]);
	});

	async function startOrchestration() {
		try {
			await orchestratorApi.start({ session_id: session.protocol?.id ?? 'default' });
			orchestratorStatus = await orchestratorApi.status();
			addToast('Orchestration started', 'success');
		} catch { addToast('Failed to start orchestration', 'error'); }
	}

	async function stopOrchestration() {
		try {
			await orchestratorApi.abort();
			orchestratorStatus = null;
			addToast('Orchestration stopped', 'info');
		} catch { addToast('Failed to stop orchestration', 'error'); }
	}

	function onSelect(p: Protocol) {
		loadingStart = Date.now();
		loadingElapsed = 0;
		loadingTimer = setInterval(() => {
			loadingElapsed = Math.round((Date.now() - loadingStart) / 1000);
		}, 200);
		startSession(p).finally(() => {
			if (loadingTimer) { clearInterval(loadingTimer); loadingTimer = null; }
			startVisualisation();
		});
	}

	function onReset() {
		stopVisualisation();
		session.reset();
	}

	function onVolChange(e: Event) {
		vol = parseFloat((e.target as HTMLInputElement).value);
		audioController.setVolume(vol);
	}

	function startVisualisation() {
		if (animFrame) return;
		const draw = () => {
			drawOscilloscope();
			drawSpectrum();
			animFrame = requestAnimationFrame(draw);
		};
		animFrame = requestAnimationFrame(draw);
	}

	function stopVisualisation() {
		if (animFrame) {
			cancelAnimationFrame(animFrame);
			animFrame = null;
		}
	}

	function drawOscilloscope() {
		if (!scopeCanvas) return;
		const ctx = scopeCanvas.getContext('2d');
		if (!ctx) return;

		const dpr = window.devicePixelRatio || 1;
		const w = scopeCanvas.clientWidth;
		const h = scopeCanvas.clientHeight;
		scopeCanvas.width = w * dpr;
		scopeCanvas.height = h * dpr;
		ctx.scale(dpr, dpr);

		ctx.fillStyle = getComputedStyle(scopeCanvas).getPropertyValue('--bg-card').trim() || '#1a1a2e';
		ctx.fillRect(0, 0, w, h);

		const waveform = audioController.getWaveformData();
		if (!waveform) {
			ctx.strokeStyle = '#334155';
			ctx.beginPath();
			ctx.moveTo(0, h / 2);
			ctx.lineTo(w, h / 2);
			ctx.stroke();
			return;
		}

		// Grid
		ctx.strokeStyle = '#1e293b';
		ctx.lineWidth = 0.5;
		for (let y = 0; y < h; y += h / 4) {
			ctx.beginPath();
			ctx.moveTo(0, y);
			ctx.lineTo(w, y);
			ctx.stroke();
		}

		// Waveform
		ctx.strokeStyle = '#00d4ff';
		ctx.lineWidth = 1.5;
		ctx.beginPath();
		const step = waveform.length / w;
		for (let x = 0; x < w; x++) {
			const i = Math.floor(x * step);
			const y = (1 - waveform[i]) * h / 2;
			if (x === 0) ctx.moveTo(x, y);
			else ctx.lineTo(x, y);
		}
		ctx.stroke();
	}

	function drawSpectrum() {
		if (!spectrumCanvas) return;
		const ctx = spectrumCanvas.getContext('2d');
		if (!ctx) return;

		const dpr = window.devicePixelRatio || 1;
		const w = spectrumCanvas.clientWidth;
		const h = spectrumCanvas.clientHeight;
		spectrumCanvas.width = w * dpr;
		spectrumCanvas.height = h * dpr;
		ctx.scale(dpr, dpr);

		ctx.fillStyle = getComputedStyle(spectrumCanvas).getPropertyValue('--bg-card').trim() || '#1a1a2e';
		ctx.fillRect(0, 0, w, h);

		const freq = audioController.getFrequencyData();
		if (!freq) return;

		const barCount = Math.min(freq.length, 128);
		const barW = w / barCount;
		for (let i = 0; i < barCount; i++) {
			const val = freq[i] / 255;
			const barH = val * h;
			const hue = 180 + (i / barCount) * 60;
			ctx.fillStyle = `hsl(${hue}, 80%, ${40 + val * 30}%)`;
			ctx.fillRect(i * barW, h - barH, barW - 1, barH);
		}
	}

	function formatTime(s: number): string {
		const m = Math.floor(s / 60);
		const sec = Math.floor(s % 60);
		return `${m}:${sec.toString().padStart(2, '0')}`;
	}

	function formatDur(s: number): string {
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
		const phase = p as unknown as Record<string, unknown>;
		return {
			name: (phase.phase_name ?? '') as string,
			targetHz: (phase.target_hz ?? phase.beat_hz ?? 0) as number,
			carrierHz: (phase.carrier_hz ?? 0) as number,
			intensity: (phase.intensity ?? phase.volume ?? 0) as number,
			phaseRemaining: (phase.phase_remaining_s ?? 0) as number
		};
	});

	onDestroy(() => {
		stopVisualisation();
	});
</script>

<svelte:head>
	<title>Player — Fluctara</title>
</svelte:head>

<div class="player-page">
	{#if pbState === 'idle'}
		<ReadinessCard />
		<ProtocolPicker onselect={onSelect} />

	{:else if pbState === 'loading'}
		<div class="center">
			<Spinner size={40} />
			<div class="loading-info">
				<h3>Preparing session</h3>
				{#if session.protocol}
					<p class="proto-name">{session.protocol.name}</p>
					<p class="proto-detail">{session.protocol.category} · {formatDur(session.protocol.duration_s)}</p>
				{/if}
				<div class="progress-steps">
					<span class="step" class:done={loadingElapsed >= 1}>Generating audio</span>
					<span class="step" class:done={loadingElapsed >= 2}>Creating session</span>
					<span class="step" class:done={loadingElapsed >= 3}>Connecting engine</span>
				</div>
				<p class="elapsed-label">{loadingElapsed}s</p>
			</div>
		</div>

	{:else if pbState === 'playing' || pbState === 'paused'}
		<div class="active">
			<div class="session-header">
				<div>
					<h2>{session.protocol?.name ?? 'Session'}</h2>
					<span class="session-meta">{session.protocol?.category ?? ''} · {formatDur(session.protocol?.duration_s ?? 0)}</span>
				</div>
				<Badge variant={pbState === 'playing' ? 'success' : 'warning'}>{pbState}</Badge>
			</div>

			<TransportBar onpause={pauseSession} onresume={resumeSession} onstop={stopSession} />

			<!-- Volume -->
			<div class="volume-row">
				<label for="vol">Volume</label>
				<input id="vol" type="range" min="0" max="1" step="0.01" value={vol} oninput={onVolChange} />
				<span class="vol-pct">{Math.round(vol * 100)}%</span>
			</div>

			<!-- Progress -->
			<div class="progress-wrap">
				<div class="progress-bar"><div class="progress-fill" style:width="{progress()}%"></div></div>
				<div class="time-row">
					<span>{formatTime(session.elapsed)}</span>
					<span>{formatTime(session.protocol?.duration_s ?? 0)}</span>
				</div>
			</div>

			<!-- Oscilloscope + Spectrum -->
			<div class="viz-row">
				<div class="viz-panel">
					<span class="viz-label">Oscilloscope</span>
					<canvas bind:this={scopeCanvas} class="scope"></canvas>
				</div>
				<div class="viz-panel">
					<span class="viz-label">Spectrum</span>
					<canvas bind:this={spectrumCanvas} class="scope"></canvas>
				</div>
			</div>

			<!-- Metrics -->
			<div class="metrics-row">
				<Card>
					<div class="metric">
						<span class="metric-label">EVS</span>
						<span class="metric-value" class:green={session.evsVerified}>
							{session.evsScore > 0 ? session.evsScore.toFixed(0) : '—'}
						</span>
						<span class="metric-sub">{session.evsVerified ? 'Verified' : 'Measuring'}</span>
					</div>
				</Card>
				<Card>
					<div class="metric">
						<span class="metric-label">Phase</span>
						<span class="metric-value phase">{phaseInfo()?.name || 'Init'}</span>
						<span class="metric-sub">
							{phaseInfo()?.phaseRemaining ? `${formatTime(phaseInfo()!.phaseRemaining)} remaining` : '...'}
						</span>
					</div>
				</Card>
				<Card>
					<div class="metric">
						<span class="metric-label">Beat</span>
						<span class="metric-value">
							{phaseInfo()?.targetHz ? `${phaseInfo()!.targetHz.toFixed(1)}` : '—'}
						</span>
						<span class="metric-sub">
							{phaseInfo()?.carrierHz ? `Carrier: ${phaseInfo()!.carrierHz.toFixed(0)} Hz` : 'Hz'}
						</span>
					</div>
				</Card>
				<Card>
					<div class="metric">
						<span class="metric-label">Intensity</span>
						<span class="metric-value">
							{phaseInfo() ? `${((phaseInfo()?.intensity ?? 0) * 100).toFixed(0)}%` : '—'}
						</span>
						<span class="metric-sub">Beat amplitude</span>
					</div>
				</Card>
			</div>

			<!-- Voice + Orchestrator controls -->
			<div class="player-extras">
				<Card>
					<div class="extra-panel">
						<span class="extra-label">Voice Commands</span>
						{#if voiceHistory.length > 0}
							<div class="voice-history">
								{#each voiceHistory.slice(0, 3) as cmd}
									<span class="voice-cmd">{cmd.command ?? cmd.text}</span>
								{/each}
							</div>
						{:else}
							<span class="muted">No recent commands</span>
						{/if}
					</div>
				</Card>

				<Card>
					<div class="extra-panel">
						<span class="extra-label">Orchestrator</span>
						{#if orchestratorStatus?.active}
							<div class="orch-active">
								<Badge variant="success">Active</Badge>
								<Button variant="secondary" size="sm" onclick={stopOrchestration}>Stop</Button>
							</div>
						{:else}
							<Button variant="secondary" size="sm" onclick={startOrchestration}>Start</Button>
						{/if}
					</div>
				</Card>
			</div>

			<!-- Audio quality info -->
			<div class="audio-info">
				<span>44.1 kHz</span>
				<span>·</span>
				<span>16-bit</span>
				<span>·</span>
				<span>Stereo WAV</span>
				<span>·</span>
				<span>Binaural beat</span>
			</div>
		</div>

	{:else if pbState === 'stopped'}
		<SessionSummary onreset={onReset} />
	{/if}
</div>

<style>
	.player-page { max-width: 960px; }

	.center { display: flex; flex-direction: column; align-items: center; gap: 1.5rem; padding: 4rem 0; }
	.loading-info { text-align: center; display: flex; flex-direction: column; gap: 0.5rem; align-items: center; }
	.loading-info h3 { margin: 0; font-size: 1.125rem; color: var(--text-primary); }
	.proto-name { font-size: 0.9375rem; font-weight: 600; color: var(--accent-cyan); margin: 0; }
	.proto-detail { font-size: 0.8125rem; color: var(--text-muted); text-transform: capitalize; margin: 0; }
	.progress-steps { display: flex; flex-direction: column; gap: 0.375rem; margin-top: 0.5rem; }
	.step { font-size: 0.75rem; color: var(--text-muted); display: flex; align-items: center; gap: 0.375rem; }
	.step::before { content: '○'; font-size: 0.625rem; }
	.step.done { color: var(--accent-green); }
	.step.done::before { content: '●'; }
	.elapsed-label { font-size: 0.75rem; font-family: monospace; color: var(--text-muted); margin: 0; }

	.active { display: flex; flex-direction: column; gap: 1rem; }

	.session-header { display: flex; justify-content: space-between; align-items: flex-start; }
	.session-header h2 { margin: 0; font-size: 1.25rem; }
	.session-meta { font-size: 0.8125rem; color: var(--text-muted); text-transform: capitalize; }

	.volume-row {
		display: flex; align-items: center; gap: 0.75rem;
		font-size: 0.8125rem; color: var(--text-secondary);
	}
	.volume-row input[type="range"] {
		flex: 1; max-width: 200px; height: 4px;
		accent-color: var(--accent-cyan);
	}
	.vol-pct { font-family: monospace; font-size: 0.75rem; min-width: 3rem; }

	.progress-wrap { display: flex; flex-direction: column; gap: 0.25rem; }
	.progress-bar { height: 6px; background: var(--bg-card); border-radius: 3px; overflow: hidden; border: 1px solid var(--border); }
	.progress-fill { height: 100%; background: linear-gradient(90deg, var(--accent-cyan), var(--accent-purple)); border-radius: 3px; transition: width 0.5s ease; }
	.time-row { display: flex; justify-content: space-between; font-size: 0.6875rem; font-family: monospace; color: var(--text-muted); }

	.viz-row { display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; }
	.viz-panel { display: flex; flex-direction: column; gap: 0.25rem; }
	.viz-label { font-size: 0.625rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); }
	.scope {
		width: 100%; height: 140px;
		background: var(--bg-card);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
	}

	.metrics-row { display: grid; grid-template-columns: repeat(4, 1fr); gap: 0.75rem; }
	.metric { padding: 1rem; text-align: center; display: flex; flex-direction: column; gap: 0.25rem; }
	.metric-label { font-size: 0.625rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); }
	.metric-value { font-size: 1.5rem; font-weight: 700; font-variant-numeric: tabular-nums; }
	.metric-value.green { color: var(--accent-green); }
	.metric-value.phase { font-size: 1rem; color: var(--accent-cyan); text-transform: capitalize; }
	.metric-sub { font-size: 0.6875rem; color: var(--text-muted); }

	.audio-info {
		display: flex;
		justify-content: center;
		gap: 0.5rem;
		font-size: 0.6875rem;
		color: var(--text-muted);
		font-family: monospace;
		padding: 0.5rem;
	}

	.player-extras { display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; }
	.extra-panel { padding: 0.75rem; display: flex; flex-direction: column; gap: 0.5rem; }
	.extra-header { display: flex; justify-content: space-between; align-items: center; }
	.extra-label { font-size: 0.625rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); }
	.toggle-row { display: flex; align-items: center; gap: 0.375rem; cursor: pointer; }
	.toggle-row input[type="checkbox"] { accent-color: var(--accent-cyan); }
	.toggle-text { font-size: 0.75rem; color: var(--text-secondary); }
	.voice-history { display: flex; gap: 0.375rem; flex-wrap: wrap; }
	.voice-cmd {
		font-size: 0.6875rem; padding: 0.125rem 0.375rem;
		background: var(--bg-card); border: 1px solid var(--border);
		border-radius: var(--radius-sm); color: var(--text-secondary);
	}
	.orch-active { display: flex; align-items: center; gap: 0.5rem; }
	.chain-list { display: flex; gap: 0.375rem; flex-wrap: wrap; }
	.chain-btn {
		font-size: 0.75rem; padding: 0.25rem 0.5rem;
		background: var(--bg-primary); border: 1px solid var(--border);
		border-radius: var(--radius-md); color: var(--text-primary);
		cursor: pointer; transition: border-color var(--transition-fast);
	}
	.chain-btn:hover { border-color: var(--accent-cyan); }
	.muted { font-size: 0.75rem; color: var(--text-muted); }

	@media (max-width: 768px) {
		.viz-row { grid-template-columns: 1fr; }
		.metrics-row { grid-template-columns: repeat(2, 1fr); }
		.player-extras { grid-template-columns: 1fr; }
	}
</style>
