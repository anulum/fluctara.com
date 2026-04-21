<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Space Weather (Kp index, Schumann resonance, HRV correlation, alerts, entrainment recommendations)
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { auth } from '$lib/stores/auth.svelte';
	import { spaceweatherApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import { operationalFamilyLinks } from '$lib/ccw/core/navigation/families';

	let current = $state<Record<string, unknown> | null>(null);
	let correlations = $state<Record<string, unknown> | null>(null);
	let recommendations = $state<Record<string, unknown> | null>(null);
	let history = $state<Record<string, unknown> | null>(null);
	let alerts = $state<Record<string, unknown> | null>(null);
	let hrvCorr = $state<Record<string, unknown> | null>(null);
	let loading = $state(true);
	let refreshing = $state('');
	let historyDays = $state(7);

	const HISTORY_OPTIONS = [7, 14, 30] as const;

	onMount(async () => {
		const userId = auth.user?.id;
		await Promise.allSettled([
			spaceweatherApi.current().then(c => { current = c; }),
			spaceweatherApi.history(historyDays).then(h => { history = h; }),
			userId ? spaceweatherApi.correlations(userId).then(c => { correlations = c; }) : Promise.resolve(),
			userId ? spaceweatherApi.recommendations(userId).then(r => { recommendations = r; }) : Promise.resolve(),
		]);
		loading = false;
	});

	async function refreshCurrent() {
		refreshing = 'current';
		try {
			current = await spaceweatherApi.current();
			addToast('Conditions refreshed', 'success');
		} catch { addToast('Refresh failed', 'error'); }
		refreshing = '';
	}

	async function loadHistory(days: number) {
		historyDays = days;
		refreshing = 'history';
		try {
			history = await spaceweatherApi.history(days);
			addToast(`${days}-day history loaded`, 'success');
		} catch { addToast('History load failed', 'error'); }
		refreshing = '';
	}

	async function evaluateAlerts() {
		refreshing = 'alerts';
		try {
			alerts = await spaceweatherApi.alertsEvaluate();
			const count = (alerts as Record<string, unknown>)?.alert_count ?? 0;
			addToast(`${count} alert(s) evaluated`, count ? 'warning' : 'success');
		} catch { addToast('Alert evaluation failed', 'error'); }
		refreshing = '';
	}

	async function loadHrvCorrelation() {
		refreshing = 'hrv';
		try {
			hrvCorr = await spaceweatherApi.hrvCorrelation();
			addToast('HRV correlation loaded', 'success');
		} catch { addToast('HRV correlation failed', 'error'); }
		refreshing = '';
	}

	async function refreshRecommendations() {
		const userId = auth.user?.id;
		if (!userId) {
			addToast('Sign in to load recommendations', 'info');
			return;
		}
		refreshing = 'recs';
		try {
			recommendations = await spaceweatherApi.recommendations(userId);
			addToast('Recommendations updated', 'success');
		} catch { addToast('Recommendations failed', 'error'); }
		refreshing = '';
	}

	function kpSeverity(kp: number): { label: string; variant: 'success' | 'warning' | 'danger' | 'info' } {
		if (kp >= 7) return { label: 'G3+ Severe', variant: 'danger' };
		if (kp >= 5) return { label: 'G1–G2 Storm', variant: 'warning' };
		if (kp >= 4) return { label: 'Active', variant: 'warning' };
		if (kp >= 3) return { label: 'Unsettled', variant: 'info' };
		return { label: 'Quiet', variant: 'success' };
	}

	let kpVal = $derived(() => {
		if (!current) return 0;
		const kp = current.kp as Record<string, unknown> | undefined;
		return typeof kp?.value === 'number' ? kp.value : 0;
	});
</script>

<svelte:head><title>Space Weather — Fluctara</title></svelte:head>

<TierGate required="pro">
<div class="page">
	<div class="page-header">
		<div>
			<h2>Space Weather</h2>
			<p class="subtitle">Geomagnetic activity, Schumann resonance and HRV correlation</p>
		</div>
		<div class="header-actions">
			<Button variant="primary" size="sm" onclick={refreshCurrent} loading={refreshing === 'current'}>Refresh</Button>
			<Button variant="secondary" size="sm" onclick={evaluateAlerts} loading={refreshing === 'alerts'}>Evaluate Alerts</Button>
			<Button variant="secondary" size="sm" onclick={loadHrvCorrelation} loading={refreshing === 'hrv'}>HRV Correlation</Button>
			<Button variant="secondary" size="sm" onclick={refreshRecommendations} loading={refreshing === 'recs'}>Recommendations</Button>
		</div>
	</div>
	<div class="header-actions">
		{#each operationalFamilyLinks as surface}
			<a href={surface.href}><Button variant="secondary" size="sm">{surface.label}</Button></a>
		{/each}
		<a href="/app/breathpacer"><Button variant="secondary" size="sm">Breath Pacer</Button></a>
		<a href="/app/temporal"><Button variant="secondary" size="sm">Temporal Intelligence</Button></a>
		<a href="/app/sleep"><Button variant="secondary" size="sm">Sleep & Dreams</Button></a>
		<a href="/app/predictive"><Button variant="secondary" size="sm">Predictive Health</Button></a>
		<a href="/app/personalization"><Button variant="secondary" size="sm">Personalisation</Button></a>
		<a href="/app/coherence"><Button variant="secondary" size="sm">Global Coherence</Button></a>
		<a href="/app/temporal"><Button variant="ghost" size="sm">Temporal Intelligence</Button></a>
		<a href="/app/predictive"><Button variant="ghost" size="sm">Predictive Health</Button></a>
		<a href="/app/education"><Button variant="ghost" size="sm">Learn</Button></a>
		<a href="/app/discoveries"><Button variant="ghost" size="sm">Discoveries</Button></a>
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<!-- Kp Index + Conditions -->
		{#if current}
			{@const kp = current.kp as Record<string, unknown> | undefined}
			{@const wind = current.solar_wind as Record<string, unknown> | undefined}
			{@const sch = current.schumann as Record<string, unknown> | undefined}
			{@const sev = kpSeverity(kpVal())}
			<div class="conditions-grid">
				<Card>
					<div class="metric-card kp-card">
						<span class="metric-label">Kp Index</span>
						<span class="metric-value">{kpVal().toFixed(1)}</span>
						<Badge variant={sev.variant}>{sev.label}</Badge>
						{#if kp?.storm_level}
							<span class="storm-level">{kp.storm_level}</span>
						{/if}
					</div>
				</Card>
				<Card>
					<div class="metric-card">
						<span class="metric-label">Schumann Resonance</span>
						<span class="metric-value">{typeof sch?.primary_hz === 'number' ? (sch.primary_hz as number).toFixed(3) : '—'} Hz</span>
						<div class="metric-sub">
							<span>Amplitude: {typeof sch?.amplitude === 'number' ? (sch.amplitude as number).toFixed(3) : '—'}</span>
							<span>Quality: {typeof sch?.quality === 'number' ? (sch.quality as number).toFixed(2) : '—'}</span>
						</div>
					</div>
				</Card>
				<Card>
					<div class="metric-card">
						<span class="metric-label">Solar Wind</span>
						<span class="metric-value">{typeof wind?.speed_km_s === 'number' ? (wind.speed_km_s as number).toFixed(0) : '—'} km/s</span>
						<div class="metric-sub">
							<span>Density: {typeof wind?.density_cm3 === 'number' ? (wind.density_cm3 as number).toFixed(1) : '—'} /cm³</span>
							<span>Temp: {typeof wind?.temperature_k === 'number' ? ((wind.temperature_k as number) / 1000).toFixed(0) : '—'} kK</span>
						</div>
					</div>
				</Card>
				<Card>
					<div class="metric-card">
						<span class="metric-label">Cosmic Ray Flux</span>
						<span class="metric-value">{typeof current.cosmic_ray_flux === 'number' ? (current.cosmic_ray_flux as number).toFixed(3) : '—'}</span>
						<Badge variant={current.geomagnetic_activity === 'quiet' ? 'success' : 'warning'}>
							{String(current.geomagnetic_activity ?? '—').replace(/_/g, ' ')}
						</Badge>
					</div>
				</Card>
			</div>
		{/if}

		<!-- History Range Selector -->
		<section>
			<div class="section-header">
				<h3>History</h3>
				<div class="range-selector">
					{#each HISTORY_OPTIONS as days}
						<button
							class="range-btn"
							class:active={historyDays === days}
							onclick={() => loadHistory(days)}
						>{days}d</button>
					{/each}
				</div>
			</div>
			{#if refreshing === 'history'}
				<div class="center-sm"><Spinner /></div>
			{:else if history}
				{@const entries = (history.history ?? []) as Record<string, unknown>[]}
				<Card>
					<div class="history-panel">
						<span class="history-meta">{history.count ?? entries.length} entries · {history.days ?? historyDays} days</span>
						{#if entries.length > 0}
							<div class="history-list">
								{#each entries.slice(-10) as entry}
									{@const ekp = entry.kp as Record<string, unknown> | undefined}
									<div class="history-row">
										<span class="h-kp">Kp {typeof ekp?.value === 'number' ? (ekp.value as number).toFixed(1) : '—'}</span>
										<span class="h-activity">{String(entry.geomagnetic_activity ?? '—').replace(/_/g, ' ')}</span>
										<span class="h-time">{entry.recorded_at ? new Date((entry.recorded_at as number) * 1000).toLocaleTimeString() : '—'}</span>
									</div>
								{/each}
							</div>
						{:else}
							<p class="empty">No history in this range.</p>
						{/if}
					</div>
				</Card>
			{/if}
		</section>

		<!-- HRV Correlation -->
		{#if hrvCorr}
			<section>
				<h3>HRV–Geomagnetic Correlation</h3>
				<Card>
					<div class="corr-panel">
						<div class="corr-grid">
							<div class="corr-item">
								<span class="corr-label">HRV Impact</span>
								<span class="corr-value" class:positive={typeof hrvCorr.hrv_impact_estimate === 'number' && (hrvCorr.hrv_impact_estimate as number) > 0} class:negative={typeof hrvCorr.hrv_impact_estimate === 'number' && (hrvCorr.hrv_impact_estimate as number) < 0}>
									{typeof hrvCorr.hrv_impact_estimate === 'number' ? (hrvCorr.hrv_impact_estimate as number).toFixed(3) : '—'}
								</span>
							</div>
							<div class="corr-item">
								<span class="corr-label">Interpretation</span>
								<Badge variant={hrvCorr.interpretation === 'positive' ? 'success' : hrvCorr.interpretation === 'negative' ? 'danger' : 'info'}>
									{String(hrvCorr.interpretation ?? '—')}
								</Badge>
							</div>
							<div class="corr-item">
								<span class="corr-label">Schumann Quality</span>
								<span class="corr-value">{typeof hrvCorr.schumann_quality === 'number' ? (hrvCorr.schumann_quality as number).toFixed(3) : '—'}</span>
							</div>
							<div class="corr-item">
								<span class="corr-label">Confidence</span>
								<span class="corr-value">{typeof hrvCorr.confidence === 'number' ? ((hrvCorr.confidence as number) * 100).toFixed(0) : '—'}%</span>
							</div>
						</div>
						{#if hrvCorr.note}
							<p class="note">{hrvCorr.note}</p>
						{/if}
					</div>
				</Card>
			</section>
		{/if}

		<!-- Alerts -->
		{#if alerts}
			{@const alertList = (alerts.alerts ?? []) as Record<string, unknown>[]}
			<section>
				<h3>Alerts ({alerts.alert_count ?? alertList.length})</h3>
				{#if alertList.length > 0}
					<div class="alert-list">
						{#each alertList as alert}
							<Card>
								<div class="alert-card">
									<div class="alert-header">
										<Badge variant={alert.level === 'warning' ? 'warning' : 'info'}>{String(alert.type ?? '—').replace(/_/g, ' ')}</Badge>
									</div>
									<p class="alert-msg">{alert.message ?? ''}</p>
									{#if alert.action}
										<p class="alert-action">{alert.action}</p>
									{/if}
								</div>
							</Card>
						{/each}
					</div>
				{:else}
					<Card><div class="empty">No active alerts — conditions nominal.</div></Card>
				{/if}
			</section>
		{/if}

		<!-- Correlations (user-specific) -->
		{#if correlations}
			<section>
				<h3>User Correlations</h3>
				<Card>
					<div class="corr-panel">
						<div class="corr-grid">
							<div class="corr-item">
								<span class="corr-label">Kp–HRV</span>
								<span class="corr-value">{typeof correlations.kp_hrv_correlation === 'number' ? (correlations.kp_hrv_correlation as number).toFixed(3) : '—'}</span>
							</div>
							<div class="corr-item">
								<span class="corr-label">Schumann–HRV</span>
								<span class="corr-value">{typeof correlations.schumann_hrv_correlation === 'number' ? (correlations.schumann_hrv_correlation as number).toFixed(3) : '—'}</span>
							</div>
							<div class="corr-item">
								<span class="corr-label">Cosmic Ray</span>
								<span class="corr-value">{typeof correlations.cosmic_ray_correlation === 'number' ? (correlations.cosmic_ray_correlation as number).toFixed(3) : '—'}</span>
							</div>
							<div class="corr-item">
								<span class="corr-label">Samples</span>
								<span class="corr-value">{correlations.sample_size ?? '—'}</span>
							</div>
						</div>
						{#if correlations.note}
							<p class="note">{correlations.note}</p>
						{/if}
					</div>
				</Card>
			</section>
		{/if}

		<!-- Recommendations -->
		{#if recommendations}
			<section>
				<h3>Entrainment Recommendations</h3>
				<Card>
					<div class="recs-panel">
						<div class="recs-score">
							<span class="recs-label">Optimal Score</span>
							<span class="recs-value">{typeof recommendations.optimal_score === 'number' ? (recommendations.optimal_score as number).toFixed(3) : '—'}</span>
							<span class="recs-conf">confidence {typeof recommendations.confidence === 'number' ? ((recommendations.confidence as number) * 100).toFixed(0) : '—'}%</span>
						</div>
						{#if recommendations.recommended_frequencies}
							{@const freqs = recommendations.recommended_frequencies as number[]}
							<div class="freq-row">
								<span class="freq-label">Recommended:</span>
								{#each freqs as hz}
									<span class="freq-chip">{typeof hz === 'number' ? hz.toFixed(2) : hz} Hz</span>
								{/each}
							</div>
						{/if}
						{#if recommendations.notes}
							{@const notes = recommendations.notes as string[]}
							{#if notes.length > 0}
								<div class="recs-notes">
									{#each notes as note}
										<p class="rec-note">{note}</p>
									{/each}
								</div>
							{/if}
						{/if}
					</div>
				</Card>
			</section>
		{/if}
	{/if}
</div>
</TierGate>

<style>
	.page { max-width: 960px; }
	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 0.25rem; }
	h3 { font-size: 1rem; font-weight: 600; margin-bottom: 0.75rem; }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; }
	section { margin-bottom: 2rem; }
	.page-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 1.5rem; }
	.header-actions { display: flex; gap: 0.5rem; flex-wrap: wrap; }

	.conditions-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 0.75rem; margin-bottom: 1.5rem; }
	.metric-card { padding: 1rem; text-align: center; display: flex; flex-direction: column; align-items: center; gap: 0.375rem; }
	.metric-label { font-size: 0.6875rem; text-transform: uppercase; color: var(--text-muted); }
	.metric-value { font-size: 1.375rem; font-weight: 700; font-family: monospace; }
	.metric-sub { display: flex; gap: 0.75rem; font-size: 0.75rem; color: var(--text-secondary); }
	.kp-card .metric-value { font-size: 1.75rem; }
	.storm-level { font-size: 0.6875rem; color: var(--accent-red); font-weight: 600; }

	.section-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.75rem; }
	.section-header h3 { margin-bottom: 0; }
	.range-selector { display: flex; gap: 0.25rem; }
	.range-btn { padding: 0.25rem 0.625rem; font-size: 0.75rem; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--bg-primary); color: var(--text-secondary); cursor: pointer; font-family: inherit; transition: all 0.15s; }
	.range-btn.active { background: var(--accent-primary); color: white; border-color: var(--accent-primary); }

	.history-panel { padding: 1rem; }
	.history-meta { font-size: 0.75rem; color: var(--text-muted); display: block; margin-bottom: 0.5rem; }
	.history-list { display: flex; flex-direction: column; gap: 0.25rem; }
	.history-row { display: flex; justify-content: space-between; align-items: center; font-size: 0.8125rem; padding: 0.25rem 0; border-bottom: 1px solid var(--border); }
	.h-kp { font-weight: 600; font-family: monospace; min-width: 60px; }
	.h-activity { color: var(--text-secondary); text-transform: capitalize; flex: 1; text-align: center; }
	.h-time { color: var(--text-muted); font-size: 0.75rem; font-family: monospace; }

	.corr-panel { padding: 1rem; }
	.corr-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 0.75rem; margin-bottom: 0.5rem; }
	.corr-item { text-align: center; }
	.corr-label { font-size: 0.6875rem; text-transform: uppercase; color: var(--text-muted); display: block; margin-bottom: 0.25rem; }
	.corr-value { font-size: 1.125rem; font-weight: 700; font-family: monospace; }
	.corr-value.positive { color: var(--accent-green); }
	.corr-value.negative { color: var(--accent-red); }

	.alert-list { display: flex; flex-direction: column; gap: 0.5rem; }
	.alert-card { padding: 0.75rem; }
	.alert-header { margin-bottom: 0.375rem; }
	.alert-msg { font-size: 0.875rem; margin: 0 0 0.25rem; }
	.alert-action { font-size: 0.8125rem; color: var(--accent-cyan); margin: 0; font-style: italic; }

	.recs-panel { padding: 1rem; }
	.recs-score { display: flex; align-items: baseline; gap: 0.75rem; margin-bottom: 0.75rem; }
	.recs-label { font-size: 0.8125rem; color: var(--text-secondary); }
	.recs-value { font-size: 1.5rem; font-weight: 700; font-family: monospace; }
	.recs-conf { font-size: 0.75rem; color: var(--text-muted); }
	.freq-row { display: flex; align-items: center; gap: 0.375rem; flex-wrap: wrap; margin-bottom: 0.5rem; }
	.freq-label { font-size: 0.8125rem; color: var(--text-secondary); }
	.freq-chip { font-size: 0.75rem; padding: 0.25rem 0.5rem; background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius-sm); font-family: monospace; }
	.recs-notes { margin-top: 0.5rem; }
	.rec-note { font-size: 0.8125rem; color: var(--text-secondary); margin: 0.25rem 0; padding-left: 0.75rem; border-left: 2px solid var(--accent-cyan); }

	.note { font-size: 0.75rem; color: var(--text-muted); font-style: italic; margin: 0.5rem 0 0; }
	.empty { padding: 1.5rem; text-align: center; color: var(--text-muted); font-size: 0.875rem; }
	.center { display: flex; justify-content: center; padding: 3rem; }
	.center-sm { display: flex; justify-content: center; padding: 1rem; }
	@media (max-width: 768px) {
		.conditions-grid { grid-template-columns: repeat(2, 1fr); }
		.corr-grid { grid-template-columns: repeat(2, 1fr); }
		.page-header { flex-direction: column; gap: 0.5rem; }
	}
</style>
