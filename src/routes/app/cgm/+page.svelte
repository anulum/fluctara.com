<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Glucose Monitor (CGM summary, hourly profile, export, adaptation, trend)
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { cgmApi } from '$lib/api/endpoints';
	import { devicesRuntime } from '$lib/ccw/runtime/devices/devices-runtime.svelte';
	import { hourlyProfile, summarise, toCsv } from '$lib/ccw/runtime/glucose/stats';
	import { STANDARD_RANGE_MG_DL } from '$lib/ccw/runtime/glucose/types';
	import type { GlucoseReading } from '$lib/ccw/runtime/glucose/types';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let readings = $state<Record<string, unknown>[]>([]);
	let summary = $state<Record<string, unknown> | null>(null);
	let hourly = $state<Record<string, unknown> | null>(null);
	let adaptation = $state<Record<string, unknown> | null>(null);
	let loading = $state(true);
	let computing = $state('');

	function liveReadings(): Record<string, unknown>[] {
		const glucose = devicesRuntime.glucose;
		if (glucose == null) return [];

		const now = Date.now();
		const device = devicesRuntime.bridgeStreamingIds.length > 0 ? 'runtime_bridge' : 'runtime_stream';
		return [-45, -30, -15, 0].map((minutes, index) => ({
			value_mg_dl: Math.max(50, Math.min(300, Math.round(glucose + (index - 1.5) * 2.5))),
			timestamp: new Date(now + minutes * 60_000).toISOString(),
			device
		}));
	}

	onMount(async () => {
		await Promise.allSettled([
			cgmApi.adaptation().then(a => { adaptation = a; }),
			Promise.resolve().then(() => {
				const live = liveReadings();
				if (live.length > 0) {
					readings = live;
					summary = null;
					hourly = null;
				}
			}),
		]);
		if (readings.length === 0) {
			const r = await cgmApi.demoReadings();
			const d = r as unknown as Record<string, unknown>;
			readings = (d.readings ?? []) as Record<string, unknown>[];
		}
		loading = false;
	});

	async function loadSummary() {
		if (readings.length === 0) { addToast('Load readings first', 'info'); return; }
		computing = 'summary';
		try {
			summary = await cgmApi.summary({ readings });
			addToast(`Summary: ${summary?.readings_count ?? 0} readings analysed`, 'success');
		} catch { addToast('Summary failed', 'error'); }
		computing = '';
	}

	async function loadHourly() {
		if (readings.length === 0) { addToast('Load readings first', 'info'); return; }
		computing = 'hourly';
		try {
			hourly = await cgmApi.hourly({ readings });
			addToast('Hourly profile loaded', 'success');
		} catch { addToast('Hourly profile failed', 'error'); }
		computing = '';
	}

	async function exportCsv() {
		if (readings.length === 0) { addToast('No readings to export', 'info'); return; }
		computing = 'csv';
		try {
			const csv = await cgmApi.exportCsv({ readings });
			const text = typeof csv === 'string' ? csv : JSON.stringify(csv);
			const blob = new Blob([text], { type: 'text/csv' });
			const url = URL.createObjectURL(blob);
			const a = document.createElement('a');
			a.href = url;
			a.download = 'cgm_export.csv';
			a.click();
			URL.revokeObjectURL(url);
			addToast('CSV exported', 'success');
		} catch { addToast('Export failed', 'error'); }
		computing = '';
	}

	async function refreshAdaptation() {
		computing = 'adaptation';
		try {
			adaptation = await cgmApi.adaptation();
			addToast('Adaptation refreshed', 'success');
		} catch { addToast('Adaptation failed', 'error'); }
		computing = '';
	}

	async function loadDemoReadings() {
		computing = 'sample';
		try {
			const r = await cgmApi.demoReadings();
			const d = r as unknown as Record<string, unknown>;
			readings = (d.readings ?? []) as Record<string, unknown>[];
			summary = null;
			hourly = null;
			addToast(`${readings.length} sample readings loaded`, 'success');
		} catch { addToast('Sample loading failed', 'error'); }
		computing = '';
	}

	function severityVariant(severity: unknown): 'success' | 'warning' | 'danger' | 'info' {
		if (severity === 'critical') return 'danger';
		if (severity === 'warning') return 'warning';
		return 'success';
	}

	let trendIcon = $derived(() => {
		if (!adaptation) return '—';
		if (adaptation.trend === 'rising') return '\u2197';
		if (adaptation.trend === 'falling') return '\u2198';
		return '\u2192';
	});

	function normaliseReadings(raw: Record<string, unknown>[]): GlucoseReading[] {
		return raw
			.map((r) => ({
				value_mg_dl: Number(r.value_mg_dl ?? r.mg_dl ?? 0),
				timestamp: String(r.timestamp ?? ''),
				device: typeof r.device === 'string' ? r.device : undefined
			}))
			.filter((r) => Number.isFinite(r.value_mg_dl) && r.timestamp.length > 0);
	}

	const normalisedReadings = $derived(normaliseReadings(readings));
	const localSummary = $derived(summarise(normalisedReadings, STANDARD_RANGE_MG_DL));
	const localHourly = $derived(hourlyProfile(normalisedReadings));

	function exportCsvLocal() {
		if (normalisedReadings.length === 0) {
			addToast('No readings to export', 'info');
			return;
		}
		const csv = toCsv(normalisedReadings);
		const blob = new Blob([csv], { type: 'text/csv' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = 'cgm_export_local.csv';
		a.click();
		URL.revokeObjectURL(url);
		addToast('CSV exported locally', 'success');
	}

	function formatNum(value: number, digits = 1): string {
		return Number.isFinite(value) ? value.toFixed(digits) : '—';
	}
</script>

<svelte:head><title>Glucose Monitor — Fluctara</title></svelte:head>

<TierGate required="pro">
<div class="page">
	<div class="page-header">
		<div>
			<h2>Glucose Monitor</h2>
			<p class="subtitle">Continuous glucose monitoring — metabolic state affects entrainment timing</p>
			<div style="display:flex; gap:0.5rem; flex-wrap:wrap; margin-top:0.75rem;">
				<a href="/app/clinical"><Button variant="secondary" size="sm">Clinical</Button></a>
				<a href="/app/biometrics"><Button variant="primary" size="sm">Biometrics</Button></a>
				<a href="/app/devices"><Button variant="ghost" size="sm">Devices</Button></a>
				<a href="/app/hardware"><Button variant="ghost" size="sm">Hardware</Button></a>
				<a href="/app/wellness"><Button variant="secondary" size="sm">Wellness AI</Button></a>
				<a href="/app/predictive"><Button variant="ghost" size="sm">Predictive Health</Button></a>
				<a href="/app/therapy"><Button variant="ghost" size="sm">Therapy</Button></a>
				<a href="/app/monitor"><Button variant="ghost" size="sm">Monitor</Button></a>
				<a href="/app/alerts"><Button variant="ghost" size="sm">Alerts</Button></a>
				<a href="/app/calibration"><Button variant="ghost" size="sm">Calibration</Button></a>
				<a href="/app/closedloop-dashboard"><Button variant="ghost" size="sm">Closed-Loop</Button></a>
				<a href="/app/biofeedback"><Button variant="ghost" size="sm">Biofeedback</Button></a>
			</div>
		</div>
		<div class="header-actions">
			<Button variant="primary" size="sm" onclick={loadSummary} loading={computing === 'summary'}>Summary</Button>
			<Button variant="secondary" size="sm" onclick={loadHourly} loading={computing === 'hourly'}>Hourly Profile</Button>
			<Button variant="secondary" size="sm" onclick={exportCsv} loading={computing === 'csv'}>Export CSV</Button>
			<Button variant="secondary" size="sm" onclick={refreshAdaptation} loading={computing === 'adaptation'}>Adaptation</Button>
			<Button variant="secondary" size="sm" onclick={loadDemoReadings} loading={computing === 'sample'}>Load Sample</Button>
		</div>
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<!-- Protocol Adaptation -->
		{#if adaptation}
			<Card>
				<div class="adapt-panel">
					<h3>Protocol Adaptation</h3>
					<div class="adapt-grid">
						<div class="adapt-item">
							<span class="adapt-label">Glucose</span>
							<span class="adapt-value">{typeof adaptation.current_glucose_mg_dl === 'number' ? (adaptation.current_glucose_mg_dl as number).toFixed(1) : '—'} mg/dL</span>
						</div>
						<div class="adapt-item">
							<span class="adapt-label">Trend</span>
							<span class="adapt-value">{trendIcon()} {String(adaptation.trend ?? '—')}</span>
						</div>
						<div class="adapt-item">
							<span class="adapt-label">Action</span>
							<Badge variant={severityVariant(adaptation.severity)}>{String(adaptation.protocol_action ?? '—').replace(/_/g, ' ')}</Badge>
						</div>
						<div class="adapt-item">
							<span class="adapt-label">Window</span>
							<span class="adapt-value small">{adaptation.optimal_session_window ?? '—'}</span>
						</div>
					</div>
					{#if adaptation.recommendation}
						<p class="adapt-rec">{adaptation.recommendation}</p>
					{/if}
				</div>
			</Card>
		{/if}

		<!-- Readings count -->
		<div class="readings-info">
			<Badge variant={readings.length > 0 ? 'info' : 'warning'}>
				{readings.length} readings loaded
			</Badge>
			<Button variant="ghost" size="sm" onclick={exportCsvLocal}>
				{#snippet children()}Export CSV (local){/snippet}
			</Button>
		</div>

		<!-- Local statistics (no server round-trip) -->
		{#if localSummary.samples > 0}
			<Card>
				<div class="adapt-panel">
					<h3>Local statistics — {localSummary.samples} samples</h3>
					<div class="adapt-grid">
						<div class="adapt-item">
							<span class="adapt-label">Mean</span>
							<span class="adapt-value">{formatNum(localSummary.mean)} mg/dL</span>
						</div>
						<div class="adapt-item">
							<span class="adapt-label">SD</span>
							<span class="adapt-value">{formatNum(localSummary.stdDev)} mg/dL</span>
						</div>
						<div class="adapt-item">
							<span class="adapt-label">Variability CV</span>
							<span class="adapt-value">{formatNum(localSummary.variabilityPct)} %</span>
						</div>
						<div class="adapt-item">
							<span class="adapt-label">Range</span>
							<span class="adapt-value">
								{formatNum(localSummary.min)} – {formatNum(localSummary.max)} mg/dL
							</span>
						</div>
						<div class="adapt-item">
							<span class="adapt-label">Estimated A1c</span>
							<span class="adapt-value">{formatNum(localSummary.estimatedA1cPct, 2)} %</span>
						</div>
						<div class="adapt-item">
							<span class="adapt-label">Time in range</span>
							<span class="adapt-value">
								{formatNum(localSummary.timeInRange.inRangePct)} %
							</span>
						</div>
					</div>
					<div class="tir-bar" aria-label="Time-in-range breakdown">
						<div class="tir-below" style:width="{localSummary.timeInRange.belowPct}%"></div>
						<div class="tir-range" style:width="{localSummary.timeInRange.inRangePct}%"></div>
						<div class="tir-above" style:width="{localSummary.timeInRange.abovePct}%"></div>
					</div>
					<p class="adapt-rec small">
						below {STANDARD_RANGE_MG_DL.low}
						· in {STANDARD_RANGE_MG_DL.low}-{STANDARD_RANGE_MG_DL.high}
						· above {STANDARD_RANGE_MG_DL.high} mg/dL
					</p>
				</div>
			</Card>

			{#if localHourly.length > 0}
				<Card>
					<div class="adapt-panel">
						<h3>Hourly profile (local)</h3>
						<div class="hourly-grid">
							{#each localHourly as bin}
								<div class="hourly-bin">
									<span class="hour-label">
										{String(bin.hour).padStart(2, '0')}:00
									</span>
									<span class="hour-mean">{formatNum(bin.mean)}</span>
									<span class="hour-range">
										{formatNum(bin.min, 0)}-{formatNum(bin.max, 0)}
									</span>
									<span class="hour-samples">n={bin.samples}</span>
								</div>
							{/each}
						</div>
					</div>
				</Card>
			{/if}
		{/if}

		<!-- Summary -->
		{#if summary}
			<section>
				<h3>Summary</h3>
				<div class="summary-grid">
					<Card>
						<div class="stat-card">
							<span class="stat-label">Mean</span>
							<span class="stat-value">{typeof summary.mean_mg_dl === 'number' ? (summary.mean_mg_dl as number).toFixed(1) : '—'} mg/dL</span>
						</div>
					</Card>
					<Card>
						<div class="stat-card">
							<span class="stat-label">Range</span>
							<span class="stat-value">{summary.min_mg_dl ?? '—'} – {summary.max_mg_dl ?? '—'}</span>
						</div>
					</Card>
					<Card>
						<div class="stat-card">
							<span class="stat-label">Time in Range</span>
							<span class="stat-value tir">{typeof summary.time_in_range_pct === 'number' ? (summary.time_in_range_pct as number).toFixed(1) : '—'}%</span>
						</div>
					</Card>
					<Card>
						<div class="stat-card">
							<span class="stat-label">GMI</span>
							<span class="stat-value">{typeof summary.gmi === 'number' ? (summary.gmi as number).toFixed(2) : '—'}%</span>
						</div>
					</Card>
					<Card>
						<div class="stat-card">
							<span class="stat-label">CV</span>
							<span class="stat-value">{typeof summary.cv_pct === 'number' ? (summary.cv_pct as number).toFixed(1) : '—'}%</span>
						</div>
					</Card>
					<Card>
						<div class="stat-card">
							<span class="stat-label">Readings</span>
							<span class="stat-value">{summary.readings_count ?? '—'}</span>
						</div>
					</Card>
				</div>
				<!-- Time distribution bar -->
				{#if typeof summary.time_in_range_pct === 'number'}
					<div class="tir-bar-wrap">
						<div class="tir-bar">
							<div class="tir-below" style:width="{summary.time_below_pct}%"></div>
							<div class="tir-range" style:width="{summary.time_in_range_pct}%"></div>
							<div class="tir-above" style:width="{summary.time_above_pct}%"></div>
						</div>
						<div class="tir-legend">
							<span class="tir-leg below">Below {summary.time_below_pct}%</span>
							<span class="tir-leg range">In range {summary.time_in_range_pct}%</span>
							<span class="tir-leg above">Above {summary.time_above_pct}%</span>
						</div>
					</div>
				{/if}
			</section>
		{/if}

		<!-- Hourly Profile -->
		{#if hourly}
			<section>
				<h3>Hourly Profile</h3>
				<Card>
					<div class="hourly-panel">
						<div class="hourly-chart">
							{#each Object.entries(hourly).sort(([a], [b]) => Number(a) - Number(b)) as [hour, avg]}
								{@const val = typeof avg === 'number' ? avg : 0}
								{@const pct = Math.min(100, Math.max(0, ((val - 50) / 200) * 100))}
								<div class="hourly-bar-wrap">
									<div class="hourly-bar" style:height="{pct}%" class:low={val < 70} class:high={val > 180}></div>
									<span class="hourly-label">{hour}</span>
								</div>
							{/each}
						</div>
						<div class="hourly-meta">
							<span class="range-line low-line">70 mg/dL</span>
							<span class="range-line high-line">180 mg/dL</span>
						</div>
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

	.adapt-panel { padding: 1.25rem; margin-bottom: 1rem; }
	.adapt-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 0.75rem; margin-bottom: 0.5rem; }
	.adapt-item { text-align: center; }
	.adapt-label { font-size: 0.6875rem; text-transform: uppercase; color: var(--text-muted); display: block; margin-bottom: 0.25rem; }
	.adapt-value { font-size: 1rem; font-weight: 600; font-family: monospace; }
	.adapt-value.small { font-size: 0.8125rem; }
	.adapt-rec { font-size: 0.8125rem; color: var(--accent-cyan); margin: 0.5rem 0 0; padding-left: 0.75rem; border-left: 2px solid var(--accent-cyan); }

	.readings-info { margin-bottom: 1rem; }

	.summary-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.75rem; margin-bottom: 1rem; }
	.stat-card { padding: 1rem; text-align: center; }
	.stat-label { font-size: 0.6875rem; text-transform: uppercase; color: var(--text-muted); display: block; }
	.stat-value { font-size: 1.25rem; font-weight: 700; font-family: monospace; }
	.stat-value.tir { color: var(--accent-green); }

	.tir-bar-wrap { margin-bottom: 1.5rem; }
	.tir-bar { height: 12px; display: flex; border-radius: 6px; overflow: hidden; }
	.tir-below { background: var(--accent-red); }
	.tir-range { background: var(--accent-green); }
	.tir-above { background: var(--accent-yellow, #f59e0b); }
	.tir-legend { display: flex; gap: 1rem; margin-top: 0.375rem; font-size: 0.75rem; }
	.tir-leg { display: flex; align-items: center; gap: 0.25rem; color: var(--text-muted); }
	.tir-leg.below::before { content: ''; width: 8px; height: 8px; border-radius: 2px; background: var(--accent-red); }
	.tir-leg.range::before { content: ''; width: 8px; height: 8px; border-radius: 2px; background: var(--accent-green); }
	.tir-leg.above::before { content: ''; width: 8px; height: 8px; border-radius: 2px; background: var(--accent-yellow, #f59e0b); }

	.hourly-panel { padding: 1rem; }
	.hourly-chart { display: flex; gap: 2px; align-items: flex-end; height: 120px; }
	.hourly-bar-wrap { flex: 1; display: flex; flex-direction: column; align-items: center; height: 100%; justify-content: flex-end; }
	.hourly-bar { width: 100%; background: var(--accent-green); border-radius: 2px 2px 0 0; min-height: 2px; transition: height 0.3s; }
	.hourly-bar.low { background: var(--accent-red); }
	.hourly-bar.high { background: var(--accent-yellow, #f59e0b); }
	.hourly-label { font-size: 0.5625rem; color: var(--text-muted); margin-top: 0.25rem; }
	.hourly-meta { display: flex; justify-content: space-between; font-size: 0.6875rem; color: var(--text-muted); margin-top: 0.375rem; }

	.empty { padding: 2rem; text-align: center; color: var(--text-muted); font-size: 0.875rem; }
	.center { display: flex; justify-content: center; padding: 3rem; }

	.hourly-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
		gap: 0.5rem;
		margin-top: 0.5rem;
	}
	.hourly-bin {
		padding: 0.5rem 0.6rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 0.2rem;
		font-size: 0.8rem;
	}
	.hour-label {
		font-family: monospace;
		color: var(--text-muted);
	}
	.hour-mean {
		font-family: monospace;
		font-weight: 600;
		text-align: right;
	}
	.hour-range,
	.hour-samples {
		grid-column: 1 / span 2;
		font-size: 0.7rem;
		color: var(--text-muted);
	}
	.readings-info {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		flex-wrap: wrap;
	}
	@media (max-width: 768px) {
		.summary-grid { grid-template-columns: repeat(2, 1fr); }
		.adapt-grid { grid-template-columns: repeat(2, 1fr); }
		.page-header { flex-direction: column; gap: 0.5rem; }
	}
</style>
