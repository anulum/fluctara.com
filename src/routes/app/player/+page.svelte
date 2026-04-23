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
	import { page } from '$app/stores';
	import type { Protocol } from '$lib/types/api';
	import { sessionRuntime } from '$lib/ccw/runtime/session/session-runtime.svelte';
	import { devicesRuntime } from '$lib/ccw/runtime/devices/devices-runtime.svelte';
	import { audioController } from '$lib/audio/controller';
	import { audioFeed } from '$lib/ccw/runtime/audio-feed/audio-feed.svelte';
	import { audio as sessionAudio } from '$lib/ccw/runtime/audio/audio-runtime.svelte';
	import { voiceCommandApi, orchestratorApi, sessionsApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import type { RecordingSample, SessionRecording } from '$lib/types/api';
	import ProtocolPicker from '$lib/components/player/ProtocolPicker.svelte';
	import TransportBar from '$lib/components/player/TransportBar.svelte';
	import SessionSummary from '$lib/components/player/SessionSummary.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import ReadinessCard from '$lib/components/readiness/ReadinessCard.svelte';
	import { selectLivePlayerTelemetry } from '$lib/ccw/runtime/player/live-telemetry';

	let pbState = $derived(sessionRuntime.playbackState);
	let loadingStart = $state(0);
	let loadingElapsed = $state(0);
	let loadingTimer: ReturnType<typeof setInterval> | null = null;
	let scopeCanvas = $state<HTMLCanvasElement | null>(null);
	let spectrumCanvas = $state<HTMLCanvasElement | null>(null);
	let animFrame: number | null = null;
	let vol = $state(0.8);
	let soundscapeMode = $state('synthetic');

	// Voice commands
	let voiceHistory = $state<Record<string, unknown>[]>([]);

	// Orchestrator
	let orchestratorStatus = $state<Record<string, unknown> | null>(null);

	// Replay
	let replayData = $state<SessionRecording | null>(null);
	let replayIdx = $state(0);
	let replayTimer: ReturnType<typeof setInterval> | null = null;
	let replayPlaying = $state(false);
	let replayLoading = $state(false);

	// Biometric overlay canvas
	let bioCanvas = $state<HTMLCanvasElement | null>(null);
	let liveDevicesAttached = $state(false);

	onMount(() => {
		let mounted = true;

		void (async () => {
			await devicesRuntime.bootstrap();
			if (!mounted) return;
			devicesRuntime.connectStream();
			liveDevicesAttached = true;
			await Promise.allSettled([
				voiceCommandApi.history().then(h => { voiceHistory = h; }),
				orchestratorApi.status().then(s => { orchestratorStatus = s; })
			]);

			if (!mounted) return;
			// Auto-load replay if ?replay=<session_id> in URL
			const replayId = $page.url.searchParams.get('replay');
			if (replayId) {
				await loadReplay(replayId);
			}
		})();

		return () => {
			mounted = false;
			if (liveDevicesAttached) {
				devicesRuntime.disconnectStream();
				liveDevicesAttached = false;
			}
		};
	});

	async function startOrchestration() {
		try {
			const sessionId = sessionRuntime.protocol?.id;
			if (!sessionId) {
				addToast('Select a protocol before starting orchestration', 'info');
				return;
			}
			await orchestratorApi.start({ session_id: sessionId });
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

	async function onSelect(p: Protocol) {
		loadingStart = Date.now();
		loadingElapsed = 0;
		let startedSession = false;
		loadingTimer = setInterval(() => {
			loadingElapsed = Math.round((Date.now() - loadingStart) / 1000);
		}, 200);

		try {
			if (soundscapeMode === 'generative') {
				await sessionRuntime.startGenerative(p);
			} else {
				await sessionRuntime.start(p);
			}
			startedSession = true;
		} catch (e) {
			console.error('Session start failed', e);
			addToast('Failed to start session', 'error');
		} finally {
			if (loadingTimer) { clearInterval(loadingTimer); loadingTimer = null; }
			if (startedSession) {
				startVisualisation();
			} else {
				stopVisualisation();
			}
		}
	}

	function onReset() {
		stopVisualisation();
		sessionRuntime.reset();
	}

	function onVolChange(e: Event) {
		vol = parseFloat((e.target as HTMLInputElement).value);
		sessionAudio.setVolume(vol);
		if (!sessionAudio.playing) {
			audioFeed.setVolume(vol);
		}
	}

	let livePlayerTelemetry = $derived.by(() =>
		selectLivePlayerTelemetry(
			{
				heartRate: devicesRuntime.heartRate,
				hrvRmssd: devicesRuntime.hrvRmssd,
				hrvCoherence: devicesRuntime.hrvCoherence
			},
			{
				heartRate: sessionRuntime.heartRate,
				hrvRmssd: sessionRuntime.hrvRmssd,
				hrvCoherence: sessionRuntime.hrvCoherence
			}
		)
	);

	function startVisualisation() {
		if (animFrame) return;
		let bioDrawCounter = 0;
		const draw = () => {
			drawOscilloscope();
			drawSpectrum();
			bioDrawCounter++;
			// Redraw biometric overlay every 10 frames (~6 Hz) to avoid thrashing
			if (bioDrawCounter % 10 === 0) drawBiometricOverlay();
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

	// ── Biometric overlay ─────────────────────────────────────

	function drawBiometricOverlay() {
		if (!bioCanvas) return;
		const timeline = replayData ? replayData.samples : sessionRuntime.recordingTimeline;
		if (!timeline || timeline.length < 2) return;

		const ctx = bioCanvas.getContext('2d');
		if (!ctx) return;

		const dpr = window.devicePixelRatio || 1;
		const w = bioCanvas.clientWidth;
		const h = bioCanvas.clientHeight;
		bioCanvas.width = w * dpr;
		bioCanvas.height = h * dpr;
		ctx.scale(dpr, dpr);

		ctx.fillStyle = getComputedStyle(bioCanvas).getPropertyValue('--bg-card').trim() || '#1a1a2e';
		ctx.fillRect(0, 0, w, h);

		const maxT = timeline[timeline.length - 1].t_s || 1;
		const cursorIdx = replayData ? replayIdx : timeline.length - 1;

		// Grid lines
		ctx.strokeStyle = '#1e293b';
		ctx.lineWidth = 0.5;
		for (let y = 0; y <= 4; y++) {
			ctx.beginPath();
			ctx.moveTo(0, (y / 4) * h);
			ctx.lineTo(w, (y / 4) * h);
			ctx.stroke();
		}

		// Draw series: EVS (cyan), HRV RMSSD (green), Heart Rate (red), EEG Alpha (purple)
		const series: { key: keyof RecordingSample; colour: string; max: number }[] = [
			{ key: 'evs_score', colour: '#00d4ff', max: 100 },
			{ key: 'hrv_rmssd', colour: '#34d399', max: 120 },
			{ key: 'heart_rate', colour: '#f87171', max: 180 },
			{ key: 'eeg_alpha', colour: '#a78bfa', max: 1.0 },
		];

		for (const s of series) {
			ctx.strokeStyle = s.colour;
			ctx.lineWidth = 1.5;
			ctx.beginPath();
			let started = false;
			for (let i = 0; i < timeline.length; i++) {
				const val = timeline[i][s.key] as number | null;
				if (val == null) continue;
				const x = (timeline[i].t_s / maxT) * w;
				const y = h - (Math.min(val, s.max) / s.max) * h;
				if (!started) { ctx.moveTo(x, y); started = true; }
				else ctx.lineTo(x, y);
			}
			ctx.stroke();
		}

		// Cursor line (current position)
		if (cursorIdx >= 0 && cursorIdx < timeline.length) {
			const cx = (timeline[cursorIdx].t_s / maxT) * w;
			ctx.strokeStyle = '#fbbf24';
			ctx.lineWidth = 1;
			ctx.setLineDash([4, 3]);
			ctx.beginPath();
			ctx.moveTo(cx, 0);
			ctx.lineTo(cx, h);
			ctx.stroke();
			ctx.setLineDash([]);
		}

		// Legend
		ctx.font = '10px monospace';
		const legendY = h - 8;
		const labels = [
			{ text: 'EVS', colour: '#00d4ff' },
			{ text: 'HRV', colour: '#34d399' },
			{ text: 'HR', colour: '#f87171' },
			{ text: 'α', colour: '#a78bfa' },
		];
		let lx = 8;
		for (const l of labels) {
			ctx.fillStyle = l.colour;
			ctx.fillRect(lx, legendY - 4, 8, 4);
			ctx.fillStyle = '#94a3b8';
			ctx.fillText(l.text, lx + 12, legendY);
			lx += ctx.measureText(l.text).width + 24;
		}
	}

	// ── Replay ─────────────────────────────────────────────────

	async function loadReplay(sessionId: string) {
		replayLoading = true;
		try {
			replayData = await sessionsApi.getRecording(sessionId);
			replayIdx = 0;
			if (replayData.sample_count === 0) {
				addToast('No recording data for this session', 'info');
				replayData = null;
			} else {
				drawBiometricOverlay();
			}
		} catch { addToast('Failed to load recording', 'error'); }
		replayLoading = false;
	}

	function startReplay() {
		if (!replayData || replayData.samples.length === 0) return;
		replayPlaying = true;
		replayTimer = setInterval(() => {
			if (replayIdx >= replayData!.samples.length - 1) {
				stopReplay();
				return;
			}
			replayIdx++;
			drawBiometricOverlay();
		}, 200);
	}

	function stopReplay() {
		replayPlaying = false;
		if (replayTimer) { clearInterval(replayTimer); replayTimer = null; }
	}

	function seekReplay(e: Event) {
		if (!replayData) return;
		const val = parseInt((e.target as HTMLInputElement).value);
		replayIdx = val;
		drawBiometricOverlay();
	}

	function closeReplay() {
		stopReplay();
		replayData = null;
		replayIdx = 0;
	}

	let replaySample = $derived(() => {
		if (!replayData || replayIdx >= replayData.samples.length) return null;
		return replayData.samples[replayIdx];
	});

	let progress = $derived(() => {
		return sessionRuntime.progressPercent;
	});

	let phaseInfo = $derived(() => {
		const p = sessionRuntime.phase;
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
		if (liveDevicesAttached) {
			devicesRuntime.disconnectStream();
			liveDevicesAttached = false;
		}
	});
</script>

<svelte:head>
	<title>Player — Fluctara</title>
</svelte:head>

<div class="player-page">
	<div class="launcher-strip">
		<a href="/app/audio"><Button variant="secondary" size="sm">Audio Lab</Button></a>
		<a href="/app/protocols"><Button variant="secondary" size="sm">Protocols</Button></a>
		<a href="/app/cosmic"><Button variant="ghost" size="sm">Cosmic</Button></a>
		<a href="/app/cgp"><Button variant="ghost" size="sm">CGP</Button></a>
		<a href="/app/crossmodal"><Button variant="ghost" size="sm">Cross-Modal</Button></a>
		<a href="/app/cymatics"><Button variant="ghost" size="sm">Cymatics</Button></a>
		<a href="/app/av-studio"><Button variant="ghost" size="sm">AV Studio</Button></a>
	</div>

	{#if pbState === 'idle' && replayData}
		<!-- Replay mode (loaded from ?replay= or sessions page) -->
		<Card>
			<div class="replay-section">
				<div class="replay-header">
					<h3>Session Replay — {replayData.session_id}</h3>
					<Button variant="secondary" size="sm" onclick={closeReplay}>Close</Button>
				</div>
				<div class="replay-overlay">
					<canvas bind:this={bioCanvas} class="bio-canvas"></canvas>
				</div>
				<div class="replay-controls">
					<Button variant={replayPlaying ? 'secondary' : 'primary'} size="sm"
						onclick={replayPlaying ? stopReplay : startReplay}>
						{replayPlaying ? 'Pause' : 'Play'}
					</Button>
					<input type="range" min="0" max={replayData.samples.length - 1}
						value={replayIdx} oninput={seekReplay} class="replay-slider" />
					<span class="replay-time">
						{replaySample() ? formatTime(replaySample()!.t_s) : '0:00'}
						/ {formatTime(replayData.duration_s)}
					</span>
				</div>
				{#if replaySample()}
					{@const s = replaySample()!}
					<div class="replay-metrics">
						<div class="kv-row"><span class="kv-key">Phase</span><span class="kv-val">{s.phase_name ?? '—'}</span></div>
						<div class="kv-row"><span class="kv-key">Target Hz</span><span class="kv-val">{s.target_hz?.toFixed(1) ?? '—'}</span></div>
						<div class="kv-row"><span class="kv-key">EVS</span><span class="kv-val">{s.evs_score?.toFixed(0) ?? '—'}{s.evs_verified ? ' ✓' : ''}</span></div>
						<div class="kv-row"><span class="kv-key">HRV RMSSD</span><span class="kv-val">{s.hrv_rmssd?.toFixed(1) ?? '—'} ms</span></div>
						<div class="kv-row"><span class="kv-key">Coherence</span><span class="kv-val">{s.hrv_coherence?.toFixed(3) ?? '—'}</span></div>
						<div class="kv-row"><span class="kv-key">Heart Rate</span><span class="kv-val">{s.heart_rate?.toFixed(0) ?? '—'} bpm</span></div>
						{#if s.eeg_alpha != null}
							<div class="kv-row"><span class="kv-key">EEG Bands</span><span class="kv-val">δ{s.eeg_delta?.toFixed(2)} θ{s.eeg_theta?.toFixed(2)} α{s.eeg_alpha?.toFixed(2)} β{s.eeg_beta?.toFixed(2)} γ{s.eeg_gamma?.toFixed(2)}</span></div>
						{/if}
					</div>
				{/if}
			</div>
		</Card>

	{:else if pbState === 'idle'}
		<ReadinessCard />
		<ProtocolPicker onselect={onSelect} />

	{:else if pbState === 'loading'}
		<div class="center">
			<Spinner size={40} />
			<div class="loading-info">
				<h3>Preparing session</h3>
				{#if sessionRuntime.protocol}
					<p class="proto-name">{sessionRuntime.protocolLabel}</p>
					<p class="proto-detail">{sessionRuntime.protocolCategoryLabel} · {sessionRuntime.protocolDurationLabel}</p>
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
					<h2>{sessionRuntime.protocolLabel}</h2>
					<span class="session-meta">{sessionRuntime.protocolCategoryLabel} · {sessionRuntime.protocolDurationLabel}</span>
				</div>
				<Badge variant={pbState === 'playing' ? 'success' : 'warning'}>{pbState}</Badge>
			</div>

			<TransportBar onpause={() => sessionRuntime.pause()} onresume={() => sessionRuntime.resume()} onstop={() => sessionRuntime.stop()} />
			<div class="action-row">
				<Button variant="ghost" size="sm" onclick={() => devicesRuntime.captureCurrentSnapshot()}>Capture Snapshot</Button>
			</div>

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
					<span>{sessionRuntime.elapsedLabel}</span>
					<span>{formatTime(sessionRuntime.protocolDurationSeconds)}</span>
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

			<!-- Biometric Overlay (time-synced telemetry) -->
			{#if sessionRuntime.recordingCount > 1}
				<div class="viz-panel bio-overlay">
					<span class="viz-label">Biometric Timeline — {sessionRuntime.recordingCount} samples</span>
					<canvas bind:this={bioCanvas} class="bio-canvas"></canvas>
				</div>
			{/if}

			<!-- Metrics -->
			<div class="metrics-row">
				<Card>
					<div class="metric">
						<span class="metric-label">EVS</span>
						<span class="metric-value" class:green={sessionRuntime.evsVerified}>
							{sessionRuntime.evsScore > 0 ? sessionRuntime.evsScore.toFixed(0) : '—'}
						</span>
						<span class="metric-sub">{sessionRuntime.evsVerified ? 'Verified' : 'Measuring'}</span>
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

			<!-- Biometric metrics -->
			<div class="metrics-row bio-metrics">
				<Card>
					<div class="metric">
						<span class="metric-label">HRV RMSSD</span>
						<span class="metric-value">{livePlayerTelemetry.hrvRmssd != null ? livePlayerTelemetry.hrvRmssd.toFixed(1) : '—'}</span>
						<span class="metric-sub">ms</span>
					</div>
				</Card>
				<Card>
					<div class="metric">
						<span class="metric-label">Coherence</span>
						<span class="metric-value" class:green={livePlayerTelemetry.hrvCoherence != null && livePlayerTelemetry.hrvCoherence > 0.6}>
							{livePlayerTelemetry.hrvCoherence != null ? livePlayerTelemetry.hrvCoherence.toFixed(3) : '—'}
						</span>
						<span class="metric-sub">HRV-EEG</span>
					</div>
				</Card>
				<Card>
					<div class="metric">
						<span class="metric-label">Heart Rate</span>
						<span class="metric-value">{livePlayerTelemetry.heartRate != null ? livePlayerTelemetry.heartRate.toFixed(0) : '—'}</span>
						<span class="metric-sub">bpm</span>
					</div>
				</Card>
				<Card>
					<div class="metric">
						<span class="metric-label">Rec</span>
						<span class="metric-value rec">{sessionRuntime.recordingCount}</span>
						<span class="metric-sub">samples</span>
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

			<!-- Scene-layer engage / disengage -->
			<Card>
				<div class="scene-toggles">
					<div class="scene-toggles-head">
						<span class="scene-toggles-label">Scene layers</span>
						<span class="scene-toggles-hint">engage / disengage per layer</span>
					</div>
					<div class="scene-toggle-row">
						{#each sessionAudio.sceneTypes as sceneType}
							<label class="scene-toggle">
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
			</Card>

			<!-- Live scene state from the session-audio runtime -->
			{#if sessionAudio.plan && sessionAudio.position}
				<Card>
					<div class="scene-state">
						<div class="scene-state-head">
							<span class="scene-toggles-label">Active plan</span>
							<Badge variant={sessionAudio.playing ? 'success' : 'default'}>
								{sessionAudio.playing ? 'playing' : 'paused'}
							</Badge>
						</div>
						<strong class="scene-state-name">{sessionAudio.plan.name}</strong>
						<div class="scene-state-grid">
							<div>
								<span class="scene-toggles-hint">Scene</span>
								<strong>{sessionAudio.currentScene?.label ?? '—'}</strong>
							</div>
							<div>
								<span class="scene-toggles-hint">Next</span>
								<strong>{sessionAudio.nextScene?.label ?? 'end'}</strong>
							</div>
							<div>
								<span class="scene-toggles-hint">Transition</span>
								<strong>
									{sessionAudio.position.isInTransition
										? `${Math.round(sessionAudio.position.transitionProgress * 100)}%`
										: 'stable'}
								</strong>
							</div>
						</div>
					</div>
				</Card>
			{/if}
		</div>

	{:else if pbState === 'stopped'}
		<SessionSummary onreset={onReset} />

		<!-- Recording & Replay panel -->
		{#if sessionRuntime.recordingCount > 0 && !replayData}
			<Card>
				<div class="replay-section">
					<h3>Session Recording</h3>
					<p class="replay-info">{sessionRuntime.recordingCount} telemetry samples captured over {sessionRuntime.elapsedLabel}</p>
					<div class="replay-overlay">
						<canvas bind:this={bioCanvas} class="bio-canvas"></canvas>
					</div>
				</div>
			</Card>
		{/if}

		<!-- Replay of past session -->
		{#if replayData}
			<Card>
				<div class="replay-section">
					<div class="replay-header">
						<h3>Session Replay</h3>
						<Button variant="secondary" size="sm" onclick={closeReplay}>Close</Button>
					</div>
					<div class="replay-overlay">
						<canvas bind:this={bioCanvas} class="bio-canvas"></canvas>
					</div>
					<div class="replay-controls">
						<Button variant={replayPlaying ? 'secondary' : 'primary'} size="sm"
							onclick={replayPlaying ? stopReplay : startReplay}>
							{replayPlaying ? 'Pause' : 'Play'}
						</Button>
						<input type="range" min="0" max={replayData.samples.length - 1}
							value={replayIdx} oninput={seekReplay} class="replay-slider" />
						<span class="replay-time">
							{replaySample() ? formatTime(replaySample()!.t_s) : '0:00'}
							/ {formatTime(replayData.duration_s)}
						</span>
					</div>
					{#if replaySample()}
						{@const s = replaySample()!}
						<div class="replay-metrics">
							<div class="kv-row"><span class="kv-key">Phase</span><span class="kv-val">{s.phase_name ?? '—'}</span></div>
							<div class="kv-row"><span class="kv-key">Target Hz</span><span class="kv-val">{s.target_hz?.toFixed(1) ?? '—'}</span></div>
							<div class="kv-row"><span class="kv-key">EVS</span><span class="kv-val">{s.evs_score?.toFixed(0) ?? '—'}{s.evs_verified ? ' ✓' : ''}</span></div>
							<div class="kv-row"><span class="kv-key">HRV RMSSD</span><span class="kv-val">{s.hrv_rmssd?.toFixed(1) ?? '—'} ms</span></div>
							<div class="kv-row"><span class="kv-key">Coherence</span><span class="kv-val">{s.hrv_coherence?.toFixed(3) ?? '—'}</span></div>
							<div class="kv-row"><span class="kv-key">Heart Rate</span><span class="kv-val">{s.heart_rate?.toFixed(0) ?? '—'} bpm</span></div>
							{#if s.eeg_alpha != null}
								<div class="kv-row"><span class="kv-key">EEG Bands</span><span class="kv-val">δ{s.eeg_delta?.toFixed(2)} θ{s.eeg_theta?.toFixed(2)} α{s.eeg_alpha?.toFixed(2)} β{s.eeg_beta?.toFixed(2)} γ{s.eeg_gamma?.toFixed(2)}</span></div>
							{/if}
						</div>
					{/if}
				</div>
			</Card>
		{/if}
	{/if}
</div>

<style>
	.player-page { max-width: 960px; }
	.launcher-strip { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 1rem; }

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
	.extra-label { font-size: 0.625rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); }
	.scene-toggles { padding: 0.75rem 1rem; display: flex; flex-direction: column; gap: 0.45rem; }
	.scene-toggles-head { display: flex; justify-content: space-between; gap: 0.5rem; align-items: baseline; }
	.scene-toggles-label { font-size: 0.75rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-secondary); }
	.scene-toggles-hint { font-size: 0.65rem; color: var(--text-muted); font-style: italic; }
	.scene-toggle-row { display: flex; flex-wrap: wrap; gap: 0.7rem; }
	.scene-toggle { display: inline-flex; align-items: center; gap: 0.35rem; font-size: 0.8rem; cursor: pointer; text-transform: capitalize; color: var(--text-primary); }
	.scene-toggle input[type="checkbox"] { accent-color: var(--accent-cyan); }
	.scene-state { padding: 0.8rem 1rem; display: flex; flex-direction: column; gap: 0.5rem; }
	.scene-state-head { display: flex; justify-content: space-between; align-items: center; }
	.scene-state-name { font-size: 0.95rem; color: var(--text-primary); }
	.scene-state-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.5rem; font-size: 0.8rem; }
	.scene-state-grid > div { display: flex; flex-direction: column; gap: 0.1rem; }
	.voice-history { display: flex; gap: 0.375rem; flex-wrap: wrap; }
	.voice-cmd {
		font-size: 0.6875rem; padding: 0.125rem 0.375rem;
		background: var(--bg-card); border: 1px solid var(--border);
		border-radius: var(--radius-sm); color: var(--text-secondary);
	}
	.orch-active { display: flex; align-items: center; gap: 0.5rem; }
	.muted { font-size: 0.75rem; color: var(--text-muted); }

	/* Biometric overlay */
	.bio-overlay { margin-bottom: 0.25rem; }
	.bio-canvas {
		width: 100%; height: 120px;
		background: var(--bg-card);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
	}
	.bio-metrics { display: grid; grid-template-columns: repeat(4, 1fr); gap: 0.75rem; }
	.metric-value.rec { color: var(--accent-cyan); font-size: 1.25rem; }

	/* Replay */
	.replay-section { padding: 1.25rem; display: flex; flex-direction: column; gap: 0.75rem; }
	.replay-section h3 { font-size: 1rem; font-weight: 600; margin: 0; }
	.replay-header { display: flex; justify-content: space-between; align-items: center; }
	.replay-info { font-size: 0.8125rem; color: var(--text-muted); margin: 0; }
	.replay-overlay { margin-top: 0.25rem; }
	.replay-controls { display: flex; align-items: center; gap: 0.75rem; }
	.replay-slider { flex: 1; accent-color: var(--accent-cyan); }
	.replay-time { font-size: 0.75rem; font-family: monospace; color: var(--text-muted); min-width: 80px; text-align: right; }
	.replay-metrics { display: flex; flex-direction: column; gap: 0.25rem; padding: 0.5rem; border-top: 1px solid var(--border); }
	.kv-row { display: flex; justify-content: space-between; font-size: 0.8125rem; }
	.kv-key { color: var(--text-muted); }
	.kv-val { font-weight: 600; font-family: monospace; }

	@media (max-width: 768px) {
		.viz-row { grid-template-columns: 1fr; }
		.metrics-row, .bio-metrics { grid-template-columns: repeat(2, 1fr); }
		.player-extras { grid-template-columns: 1fr; }
	}
</style>
