<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Biometric Dashboard (CCW-parity: real-time WS, metrics, charts, alerts)
-->
<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import type { Session } from '$lib/types/api';
	import { biometricsApi, sessionsApi, devicesApi } from '$lib/api/endpoints';
	import { WsChannel } from '$lib/api/ws';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import MetricTile from '$lib/components/biometrics/MetricTile.svelte';
	import BandChart from '$lib/components/biometrics/BandChart.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	// State
	let loading = $state(true);
	let wsConnected = $state(false);
	let sessions = $state<Session[]>([]);
	let devices = $state<Record<string, unknown>[]>([]);
	let alerts = $state<Array<{ id: string; severity: string; message: string; time: string }>>([]);
	let activeTab = $state<'realtime' | 'trends' | 'devices'>('realtime');

	// Real-time metrics (updated via WebSocket)
	let heartRate = $state<number | null>(null);
	let hrv_rmssd = $state<number | null>(null);
	let hrv_sdnn = $state<number | null>(null);
	let lfHfRatio = $state<number | null>(null);
	let spo2 = $state<number | null>(null);
	let temperature = $state<number | null>(null);
	let eda = $state<number | null>(null);
	let glucose = $state<number | null>(null);

	// EEG bands
	let bands = $state([
		{ name: 'Delta', value: 0, color: '#6366f1' },
		{ name: 'Theta', value: 0, color: '#8b5cf6' },
		{ name: 'Alpha', value: 0, color: '#3b82f6' },
		{ name: 'Beta', value: 0, color: '#f59e0b' },
		{ name: 'Gamma', value: 0, color: '#ef4444' }
	]);

	// EEG spectral history for waveform trace
	let eegTraceHistory = $state<number[][]>([]);
	const EEG_TRACE_MAX = 40;
	let eegCanvas: HTMLCanvasElement;

	// Trend history (ring buffers)
	let hrHistory = $state<number[]>([]);
	let hrvHistory = $state<number[]>([]);
	const MAX_HISTORY = 60;

	// WebSocket
	let ws: WsChannel | null = null;

	// Derived
	let avgEvs = $derived(() => {
		const scored = sessions.filter((s) => s.evs_avg != null);
		if (!scored.length) return null;
		return scored.reduce((a, s) => a + s.evs_avg!, 0) / scored.length;
	});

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

	function connectWs() {
		if (ws) ws.close();
		ws = new WsChannel('/ws/devices');
		ws.onmessage((msg) => {
			const data = msg as Record<string, unknown>;
			const type = data.type as string;

			if (type === 'heart_rate' || type === 'hr_update') {
				heartRate = data.bpm as number ?? data.value as number ?? heartRate;
				if (heartRate != null) {
					hrHistory = [...hrHistory.slice(-(MAX_HISTORY - 1)), heartRate];
				}
			}
			if (type === 'hrv_update' || type === 'hrv') {
				hrv_rmssd = data.rmssd as number ?? data.value as number ?? hrv_rmssd;
				hrv_sdnn = data.sdnn as number ?? hrv_sdnn;
				lfHfRatio = data.lf_hf_ratio as number ?? lfHfRatio;
				if (hrv_rmssd != null) {
					hrvHistory = [...hrvHistory.slice(-(MAX_HISTORY - 1)), hrv_rmssd];
				}
			}
			if (type === 'spo2_update' || type === 'spo2') {
				spo2 = data.value as number ?? data.spo2 as number ?? spo2;
			}
			if (type === 'temperature_update' || type === 'temperature') {
				temperature = data.value as number ?? data.celsius as number ?? temperature;
			}
			if (type === 'eda_update' || type === 'eda') {
				eda = data.value as number ?? data.eda as number ?? eda;
			}
			if (type === 'glucose_update' || type === 'glucose') {
				glucose = data.value as number ?? data.mg_dl as number ?? glucose;
			}
			if (type === 'eeg_bands' || type === 'band_powers') {
				const powers = data.powers as Record<string, number> ?? data as Record<string, number>;
				const newBands = bands.map(b => ({
					...b,
					value: (powers[b.name.toLowerCase()] ?? b.value) * 100
				}));
				bands = newBands;
				// Track history for spectral trace
				eegTraceHistory = [...eegTraceHistory.slice(-(EEG_TRACE_MAX - 1)), newBands.map(b => b.value)];
				drawEegTrace();
			}
			if (type === 'alert' || type === 'biometric_alert') {
				const alert = {
					id: crypto.randomUUID(),
					severity: (data.severity as string) ?? 'info',
					message: (data.message as string) ?? (data.detail as string) ?? 'Alert',
					time: new Date().toLocaleTimeString(),
				};
				alerts = [alert, ...alerts.slice(0, 19)];
			}
		});
		ws.connect();
		wsConnected = true;
		addToast('Biometric stream connected', 'success');
	}

	function disconnectWs() {
		if (ws) {
			ws.close();
			ws = null;
		}
		wsConnected = false;
		addToast('Biometric stream disconnected', 'info');
	}

	async function addHrvSample() {
		try {
			const rr = 800 + Math.random() * 200;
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
				const r = result as Record<string, number>;
				hrv_rmssd = r.rmssd ?? hrv_rmssd;
				hrv_sdnn = r.sdnn ?? hrv_sdnn;
				heartRate = r.mean_hr ?? heartRate;
				lfHfRatio = r.lf_hf_ratio ?? lfHfRatio;
				addToast('HRV analysis complete', 'success');
			}
		} catch { addToast('HRV analysis failed', 'error'); }
	}

	async function analyseEeg() {
		try {
			const signal = Array.from({ length: 256 }, () => Math.random() * 2 - 1);
			const result = await biometricsApi.eegBandPowers(signal);
			if (result && typeof result === 'object') {
				const powers = result as Record<string, number>;
				const newBands = bands.map(b => ({
					...b,
					value: Math.round((powers[b.name.toLowerCase()] ?? 0) * 100)
				}));
				bands = newBands;
				eegTraceHistory = [...eegTraceHistory.slice(-(EEG_TRACE_MAX - 1)), newBands.map(b => b.value)];
				drawEegTrace();
				addToast('EEG analysis complete', 'success');
			}
		} catch { addToast('EEG analysis failed', 'error'); }
	}

	async function connectDevice(deviceType: string) {
		try {
			await devicesApi.connect(deviceType);
			devices = (await devicesApi.status()) as Record<string, unknown>[];
			addToast(`${deviceType} connected`, 'success');
		} catch { addToast(`Failed to connect ${deviceType}`, 'error'); }
	}

	async function disconnectDevice(deviceId: string) {
		try {
			await devicesApi.disconnect(deviceId);
			devices = (await devicesApi.status()) as Record<string, unknown>[];
			addToast('Device disconnected', 'info');
		} catch { addToast('Failed to disconnect', 'error'); }
	}

	function dismissAlert(id: string) {
		alerts = alerts.filter(a => a.id !== id);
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

		if (eegTraceHistory.length < 2) {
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
		for (const row of eegTraceHistory) {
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
			for (let i = 0; i < eegTraceHistory.length; i++) {
				const x = pad.left + (i / (eegTraceHistory.length - 1)) * pw;
				const val = eegTraceHistory[i][b] ?? 0;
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

	onMount(async () => {
		const results = await Promise.allSettled([
			biometricsApi.analyzeHrv(),
			sessionsApi.list(50),
			devicesApi.status(),
		]);

		if (results[0].status === 'fulfilled') {
			const r = results[0].value as Record<string, number>;
			hrv_rmssd = r.rmssd ?? null;
			hrv_sdnn = r.sdnn ?? null;
			heartRate = r.mean_hr ?? null;
			lfHfRatio = r.lf_hf_ratio ?? null;
		}
		if (results[1].status === 'fulfilled') {
			sessions = results[1].value as Session[];
		}
		if (results[2].status === 'fulfilled') {
			devices = (results[2].value ?? []) as Record<string, unknown>[];
		}
		loading = false;
	});

	onDestroy(() => {
		if (ws) ws.close();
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
		</div>
		<div class="header-actions">
			{#if wsConnected}
				<Badge variant="success">Live</Badge>
				<Button variant="secondary" size="sm" onclick={disconnectWs}>Disconnect</Button>
			{:else}
				<Badge variant="warning">Offline</Badge>
				<Button variant="primary" size="sm" onclick={connectWs}>Connect Stream</Button>
			{/if}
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
			<MetricTile label="Heart Rate" value={heartRate != null ? Math.round(heartRate) : '—'} unit={heartRate != null ? 'bpm' : ''} status={statusFor(heartRate, 50, 100)} trend={trendFor(hrHistory)} />
			<MetricTile label="HRV (RMSSD)" value={hrv_rmssd != null ? hrv_rmssd.toFixed(1) : '—'} unit={hrv_rmssd != null ? 'ms' : ''} status={statusFor(hrv_rmssd, 20, 100)} trend={trendFor(hrvHistory)} />
			<MetricTile label="SDNN" value={hrv_sdnn != null ? hrv_sdnn.toFixed(1) : '—'} unit={hrv_sdnn != null ? 'ms' : ''} status={statusFor(hrv_sdnn, 30, 120)} trend="stable" />
			<MetricTile label="LF/HF" value={lfHfRatio != null ? lfHfRatio.toFixed(2) : '—'} status={statusFor(lfHfRatio, 0.5, 2.5)} trend="stable" />
			<MetricTile label="SpO2" value={spo2 != null ? spo2.toFixed(0) : '—'} unit={spo2 != null ? '%' : ''} status={statusFor(spo2, 95, 100)} trend="stable" />
			<MetricTile label="Temp" value={temperature != null ? temperature.toFixed(1) : '—'} unit={temperature != null ? '°C' : ''} status={statusFor(temperature, 36.0, 37.5)} trend="stable" />
			<MetricTile label="EDA" value={eda != null ? eda.toFixed(2) : '—'} unit={eda != null ? 'µS' : ''} status={statusFor(eda, 0.1, 20)} trend="stable" />
			<MetricTile label="Glucose" value={glucose != null ? Math.round(glucose) : '—'} unit={glucose != null ? 'mg/dL' : ''} status={statusFor(glucose, 70, 180)} trend="stable" />
		</section>

		<!-- EEG Spectral Trace (time-series of all 5 bands) -->
		<Card>
			<div class="panel-inner">
				<div class="panel-header">
					<h3>EEG Spectral Trace</h3>
					<span class="trace-count">{eegTraceHistory.length} / {EEG_TRACE_MAX}</span>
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
					<BandChart {bands} />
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
					{#if hrHistory.length > 0}
						<div class="sparkline" aria-label="Heart rate trend">
							{#each hrHistory.slice(-30) as val, i}
								<div class="spark-bar" style:height="{Math.max(5, ((val - 40) / 120) * 100)}%" style:background={val > 100 ? 'var(--accent-red)' : val < 50 ? 'var(--accent-amber)' : 'var(--accent-green)'}></div>
							{/each}
						</div>
					{:else}
						<p class="empty-state">Add HRV samples or connect a device to see trends.</p>
					{/if}
				</div>
			</Card>
		</div>

		<!-- Alerts -->
		{#if alerts.length > 0}
			<Card>
				<div class="panel-inner">
					<h3>Alerts</h3>
					<div class="alert-list">
						{#each alerts as alert}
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
						{#if Array.isArray(devices) && devices.some(d => (d as Record<string, unknown>).device_type === dt)}
							<Badge variant="success">Connected</Badge>
							<Button variant="secondary" size="sm" onclick={() => disconnectDevice(dt)}>Disconnect</Button>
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

	@media (max-width: 768px) {
		.panels { grid-template-columns: 1fr; }
		.metrics { grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); }
		.header-row { flex-direction: column; gap: 0.5rem; }
	}
</style>
