<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Biometric Dashboard (real-time WS, metrics, charts, alerts)
-->
<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import type { Session } from '$lib/types/api';
	import { biometricsApi, sessionsApi } from '$lib/api/endpoints';
	import { devicesRuntime } from '$lib/ccw/runtime/devices/devices-runtime.svelte';
	import { attachDevicesLiveStream } from '$lib/ccw/runtime/devices/live-stream.svelte';
	import { audio as sessionAudio } from '$lib/ccw/runtime/audio/audio-runtime.svelte';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import MetricTile from '$lib/components/biometrics/MetricTile.svelte';
	import BandChart from '$lib/components/biometrics/BandChart.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import { HrvAudioSmoother, previewVolumeFromModulation } from '$lib/ccw/runtime/hrv-audio-link/link';
	import type { HrvAudioModulation } from '$lib/ccw/runtime/hrv-audio-link/types';
	import {
		biometricsMonitoringPrimaryHref,
		familyLinkVariant,
		monitoringFamilyLinks
	} from '$lib/ccw/core/navigation/families';

	// State
	let loading = $state(true);
	let sessions = $state<Session[]>([]);
	let activeTab = $state<'realtime' | 'trends' | 'devices'>('realtime');
	let attachedStream = $state(false);
	let releaseStream: (() => void) | null = null;

	// HRV ↔ Audio coupling (writes to the shared audio runtime while enabled)
	let hrvAudioLinkEnabled = $state(false);
	const hrvAudioSmoother = new HrvAudioSmoother();
	let hrvAudioMod = $state<HrvAudioModulation | null>(null);
	let lastIngestedCoherence = $state<number | null>(null);
	let hrvAudioBaselineVolume = $state<number | null>(null);
	let hrvAudioAppliedVolume = $state<number | null>(null);

	$effect(() => {
		if (!hrvAudioLinkEnabled) {
			hrvAudioMod = null;
			return;
		}
		const coh = devicesRuntime.hrvCoherence;
		if (coh == null) return;
		if (coh === lastIngestedCoherence) return;
		lastIngestedCoherence = coh;
		// Backend emits coherence on a 0–1 scale; the hrv-audio-link module works on
		// the HeartMath 0–10 scale, so scale up at the boundary.
		hrvAudioMod = hrvAudioSmoother.update({ coherence: coh * 10 });
	});

	$effect(() => {
		if (!hrvAudioLinkEnabled || hrvAudioMod == null || hrvAudioBaselineVolume == null) {
			return;
		}
		const targetVolume = previewVolumeFromModulation(hrvAudioBaselineVolume, hrvAudioMod);
		sessionAudio.setVolume(targetVolume);
		hrvAudioAppliedVolume = targetVolume;
	});

	function toggleHrvAudioLink() {
		hrvAudioLinkEnabled = !hrvAudioLinkEnabled;
		if (hrvAudioLinkEnabled) {
			hrvAudioBaselineVolume = sessionAudio.masterVolume;
			return;
		}
		if (hrvAudioBaselineVolume != null) {
			sessionAudio.setVolume(hrvAudioBaselineVolume);
		}
		hrvAudioAppliedVolume = null;
		hrvAudioBaselineVolume = null;
		if (!hrvAudioLinkEnabled) {
			hrvAudioSmoother.reset();
			hrvAudioMod = null;
			lastIngestedCoherence = null;
		}
	}

	onDestroy(() => {
		if (hrvAudioBaselineVolume != null) {
			sessionAudio.setVolume(hrvAudioBaselineVolume);
		}
	});

	function zoneBadgeVariant(zone: string): 'default' | 'info' | 'success' | 'warning' {
		if (zone === 'very_high') return 'success';
		if (zone === 'high') return 'info';
		if (zone === 'medium') return 'warning';
		return 'default';
	}

	// EEG spectral history for waveform trace
	const EEG_TRACE_MAX = 40;
	let eegCanvas = $state<HTMLCanvasElement | null>(null);

	// Derived
	let avgEvs = $derived(() => {
		const scored = sessions.filter((s) => s.evs_avg != null);
		if (!scored.length) return null;
		return scored.reduce((a, s) => a + s.evs_avg!, 0) / scored.length;
	});

	function bands() {
		const eeg = devicesRuntime.eegBands;
		return [
			{ name: 'Delta', value: (eeg?.delta ?? 0) * 100, color: '#6366f1' },
			{ name: 'Theta', value: (eeg?.theta ?? 0) * 100, color: '#8b5cf6' },
			{ name: 'Alpha', value: (eeg?.alpha ?? 0) * 100, color: '#3b82f6' },
			{ name: 'Beta', value: (eeg?.beta ?? 0) * 100, color: '#f59e0b' },
			{ name: 'Gamma', value: (eeg?.gamma ?? 0) * 100, color: '#ef4444' }
		];
	}

	function statusFor(val: number | null, low: number, high: number): 'good' | 'neutral' | 'warn' | 'alert' {
		if (val == null) return 'neutral';
		if (val >= low && val <= high) return 'good';
		if (val < low * 0.7 || val > high * 1.3) return 'alert';
		return 'warn';
	}

	function trendFor(history: number[]): 'up' | 'down' | 'stable' {
		if (history.length < 3) return 'stable';
		const recent = history.slice(-5);
		const first = recent[0];
		const last = recent[recent.length - 1];
		const diff = last - first;
		if (Math.abs(diff) < first * 0.05) return 'stable';
		return diff > 0 ? 'up' : 'down';
	}

	async function connectWs() {
		if (releaseStream) return;
		releaseStream = await attachDevicesLiveStream();
		attachedStream = true;
	}

	function disconnectWs() {
		if (!releaseStream) return;
		releaseStream();
		releaseStream = null;
		attachedStream = false;
	}

	async function addHrvSample() {
		try {
			const heartRate = devicesRuntime.heartRate ?? 72;
			const rr = Math.max(300, Math.round(60000 / Math.max(heartRate, 30)));
			const result = await biometricsApi.addHrv(rr);
			if (result && typeof result === 'object') {
				addToast(`HRV sample added (buffer: ${(result as Record<string, unknown>).buffer_len})`, 'info');
			}
		} catch { addToast('Failed to add HRV sample', 'error'); }
	}

	async function analyseHrv() {
		try {
			const result = await biometricsApi.analyzeHrv();
			if (result && typeof result === 'object') {
				devicesRuntime.ingestSnapshot(result as Record<string, unknown>);
				addToast('HRV analysis complete', 'success');
			}
		} catch { addToast('HRV analysis failed', 'error'); }
	}

	async function analyseEeg() {
		try {
			const eeg = devicesRuntime.eegBands;
			const signal = Array.from({ length: 256 }, (_, index) => {
				const t = index / 256;
				const delta = eeg?.delta ?? 0.18;
				const theta = eeg?.theta ?? 0.22;
				const alpha = eeg?.alpha ?? 0.32;
				const beta = eeg?.beta ?? 0.18;
				const gamma = eeg?.gamma ?? 0.11;
				return (
					Math.sin(t * Math.PI * 2 * 2) * delta +
					Math.sin(t * Math.PI * 2 * 5) * theta +
					Math.sin(t * Math.PI * 2 * 9) * alpha +
					Math.sin(t * Math.PI * 2 * 18) * beta +
					Math.sin(t * Math.PI * 2 * 36) * gamma
				);
			});
			const result = await biometricsApi.eegBandPowers(signal);
			if (result && typeof result === 'object') {
				devicesRuntime.ingestSnapshot({ eeg_bands: result as Record<string, unknown> });
				addToast('EEG analysis complete', 'success');
			}
		} catch { addToast('EEG analysis failed', 'error'); }
	}

	async function connectDevice(deviceType: string) {
		try {
			await devicesRuntime.connectDevice(deviceType);
		} catch { /* toast handled in runtime */ }
	}

	async function disconnectDevice(deviceId: string) {
		try {
			await devicesRuntime.disconnectDevice(deviceId);
		} catch { /* toast handled in runtime */ }
	}

	function dismissAlert(id: string) {
		devicesRuntime.dismissAlert(id);
	}

	function drawEegTrace() {
		if (!eegCanvas) return;
		const ctx = eegCanvas.getContext('2d');
		if (!ctx) return;

		const dpr = window.devicePixelRatio || 1;
		const w = eegCanvas.clientWidth;
		const h = eegCanvas.clientHeight;
		eegCanvas.width = w * dpr;
		eegCanvas.height = h * dpr;
		ctx.scale(dpr, dpr);

		ctx.fillStyle = '#0d1117';
		ctx.fillRect(0, 0, w, h);

		if (devicesRuntime.eegTraceHistory.length < 2) {
			ctx.fillStyle = '#4a5568';
			ctx.font = '12px monospace';
			ctx.textAlign = 'center';
			ctx.fillText('Analyse EEG or connect a device to see trace', w / 2, h / 2);
			return;
		}

		const pad = { top: 12, right: 12, bottom: 20, left: 36 };
		const pw = w - pad.left - pad.right;
		const ph = h - pad.top - pad.bottom;

		// Find max across all history
		let maxVal = 1;
		for (const row of devicesRuntime.eegTraceHistory) {
			for (const v of row) maxVal = Math.max(maxVal, v);
		}

		// Grid
		ctx.strokeStyle = '#1e293b';
		ctx.lineWidth = 0.5;
		for (let y = 0; y <= 3; y++) {
			const py = pad.top + (y / 3) * ph;
			ctx.beginPath();
			ctx.moveTo(pad.left, py);
			ctx.lineTo(pad.left + pw, py);
			ctx.stroke();
		}

		// Band colours
		const colours = ['#6366f1', '#8b5cf6', '#3b82f6', '#f59e0b', '#ef4444'];
		const names = ['δ', 'θ', 'α', 'β', 'γ'];

		// Draw each band as a line across time
		for (let b = 0; b < 5; b++) {
			ctx.strokeStyle = colours[b];
			ctx.lineWidth = 1.5;
			ctx.beginPath();
			for (let i = 0; i < devicesRuntime.eegTraceHistory.length; i++) {
				const x = pad.left + (i / (devicesRuntime.eegTraceHistory.length - 1)) * pw;
				const val = devicesRuntime.eegTraceHistory[i][b] ?? 0;
				const y = pad.top + (1 - val / maxVal) * ph;
				if (i === 0) ctx.moveTo(x, y);
				else ctx.lineTo(x, y);
			}
			ctx.stroke();
		}

		// Legend
		ctx.font = '10px monospace';
		let lx = pad.left;
		for (let b = 0; b < 5; b++) {
			ctx.fillStyle = colours[b];
			ctx.fillRect(lx, h - 12, 10, 4);
			ctx.fillStyle = '#94a3b8';
			ctx.fillText(names[b], lx + 14, h - 6);
			lx += 30;
		}
	}

	$effect(() => {
		devicesRuntime.eegTraceHistory;
		drawEegTrace();
	});

	onMount(() => {
		let mounted = true;

		void (async () => {
			const rr = Math.max(300, Math.round(60000 / Math.max(devicesRuntime.heartRate ?? 72, 30)));
			const results = await Promise.allSettled([
				biometricsApi.addHrv(rr),
				biometricsApi.analyzeHrv(),
				sessionsApi.list(50),
				attachDevicesLiveStream().then((release) => {
					if (!mounted) {
						release();
						return;
					}
					releaseStream = release;
				}),
			]);
			if (!mounted) return;

			if (results[0].status === 'fulfilled') {
				const value = results[0].value as Record<string, unknown>;
				if (value && typeof value === 'object') {
					addToast('Live HRV seed added', 'info');
				}
			}
			if (results[1].status === 'fulfilled') {
				devicesRuntime.ingestSnapshot(results[1].value as Record<string, unknown>);
			}
			if (results[2].status === 'fulfilled') {
				sessions = results[2].value as Session[];
			}
			loading = false;
		})();

		return () => {
			mounted = false;
			releaseStream?.();
			releaseStream = null;
			attachedStream = false;
		};
	});
</script>

<svelte:head>
	<title>Biometric Dashboard — Fluctara</title>
</svelte:head>

<TierGate required="premium">
<div class="page">
	<div class="header-row">
		<div>
			<h2>Biometric Dashboard</h2>
			<p class="subtitle">Real-time physiological monitoring and signal analysis</p>
			<div style="display:flex; gap:0.5rem; flex-wrap:wrap; margin-top:0.75rem;">
				{#each monitoringFamilyLinks as surface}
					<a href={surface.href}><Button variant={familyLinkVariant(surface.href, biometricsMonitoringPrimaryHref)} size="sm">{surface.label}</Button></a>
				{/each}
			</div>
		</div>
		<div class="header-actions">
			{#if devicesRuntime.wsConnected}
				<Badge variant="success">Live</Badge>
				<Button variant="secondary" size="sm" onclick={disconnectWs}>Disconnect</Button>
			{:else}
				<Badge variant="warning">Offline</Badge>
				<Button variant="primary" size="sm" onclick={connectWs}>Connect Stream</Button>
			{/if}
			<Button variant="ghost" size="sm" onclick={() => devicesRuntime.captureCurrentSnapshot()}>Capture Snapshot</Button>
		</div>
	</div>

	<!-- Tab bar -->
	<div class="tabs">
		<button class="tab" class:active={activeTab === 'realtime'} onclick={() => activeTab = 'realtime'}>Real-Time</button>
		<button class="tab" class:active={activeTab === 'trends'} onclick={() => activeTab = 'trends'}>Trends</button>
		<button class="tab" class:active={activeTab === 'devices'} onclick={() => activeTab = 'devices'}>Devices</button>
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>

	{:else if activeTab === 'realtime'}
		<!-- Real-time metrics grid -->
		<section class="metrics" aria-label="Current biometric readings">
			<MetricTile label="Heart Rate" value={devicesRuntime.heartRate != null ? Math.round(devicesRuntime.heartRate) : '—'} unit={devicesRuntime.heartRate != null ? 'bpm' : ''} status={statusFor(devicesRuntime.heartRate, 50, 100)} trend={trendFor(devicesRuntime.hrHistory)} />
			<MetricTile label="HRV (RMSSD)" value={devicesRuntime.hrvRmssd != null ? devicesRuntime.hrvRmssd.toFixed(1) : '—'} unit={devicesRuntime.hrvRmssd != null ? 'ms' : ''} status={statusFor(devicesRuntime.hrvRmssd, 20, 100)} trend={trendFor(devicesRuntime.hrvHistory)} />
			<MetricTile label="SDNN" value={devicesRuntime.hrvSdnn != null ? devicesRuntime.hrvSdnn.toFixed(1) : '—'} unit={devicesRuntime.hrvSdnn != null ? 'ms' : ''} status={statusFor(devicesRuntime.hrvSdnn, 30, 120)} trend="stable" />
			<MetricTile label="LF/HF" value={devicesRuntime.hrvLfHf != null ? devicesRuntime.hrvLfHf.toFixed(2) : '—'} status={statusFor(devicesRuntime.hrvLfHf, 0.5, 2.5)} trend="stable" />
			<MetricTile label="SpO2" value={devicesRuntime.spo2 != null ? devicesRuntime.spo2.toFixed(0) : '—'} unit={devicesRuntime.spo2 != null ? '%' : ''} status={statusFor(devicesRuntime.spo2, 95, 100)} trend="stable" />
			<MetricTile label="Temp" value={devicesRuntime.temperature != null ? devicesRuntime.temperature.toFixed(1) : '—'} unit={devicesRuntime.temperature != null ? '°C' : ''} status={statusFor(devicesRuntime.temperature, 36.0, 37.5)} trend="stable" />
			<MetricTile label="EDA" value={devicesRuntime.eda != null ? devicesRuntime.eda.toFixed(2) : '—'} unit={devicesRuntime.eda != null ? 'µS' : ''} status={statusFor(devicesRuntime.eda, 0.1, 20)} trend="stable" />
			<MetricTile label="Glucose" value={devicesRuntime.glucose != null ? Math.round(devicesRuntime.glucose) : '—'} unit={devicesRuntime.glucose != null ? 'mg/dL' : ''} status={statusFor(devicesRuntime.glucose, 70, 180)} trend="stable" />
		</section>

		<!-- EEG Spectral Trace (time-series of all 5 bands) -->
			<Card>
				<div class="panel-inner">
					<div class="panel-header">
						<h3>EEG Spectral Trace</h3>
						<span class="trace-count">{devicesRuntime.eegTraceHistory.length} / {EEG_TRACE_MAX}</span>
					</div>
					<canvas bind:this={eegCanvas} class="eeg-trace-canvas"></canvas>
				</div>
		</Card>

		<div class="panels">
			<!-- EEG Bands -->
			<Card>
				<div class="panel-inner">
					<div class="panel-header">
						<h3>EEG Band Power</h3>
						<Button variant="secondary" size="sm" onclick={analyseEeg}>Analyse</Button>
					</div>
					<BandChart bands={bands()} />
				</div>
			</Card>

			<!-- HRV Analysis -->
			<Card>
				<div class="panel-inner">
					<div class="panel-header">
						<h3>HRV Analysis</h3>
						<div class="btn-group">
							<Button variant="secondary" size="sm" onclick={addHrvSample}>Add RR</Button>
							<Button variant="primary" size="sm" onclick={analyseHrv}>Analyse</Button>
						</div>
					</div>
					{#if devicesRuntime.hrHistory.length > 0}
						<div class="sparkline" aria-label="Heart rate trend">
							{#each devicesRuntime.hrHistory.slice(-30) as val}
								<div class="spark-bar" style:height="{Math.max(5, ((val - 40) / 120) * 100)}%" style:background={val > 100 ? 'var(--accent-red)' : val < 50 ? 'var(--accent-amber)' : 'var(--accent-green)'}></div>
							{/each}
						</div>
					{:else}
						<p class="empty-state">Add HRV samples or connect a device to see trends.</p>
					{/if}
				</div>
			</Card>
		</div>

		<!-- HRV ↔ Audio Coupling (live preview) -->
		<Card>
			<div class="panel-inner">
				<div class="panel-header">
					<h3>HRV ↔ Audio coupling</h3>
					<label class="toggle">
						<input type="checkbox" checked={hrvAudioLinkEnabled} onchange={toggleHrvAudioLink} />
						<span>Enable coupling</span>
					</label>
				</div>
				{#if !hrvAudioLinkEnabled}
					<p class="empty-state">Preview is off. Turn on to map live HeartMath-style coherence into an audio envelope.</p>
				{:else if hrvAudioMod == null}
					<p class="empty-state">Waiting for coherence samples — run an HRV analysis or connect a HeartMath device.</p>
				{:else}
					<div class="al-grid">
						<div>
							<span class="al-key">Zone</span>
							<Badge variant={zoneBadgeVariant(hrvAudioMod.zone)}>{hrvAudioMod.zone.replace('_', ' ')}</Badge>
						</div>
						<div>
							<span class="al-key">Amplitude</span>
							<strong>× {hrvAudioMod.amplitudeScale.toFixed(2)}</strong>
						</div>
						<div>
							<span class="al-key">Layer richness</span>
							<strong>{(hrvAudioMod.layerRichness * 100).toFixed(0)}%</strong>
						</div>
						<div>
							<span class="al-key">Deepen</span>
							<strong>{hrvAudioMod.recommendDeepen ? 'recommended' : '—'}</strong>
						</div>
						<div>
							<span class="al-key">Applied volume</span>
							<strong>{hrvAudioAppliedVolume != null ? hrvAudioAppliedVolume.toFixed(2) : '—'}</strong>
						</div>
					</div>
					<div class="al-bar" aria-label="Layer richness bar">
						<div class="al-bar-fill" style:width="{(hrvAudioMod.layerRichness * 100).toFixed(1)}%"></div>
					</div>
					<p class="al-foot">
						Coherence {lastIngestedCoherence?.toFixed(2) ?? '—'} · smoothed EMA now writes into the shared audio runtime while enabled.
					</p>
				{/if}
			</div>
		</Card>

		<!-- Alerts -->
		{#if devicesRuntime.alerts.length > 0}
			<Card>
				<div class="panel-inner">
					<h3>Alerts</h3>
					<div class="alert-list">
						{#each devicesRuntime.alerts as alert}
							<div class="alert-row" class:alert-warn={alert.severity === 'warning'} class:alert-critical={alert.severity === 'critical'}>
								<Badge variant={alert.severity === 'critical' ? 'warning' : 'info'}>{alert.severity}</Badge>
								<span class="alert-msg">{alert.message}</span>
								<span class="alert-time">{alert.time}</span>
								<button class="dismiss-btn" onclick={() => dismissAlert(alert.id)}>×</button>
							</div>
						{/each}
					</div>
				</div>
			</Card>
		{/if}

	{:else if activeTab === 'trends'}
		<section class="metrics">
			<MetricTile label="Avg EVS" value={avgEvs() != null ? avgEvs()!.toFixed(0) : '—'} unit="/100" status={statusFor(avgEvs(), 40, 100)} trend="stable" />
			<MetricTile label="Sessions" value={sessions.length} status="neutral" trend="stable" />
			<MetricTile label="Total Time" value={Math.round(sessions.reduce((a, s) => a + s.duration_s, 0) / 60)} unit="min" status="neutral" trend="stable" />
			<MetricTile label="Best EVS" value={sessions.some(s => s.evs_peak != null) ? Math.max(...sessions.filter(s => s.evs_peak != null).map(s => s.evs_peak!)).toFixed(0) : '—'} status="good" trend="stable" />
		</section>

		<div class="panels">
			<Card>
				<div class="panel-inner">
					<h3>Session History</h3>
					{#if sessions.length > 0}
						<div class="session-list">
							{#each sessions.slice(0, 15) as s}
								<div class="session-row">
									<span class="session-proto">{s.protocol_id}</span>
									<span class="session-dur">{Math.round(s.duration_s / 60)} min</span>
									<Badge variant={s.evs_grade === 'A' ? 'success' : s.evs_grade === 'B' ? 'info' : 'warning'}>{s.evs_grade ?? '—'}</Badge>
									<span class="session-date">{new Date(s.created_at).toLocaleDateString()}</span>
								</div>
							{/each}
						</div>
					{:else}
						<p class="empty-state">No sessions yet.</p>
					{/if}
				</div>
			</Card>
			<Card>
				<div class="panel-inner">
					<h3>EVS Trend</h3>
					{#if sessions.filter(s => s.evs_avg != null).length >= 2}
						<div class="sparkline" aria-label="EVS trend">
							{#each sessions.filter(s => s.evs_avg != null).slice(-20) as s}
								<div class="spark-bar" style:height="{s.evs_avg}%" style:background={s.evs_avg! >= 60 ? 'var(--accent-cyan)' : 'var(--accent-amber)'}></div>
							{/each}
						</div>
					{:else}
						<p class="empty-state">Need at least 2 scored sessions for trend.</p>
					{/if}
				</div>
			</Card>
		</div>

	{:else if activeTab === 'devices'}
		<div class="device-grid">
			{#each ['synthetic_eeg', 'muse_2', 'polar_h10', 'oura_ring', 'whoop_band', 'apple_watch', 'garmin', 'dexcom', 'emotibit', 'heartmath'] as dt}
				<Card hover>
					<div class="device-card">
						<strong>{dt.replace(/_/g, ' ')}</strong>
						{#if devicesRuntime.connectedDevices.some(d => (d as Record<string, unknown>).device_type === dt)}
							<Badge variant="success">Connected</Badge>
							<Button
								variant="secondary"
								size="sm"
								onclick={() => disconnectDevice(String(devicesRuntime.connectedDevices.find(d => (d as Record<string, unknown>).device_type === dt)?.device_id ?? dt))}
							>
								Disconnect
							</Button>
						{:else}
							<Badge variant="warning">Available</Badge>
							<Button variant="primary" size="sm" onclick={() => connectDevice(dt)}>Connect</Button>
						{/if}
					</div>
				</Card>
			{/each}
		</div>
	{/if}
</div>
</TierGate>

<style>
	.page { max-width: 960px; }
	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 0.25rem; }
	h3 { font-size: 1rem; font-weight: 600; margin-bottom: 0.75rem; }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; margin-bottom: 0; }

	.header-row { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 1rem; }
	.header-actions { display: flex; align-items: center; gap: 0.5rem; }

	.tabs { display: flex; gap: 0; border-bottom: 1px solid var(--border); margin-bottom: 1.5rem; }
	.tab {
		padding: 0.5rem 1rem; font-size: 0.875rem; font-weight: 500;
		background: none; border: none; border-bottom: 2px solid transparent;
		color: var(--text-secondary); cursor: pointer; transition: all var(--transition-fast);
	}
	.tab:hover { color: var(--text-primary); }
	.tab.active { color: var(--accent-cyan); border-bottom-color: var(--accent-cyan); }

	.metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 0.75rem; margin-bottom: 1.5rem; }
	.panels { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; margin-bottom: 1rem; }
	.panel-inner { padding: 1.25rem; }
	.panel-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.75rem; }
	.panel-header h3 { margin-bottom: 0; }
	.btn-group { display: flex; gap: 0.375rem; }

	.sparkline { display: flex; align-items: flex-end; gap: 2px; height: 80px; padding: 0.5rem 0; }
	.spark-bar { flex: 1; min-width: 3px; border-radius: 1px; transition: height 0.3s ease; }

	.alert-list { display: flex; flex-direction: column; gap: 0.375rem; }
	.alert-row { display: flex; align-items: center; gap: 0.5rem; font-size: 0.8125rem; padding: 0.375rem 0; border-bottom: 1px solid var(--border); }
	.alert-warn { background: rgba(245, 158, 11, 0.05); }
	.alert-critical { background: rgba(239, 68, 68, 0.05); }
	.alert-msg { flex: 1; }
	.alert-time { color: var(--text-muted); font-size: 0.75rem; font-family: monospace; }
	.dismiss-btn { background: none; border: none; color: var(--text-muted); cursor: pointer; font-size: 1rem; padding: 0 0.25rem; }
	.dismiss-btn:hover { color: var(--text-primary); }

	.session-list { display: flex; flex-direction: column; gap: 0.375rem; }
	.session-row { display: flex; align-items: center; gap: 0.5rem; font-size: 0.8125rem; }
	.session-proto { font-weight: 600; flex: 1; text-transform: capitalize; }
	.session-dur { color: var(--text-secondary); font-family: monospace; }
	.session-date { color: var(--text-muted); font-size: 0.75rem; }

	.device-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 0.75rem; }
	.device-card { padding: 1rem; display: flex; flex-direction: column; gap: 0.5rem; text-transform: capitalize; }

	.eeg-trace-canvas { width: 100%; height: 140px; border-radius: var(--radius-md); }
	.trace-count { font-size: 0.75rem; color: var(--text-muted); font-family: monospace; }

	.empty-state { color: var(--text-muted); font-size: 0.875rem; padding: 1.5rem 0; text-align: center; }
	.center { display: flex; justify-content: center; padding: 3rem; }

	.toggle { display: flex; align-items: center; gap: 0.4rem; font-size: 0.85rem; cursor: pointer; }
	.al-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 0.5rem; font-size: 0.85rem; margin-bottom: 0.5rem; }
	.al-grid > div { display: flex; flex-direction: column; gap: 0.2rem; }
	.al-key { font-size: 0.65rem; text-transform: uppercase; letter-spacing: 0.06em; color: var(--text-muted); }
	.al-bar { height: 8px; background: var(--bg-primary); border: 1px solid var(--border); border-radius: 4px; overflow: hidden; }
	.al-bar-fill { height: 100%; background: var(--accent-cyan); transition: width 0.2s linear; }
	.al-foot { font-size: 0.75rem; color: var(--text-muted); margin: 0.5rem 0 0; }

	@media (max-width: 768px) {
		.panels { grid-template-columns: 1fr; }
		.metrics { grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); }
		.header-row { flex-direction: column; gap: 0.5rem; }
	}
</style>
