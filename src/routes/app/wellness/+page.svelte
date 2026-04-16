<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Wellness AI Page
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { auth } from '$lib/stores/auth.svelte';
	import { wellnessApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import LineChart from '$lib/components/charts/LineChart.svelte';

	let dashboard = $state<Record<string, unknown> | null>(null);
	let predictions = $state<Record<string, unknown> | null>(null);
	let risks = $state<Record<string, unknown> | null>(null);
	let recommendations = $state<Record<string, unknown>[] | null>(null);
	let loading = $state(true);
	const relatedStations = [
		{ href: '/app/smart', label: 'Smart' },
		{ href: '/app/ai', label: 'AI Coach' },
		{ href: '/app/reporting', label: 'Reporting' },
		{ href: '/app/predictive', label: 'Predictive Health' },
		{ href: '/app/temporal', label: 'Temporal Intelligence' },
		{ href: '/app/sleep', label: 'Sleep & Dreams' },
		{ href: '/app/breathpacer', label: 'Breath Pacer' },
		{ href: '/app/monitor', label: 'Continuous Monitor' }
	];

	onMount(async () => {
		const userId = auth.user?.id;
		if (!userId) { loading = false; return; }

		await Promise.allSettled([
			wellnessApi.dashboard(userId).then(d => { dashboard = d; }),
			wellnessApi.predict({
				user_id: userId,
				types: ['mood', 'stress', 'sleep', 'energy']
			}).then(p => { predictions = p; }),
			wellnessApi.riskMonitor({
				user_id: userId,
				types: ['burnout', 'crisis']
			}).then(r => { risks = r; }),
			wellnessApi.recommendations({
				user_id: userId,
				goals: ['mood', 'stress']
			}).then(r => { recommendations = r; })
		]);
		loading = false;
	});

	async function recordMetric(metric: string, value: number) {
		const userId = auth.user?.id;
		if (!userId) return;
		try {
			await wellnessApi.record(userId, metric, value);
			addToast(`${metric} recorded`, 'success');
		} catch {
			addToast('Failed to record', 'error');
		}
	}

	let dashboardMetrics = $derived(() => {
		if (!dashboard) return [];
		const d = dashboard as Record<string, unknown>;
		return Object.entries(d)
			.filter(([, v]) => typeof v === 'number')
			.slice(0, 8);
	});
</script>

<svelte:head>
	<title>Wellness AI — Fluctara</title>
</svelte:head>

<TierGate required="premium">
	<div class="page">
	<h2>Wellness AI</h2>
	<p class="subtitle">Predictions, risk assessment, and personalised recommendations</p>
	<div class="top-actions">
		{#each relatedStations as station}
			<a href={station.href}><Button variant={station.label === 'Reporting' ? 'secondary' : 'ghost'}>Open {station.label}</Button></a>
		{/each}
		<a href="/app/voice"><Button variant="ghost">Open Voice AI</Button></a>
		<a href="/app/fnirs"><Button variant="ghost">Open fNIRS</Button></a>
		<a href="/app/lazarus"><Button variant="ghost">Open Lazarus</Button></a>
		<a href="/app/education"><Button variant="ghost">Open Learn</Button></a>
		<a href="/app/discoveries"><Button variant="ghost">Open Discoveries</Button></a>
		<a href="/app/favorites"><Button variant="ghost">Open Favorites</Button></a>
	</div>

		{#if loading}
			<div class="center"><Spinner /></div>
		{:else}
			<div class="grid-2">
				<section>
					<h3>Dashboard</h3>
					<Card>
						<div class="metrics-grid">
							{#each dashboardMetrics() as [key, val]}
								<div class="metric-tile">
									<span class="metric-label">{key.replace(/_/g, ' ')}</span>
									<span class="metric-value">{typeof val === 'number' ? val.toFixed(1) : val}</span>
								</div>
							{/each}
							{#if dashboardMetrics().length === 0}
								<p class="empty-text">No data yet. Start recording metrics.</p>
							{/if}
						</div>
					</Card>
				</section>

				<section>
					<h3>Predictions</h3>
					<Card>
						<div class="predictions">
							{#if predictions}
								{#each Object.entries(predictions).filter(([k]) => k !== 'user_id') as [type, pred]}
									<div class="pred-row">
										<span class="pred-type">{type}</span>
										<span class="pred-value">
											{typeof pred === 'object' && pred !== null
												? ((pred as Record<string, unknown>).predicted_value as number)?.toFixed(1) ?? '—'
												: String(pred)}
										</span>
									</div>
								{/each}
							{:else}
								<p class="empty-text">No predictions available.</p>
							{/if}
						</div>
					</Card>
				</section>
			</div>

			<div class="grid-2">
				<section>
					<h3>Risk Assessment</h3>
					<Card>
						<div class="risks">
							{#if risks}
								{#each Object.entries(risks).filter(([k]) => k !== 'user_id') as [type, risk]}
									{@const r = risk as Record<string, unknown>}
									<div class="risk-row">
										<span class="risk-type">{type}</span>
										<Badge variant={r.risk_level === 'low' ? 'success' : r.risk_level === 'critical' ? 'danger' : 'warning'}>
											{r.risk_level ?? 'unknown'}
										</Badge>
									</div>
								{/each}
							{:else}
								<p class="empty-text">No risk data.</p>
							{/if}
						</div>
					</Card>
				</section>

				<section>
					<h3>Recommendations</h3>
					<Card>
						<div class="recs">
							{#if recommendations && recommendations.length > 0}
								{#each recommendations.slice(0, 5) as rec}
									<div class="rec-item">
										<strong>{rec.title ?? rec.intervention ?? 'Recommendation'}</strong>
										<p>{rec.description ?? rec.rationale ?? ''}</p>
									</div>
								{/each}
							{:else}
								<p class="empty-text">No recommendations yet.</p>
							{/if}
						</div>
					</Card>
				</section>
			</div>

			<section>
				<h3>Quick Record</h3>
				<div class="quick-record">
					{#each ['mood', 'stress', 'sleep', 'energy'] as metric}
						<Card hover>
							<div class="record-card">
								<span>{metric}</span>
								<div class="record-buttons">
									{#each [1, 3, 5, 7, 9] as val}
										<button class="score-btn" onclick={() => recordMetric(metric, val)}>
											{val}
										</button>
									{/each}
								</div>
							</div>
						</Card>
					{/each}
				</div>
			</section>
		{/if}
	</div>
</TierGate>

<style>
	.page { max-width: 960px; }
	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 0.25rem; }
	h3 { font-size: 1rem; font-weight: 600; margin-bottom: 0.75rem; }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; margin-bottom: 1.5rem; }
	.top-actions { display: flex; gap: 0.5rem; flex-wrap: wrap; margin-bottom: 1.25rem; }

	section { margin-bottom: 1.5rem; }

	.grid-2 {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 1rem;
	}

	.metrics-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
		gap: 0.75rem;
		padding: 1rem;
	}

	.metric-tile { display: flex; flex-direction: column; gap: 0.25rem; }
	.metric-label { font-size: 0.6875rem; text-transform: uppercase; color: var(--text-muted); }
	.metric-value { font-size: 1.125rem; font-weight: 600; }

	.predictions, .risks, .recs { padding: 1rem; display: flex; flex-direction: column; gap: 0.75rem; }

	.pred-row, .risk-row {
		display: flex;
		justify-content: space-between;
		align-items: center;
		text-transform: capitalize;
	}
	.pred-type, .risk-type { font-size: 0.875rem; }
	.pred-value { font-weight: 600; font-family: monospace; }

	.rec-item { border-bottom: 1px solid var(--border); padding-bottom: 0.5rem; }
	.rec-item:last-child { border: none; padding: 0; }
	.rec-item strong { font-size: 0.875rem; }
	.rec-item p { font-size: 0.8125rem; color: var(--text-secondary); margin: 0.25rem 0 0; }

	.quick-record {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
		gap: 0.75rem;
	}

	.record-card {
		padding: 0.75rem;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		text-transform: capitalize;
		font-weight: 600;
	}

	.record-buttons { display: flex; gap: 0.25rem; }

	.score-btn {
		width: 2rem;
		height: 2rem;
		border-radius: var(--radius-md);
		border: 1px solid var(--border);
		background: transparent;
		color: var(--text-secondary);
		font-size: 0.75rem;
		cursor: pointer;
		transition: all var(--transition-fast);
	}

	.score-btn:hover {
		border-color: var(--accent-cyan);
		color: var(--accent-cyan);
		background: color-mix(in srgb, var(--accent-cyan) 10%, transparent);
	}

	.empty-text { color: var(--text-muted); font-size: 0.8125rem; padding: 1rem; text-align: center; }
	.center { display: flex; justify-content: center; padding: 3rem; }

	@media (max-width: 768px) {
		.grid-2 { grid-template-columns: 1fr; }
	}
</style>
