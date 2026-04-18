<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Predictive Health (local forecasting + risk scoring, server augments)
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { auth } from '$lib/stores/auth.svelte';
	import { predictiveApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import { forecasting } from '$lib/ccw/runtime/forecasting/forecasting-runtime.svelte';
	import type { ForecastResult } from '$lib/ccw/runtime/forecasting/types';

	const relatedSurfaces = [
		{ href: '/app/sleep', label: 'Sleep & Dreams' },
		{ href: '/app/reporting', label: 'Reports' },
		{ href: '/app/export', label: 'Export' },
		{ href: '/app/temporal', label: 'Temporal Intelligence' },
		{ href: '/app/spaceweather', label: 'Space Weather' },
		{ href: '/app/monitor', label: 'Continuous Monitor' },
		{ href: '/app/breathpacer', label: 'Breath Pacer' }
	] as const;

	let serverMetrics = $state<Record<string, unknown>[]>([]);
	let serverRisk = $state<Record<string, unknown> | null>(null);
	let serverInterventions = $state<Record<string, unknown>[]>([]);
	let serverForecast = $state<Record<string, unknown> | null>(null);
	let serverTrends = $state<Record<string, unknown> | null>(null);
	let loading = $state(true);
	let computing = $state('');
	let selectedMetric = $state('evs');
	let inputValue = $state('');

	const localMetricPresets = ['evs', 'hrv', 'sleep', 'stress', 'focus', 'energy'];

	onMount(async () => {
		const userId = auth.user?.id;
		const requests: Promise<unknown>[] = [
			predictiveApi
				.metrics()
				.then((m) => {
					const d = m as unknown as Record<string, unknown>;
					serverMetrics = (d.metrics ?? m) as Record<string, unknown>[];
				})
				.catch(() => {}),
			predictiveApi
				.interventions()
				.then((i) => {
					const d = i as unknown as Record<string, unknown>;
					serverInterventions = (d.interventions ?? i) as Record<string, unknown>[];
				})
				.catch(() => {})
		];
		if (userId) {
			requests.push(
				predictiveApi
					.risk(userId)
					.then((r) => {
						serverRisk = r as Record<string, unknown>;
					})
					.catch(() => {})
			);
		}
		await Promise.allSettled(requests);
		loading = false;
	});

	function ingestLocalSample() {
		const parsed = Number.parseFloat(inputValue);
		if (!Number.isFinite(parsed)) {
			addToast('Enter a number to ingest', 'error');
			return;
		}
		forecasting.ingest(selectedMetric, parsed);
		inputValue = '';
	}

	const localForecast: ForecastResult = $derived(forecasting.forecast(selectedMetric));
	const localRiskSample: Record<string, number> = $derived.by(() => {
		const out: Record<string, number> = {};
		for (const metric of forecasting.metrics) {
			const bucket = forecasting.historyFor(metric);
			if (bucket.length > 0) out[metric] = bucket[bucket.length - 1].value;
		}
		return out;
	});
	const localRisk = $derived(forecasting.evaluateRisk(localRiskSample));

	function clearMetric() {
		forecasting.clear(selectedMetric);
	}

	async function loadForecast() {
		computing = 'forecast';
		const userId = auth.user?.id;
		if (!userId) {
			addToast('Sign in to load server forecast', 'info');
			computing = '';
			return;
		}
		try {
			serverForecast = await predictiveApi.forecast(userId, selectedMetric);
			addToast('Server forecast loaded', 'success');
		} catch {
			addToast('Server forecast unavailable', 'info');
		}
		computing = '';
	}

	async function loadTrends() {
		computing = 'trends';
		const userId = auth.user?.id;
		if (!userId) {
			addToast('Sign in to load server trends', 'info');
			computing = '';
			return;
		}
		try {
			serverTrends = await predictiveApi.trends(userId, selectedMetric);
			addToast('Server trends loaded', 'success');
		} catch {
			addToast('Server trends unavailable', 'info');
		}
		computing = '';
	}

	function formatNum(value: number, digits = 3): string {
		return Number.isFinite(value) ? value.toFixed(digits) : '—';
	}

	function riskBadgeVariant(
		label: string
	): 'success' | 'info' | 'warning' | 'danger' | 'default' {
		switch (label) {
			case 'safe':
				return 'success';
			case 'watch':
				return 'info';
			case 'warn':
				return 'warning';
			case 'danger':
				return 'danger';
			default:
				return 'default';
		}
	}
</script>

<svelte:head><title>Predictive Health — Fluctara</title></svelte:head>

<TierGate required="premium">
	<div class="page">
		<div class="page-header">
			<div>
				<h2>Predictive Health</h2>
				<p class="subtitle">
					Local forecasting + risk scoring. The client keeps a sliding window per metric,
					computes moving average, EWMA, linear trend, and short-horizon projections without
					a round trip. Server augments when signed in.
				</p>
			</div>
		</div>
		<div class="header-actions">
			{#each relatedSurfaces as surface}
				<a href={surface.href}><Button variant="secondary" size="sm">{surface.label}</Button></a>
			{/each}
			<a href="/app/temporal"><Button variant="ghost" size="sm">Temporal Intelligence</Button></a>
			<a href="/app/monitor"><Button variant="ghost" size="sm">Continuous Monitor</Button></a>
		</div>

		{#if loading}
			<div class="center"><Spinner /></div>
		{:else}
			<section>
				<Card>
					<div class="ingest-panel">
						<h3>Local metric stream</h3>
						<p class="subtitle-small">
							Paste or type samples to build a history on the device; forecast and risk
							update live as values land.
						</p>
						<div class="ingest-controls">
							<select bind:value={selectedMetric} class="metric-select">
								{#each localMetricPresets as m}
									<option value={m}>{m}</option>
								{/each}
								{#each forecasting.metrics.filter((x) => !localMetricPresets.includes(x)) as m}
									<option value={m}>{m}</option>
								{/each}
							</select>
							<input
								type="number"
								step="any"
								placeholder="new sample"
								bind:value={inputValue}
								class="metric-input"
							/>
							<Button variant="primary" size="sm" onclick={ingestLocalSample}>
								{#snippet children()}Ingest{/snippet}
							</Button>
							<Button variant="ghost" size="sm" onclick={clearMetric}>
								{#snippet children()}Clear {selectedMetric}{/snippet}
							</Button>
						</div>
						<div class="history-summary">
							<span>history: {forecasting.historyFor(selectedMetric).length} samples</span>
							<span>tracked metrics: {forecasting.metrics.length}</span>
						</div>
					</div>
				</Card>
			</section>

			<section>
				<Card>
					<div class="forecast-grid">
						<div class="forecast-cell">
							<span class="cell-label">Moving average ({localForecast.movingAverage.window})</span>
							<span class="cell-value">{formatNum(localForecast.movingAverage.value)}</span>
							<span class="cell-hint">{localForecast.movingAverage.samples} samples</span>
						</div>
						<div class="forecast-cell">
							<span class="cell-label">EWMA (α={localForecast.ewma.alpha})</span>
							<span class="cell-value">{formatNum(localForecast.ewma.value)}</span>
						</div>
						<div class="forecast-cell">
							<span class="cell-label">Linear slope (unit/s)</span>
							<span class="cell-value">{formatNum(localForecast.trend.slope, 5)}</span>
							<span class="cell-hint">r² = {formatNum(localForecast.trend.rSquared, 3)}</span>
						</div>
						<div class="forecast-cell">
							<span class="cell-label">Projection ({localForecast.projection.length})</span>
							<span class="cell-value">
								{#if localForecast.projection.length > 0}
									{formatNum(
										localForecast.projection[localForecast.projection.length - 1].value
									)}
								{:else}
									—
								{/if}
							</span>
							<span class="cell-hint">last future sample</span>
						</div>
					</div>
					{#if localForecast.projection.length > 0}
						<div class="projection-row">
							<span class="cell-label">Next {localForecast.projection.length} samples:</span>
							<span class="projection-list">
								{#each localForecast.projection as p}
									<span class="projection-chip">{formatNum(p.value, 2)}</span>
								{/each}
							</span>
						</div>
					{/if}
				</Card>
			</section>

			<section>
				<Card>
					<div class="risk-panel">
						<div class="risk-head">
							<h3>Local risk score</h3>
							<Badge variant={riskBadgeVariant(localRisk.label)}>{localRisk.label}</Badge>
						</div>
						<div class="risk-score">
							<span class="score-value">{Math.round(localRisk.score * 100)}%</span>
							<div class="progress-bg">
								<div
									class="progress-fill"
									style:width="{localRisk.score * 100}%"
									class:warn={localRisk.label === 'warn'}
									class:danger={localRisk.label === 'danger'}
								></div>
							</div>
						</div>
						{#if localRisk.breaches.length > 0}
							<div class="breach-list">
								{#each localRisk.breaches as breach}
									<div class="breach-row">
										<span>{breach.metric}</span>
										<span class="breach-value">{formatNum(breach.value, 2)}</span>
										<Badge variant={breach.severity === 'danger' ? 'danger' : 'warning'}>
											{breach.severity}
										</Badge>
									</div>
								{/each}
							</div>
						{:else}
							<p class="muted small">
								No thresholds breached across the {Object.keys(localRiskSample).length} tracked
								metrics.
							</p>
						{/if}
					</div>
				</Card>
			</section>

			<section>
				<div class="forecast-controls">
					<Button variant="primary" size="sm" onclick={loadForecast} loading={computing === 'forecast'}>
						{#snippet children()}Server forecast{/snippet}
					</Button>
					<Button variant="secondary" size="sm" onclick={loadTrends} loading={computing === 'trends'}>
						{#snippet children()}Server trends{/snippet}
					</Button>
				</div>
				{#if serverForecast}
					<Card>
						<div class="forecast-result">
							<h3>Server forecast</h3>
							{#each Object.entries(serverForecast).filter(([k]) => k !== 'user_id').slice(0, 6) as [key, val]}
								<div class="kv-row">
									<span class="kv-key">{key.replace(/_/g, ' ')}</span>
									<span class="kv-val">
										{typeof val === 'number' ? val.toFixed(2) : String(val)}
									</span>
								</div>
							{/each}
						</div>
					</Card>
				{/if}
				{#if serverTrends}
					<Card>
						<div class="forecast-result">
							<h3>Server trends — {selectedMetric}</h3>
							{#each Object.entries(serverTrends).filter(([k]) => k !== 'user_id' && k !== 'metric_type').slice(0, 8) as [key, val]}
								<div class="kv-row">
									<span class="kv-key">{key.replace(/_/g, ' ')}</span>
									<span class="kv-val">
										{typeof val === 'number'
											? val.toFixed(3)
											: typeof val === 'object'
												? JSON.stringify(val).slice(0, 60)
												: String(val)}
									</span>
								</div>
							{/each}
						</div>
					</Card>
				{/if}
			</section>

			{#if serverRisk}
				<section>
					<Card>
						<div class="risk-panel-server">
							<h3>Server risk assessment</h3>
							<div class="risk-grid">
								{#each Object.entries(serverRisk).filter(([k]) => k !== 'user_id' && typeof serverRisk![k] !== 'object').slice(0, 6) as [key, val]}
									<div class="risk-item">
										<span class="risk-label">{key.replace(/_/g, ' ')}</span>
										<span
											class="risk-val"
											class:high={typeof val === 'number' && val > 0.7}
											class:low={typeof val === 'number' && val < 0.3}
										>
											{typeof val === 'number' ? (val * 100).toFixed(0) + '%' : String(val)}
										</span>
									</div>
								{/each}
							</div>
						</div>
					</Card>
				</section>
			{/if}

			{#if serverMetrics.length > 0}
				<section>
					<h3>Server metric catalogue ({serverMetrics.length})</h3>
					<p class="muted small">
						Remote metrics available for deeper server-side forecasting.
					</p>
				</section>
			{/if}

			{#if serverInterventions.length > 0}
				<section>
					<h3>Interventions</h3>
					<div class="intervention-list">
						{#each serverInterventions as intv}
							<Card>
								<div class="intv-row">
									<strong>{intv.name ?? intv.type ?? intv.intervention_id}</strong>
									<p class="meta">{intv.description ?? ''}</p>
									<Badge variant={intv.status === 'active' ? 'success' : 'info'}>
										{String(intv.status ?? 'pending')}
									</Badge>
								</div>
							</Card>
						{/each}
					</div>
				</section>
			{/if}
		{/if}
	</div>
</TierGate>

<style>
	.page { max-width: 960px; }
	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 0.25rem; }
	h3 { font-size: 1rem; font-weight: 600; margin-bottom: 0.5rem; }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; margin: 0 0 1.5rem; max-width: 72ch; }
	.subtitle-small { color: var(--text-secondary); font-size: 0.85rem; margin: 0.25rem 0 0.6rem; }
	.muted { color: var(--text-secondary); margin: 0; }
	.muted.small { font-size: 0.8rem; }
	.page-header { display: flex; justify-content: space-between; gap: 1rem; }
	.header-actions { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 1.5rem; }
	section { margin-bottom: 1.25rem; }

	.ingest-panel { padding: 1.25rem; display: flex; flex-direction: column; gap: 0.6rem; }
	.ingest-controls { display: flex; gap: 0.5rem; flex-wrap: wrap; }
	.metric-select,
	.metric-input {
		padding: 0.4rem 0.6rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: var(--bg-primary);
		color: var(--text-primary);
		font-size: 0.875rem;
	}
	.metric-input { width: 140px; }
	.history-summary { display: flex; gap: 1rem; font-size: 0.8rem; color: var(--text-muted); font-family: monospace; }

	.forecast-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
		gap: 0.75rem;
		padding: 1rem;
	}
	.forecast-cell {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		padding: 0.8rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: color-mix(in srgb, var(--bg-tertiary) 76%, transparent);
	}
	.cell-label { font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-muted); }
	.cell-value { font-size: 1.3rem; font-family: monospace; font-weight: 700; color: var(--text-primary); }
	.cell-hint { font-size: 0.75rem; color: var(--text-secondary); }
	.projection-row { padding: 0 1rem 1rem; display: flex; flex-direction: column; gap: 0.3rem; }
	.projection-list { display: flex; flex-wrap: wrap; gap: 0.3rem; }
	.projection-chip {
		font-size: 0.75rem;
		font-family: monospace;
		padding: 0.15rem 0.45rem;
		background: var(--bg-card);
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
	}

	.risk-panel, .risk-panel-server { padding: 1.25rem; }
	.risk-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.5rem; }
	.risk-score { display: flex; gap: 0.75rem; align-items: center; margin: 0.5rem 0; }
	.score-value { font-size: 1.6rem; font-weight: 700; font-family: monospace; color: var(--text-primary); }
	.progress-bg { flex: 1; height: 8px; background: var(--bg-primary); border-radius: 4px; overflow: hidden; }
	.progress-fill { height: 100%; background: var(--accent-cyan); transition: width 0.3s ease; }
	.progress-fill.warn { background: var(--accent-yellow, #f59e0b); }
	.progress-fill.danger { background: var(--accent-red, #ef4444); }
	.breach-list { display: flex; flex-direction: column; gap: 0.4rem; margin-top: 0.5rem; }
	.breach-row {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 0.5rem;
		padding: 0.5rem 0.75rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
	}
	.breach-row .breach-value { font-family: monospace; font-weight: 600; }

	.risk-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 0.75rem; }
	.risk-item { text-align: center; }
	.risk-label { font-size: 0.6875rem; text-transform: uppercase; color: var(--text-muted); display: block; }
	.risk-val { font-size: 1.25rem; font-weight: 700; }
	.risk-val.high { color: var(--accent-red); }
	.risk-val.low { color: var(--accent-green); }

	.forecast-controls { display: flex; gap: 0.5rem; align-items: center; margin-bottom: 0.75rem; }
	.forecast-result { padding: 1rem; }
	.kv-row { display: flex; justify-content: space-between; font-size: 0.8125rem; text-transform: capitalize; padding: 0.25rem 0; }
	.kv-key { color: var(--text-muted); }
	.kv-val { font-weight: 600; font-family: monospace; }
	.intervention-list { display: flex; flex-direction: column; gap: 0.5rem; }
	.intv-row { padding: 0.75rem; display: flex; flex-direction: column; gap: 0.375rem; }
	.meta { font-size: 0.8125rem; color: var(--text-secondary); margin: 0; }
	.center { display: flex; justify-content: center; padding: 3rem; }
</style>
