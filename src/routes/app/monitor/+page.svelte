<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Continuous Monitor Page
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import { monitorApi } from '$lib/api/endpoints';
	import { auth } from '$lib/stores/auth.svelte';

	const relatedSurfaces = [
		{ href: '/app/breathpacer', label: 'Breath Pacer' },
		{ href: '/app/biometrics', label: 'Biometric Dashboard' },
		{ href: '/app/sleep', label: 'Sleep & Dreams' },
		{ href: '/app/calibration', label: 'Calibration' },
		{ href: '/app/evs-dashboard', label: 'EVS Dashboard' },
		{ href: '/app/closedloop-dashboard', label: 'Closed-Loop Dashboard' },
		{ href: '/app/alerts', label: 'Alerts' },
		{ href: '/app/atlas', label: 'Body Atlas' },
		{ href: '/app/predictive', label: 'Predictive Health' },
		{ href: '/app/spaceweather', label: 'Space Weather' },
		{ href: '/app/temporal', label: 'Temporal Intelligence' },
		{ href: '/app/coherence', label: 'Global Coherence' },
		{ href: '/app/recovery', label: 'Error Recovery' },
	] as const;

	type MonitorStatus = {
		service: string;
		version: string;
		active_sessions: number;
		total_sessions: number;
		baselines_stored: number;
		features: string[];
	};

	type MonitorAlert = {
		alert_id: string;
		level: string;
		metric: string;
		value: number;
		threshold: number;
		message: string;
		acknowledged: boolean;
	};

	type MonitorMetrics = {
		heart_rate?: number | null;
		hrv_sdnn?: number | null;
		stress_level?: number | null;
		coherence?: number | null;
		respiratory_rate?: number | null;
		source?: string;
	};

	type Trend = {
		direction: string;
		change_percent: number;
		significance: string;
		current_value: number;
	};

	type MonitorState = {
		session: {
			session_id: string;
			user_id: string;
			state: string;
			sample_count: number;
			alert_count: number;
			has_baseline: boolean;
			summary?: Record<string, unknown> | null;
		};
		current_metrics: MonitorMetrics;
		trends: {
			hrv: Trend;
			heart_rate: Trend;
			stress: Trend;
		};
		recent_alerts: MonitorAlert[];
	};

	type BaselineEnvelope = {
		valid?: boolean;
		message?: string;
		avg_hrv_sdnn?: number;
		avg_heart_rate?: number;
		avg_stress?: number;
		sample_count?: number;
	};

	type SampleResult = {
		sample_added: boolean;
		sample_count: number;
		alerts: MonitorAlert[];
	};

	let serviceStatus = $state<MonitorStatus | null>(null);
	let baseline = $state<BaselineEnvelope | null>(null);
	let sessionState = $state<MonitorState | null>(null);
	let sampleResult = $state<SampleResult | null>(null);
	let stopResult = $state<Record<string, unknown> | null>(null);
	let error = $state('');
	let loading = $state(true);
	let refreshing = $state(false);

	let userId = $state(auth.user?.id ?? '');
	let includeManual = $state(true);
	let includeAppleWatch = $state(true);
	let includeGarmin = $state(false);
	let includeWhoop = $state(false);
	let includeEeg = $state(false);

	let baselineHrv = $state('54');
	let baselineHeartRate = $state('68');
	let baselineStress = $state('28');
	let baselineVariance = $state('12');

	let sessionId = $state('');
	let sampleSource = $state('manual');
	let sampleHrv = $state('14');
	let sampleHeartRate = $state('128');
	let sampleStress = $state('91');
	let sampleCoherence = $state('0.24');
	let sampleRespiratoryRate = $state('18');

	function detail(errorLike: unknown): string {
		return errorLike instanceof Error ? errorLike.message : 'Monitor request failed';
	}

	function selectedSources(): string[] {
		const sources = [
			includeManual ? 'manual' : null,
			includeAppleWatch ? 'apple_watch' : null,
			includeGarmin ? 'garmin' : null,
			includeWhoop ? 'whoop' : null,
			includeEeg ? 'eeg' : null
		].filter((value): value is string => Boolean(value));
		return sources.length ? sources : ['manual'];
	}

	function numericValue(value: string): number | undefined {
		const trimmed = value.trim();
		return trimmed ? Number(trimmed) : undefined;
	}

	function metric(value: unknown, digits = 1): string {
		return typeof value === 'number' ? value.toFixed(digits) : 'n/a';
	}

	async function loadStatus() {
		serviceStatus = (await monitorApi.status()) as MonitorStatus;
	}

	async function loadBaseline() {
		if (!userId) {
			baseline = null;
			return;
		}
		baseline = (await monitorApi.baseline(userId)) as BaselineEnvelope;
	}

	async function refreshSession() {
		if (!sessionId) return;
		sessionState = (await monitorApi.sessionState(sessionId)) as MonitorState;
	}

	async function loadPage() {
		loading = true;
		error = '';
		try {
			await Promise.all([loadStatus(), loadBaseline()]);
		} catch (errorLike) {
			error = detail(errorLike);
		} finally {
			loading = false;
		}
	}

	async function refreshMonitor() {
		refreshing = true;
		error = '';
		try {
			await Promise.all([loadStatus(), loadBaseline(), refreshSession()]);
		} catch (errorLike) {
			error = detail(errorLike);
		} finally {
			refreshing = false;
		}
	}

	async function saveBaseline() {
		if (!userId) {
			error = 'Sign in to save a baseline';
			return;
		}
		error = '';
		try {
			baseline = (await monitorApi.setBaseline({
				user_id: userId,
				avg_hrv_sdnn: Number(baselineHrv),
				avg_hrv_rmssd: Number(baselineHrv) * 0.8,
				avg_heart_rate: Number(baselineHeartRate),
				avg_stress: Number(baselineStress),
				hrv_std: Number(baselineVariance),
				hr_std: 8
			})) as BaselineEnvelope;
			await loadStatus();
			if (sessionId) {
				await refreshSession();
			}
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function startSession() {
		if (!userId) {
			error = 'Sign in to start monitoring';
			return;
		}
		error = '';
		try {
			const result = await monitorApi.startSession({
				user_id: userId,
				sources: selectedSources()
			});
			sessionId = String((result as Record<string, unknown>).session_id ?? '');
			stopResult = null;
			await Promise.all([refreshSession(), loadStatus(), loadBaseline()]);
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function submitSample() {
		if (!sessionId) return;
		error = '';
		try {
			sampleResult = (await monitorApi.addSample(sessionId, {
				source: sampleSource,
				hrv_sdnn: numericValue(sampleHrv),
				heart_rate: numericValue(sampleHeartRate),
				stress_level: numericValue(sampleStress),
				coherence: numericValue(sampleCoherence),
				respiratory_rate: numericValue(sampleRespiratoryRate)
			})) as SampleResult;
			await refreshSession();
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function acknowledgeAlert(alertId: string) {
		if (!sessionId) return;
		error = '';
		try {
			await monitorApi.acknowledgeAlert(sessionId, alertId);
			await refreshSession();
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	async function stopSession() {
		if (!sessionId) return;
		error = '';
		try {
			stopResult = await monitorApi.stopSession(sessionId);
			await Promise.all([refreshSession(), loadStatus()]);
		} catch (errorLike) {
			error = detail(errorLike);
		}
	}

	onMount(() => {
		void loadPage();
	});
</script>

<svelte:head><title>Continuous Monitor — Fluctara</title></svelte:head>

<TierGate required="premium">
	<div class="page">
		<div class="page-header">
			<div>
				<h2>Continuous Monitor</h2>
				<p class="lead">
					Standalone-compatible biometrics monitoring: baseline-aware alerting, trend analysis, and multi-source sessions over the `/api/v2/monitor/*` contract.
				</p>
			</div>
			<Button variant="secondary" onclick={refreshMonitor} loading={loading || refreshing}>
				{#snippet children()}Refresh monitor{/snippet}
			</Button>
		</div>
	<div class="header-actions">
		{#each relatedSurfaces as surface}
			<a href={surface.href}><Button variant="secondary" size="sm">{surface.label}</Button></a>
		{/each}
		<a href="/app/education"><Button variant="ghost" size="sm">Learn</Button></a>
		<a href="/app/discoveries"><Button variant="ghost" size="sm">Discoveries</Button></a>
		<a href="/app/favorites"><Button variant="ghost" size="sm">Favorites</Button></a>
	</div>

		{#if error}
			<Card>
				<p class="error">{error}</p>
			</Card>
		{/if}

		<div class="hero-grid">
			<Card>
				<p class="eyebrow">Service</p>
				<p class="metric">{serviceStatus?.service ?? 'loading'}</p>
				<p class="muted">Version {serviceStatus?.version ?? 'n/a'}</p>
			</Card>
			<Card>
				<p class="eyebrow">Active Sessions</p>
				<p class="metric">{serviceStatus?.active_sessions ?? 0}</p>
				<p class="muted">{serviceStatus?.total_sessions ?? 0} total sessions retained in memory.</p>
			</Card>
			<Card>
				<p class="eyebrow">Baseline State</p>
				<p class="metric">{baseline?.valid === false ? 'missing' : 'ready'}</p>
				<p class="muted">
					{baseline?.valid === false ? baseline.message : `${baseline?.sample_count ?? 0} samples in baseline`}
				</p>
			</Card>
		</div>

		<div class="content-grid">
			<Card>
				<h3>Baseline</h3>
				<form class="stack" onsubmit={(event) => {
					event.preventDefault();
					void saveBaseline();
				}}>
					<Input label="User ID" bind:value={userId} placeholder="default" />
					<Input label="Baseline HRV SDNN" bind:value={baselineHrv} type="number" />
					<Input label="Baseline heart rate" bind:value={baselineHeartRate} type="number" />
					<Input label="Baseline stress" bind:value={baselineStress} type="number" />
					<Input label="HRV standard deviation" bind:value={baselineVariance} type="number" />
					<Button variant="primary">
						{#snippet children()}Save baseline{/snippet}
					</Button>
				</form>
				<div class="kv-list">
					<div class="kv"><span>Average HRV</span><strong>{metric(baseline?.avg_hrv_sdnn)}</strong></div>
					<div class="kv"><span>Average HR</span><strong>{metric(baseline?.avg_heart_rate)}</strong></div>
					<div class="kv"><span>Average stress</span><strong>{metric(baseline?.avg_stress)}</strong></div>
				</div>
			</Card>

			<Card>
				<h3>Session Control</h3>
				<div class="stack">
					<div class="checkbox-grid">
						<label><input type="checkbox" bind:checked={includeManual} /> manual</label>
						<label><input type="checkbox" bind:checked={includeAppleWatch} /> apple_watch</label>
						<label><input type="checkbox" bind:checked={includeGarmin} /> garmin</label>
						<label><input type="checkbox" bind:checked={includeWhoop} /> whoop</label>
						<label><input type="checkbox" bind:checked={includeEeg} /> eeg</label>
					</div>
					<Button variant="primary" onclick={startSession}>
						{#snippet children()}Start monitor session{/snippet}
					</Button>
					<div class="session-pill">
						<span>Session ID</span>
						<strong>{sessionId || 'not started'}</strong>
					</div>
					{#if sessionState}
						<div class="kv-list">
							<div class="kv"><span>State</span><strong>{sessionState.session.state}</strong></div>
							<div class="kv"><span>Sources</span><strong>{selectedSources().join(', ')}</strong></div>
							<div class="kv"><span>Samples</span><strong>{sessionState.session.sample_count}</strong></div>
						</div>
					{/if}
					<Button variant="danger" onclick={stopSession} disabled={!sessionId}>
						{#snippet children()}Stop session{/snippet}
					</Button>
				</div>
			</Card>

			<Card>
				<h3>Submit Sample</h3>
				<div class="stack">
					<label class="field">
						<span class="label">Sample source</span>
						<select bind:value={sampleSource}>
							<option value="manual">manual</option>
							<option value="apple_watch">apple_watch</option>
							<option value="garmin">garmin</option>
							<option value="whoop">whoop</option>
							<option value="eeg">eeg</option>
						</select>
					</label>
					<Input label="Heart rate" bind:value={sampleHeartRate} type="number" />
					<Input label="HRV SDNN" bind:value={sampleHrv} type="number" />
					<Input label="Stress level" bind:value={sampleStress} type="number" />
					<Input label="Coherence" bind:value={sampleCoherence} type="number" step="0.01" />
					<Input label="Respiratory rate" bind:value={sampleRespiratoryRate} type="number" step="0.1" />
					<Button variant="secondary" onclick={submitSample} disabled={!sessionId}>
						{#snippet children()}Submit sample{/snippet}
					</Button>
					{#if sampleResult}
						<p class="muted">
							Recorded sample {sampleResult.sample_count}. New alerts: {sampleResult.alerts.length}
						</p>
					{/if}
				</div>
			</Card>

			<Card>
				<h3>Current Metrics</h3>
				{#if sessionState}
					<div class="monitor-metrics">
						<div class="metric-card">
							<span>Heart rate</span>
							<strong>{metric(sessionState.current_metrics.heart_rate)}</strong>
						</div>
						<div class="metric-card">
							<span>HRV</span>
							<strong>{metric(sessionState.current_metrics.hrv_sdnn)}</strong>
						</div>
						<div class="metric-card">
							<span>Stress</span>
							<strong>{metric(sessionState.current_metrics.stress_level)}</strong>
						</div>
						<div class="metric-card">
							<span>Coherence</span>
							<strong>{metric(sessionState.current_metrics.coherence, 2)}</strong>
						</div>
					</div>
					<div class="trend-grid">
						<div class="trend-card">
							<span>HRV trend</span>
							<strong>{sessionState.trends.hrv.direction}</strong>
							<p>{metric(sessionState.trends.hrv.change_percent)}%</p>
						</div>
						<div class="trend-card">
							<span>Heart rate trend</span>
							<strong>{sessionState.trends.heart_rate.direction}</strong>
							<p>{metric(sessionState.trends.heart_rate.change_percent)}%</p>
						</div>
						<div class="trend-card">
							<span>Stress trend</span>
							<strong>{sessionState.trends.stress.direction}</strong>
							<p>{metric(sessionState.trends.stress.change_percent)}%</p>
						</div>
					</div>
				{:else}
					<p class="muted">Start a session to render aggregated metrics and trends.</p>
				{/if}
			</Card>

			<Card>
				<h3>Alerts</h3>
				{#if sessionState?.recent_alerts?.length}
					<div class="alert-list">
						{#each sessionState.recent_alerts as alert}
							<div class="monitor-alert" class:acknowledged={alert.acknowledged}>
								<div>
									<p class="alert-title">{alert.level} · {alert.metric}</p>
									<p class="muted">{alert.message}</p>
									<p class="muted">value {alert.value} / threshold {alert.threshold}</p>
								</div>
								<Button
									variant="ghost"
									onclick={() => acknowledgeAlert(alert.alert_id)}
									disabled={alert.acknowledged}
								>
									{#snippet children()}Acknowledge alert{/snippet}
								</Button>
							</div>
						{/each}
					</div>
				{:else}
					<p class="muted">No alerts yet.</p>
				{/if}
			</Card>

			<div class="monitor-summary">
				<Card>
					<h3>Session Summary</h3>
					{#if stopResult}
						<div class="kv-list">
							<div class="kv"><span>Session</span><strong>{String(stopResult.session_id ?? 'n/a')}</strong></div>
							<div class="kv"><span>State</span><strong>{String(stopResult.state ?? 'completed')}</strong></div>
							<div class="kv"><span>Alerts</span><strong>{String(stopResult.alert_count ?? 0)}</strong></div>
							<div class="kv"><span>Samples</span><strong>{String(stopResult.sample_count ?? 0)}</strong></div>
						</div>
					{:else if sessionState?.session?.summary}
						<pre>{JSON.stringify(sessionState.session.summary, null, 2)}</pre>
					{:else}
						<p class="muted">Stopping the session persists a summary payload from the compat service.</p>
					{/if}
				</Card>
			</div>
		</div>
	</div>
</TierGate>

<style>
	.page {
		display: flex;
		flex-direction: column;
		gap: 1.5rem;
	}

	.page-header {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: 1rem;
	}

	.page-header h2 {
		margin: 0 0 0.35rem;
	}

	.lead {
		margin: 0;
		color: var(--text-secondary);
		max-width: 72ch;
	}

	.hero-grid,
	.content-grid,
	.monitor-metrics,
	.trend-grid,
	.checkbox-grid {
		display: grid;
		gap: 1rem;
	}

	.hero-grid {
		grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
	}

	.content-grid {
		grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
		align-items: start;
	}

	.monitor-metrics,
	.trend-grid {
		grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
	}

	.checkbox-grid {
		grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
	}

	.checkbox-grid label,
	.field {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		font-size: 0.875rem;
	}

	.checkbox-grid label {
		padding: 0.7rem 0.85rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: color-mix(in srgb, var(--bg-tertiary) 70%, transparent);
	}

	.field select {
		padding: 0.75rem 0.9rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: var(--bg-secondary);
		color: inherit;
	}

	.stack,
	.alert-list {
		display: flex;
		flex-direction: column;
		gap: 0.85rem;
	}

	.eyebrow,
	.label {
		margin: 0;
		font-size: 0.75rem;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--text-muted);
	}

	.metric {
		margin: 0.35rem 0 0;
		font-size: clamp(1.9rem, 3vw, 2.4rem);
		font-weight: 700;
	}

	.muted {
		margin: 0;
		color: var(--text-secondary);
	}

	.error {
		margin: 0;
		color: var(--accent-red, #ef4444);
	}

	.kv-list {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
	}

	.kv,
	.session-pill,
	.metric-card,
	.trend-card,
	.monitor-alert {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 1rem;
		padding: 0.75rem 0.9rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: color-mix(in srgb, var(--bg-tertiary) 76%, transparent);
	}

	.metric-card,
	.trend-card {
		flex-direction: column;
		align-items: flex-start;
	}

	.metric-card strong,
	.trend-card strong,
	.kv strong,
	.session-pill strong {
		font-size: 1rem;
	}

	.monitor-alert {
		align-items: flex-start;
	}

	.monitor-alert.acknowledged {
		opacity: 0.72;
	}

	.alert-title {
		margin: 0 0 0.2rem;
		font-weight: 700;
		text-transform: capitalize;
	}

	pre {
		margin: 0;
		padding: 1rem;
		border-radius: var(--radius-md);
		background: var(--bg-primary);
		overflow-x: auto;
		font-size: 0.8rem;
	}

	@media (max-width: 720px) {
		.page-header {
			flex-direction: column;
		}
	}
</style>
