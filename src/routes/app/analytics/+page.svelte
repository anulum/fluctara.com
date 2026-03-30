<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Analytics Page
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import type { Session } from '$lib/types/api';
	import { sessionsApi, analyticsApi, dataApi } from '$lib/api/endpoints';
	import { auth } from '$lib/stores/auth.svelte';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import type { DataPoint } from '$lib/types/charts';
	import type { BarData } from '$lib/types/charts';
	import LineChart from '$lib/components/charts/LineChart.svelte';
	import BarChart from '$lib/components/charts/BarChart.svelte';
	import StatCard from '$lib/components/dashboard/StatCard.svelte';

	let sessions = $state<Session[]>([]);
	let metrics = $state<Record<string, unknown> | null>(null);
	let trends = $state<Record<string, unknown> | null>(null);
	let goals = $state<Record<string, unknown>[]>([]);
	let insights = $state<Record<string, unknown>[]>([]);
	let loading = $state(true);

	let userData = $state<Record<string, unknown> | null>(null);
	let exporting = $state(false);

	onMount(async () => {
		const userId = auth.user?.id;
		await Promise.allSettled([
			sessionsApi.list(100).then(s => { sessions = s; }),
			userId ? analyticsApi.metrics(userId, 'month').then(m => { metrics = m; }) : Promise.resolve(),
			userId ? analyticsApi.trends(userId).then(t => { trends = t; }) : Promise.resolve(),
			userId ? analyticsApi.goals(userId).then(g => { goals = g; }) : Promise.resolve(),
			userId ? analyticsApi.insights(userId).then(i => { insights = i; }) : Promise.resolve(),
			userId ? dataApi.userData(userId).then(d => { userData = d; }) : Promise.resolve()
		]);
		loading = false;
	});

	async function exportData() {
		const userId = auth.user?.id;
		if (!userId) return;
		exporting = true;
		try {
			await dataApi.exportData(userId);
			addToast('Export requested', 'info');
		} catch { addToast('Export failed', 'error'); }
		exporting = false;
	}

	function computeEvsData(): DataPoint[] {
		return sessions
			.filter((s) => s.evs_avg != null)
			.slice(-20)
			.map((s) => ({
				label: new Date(s.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
				value: s.evs_avg!
			}));
	}

	function computeDurationData(): DataPoint[] {
		return sessions
			.slice(-20)
			.map((s) => ({
				label: new Date(s.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
				value: Math.round(s.duration_s / 60)
			}));
	}

	function computeProtocolCounts(): BarData[] {
		const counts: Record<string, number> = {};
		for (const s of sessions) {
			const p = s.protocol_id ?? 'unknown';
			counts[p] = (counts[p] || 0) + 1;
		}
		return Object.entries(counts)
			.sort((a, b) => b[1] - a[1])
			.slice(0, 8)
			.map(([label, value]) => ({ label, value }));
	}

	function computeWeekdayCounts(): BarData[] {
		const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
		const counts = new Array(7).fill(0);
		for (const s of sessions) {
			counts[new Date(s.created_at).getDay()]++;
		}
		return days.map((d, i) => ({ label: d, value: counts[i] }));
	}

	let evsData = $derived(computeEvsData());
	let durationData = $derived(computeDurationData());
	let protocolCounts = $derived(computeProtocolCounts());
	let weekdayCounts = $derived(computeWeekdayCounts());

	let totalMinutes = $derived(Math.round(sessions.reduce((a, s) => a + s.duration_s, 0) / 60));
	function computeAvgEvs(): number | null {
		const scored = sessions.filter((s) => s.evs_avg != null);
		if (!scored.length) return null;
		return scored.reduce((a, s) => a + s.evs_avg!, 0) / scored.length;
	}
	function computeBestEvs(): number | null {
		const peaks = sessions.filter((s) => s.evs_peak != null).map((s) => s.evs_peak!);
		return peaks.length ? Math.max(...peaks) : null;
	}
	function computeAvgDuration(): number {
		if (!sessions.length) return 0;
		return Math.round(sessions.reduce((a, s) => a + s.duration_s, 0) / sessions.length / 60);
	}

	let avgEvs = $derived(computeAvgEvs());
	let bestEvs = $derived(computeBestEvs());
	let avgDuration = $derived(computeAvgDuration());
</script>

<svelte:head>
	<title>Analytics — Fluctara</title>
</svelte:head>

<TierGate required="premium">
<div class="page">
	<h2>Analytics</h2>
	<p class="subtitle">Session performance and trends</p>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else if sessions.length === 0}
		<Card>
			<div class="empty">
				<p>No session data yet. Complete a session to see your analytics.</p>
			</div>
		</Card>
	{:else}
		<section class="stats" aria-label="Summary statistics">
			<StatCard label="Sessions" value={sessions.length} />
			<StatCard label="Total Time" value="{totalMinutes} min" />
			<StatCard label="Avg EVS" value={avgEvs != null ? avgEvs!.toFixed(0) : '—'} sub="out of 100" />
			<StatCard label="Best EVS" value={bestEvs != null ? bestEvs!.toFixed(0) : '—'} />
			<StatCard label="Avg Duration" value="{avgDuration} min" />
		</section>

		<div class="charts-grid">
			<Card>
				<div class="chart-panel">
					<h3>EVS Trend</h3>
					{#if evsData.length >= 2}
						<LineChart data={evsData} color="var(--accent-cyan)" yLabel="EVS" />
					{:else}
						<p class="no-data">Need at least 2 scored sessions for trend.</p>
					{/if}
				</div>
			</Card>

			<Card>
				<div class="chart-panel">
					<h3>Session Duration</h3>
					{#if durationData.length >= 2}
						<LineChart data={durationData} color="var(--accent-purple)" yLabel="min" />
					{:else}
						<p class="no-data">Need at least 2 sessions for trend.</p>
					{/if}
				</div>
			</Card>

			<Card>
				<div class="chart-panel">
					<h3>Protocols Used</h3>
					{#if protocolCounts.length > 0}
						<BarChart data={protocolCounts} defaultColor="var(--accent-cyan)" />
					{:else}
						<p class="no-data">No protocol data.</p>
					{/if}
				</div>
			</Card>

			<Card>
				<div class="chart-panel">
					<h3>Sessions by Day</h3>
					<BarChart data={weekdayCounts} defaultColor="var(--accent-purple)" />
				</div>
			</Card>
		</div>

		<section class="data-section">
			<h3>Data Management</h3>
			<div class="data-grid">
				{#if userData}
					<Card>
						<div class="data-panel">
							<span class="data-label">Data Summary</span>
							<div class="storage-stats">
								{#each Object.entries(userData).filter(([k]) => k !== 'user_id') as [key, val]}
									<div class="stat-row">
										<span>{key.replace(/_/g, ' ')}</span>
										<span class="val">{typeof val === 'number' ? val.toLocaleString() : val}</span>
									</div>
								{/each}
							</div>
						</div>
					</Card>
				{/if}

				<Card>
					<div class="data-panel">
						<span class="data-label">Export</span>
						<div class="export-actions">
							<Button variant="secondary" size="sm" onclick={exportData} loading={exporting}>Export Data</Button>
						</div>
					</div>
				</Card>
			</div>
		</section>
	{/if}
</div>
</TierGate>

<style>
	.page { max-width: 960px; }

	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 0.25rem; }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; margin-bottom: 1.5rem; }
	h3 { font-size: 0.9375rem; font-weight: 600; margin-bottom: 0.75rem; }

	.stats {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
		gap: 0.75rem;
		margin-bottom: 1.5rem;
	}

	.charts-grid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 1rem;
	}

	.chart-panel { padding: 1.25rem; }

	.empty {
		padding: 3rem;
		text-align: center;
		color: var(--text-muted);
		font-size: 0.875rem;
	}

	.no-data {
		color: var(--text-muted);
		font-size: 0.8125rem;
		text-align: center;
		padding: 2rem 0;
	}

	.center { display: flex; justify-content: center; padding: 3rem; }

	.data-section { margin-top: 2rem; }
	.data-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 0.75rem; }
	.data-panel { padding: 1rem; display: flex; flex-direction: column; gap: 0.5rem; }
	.data-label { font-size: 0.625rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); }
	.storage-stats { display: flex; flex-direction: column; gap: 0.375rem; }
	.stat-row { display: flex; justify-content: space-between; font-size: 0.8125rem; text-transform: capitalize; }
	.stat-row .val { font-weight: 600; font-family: monospace; }
	.export-actions { display: flex; gap: 0.5rem; }
	.cleanup-form { display: flex; flex-direction: column; gap: 0.5rem; }
	.cleanup-label { display: flex; align-items: center; gap: 0.5rem; font-size: 0.8125rem; }
	.cleanup-label select {
		padding: 0.25rem 0.5rem; border-radius: var(--radius-md);
		border: 1px solid var(--border); background: var(--bg-primary);
		color: var(--text-primary); font-size: 0.8125rem;
	}
	.cleanup-info { font-size: 0.8125rem; color: var(--text-secondary); margin: 0; }
	.cleanup-actions { display: flex; gap: 0.5rem; }

	@media (max-width: 768px) {
		.charts-grid { grid-template-columns: 1fr; }
		.stats { grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); }
		.data-grid { grid-template-columns: 1fr; }
	}
</style>
