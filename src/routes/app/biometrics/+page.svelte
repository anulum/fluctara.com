<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Biometrics Page
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import type { Session } from '$lib/types/api';
	import { biometricsApi, sessionsApi } from '$lib/api/endpoints';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import MetricTile from '$lib/components/biometrics/MetricTile.svelte';
	import BandChart from '$lib/components/biometrics/BandChart.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let loading = $state(true);
	let hrvData = $state<Record<string, unknown> | null>(null);
	let sessions = $state<Session[]>([]);
	let bands = $state([
		{ name: 'Delta', value: 0, color: '#6366f1' },
		{ name: 'Theta', value: 0, color: '#8b5cf6' },
		{ name: 'Alpha', value: 0, color: '#3b82f6' },
		{ name: 'Beta', value: 0, color: '#f59e0b' },
		{ name: 'Gamma', value: 0, color: '#ef4444' }
	]);

	let avgEvs = $derived(() => {
		const scored = sessions.filter((s) => s.evs_avg != null);
		if (!scored.length) return null;
		return scored.reduce((a, s) => a + s.evs_avg!, 0) / scored.length;
	});

	let totalSessions = $derived(sessions.length);

	let rmssd = $derived(
		hrvData && typeof hrvData.rmssd === 'number' ? hrvData.rmssd : null
	);
	let sdnn = $derived(
		hrvData && typeof hrvData.sdnn === 'number' ? hrvData.sdnn : null
	);
	let meanHr = $derived(
		hrvData && typeof hrvData.mean_hr === 'number' ? hrvData.mean_hr : null
	);
	let lfHf = $derived(
		hrvData && typeof hrvData.lf_hf_ratio === 'number' ? hrvData.lf_hf_ratio : null
	);

	function statusFor(val: number | null, low: number, high: number): 'good' | 'neutral' | 'warn' | 'alert' {
		if (val == null) return 'neutral';
		if (val >= low && val <= high) return 'good';
		return 'neutral';
	}

	onMount(async () => {
		const results = await Promise.allSettled([
			biometricsApi.analyzeHrv(),
			sessionsApi.list(50)
		]);

		if (results[0].status === 'fulfilled') {
			hrvData = results[0].value;
		}
		if (results[1].status === 'fulfilled') {
			sessions = results[1].value;
		}

		loading = false;
	});
</script>

<svelte:head>
	<title>Biometrics — Fluctara</title>
</svelte:head>

<TierGate required="premium">
<div class="page">
	<h2>Biometric Dashboard</h2>
	<p class="subtitle">Physiological metrics and session trends</p>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<section class="metrics" aria-label="Current biometric readings">
			<MetricTile
				label="Heart Rate"
				value={meanHr != null ? Math.round(meanHr) : '—'}
				unit={meanHr != null ? 'bpm' : ''}
				status={statusFor(meanHr, 50, 100)}
				trend="stable"
			/>
			<MetricTile
				label="HRV (RMSSD)"
				value={rmssd != null ? rmssd.toFixed(1) : '—'}
				unit={rmssd != null ? 'ms' : ''}
				status={statusFor(rmssd, 20, 100)}
				trend="stable"
			/>
			<MetricTile
				label="LF/HF Ratio"
				value={lfHf != null ? lfHf.toFixed(2) : '—'}
				status={statusFor(lfHf, 0.5, 2.5)}
				trend="stable"
			/>
			<MetricTile
				label="SDNN"
				value={sdnn != null ? sdnn.toFixed(1) : '—'}
				unit={sdnn != null ? 'ms' : ''}
				status={statusFor(sdnn, 30, 120)}
				trend="stable"
			/>
			<MetricTile
				label="Avg EVS"
				value={avgEvs() != null ? avgEvs()!.toFixed(0) : '—'}
				unit={avgEvs() != null ? '/100' : ''}
				status={statusFor(avgEvs(), 40, 100)}
				trend="stable"
			/>
			<MetricTile
				label="Sessions"
				value={totalSessions}
				status="neutral"
				trend="stable"
			/>
		</section>

		<div class="panels">
			<Card>
				<div class="panel-inner">
					<h3>EEG Band Power</h3>
					<BandChart {bands} />
					{#if !hrvData}
						<p class="empty-state">Connect a device or run a session to see live EEG data.</p>
					{/if}
				</div>
			</Card>

			<Card>
				<div class="panel-inner">
					<h3>Session Trends</h3>
					{#if sessions.length > 0}
						<div class="trend-list" role="list" aria-label="Recent session trends">
							<div class="trend-item" role="listitem">
								<span class="trend-label">Avg EVS</span>
								<span class="trend-value" class:good={avgEvs() != null && avgEvs()! >= 40}>
									{avgEvs() != null ? avgEvs()!.toFixed(1) : '—'}
								</span>
							</div>
							<div class="trend-item" role="listitem">
								<span class="trend-label">Total Sessions</span>
								<span class="trend-value">{totalSessions}</span>
							</div>
							<div class="trend-item" role="listitem">
								<span class="trend-label">Total Time</span>
								<span class="trend-value">
									{Math.round(sessions.reduce((a, s) => a + s.duration_s, 0) / 60)} min
								</span>
							</div>
							<div class="trend-item" role="listitem">
								<span class="trend-label">Best EVS</span>
								<span class="trend-value good">
									{sessions.some((s) => s.evs_peak != null)
										? Math.max(...sessions.filter((s) => s.evs_peak != null).map((s) => s.evs_peak!)).toFixed(0)
										: '—'}
								</span>
							</div>
						</div>
					{:else}
						<p class="empty-state">Complete a session to see trends.</p>
					{/if}
				</div>
			</Card>
		</div>

		<Card>
			<div class="panel-inner">
				<h3>Connected Devices</h3>
				<p class="empty-state">No devices connected. Pair a wearable in Settings to see live data.</p>
			</div>
		</Card>
	{/if}
</div>
</TierGate>

<style>
	.page { max-width: 960px; }

	h2 {
		font-size: 1.375rem;
		font-weight: 600;
		margin-bottom: 0.25rem;
	}

	.subtitle {
		color: var(--text-secondary);
		font-size: 0.875rem;
		margin-bottom: 1.5rem;
	}

	h3 {
		font-size: 1rem;
		font-weight: 600;
		margin-bottom: 1rem;
	}

	.metrics {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
		gap: 0.75rem;
		margin-bottom: 1.5rem;
	}

	.panels {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 1rem;
		margin-bottom: 1rem;
	}

	.panel-inner { padding: 1.25rem; }

	.trend-list {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}

	.trend-item {
		display: flex;
		align-items: center;
		gap: 0.75rem;
	}

	.trend-label {
		font-size: 0.8125rem;
		color: var(--text-secondary);
		flex: 1;
	}

	.trend-value {
		font-size: 0.875rem;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}

	.trend-value.good { color: var(--accent-green); }

	.empty-state {
		color: var(--text-muted);
		font-size: 0.875rem;
		padding: 1.5rem 0;
		text-align: center;
	}

	@media (max-width: 768px) {
		.panels { grid-template-columns: 1fr; }
		.metrics { grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); }
	}

	@media (max-width: 480px) {
		.metrics { grid-template-columns: 1fr 1fr; }
	}
</style>
