<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Predictive Health (CCW-parity: risk, forecast, interventions, metric select)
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

	const relatedSurfaces = [
		{ href: '/app/sleep', label: 'Sleep & Dreams' },
		{ href: '/app/reporting', label: 'Reports' },
		{ href: '/app/export', label: 'Export' },
		{ href: '/app/temporal', label: 'Temporal Intelligence' },
		{ href: '/app/spaceweather', label: 'Space Weather' },
		{ href: '/app/monitor', label: 'Continuous Monitor' },
		{ href: '/app/breathpacer', label: 'Breath Pacer' },
	] as const;

	let metrics = $state<Record<string, unknown>[]>([]);
	let risk = $state<Record<string, unknown> | null>(null);
	let interventions = $state<Record<string, unknown>[]>([]);
	let forecast = $state<Record<string, unknown> | null>(null);
	let trends = $state<Record<string, unknown> | null>(null);
	let loading = $state(true);
	let computing = $state('');
	let selectedMetric = $state('evs');

	onMount(async () => {
		const userId = auth.user?.id;
		const requests: Promise<unknown>[] = [
			predictiveApi.metrics().then((m) => {
				const d = m as unknown as Record<string, unknown>;
				metrics = (d.metrics ?? m) as Record<string, unknown>[];
			}),
			predictiveApi.interventions().then((i) => {
				const d = i as unknown as Record<string, unknown>;
				interventions = (d.interventions ?? i) as Record<string, unknown>[];
			})
		];
		if (userId) {
			requests.push(predictiveApi.risk(userId).then((r) => {
				risk = r;
			}));
		}
		await Promise.allSettled(requests);
		loading = false;
	});

	async function loadForecast() {
		computing = 'forecast';
		const userId = auth.user?.id;
		if (!userId) {
			addToast('Sign in to load forecasts', 'info');
			computing = '';
			return;
		}
		try {
			forecast = await predictiveApi.forecast(userId, selectedMetric);
			addToast('Forecast loaded', 'success');
		} catch { addToast('Forecast unavailable', 'info'); }
		computing = '';
	}

	async function loadTrends() {
		computing = 'trends';
		const userId = auth.user?.id;
		if (!userId) {
			addToast('Sign in to load trends', 'info');
			computing = '';
			return;
		}
		try {
			trends = await predictiveApi.trends(userId, selectedMetric);
			addToast('Trends loaded', 'success');
		} catch { addToast('Trends unavailable', 'info'); }
		computing = '';
	}
</script>

<svelte:head><title>Predictive Health — Fluctara</title></svelte:head>

<TierGate required="premium">
<div class="page">
	<div class="page-header">
		<div>
			<h2>Predictive Health</h2>
			<p class="subtitle">Risk assessment, outcome forecasting, and intervention management</p>
		</div>
	</div>
	<div class="header-actions">
		{#each relatedSurfaces as surface}
			<a href={surface.href}><Button variant="secondary" size="sm">{surface.label}</Button></a>
		{/each}
		<a href="/app/temporal"><Button variant="ghost" size="sm">Temporal Intelligence</Button></a>
		<a href="/app/monitor"><Button variant="ghost" size="sm">Continuous Monitor</Button></a>
		<a href="/app/education"><Button variant="ghost" size="sm">Learn</Button></a>
		<a href="/app/discoveries"><Button variant="ghost" size="sm">Discoveries</Button></a>
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<!-- Risk assessment -->
		{#if risk}
			<Card>
				<div class="risk-panel">
					<h3>Risk Assessment</h3>
					<div class="risk-grid">
						{#each Object.entries(risk).filter(([k]) => k !== 'user_id' && typeof risk![k] !== 'object').slice(0, 6) as [key, val]}
							<div class="risk-item">
								<span class="risk-label">{key.replace(/_/g, ' ')}</span>
								<span class="risk-val" class:high={typeof val === 'number' && val > 0.7} class:low={typeof val === 'number' && val < 0.3}>{typeof val === 'number' ? (val * 100).toFixed(0) + '%' : String(val)}</span>
							</div>
						{/each}
					</div>
				</div>
			</Card>
		{/if}

		<!-- Metric selector + forecast -->
		<section>
			<h3>Forecast</h3>
			<div class="forecast-controls">
				<select bind:value={selectedMetric} class="metric-select">
					{#each ['evs', 'hrv', 'sleep', 'stress', 'focus', 'energy'] as m}
						<option value={m}>{m}</option>
					{/each}
				</select>
				<Button variant="primary" size="sm" onclick={loadForecast}>Forecast</Button>
				<Button variant="secondary" size="sm" onclick={loadTrends}>Trends</Button>
			</div>
			{#if forecast}
				<Card>
					<div class="forecast-result">
						{#each Object.entries(forecast).filter(([k]) => k !== 'user_id').slice(0, 6) as [key, val]}
							<div class="kv-row">
								<span class="kv-key">{key.replace(/_/g, ' ')}</span>
								<span class="kv-val">{typeof val === 'number' ? val.toFixed(2) : String(val)}</span>
							</div>
						{/each}
					</div>
				</Card>
			{/if}
		</section>

		<!-- Trends -->
		{#if trends}
			<section>
				<h3>Trends — {selectedMetric}</h3>
				<Card>
					<div class="forecast-result">
						{#each Object.entries(trends).filter(([k]) => k !== 'user_id' && k !== 'metric_type').slice(0, 8) as [key, val]}
							<div class="kv-row">
								<span class="kv-key">{key.replace(/_/g, ' ')}</span>
								<span class="kv-val">{typeof val === 'number' ? val.toFixed(3) : typeof val === 'object' ? JSON.stringify(val).slice(0, 60) : String(val)}</span>
							</div>
						{/each}
					</div>
				</Card>
			</section>
		{/if}

		<!-- Interventions -->
		{#if interventions.length > 0}
			<section>
				<h3>Interventions</h3>
				<div class="intervention-list">
					{#each interventions as intv}
						<Card>
							<div class="intv-row">
								<strong>{intv.name ?? intv.type ?? intv.intervention_id}</strong>
								<p class="meta">{intv.description ?? ''}</p>
								<Badge variant={intv.status === 'active' ? 'success' : 'info'}>{String(intv.status ?? 'pending')}</Badge>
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
	h3 { font-size: 1rem; font-weight: 600; margin-bottom: 0.75rem; }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; margin-bottom: 1.5rem; }
	section { margin-bottom: 2rem; }
	.risk-panel { padding: 1.25rem; margin-bottom: 1.5rem; }
	.risk-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 0.75rem; }
	.risk-item { text-align: center; }
	.risk-label { font-size: 0.6875rem; text-transform: uppercase; color: var(--text-muted); display: block; }
	.risk-val { font-size: 1.25rem; font-weight: 700; }
	.risk-val.high { color: var(--accent-red); }
	.risk-val.low { color: var(--accent-green); }
	.forecast-controls { display: flex; gap: 0.5rem; align-items: center; margin-bottom: 0.75rem; }
	.metric-select { padding: 0.375rem 0.5rem; border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--bg-primary); color: var(--text-primary); font-size: 0.875rem; }
	.forecast-result { padding: 1rem; }
	.kv-row { display: flex; justify-content: space-between; font-size: 0.8125rem; text-transform: capitalize; padding: 0.25rem 0; }
	.kv-key { color: var(--text-muted); }
	.kv-val { font-weight: 600; font-family: monospace; }
	.intervention-list { display: flex; flex-direction: column; gap: 0.5rem; }
	.intv-row { padding: 0.75rem; display: flex; flex-direction: column; gap: 0.375rem; }
	.meta { font-size: 0.8125rem; color: var(--text-secondary); margin: 0; }
	.center { display: flex; justify-content: center; padding: 3rem; }
</style>
