<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Biofeedback Dashboard
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { biometricsApi, closedLoopCompatApi } from '$lib/api/endpoints';
	import { audioController } from '$lib/audio/controller';
	import { devicesRuntime } from '$lib/ccw/runtime/devices/devices-runtime.svelte';
	import { simulateRules } from '$lib/ccw/runtime/closed-loop/controller';
	import { applyClosedLoopActions } from '$lib/ccw/runtime/closed-loop-audio-bridge/bridge';
	import type {
		AudioActionAdapter,
		AudioActionRecord
	} from '$lib/ccw/runtime/closed-loop-audio-bridge/types';
	import type { AdaptationRule } from '$lib/ccw/runtime/closed-loop/types';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import MetricTile from '$lib/components/biometrics/MetricTile.svelte';
	import BandChart from '$lib/components/biometrics/BandChart.svelte';
	import LineChart from '$lib/components/charts/LineChart.svelte';
	import { biofeedbackFamilyLinks } from '$lib/ccw/core/navigation/families';

	type DataPoint = {
		label: string;
		value: number;
	};

	let loading = $state(true);
	let refreshing = $state(false);
	let starting = $state(false);
	let stopping = $state(false);
	let ingesting = $state(false);
	let simulating = $state(false);
	let analysing = $state(false);
	let attachedStream = $state(false);

	let loopStatus = $state<Record<string, unknown> | null>(null);
	let loopRules = $state<Record<string, unknown>[]>([]);
	let adaptationHistory = $state<Record<string, unknown>[]>([]);
	let signatureHistory = $state<Record<string, unknown>[]>([]);
	let lastSample = $state<Record<string, unknown> | null>(null);
	let audioBridgeEnabled = $state(false);
	let audioBridgeBaselineVolume = $state<number | null>(null);
	let audioLog = $state<AudioActionRecord[]>([]);
	let requestedScene = $state<string | null>(null);

	let sourceDevice = $state('runtime_stream');
	let aggressiveness = $state('0.6');
	let initialFrequency = $state('10.0');
	let initialAmplitude = $state('0.7');
	let verificationEnabled = $state(true);

	function asRecord(value: unknown): Record<string, unknown> {
		return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
	}

	function asNumber(value: unknown): number | null {
		return typeof value === 'number' && Number.isFinite(value) ? value : null;
	}

	function asString(value: unknown, fallback = '—'): string {
		return typeof value === 'string' && value.length > 0 ? value : fallback;
	}

	function parseFloatOr(value: string, fallback: number): number {
		const parsed = Number.parseFloat(value);
		return Number.isFinite(parsed) ? parsed : fallback;
	}

	function formatClock(seconds: number | null): string {
		if (seconds == null || !Number.isFinite(seconds)) return '00:00';
		const total = Math.max(0, Math.round(seconds));
		const mins = Math.floor(total / 60);
		const secs = total % 60;
		return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
	}

	function formatTimestamp(value: unknown): string {
		const timestamp = asNumber(value);
		if (timestamp == null) return '—';
		return new Date(timestamp * 1000).toLocaleTimeString();
	}

	function statusFor(
		value: number | null,
		low: number,
		high: number
	): 'good' | 'neutral' | 'warn' | 'alert' {
		if (value == null) return 'neutral';
		if (value >= low && value <= high) return 'good';
		if (value < low * 0.7 || value > high * 1.3) return 'alert';
		return 'warn';
	}

	function lineData(values: number[], prefix: string): DataPoint[] {
		return values.slice(-30).map((value, index) => ({
			label: `${prefix}${index + 1}`,
			value
		}));
	}

	function currentMetrics() {
		return asRecord(loopStatus?.metrics);
	}

	function currentParameters() {
		return asRecord(loopStatus?.parameters);
	}

	function currentSignature() {
		const direct = asRecord(loopStatus?.signature);
		if (Object.keys(direct).length > 0) return direct;
		return signatureHistory.length > 0 ? asRecord(signatureHistory[signatureHistory.length - 1]) : {};
	}

	function loopState() {
		return asString(loopStatus?.state, 'idle');
	}

	function isLoopActive() {
		return loopState() !== 'idle';
	}

	function loopTone(): 'success' | 'warning' | 'danger' | 'info' {
		const state = loopState();
		if (state === 'running') return 'success';
		if (state === 'adapting' || state === 'calibrating') return 'warning';
		if (state === 'error') return 'danger';
		return 'info';
	}

	function loopLabel() {
		const state = loopState();
		return state === 'idle' ? 'Idle' : state.charAt(0).toUpperCase() + state.slice(1);
	}

	function coherenceValue() {
		return (
			devicesRuntime.hrvCoherence ??
			asNumber(currentSignature().coherence_index) ??
			asNumber(lastSample?.coherence) ??
			null
		);
	}

	function breathingRate() {
		return asNumber(lastSample?.respiratory_rate) ?? 6.0;
	}

	function bandData() {
		const eeg = devicesRuntime.eegBands;
		return [
			{ name: 'Delta', value: (eeg?.delta ?? 0) * 100, color: '#8b5cf6' },
			{ name: 'Theta', value: (eeg?.theta ?? 0) * 100, color: '#06b6d4' },
			{ name: 'Alpha', value: (eeg?.alpha ?? 0) * 100, color: '#10b981' },
			{ name: 'Beta', value: (eeg?.beta ?? 0) * 100, color: '#f59e0b' },
			{ name: 'Gamma', value: (eeg?.gamma ?? 0) * 100, color: '#ef4444' }
		];
	}

	function dominantWave() {
		const eeg = devicesRuntime.eegBands;
		if (!eeg) return '—';

		let topName = 'Delta';
		let topValue = eeg.delta;
		for (const [name, value] of Object.entries(eeg)) {
			if (value > topValue) {
				topName = name;
				topValue = value;
			}
		}
		return `${topName.charAt(0).toUpperCase()}${topName.slice(1)} (${(topValue * 100).toFixed(0)}%)`;
	}

	function avgCoherence() {
		const values = signatureHistory
			.map((item) => asNumber(asRecord(item).coherence_index))
			.filter((value): value is number => value != null);
		if (values.length === 0) return null;
		return values.reduce((sum, value) => sum + value, 0) / values.length;
	}

	function peakCoherence() {
		const values = signatureHistory
			.map((item) => asNumber(asRecord(item).coherence_index))
			.filter((value): value is number => value != null);
		if (values.length === 0) return null;
		return Math.max(...values);
	}

	function timeInZone() {
		const values = signatureHistory
			.map((item) => asNumber(asRecord(item).coherence_index))
			.filter((value): value is number => value != null);
		if (values.length === 0) return 0;
		return Math.round((values.filter((value) => value >= 0.6).length / values.length) * 100);
	}

	function totalSamples() {
		return asNumber(currentMetrics().total_samples) ?? 0;
	}

	function totalAdaptations() {
		return asNumber(currentMetrics().total_adaptations) ?? adaptationHistory.length;
	}

	function hrLine() {
		return lineData(devicesRuntime.hrHistory, 'HR');
	}

	function hrvLine() {
		return lineData(devicesRuntime.hrvHistory, 'V');
	}

	function coherenceLine() {
		return signatureHistory.slice(-24).map((item, index) => ({
			label: `C${index + 1}`,
			value: asNumber(asRecord(item).coherence_index) ?? 0
		}));
	}

	function parameterRows() {
		return Object.entries(currentParameters())
			.filter(([, value]) => typeof value === 'number')
			.slice(0, 6);
	}

	function buildSample(overrides: Record<string, unknown> = {}) {
		const eeg = devicesRuntime.eegBands;
		const sample = {
			heart_rate: devicesRuntime.heartRate ?? 72,
			hrv_rmssd: devicesRuntime.hrvRmssd ?? 42,
			hrv_sdnn: devicesRuntime.hrvSdnn ?? 50,
			coherence: coherenceValue() ?? 0.55,
			stress: asNumber(currentSignature().stress_level) ?? asNumber(currentMetrics().stress_level) ?? 0.5,
			respiratory_rate: breathingRate(),
			eeg_alpha: eeg?.alpha ?? 0.32,
			eeg_theta: eeg?.theta ?? 0.22,
			eeg_beta: eeg?.beta ?? 0.18,
			eeg_gamma: eeg?.gamma ?? 0.11,
			source_device: sourceDevice,
			quality_score: 0.92,
			...overrides
		};
		lastSample = sample;
		return sample;
	}

	function toRuleComparator(value: unknown): AdaptationRule['comparator'] | undefined {
		return value === '>=' || value === '<=' || value === '==' ? value : undefined;
	}

	function buildAudioBridgeSnapshot(): Record<string, number> {
		const sample = buildSample();
		return {
			heart_rate: asNumber(sample.heart_rate) ?? 72,
			hrv_rmssd: asNumber(sample.hrv_rmssd) ?? 42,
			eeg_alpha: asNumber(sample.eeg_alpha) ?? 0.32,
			eeg_theta: asNumber(sample.eeg_theta) ?? 0.22,
			coherence: asNumber(sample.coherence) ?? 0.55,
			stress: asNumber(sample.stress) ?? 0.5
		};
	}

	function normalizedLoopRules(): AdaptationRule[] {
		return loopRules.flatMap((rule) => {
			const item = asRecord(rule);
			const metric = asString(item.metric, asString(item.trigger_metric, ''));
			const action = asString(item.action, '');
			const threshold = asNumber(item.threshold);
			if (!metric || !action || threshold == null) return [];
			const comparator = toRuleComparator(item.comparator);
			return [
				{
					metric,
					action: action as AdaptationRule['action'],
					threshold,
					...(comparator ? { comparator } : {})
				}
			];
		});
	}

	const audioAdapter: AudioActionAdapter = {
		getVolume: () => audioController.volume,
		setVolume: (v) => audioController.setVolume(v),
		pause: () => audioController.pause(),
		requestScene: (label) => {
			requestedScene = label;
		}
	};

	function restoreAudioBridgeBaseline() {
		if (audioBridgeBaselineVolume != null) {
			audioController.setVolume(audioBridgeBaselineVolume);
		}
		audioBridgeBaselineVolume = null;
		requestedScene = null;
	}

	function setAudioBridgeEnabled(next: boolean) {
		audioBridgeEnabled = next;
		if (next) {
			audioBridgeBaselineVolume = audioController.volume;
			if (loopRules.length > 0) {
				applyAudioBridge();
			}
			return;
		}
		restoreAudioBridgeBaseline();
	}

	function clearAudioLog() {
		audioLog = [];
		requestedScene = null;
	}

	function applyAudioBridge() {
		if (!audioBridgeEnabled || loopRules.length === 0) return;
		if (audioBridgeBaselineVolume == null) {
			audioBridgeBaselineVolume = audioController.volume;
		}
		const simulation = simulateRules(normalizedLoopRules(), buildAudioBridgeSnapshot());
		const result = applyClosedLoopActions(
			simulation.resolvedActions,
			audioAdapter,
			{ deepenStep: 0.08, reduceStep: 0.1 }
		);
		audioLog = [...result.applied, ...result.skipped, ...audioLog].slice(0, 12);
	}

	async function loadLoopState() {
		const results = await Promise.allSettled([
			closedLoopCompatApi.status(),
			closedLoopCompatApi.rules(),
			closedLoopCompatApi.adaptationHistory(12),
			closedLoopCompatApi.signatureHistory(30)
		]);

		if (results[0].status === 'fulfilled') {
			loopStatus = results[0].value;
		}
		if (results[1].status === 'fulfilled') {
			loopRules = results[1].value;
		}
		if (results[2].status === 'fulfilled') {
			adaptationHistory = results[2].value;
		}
		if (results[3].status === 'fulfilled') {
			signatureHistory = results[3].value;
		}
		if (audioBridgeEnabled && loopRules.length > 0) {
			applyAudioBridge();
		}
	}

	async function refreshDashboard() {
		refreshing = true;
		try {
			await Promise.allSettled([devicesRuntime.refresh(), loadLoopState()]);
		} finally {
			refreshing = false;
		}
	}

	function connectStream() {
		devicesRuntime.connectStream();
		attachedStream = true;
	}

	function disconnectStream() {
		devicesRuntime.disconnectStream();
		attachedStream = false;
	}

	async function startLoop() {
		starting = true;
		try {
			const result = await closedLoopCompatApi.start({
				aggressiveness: parseFloatOr(aggressiveness, 0.6),
				initial_frequency: parseFloatOr(initialFrequency, 10.0),
				initial_amplitude: parseFloatOr(initialAmplitude, 0.7),
				verification_enabled: verificationEnabled
			});
			await loadLoopState();
			addToast(asString(result.message, 'Closed-loop calibration started'), 'success');
		} catch (error) {
			addToast(error instanceof Error ? error.message : 'Failed to start closed-loop engine', 'error');
		} finally {
			starting = false;
		}
	}

	async function stopLoop() {
		stopping = true;
		try {
			await closedLoopCompatApi.stop();
			await loadLoopState();
			addToast('Closed-loop engine stopped', 'info');
		} catch (error) {
			addToast(error instanceof Error ? error.message : 'Failed to stop closed-loop engine', 'error');
		} finally {
			stopping = false;
		}
	}

	async function pushLiveSample() {
		ingesting = true;
		try {
			loopStatus = await closedLoopCompatApi.ingest(buildSample());
			await Promise.allSettled([
				closedLoopCompatApi.adaptationHistory(12).then((value) => {
					adaptationHistory = value;
				}),
				closedLoopCompatApi.signatureHistory(30).then((value) => {
					signatureHistory = value;
				})
			]);
			if (audioBridgeEnabled) {
				applyAudioBridge();
			}
			addToast('Live sample ingested into closed-loop engine', 'success');
		} catch (error) {
			addToast(error instanceof Error ? error.message : 'Failed to ingest live sample', 'error');
		} finally {
			ingesting = false;
		}
	}

	async function injectSimulation() {
		simulating = true;
		try {
			const eeg = devicesRuntime.eegBands;
			const heartRate = devicesRuntime.heartRate ?? 72;
			const hrvRmssd = devicesRuntime.hrvRmssd ?? 42;
			const hrvSdnn = devicesRuntime.hrvSdnn ?? 50;
			const coherence = coherenceValue() ?? 0.55;
			const respiratoryRate = breathingRate();
			const delta = eeg?.delta ?? 0.18;
			const theta = eeg?.theta ?? 0.22;
			const alpha = eeg?.alpha ?? 0.32;
			const beta = eeg?.beta ?? 0.18;
			const gamma = eeg?.gamma ?? 0.11;

			devicesRuntime.ingestSnapshot({
				heart_rate: heartRate,
				hrv_rmssd: hrvRmssd,
				hrv_sdnn: hrvSdnn,
				hrv_coherence: coherence,
				eeg_bands: { delta, theta, alpha, beta, gamma }
			});

			loopStatus = await closedLoopCompatApi.ingest(
				buildSample({
					heart_rate: heartRate,
					hrv_rmssd: hrvRmssd,
					hrv_sdnn: hrvSdnn,
					coherence,
					respiratory_rate: respiratoryRate,
					eeg_alpha: alpha,
					eeg_theta: theta,
					eeg_beta: beta,
					eeg_gamma: gamma,
					source_device: sourceDevice
				})
			);

			await Promise.allSettled([
				closedLoopCompatApi.adaptationHistory(12).then((value) => {
					adaptationHistory = value;
				}),
				closedLoopCompatApi.signatureHistory(30).then((value) => {
					signatureHistory = value;
				})
			]);
			if (audioBridgeEnabled) {
				applyAudioBridge();
			}
			addToast('Biometric sample injected from current runtime state', 'success');
		} catch (error) {
			addToast(error instanceof Error ? error.message : 'Failed to inject biometric sample', 'error');
		} finally {
			simulating = false;
		}
	}

	async function analyseCurrentTelemetry() {
		analysing = true;
		try {
			const liveHeartRate = devicesRuntime.heartRate ?? asNumber(currentMetrics().heart_rate);
			if (liveHeartRate != null && liveHeartRate > 0) {
				const rrValue = Math.max(300, Math.round(60000 / Math.max(liveHeartRate, 30)));
				await biometricsApi.addHrv(rrValue);
			}

			const hrv = await biometricsApi.analyzeHrv();
			const bands = devicesRuntime.eegBands ?? asRecord(currentSignature().eeg_bands);

			devicesRuntime.ingestSnapshot({
				...hrv,
				...(Object.keys(bands).length > 0 ? { eeg_bands: bands } : {})
			});

			if (audioBridgeEnabled) {
				applyAudioBridge();
			}

			addToast('Biofeedback analysis snapshot refreshed', 'success');
		} catch (error) {
			addToast(error instanceof Error ? error.message : 'Analysis failed', 'error');
		} finally {
			analysing = false;
		}
	}

	async function applyAggressiveness() {
		try {
			await closedLoopCompatApi.setAggressiveness(parseFloatOr(aggressiveness, 0.6));
			await loadLoopState();
			addToast('Aggressiveness updated', 'success');
		} catch (error) {
			addToast(error instanceof Error ? error.message : 'Failed to update aggressiveness', 'error');
		}
	}

	onMount(() => {
		let cancelled = false;
		const streamWasConnected = devicesRuntime.wsConnected;

		void (async () => {
			await Promise.allSettled([devicesRuntime.bootstrap(), loadLoopState()]);
			if (cancelled) return;
			if (sourceDevice === 'runtime_stream') {
				const firstConnected = devicesRuntime.connectedDevices[0] as Record<string, unknown> | undefined;
				const connectedType = typeof firstConnected?.device_type === 'string'
					? String(firstConnected.device_type)
					: typeof firstConnected?.type === 'string'
						? String(firstConnected.type)
						: '';
				sourceDevice = connectedType || 'runtime_stream';
			}
			if (!streamWasConnected) {
				devicesRuntime.connectStream();
				attachedStream = true;
			}
			loading = false;
		})();

		return () => {
			cancelled = true;
			if (attachedStream) {
				devicesRuntime.disconnectStream();
				attachedStream = false;
			}
			restoreAudioBridgeBaseline();
		};
	});
</script>

<svelte:head>
	<title>Biofeedback Dashboard — Fluctara</title>
</svelte:head>

<TierGate required="premium">
	<div class="page" data-test="biofeedback-dashboard">
		<div class="header-row">
			<div>
				<h2>Biofeedback Dashboard</h2>
				<p class="subtitle">
					Closed-loop monitoring with shared device telemetry, status, and adaptation history.
				</p>
				<div style="display:flex; gap:0.5rem; flex-wrap:wrap; margin-top:0.75rem;">
					{#each biofeedbackFamilyLinks as surface}
						<a href={surface.href}>
							<Button variant={surface.href === '/app/biometrics' ? 'secondary' : 'ghost'} size="sm">{surface.label}</Button>
						</a>
					{/each}
				</div>
			</div>
			<div class="header-actions">
				<Badge variant={loopTone()}>{loopLabel()}</Badge>
				<Badge variant={devicesRuntime.wsConnected ? 'success' : 'warning'}>
					{devicesRuntime.wsConnected ? 'Stream live' : 'Stream idle'}
				</Badge>
				<Button variant="secondary" size="sm" onclick={refreshDashboard} loading={refreshing}>Refresh</Button>
			</div>
		</div>

		{#if loading}
			<div class="center"><Spinner /></div>
		{:else}
			<Card padding="1rem">
				<div class="control-surface">
					<div class="controls-grid">
						<label class="field">
							<span>Sample Source</span>
							<select bind:value={sourceDevice}>
								<option value="simulation">Simulation</option>
								<option value="runtime_stream">Runtime stream</option>
								<option value="polar_h10">Polar H10</option>
								<option value="muse_s">Muse S</option>
								<option value="emotibit">EmotiBit</option>
							</select>
						</label>
						<label class="field">
							<span>Aggressiveness</span>
							<input bind:value={aggressiveness} type="number" min="0.1" max="1.0" step="0.1" />
						</label>
						<label class="field">
							<span>Initial Frequency</span>
							<input bind:value={initialFrequency} type="number" min="0.1" max="40" step="0.1" />
						</label>
						<label class="field">
							<span>Initial Amplitude</span>
							<input bind:value={initialAmplitude} type="number" min="0.1" max="1.0" step="0.1" />
						</label>
					</div>

					<div class="toggle-row">
						<label class="checkbox-row">
							<input bind:checked={verificationEnabled} type="checkbox" />
							<span>Verification enabled</span>
						</label>
						<Button variant="ghost" size="sm" onclick={applyAggressiveness}>Apply Aggressiveness</Button>
					</div>

					<div class="button-row">
						{#if devicesRuntime.wsConnected}
							<Button variant="secondary" size="sm" onclick={disconnectStream}>Disconnect Stream</Button>
						{:else}
							<Button variant="secondary" size="sm" onclick={connectStream}>Connect Stream</Button>
						{/if}

						{#if isLoopActive()}
							<Button variant="danger" size="sm" onclick={stopLoop} loading={stopping}>Stop Loop</Button>
						{:else}
							<Button variant="primary" size="sm" onclick={startLoop} loading={starting}>Start Loop</Button>
						{/if}

						<Button variant="secondary" size="sm" onclick={pushLiveSample} loading={ingesting}>Send Live Sample</Button>
						<Button variant="secondary" size="sm" onclick={injectSimulation} loading={simulating}>Inject Sample</Button>
						<Button variant="ghost" size="sm" onclick={analyseCurrentTelemetry} loading={analysing}>Analyse Snapshot</Button>
					</div>

					<div class="audio-bridge-row">
						<label class="checkbox-row">
							<input
								checked={audioBridgeEnabled}
								type="checkbox"
								onchange={(event) => setAudioBridgeEnabled((event.currentTarget as HTMLInputElement).checked)}
							/>
							<span>Audio bridge armed</span>
						</label>
						<Button
							variant="primary"
							size="sm"
							onclick={applyAudioBridge}
							disabled={!audioBridgeEnabled || loopRules.length === 0}
						>Apply to audio</Button>
						{#if audioLog.length > 0}
							<Button variant="ghost" size="sm" onclick={clearAudioLog}>Clear log</Button>
						{/if}
					</div>
				</div>
			</Card>

			<section class="metrics-grid" aria-label="Biofeedback metrics">
				<MetricTile label="Heart Rate" value={devicesRuntime.heartRate != null ? Math.round(devicesRuntime.heartRate) : '—'} unit={devicesRuntime.heartRate != null ? 'bpm' : ''} status={statusFor(devicesRuntime.heartRate, 50, 100)} trend="stable" />
				<MetricTile label="HRV RMSSD" value={devicesRuntime.hrvRmssd != null ? devicesRuntime.hrvRmssd.toFixed(1) : '—'} unit={devicesRuntime.hrvRmssd != null ? 'ms' : ''} status={statusFor(devicesRuntime.hrvRmssd, 20, 80)} trend="stable" />
				<MetricTile label="Coherence" value={coherenceValue() != null ? coherenceValue()!.toFixed(2) : '—'} status={statusFor(coherenceValue(), 0.4, 0.9)} trend="stable" />
				<MetricTile label="Breathing" value={breathingRate().toFixed(1)} unit="br/min" status={statusFor(breathingRate(), 4, 8)} trend="stable" />
				<MetricTile label="Dominant Wave" value={dominantWave()} status="neutral" trend="stable" />
				<MetricTile label="Adaptations" value={totalAdaptations()} status={totalAdaptations() > 0 ? 'good' : 'neutral'} trend="stable" />
			</section>

			<section class="chart-grid">
				<Card padding="1rem">
					<div class="panel-header">
						<h3>Heart Rate Trend</h3>
						<span class="panel-note">{devicesRuntime.hrHistory.length} samples</span>
					</div>
					{#if hrLine().length > 1}
						<LineChart data={hrLine()} color="var(--accent-red)" yLabel="bpm" height={180} showDots={false} />
					{:else}
						<p class="empty-state">Inject a sample or connect a device to populate the heart-rate trend.</p>
					{/if}
				</Card>

				<Card padding="1rem">
					<div class="panel-header">
						<h3>Closed-Loop Coherence</h3>
						<span class="panel-note">{signatureHistory.length} signatures</span>
					</div>
					{#if coherenceLine().length > 1}
						<LineChart data={coherenceLine()} color="var(--accent-cyan)" yLabel="coh" height={180} showDots={false} />
					{:else}
						<p class="empty-state">Run the loop and ingest samples to populate coherence history.</p>
					{/if}
				</Card>
			</section>

			<section class="panel-grid">
				<Card padding="1rem">
					<div class="panel-header">
						<h3>Brainwave Spectrum</h3>
						<span class="panel-note">Shared device runtime</span>
					</div>
					<BandChart bands={bandData()} />
				</Card>

				<Card padding="1rem">
					<div class="panel-header">
						<h3>Session Statistics</h3>
						<span class="panel-note">Compat metrics + signature history</span>
					</div>
					<div class="stats-grid">
						<div class="stat-card">
							<span class="stat-label">Duration</span>
							<strong>{formatClock(asNumber(currentMetrics().uptime_seconds))}</strong>
						</div>
						<div class="stat-card">
							<span class="stat-label">Avg Coherence</span>
							<strong>{avgCoherence() != null ? avgCoherence()!.toFixed(2) : '—'}</strong>
						</div>
						<div class="stat-card">
							<span class="stat-label">Peak Coherence</span>
							<strong>{peakCoherence() != null ? peakCoherence()!.toFixed(2) : '—'}</strong>
						</div>
						<div class="stat-card">
							<span class="stat-label">Time In Zone</span>
							<strong>{timeInZone()}%</strong>
						</div>
						<div class="stat-card">
							<span class="stat-label">Samples</span>
							<strong>{totalSamples()}</strong>
						</div>
						<div class="stat-card">
							<span class="stat-label">Success Rate</span>
							<strong>
								{#if asNumber(currentMetrics().successful_adaptations) != null && totalAdaptations() > 0}
									{Math.round(((asNumber(currentMetrics().successful_adaptations) ?? 0) / totalAdaptations()) * 100)}%
								{:else}
									—
								{/if}
							</strong>
						</div>
					</div>
				</Card>

				<Card padding="1rem">
					<div class="panel-header">
						<h3>Loop Signature</h3>
						<span class="panel-note">{loopLabel()}</span>
					</div>
					<div class="status-list">
						<div class="kv-row"><span>Relaxation</span><strong>{asNumber(currentSignature().relaxation_index)?.toFixed(2) ?? '—'}</strong></div>
						<div class="kv-row"><span>Stress</span><strong>{asNumber(currentSignature().stress_level)?.toFixed(2) ?? '—'}</strong></div>
						<div class="kv-row"><span>Focus</span><strong>{asNumber(currentSignature().focus_index)?.toFixed(2) ?? '—'}</strong></div>
						<div class="kv-row"><span>Flow</span><strong>{asNumber(currentSignature().flow_probability)?.toFixed(2) ?? '—'}</strong></div>
						<div class="kv-row"><span>Recovery</span><strong>{asNumber(currentSignature().recovery_state)?.toFixed(2) ?? '—'}</strong></div>
						<div class="kv-row"><span>Sources</span><strong>{String(currentSignature().source_count ?? '—')}</strong></div>
						<div class="kv-row"><span>Data Quality</span><strong>{asNumber(currentSignature().data_quality)?.toFixed(2) ?? '—'}</strong></div>
					</div>
				</Card>
			</section>

			<section class="panel-grid">
				<Card padding="1rem">
					<div class="panel-header">
						<h3>Entrainment Parameters</h3>
						<span class="panel-note">Compat `/api/v2/closedloop/parameters`</span>
					</div>
					{#if parameterRows().length > 0}
						<div class="status-list">
							{#each parameterRows() as [key, value]}
								<div class="kv-row">
									<span>{key.replace(/_/g, ' ')}</span>
									<strong>{typeof value === 'number' ? value.toFixed(3) : String(value)}</strong>
								</div>
							{/each}
						</div>
					{:else}
						<p class="empty-state">Start the compat loop to expose current entrainment parameters.</p>
					{/if}
				</Card>

				<Card padding="1rem">
					<div class="panel-header">
						<h3>Adaptation Rules</h3>
						<span class="panel-note">{loopRules.length} loaded</span>
					</div>
					{#if loopRules.length > 0}
						<div class="rule-list">
							{#each loopRules.slice(0, 6) as rule}
								<div class="rule-row">
									<div>
										<strong>{asString(rule.name, asString(rule.rule_id))}</strong>
										<div class="rule-meta">
											{asString(rule.trigger_metric)} {asString(rule.condition)} {String(rule.threshold ?? '—')}
										</div>
									</div>
									<div class="rule-target">
										<span>{asString(rule.parameter)}</span>
										<strong>{String(rule.adjustment ?? '—')}</strong>
									</div>
								</div>
							{/each}
						</div>
					{:else}
						<p class="empty-state">No adaptation rules are available.</p>
					{/if}
				</Card>

				<Card padding="1rem">
					<div class="panel-header">
						<h3>Adaptation History</h3>
						<span class="panel-note">Latest loop decisions</span>
					</div>
					{#if adaptationHistory.length > 0}
						<div class="history-list">
							{#each adaptationHistory.slice().reverse() as item}
								<div class="history-row">
									<div>
										<strong>{asString(item.parameter)}</strong>
										<div class="history-meta">
											{asString(item.rule_id)} · {asString(item.expected_effect)}
										</div>
									</div>
									<div class="history-values">
										<span>{formatTimestamp(item.timestamp)}</span>
										<strong>{typeof item.target_value === 'number' ? item.target_value.toFixed(3) : String(item.target_value ?? '—')}</strong>
									</div>
								</div>
							{/each}
						</div>
					{:else}
						<p class="empty-state">No adaptation events yet.</p>
					{/if}
				</Card>
			</section>

			<Card padding="1rem">
				<div class="panel-header">
					<h3>Alerts</h3>
					<span class="panel-note">Shared device runtime alerts</span>
				</div>
				{#if devicesRuntime.alerts.length > 0}
					<div class="alert-list">
						{#each devicesRuntime.alerts as alert}
							<div class="alert-row" class:alert-warn={alert.severity === 'warning'} class:alert-critical={alert.severity === 'critical'}>
								<Badge variant={alert.severity === 'critical' ? 'danger' : alert.severity === 'warning' ? 'warning' : 'info'}>
									{alert.severity}
								</Badge>
								<span class="alert-msg">{alert.message}</span>
								<span class="alert-time">{alert.time}</span>
							</div>
						{/each}
					</div>
				{:else}
					<p class="empty-state">No biofeedback alerts right now.</p>
				{/if}
			</Card>

			{#if audioBridgeEnabled}
				<Card padding="1rem">
					<div class="panel-header">
						<h3>Audio Bridge</h3>
						<span class="panel-note">
							{audioLog.length} routed action{audioLog.length === 1 ? '' : 's'}
						</span>
					</div>
					{#if audioLog.length === 0}
						<p class="empty-state">Armed bridge will route resolved closed-loop actions into the shared audio runtime once you apply or ingest a snapshot.</p>
					{:else}
						<div class="history-list">
							{#each audioLog as record}
								<div class="history-row">
									<div>
										<strong>{record.metric.replace(/_/g, ' ')}</strong>
										<div class="history-meta">
											{record.action.replace(/_/g, ' ')} · {record.sideEffect.replace(/_/g, ' ')}
										</div>
									</div>
									<div class="history-values">
										<span>{record.reason}</span>
										<strong>{record.volumeBefore.toFixed(2)} → {record.volumeAfter.toFixed(2)}</strong>
									</div>
								</div>
							{/each}
						</div>
					{/if}
					{#if requestedScene}
						<p class="panel-note">Last scene hint: <code>{requestedScene}</code></p>
					{/if}
				</Card>
			{/if}
		{/if}
	</div>
</TierGate>

<style>
	.page {
		max-width: 1180px;
	}

	h2 {
		font-size: 1.5rem;
		font-weight: 600;
		margin-bottom: 0.25rem;
	}

	h3 {
		font-size: 1rem;
		font-weight: 600;
		margin: 0;
	}

	.subtitle,
	.panel-note,
	.rule-meta,
	.history-meta,
	.empty-state,
	.stat-label {
		color: var(--text-secondary);
	}

	.subtitle {
		margin: 0;
		font-size: 0.875rem;
	}

	.header-row,
	.panel-header {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: 1rem;
	}

	.header-row {
		margin-bottom: 1.5rem;
	}

	.header-actions,
	.button-row,
	.audio-bridge-row,
	.toggle-row {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		flex-wrap: wrap;
	}

	.control-surface {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		margin-bottom: 1.5rem;
	}

	.controls-grid,
	.metrics-grid,
	.chart-grid,
	.panel-grid,
	.stats-grid {
		display: grid;
		gap: 1rem;
	}

	.controls-grid {
		grid-template-columns: repeat(4, minmax(0, 1fr));
	}

	.metrics-grid {
		grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
		margin-bottom: 1.5rem;
	}

	.chart-grid,
	.panel-grid {
		grid-template-columns: repeat(2, minmax(0, 1fr));
		margin-bottom: 1.5rem;
	}

	.stats-grid {
		grid-template-columns: repeat(3, minmax(0, 1fr));
	}

	.field,
	.checkbox-row {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		font-size: 0.8125rem;
	}

	.checkbox-row {
		flex-direction: row;
		align-items: center;
	}

	select,
	input {
		background: var(--bg-card-hover);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		color: var(--text-primary);
		padding: 0.55rem 0.75rem;
	}

	.stat-card,
	.rule-row,
	.history-row {
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: var(--bg-card-hover);
	}

	.stat-card {
		padding: 0.875rem;
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}

	.stat-label {
		font-size: 0.75rem;
		text-transform: uppercase;
		letter-spacing: 0.05em;
	}

	.stat-card strong {
		font-size: 1.125rem;
	}

	.status-list,
	.rule-list,
	.history-list,
	.alert-list {
		display: flex;
		flex-direction: column;
		gap: 0.625rem;
	}

	.kv-row,
	.rule-row,
	.history-row,
	.alert-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}

	.kv-row {
		font-size: 0.875rem;
	}

	.rule-row,
	.history-row {
		padding: 0.75rem;
	}

	.rule-target,
	.history-values {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 0.2rem;
		font-size: 0.8125rem;
	}

	.history-values span,
	.alert-time {
		font-size: 0.75rem;
		color: var(--text-muted);
		font-family: monospace;
	}

	.alert-row {
		padding: 0.75rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		font-size: 0.8125rem;
	}

	.alert-warn {
		background: rgba(245, 158, 11, 0.06);
	}

	.alert-critical {
		background: rgba(239, 68, 68, 0.08);
	}

	.alert-msg {
		flex: 1;
	}

	.empty-state {
		padding: 1rem 0;
		font-size: 0.875rem;
		text-align: center;
	}

	.center {
		display: flex;
		justify-content: center;
		padding: 4rem 0;
	}

	@media (max-width: 960px) {
		.controls-grid,
		.chart-grid,
		.panel-grid {
			grid-template-columns: 1fr;
		}

		.stats-grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}

	@media (max-width: 720px) {
		.header-row,
		.panel-header,
		.kv-row,
		.rule-row,
		.history-row,
		.alert-row {
			flex-direction: column;
			align-items: stretch;
		}

		.metrics-grid,
		.stats-grid {
			grid-template-columns: 1fr;
		}

		.rule-target,
		.history-values {
			align-items: flex-start;
		}
	}
</style>
