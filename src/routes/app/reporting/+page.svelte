<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Reports Page (type picker, generate, schedules, submissions)
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { reportingApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import { researchFamilyLinks } from '$lib/ccw/core/navigation/families';
	import {
		classifySchedule,
		normaliseReport,
		reportsToCsv,
		summariseReports
	} from '$lib/ccw/runtime/report-digest/digest';
	import type { ReportRecord } from '$lib/ccw/runtime/report-digest/types';

	let types = $state<Record<string, unknown>[]>([]);
	let reports = $state<Record<string, unknown>[]>([]);
	let schedules = $state<Record<string, unknown>[]>([]);
	let dashboard = $state<Record<string, unknown> | null>(null);
	let generatedReport = $state<Record<string, unknown> | null>(null);
	let loading = $state(true);
	let generating = $state(false);
	let selectedType = $state('');
	const relatedSurfaces = [
		{ href: '/app/analytics', label: 'Analytics' },
		{ href: '/app/profile', label: 'Profile' },
		{ href: '/app/personalization', label: 'Personalisation' },
		{ href: '/app/smart', label: 'Smart' },
		{ href: '/app/ai', label: 'AI Coach' },
		{ href: '/app/wellness', label: 'Wellness AI' },
		...researchFamilyLinks
	] as const;

	onMount(async () => {
		await Promise.allSettled([
			reportingApi.types().then(t => {
				const d = t as unknown as Record<string, unknown>;
				types = (d.types ?? t) as Record<string, unknown>[];
				if (types.length > 0) selectedType = String(types[0].id ?? types[0].name ?? types[0]);
			}),
			reportingApi.reports().then(r => {
				const d = r as unknown as Record<string, unknown>;
				reports = (d.reports ?? r) as Record<string, unknown>[];
			}),
			reportingApi.schedules().then(s => {
				const d = s as unknown as Record<string, unknown>;
				schedules = (d.schedules ?? s) as Record<string, unknown>[];
			}),
			reportingApi.dashboard().then(d => { dashboard = d; }),
		]);
		loading = false;
	});

	async function generateReport() {
		if (!selectedType) { addToast('Select a report type', 'error'); return; }
		generating = true;
		try {
			generatedReport = await reportingApi.report(selectedType);
			addToast('Report generated', 'success');
			const r = await reportingApi.reports();
			const d = r as unknown as Record<string, unknown>;
			reports = (d.reports ?? r) as Record<string, unknown>[];
		} catch { addToast('Generation failed', 'error'); }
		generating = false;
	}

	let normalisedReports = $derived.by(() => {
		const out: ReportRecord[] = [];
		for (const raw of reports) {
			const n = normaliseReport(raw);
			if (n) out.push(n);
		}
		return out;
	});

	let reportDigest = $derived(summariseReports(normalisedReports));
	let classifiedSchedules = $derived(
		schedules.map((s) =>
			classifySchedule({
				id: typeof s.id === 'string' ? s.id : typeof s.schedule_id === 'string' ? s.schedule_id : 'schedule',
				type: typeof s.type === 'string' ? s.type : typeof s.name === 'string' ? s.name : undefined,
				frequency:
					typeof s.frequency === 'string'
						? s.frequency
						: typeof s.interval === 'string'
							? s.interval
							: undefined,
				active: s.active === true
			})
		)
	);

	function downloadCsv() {
		if (normalisedReports.length === 0) {
			addToast('No reports to export', 'info');
			return;
		}
		const csv = reportsToCsv(normalisedReports);
		const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = `fluctara-reports-${new Date().toISOString().slice(0, 10)}.csv`;
		document.body.appendChild(a);
		a.click();
		document.body.removeChild(a);
		URL.revokeObjectURL(url);
		addToast(`Exported ${normalisedReports.length} reports`, 'success');
	}
</script>

<svelte:head><title>Reports — Fluctara</title></svelte:head>

<TierGate required="pro">
<div class="page">
	<h2>Reports</h2>
	<p class="subtitle">Generate clinical, progress, and compliance reports</p>
	<div class="quick-links">
		<a href="/app/export"><Button variant="secondary">Open Export</Button></a>
		{#each relatedSurfaces as surface}
			<a href={surface.href}><Button variant="ghost">Open {surface.label}</Button></a>
		{/each}
		<a href="/app/sessions"><Button variant="ghost">Open Sessions</Button></a>
		<a href="/app/settings"><Button variant="ghost">Open Settings</Button></a>
		<a href="/app/billing"><Button variant="ghost">Open Billing</Button></a>
	</div>
	<div class="top-actions">
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<!-- Dashboard summary -->
		{#if dashboard}
			<div class="dash-row">
				{#each Object.entries(dashboard).filter(([k]) => !k.startsWith('_')).slice(0, 4) as [key, val]}
					<Card>
						<div class="dash-stat">
							<span class="dash-label">{key.replace(/_/g, ' ')}</span>
							<span class="dash-val">{typeof val === 'number' ? val : String(val)}</span>
						</div>
					</Card>
				{/each}
			</div>
		{/if}

		<!-- Local digest -->
		{#if reportDigest.total > 0}
			<section>
				<div class="section-head">
					<h3>Report Digest</h3>
					<Button variant="secondary" size="sm" onclick={downloadCsv}>Export CSV</Button>
				</div>
				<div class="digest-row">
					<Card>
						<div class="digest-stat">
							<span class="dash-label">Total</span>
							<span class="dash-val">{reportDigest.total}</span>
						</div>
					</Card>
					<Card>
						<div class="digest-stat">
							<span class="dash-label">Completion rate</span>
							<span class="dash-val">{(reportDigest.completionRate * 100).toFixed(0)}%</span>
						</div>
					</Card>
					<Card>
						<div class="digest-stat">
							<span class="dash-label">Avg age</span>
							<span class="dash-val">{reportDigest.avgAgeDays.toFixed(1)} d</span>
						</div>
					</Card>
					<Card>
						<div class="digest-stat">
							<span class="dash-label">Stale</span>
							<span class="dash-val" class:warn={reportDigest.staleCount > 0}>{reportDigest.staleCount}</span>
						</div>
					</Card>
				</div>

				<div class="status-chips">
					{#each Object.entries(reportDigest.byStatus) as [status, count]}
						{#if count > 0}
							<span class="status-chip status-{status}">{status.replace(/_/g, ' ')}: {count}</span>
						{/if}
					{/each}
				</div>

				{#if reportDigest.byType.length > 0}
					<ul class="type-list">
						{#each reportDigest.byType.slice(0, 6) as t}
							<li>
								<strong>{t.type}</strong>
								<span class="type-meta">{t.count} · {t.completeCount} complete</span>
							</li>
						{/each}
					</ul>
				{/if}
			</section>
		{/if}

		<!-- Generate -->
		<section>
			<h3>Generate Report</h3>
			<div class="gen-row">
				<select bind:value={selectedType} class="type-select">
					{#each types as t}
						<option value={String(t.id ?? t.name ?? t)}>{String(t.name ?? t.id ?? t)}</option>
					{/each}
				</select>
				<Button variant="primary" size="sm" onclick={generateReport} loading={generating}>Generate</Button>
			</div>
		</section>

		<!-- Generated report detail -->
		{#if generatedReport}
			<section>
				<h3>Generated Report</h3>
				<Card>
					<div class="gen-detail">
						{#each Object.entries(generatedReport).filter(([k]) => !k.startsWith('_')).slice(0, 10) as [key, val]}
							<div class="report-kv">
								<span class="report-key">{key.replace(/_/g, ' ')}</span>
								<span class="report-val">{typeof val === 'number' ? (val as number).toFixed(2) : typeof val === 'object' ? JSON.stringify(val).slice(0, 80) : String(val)}</span>
							</div>
						{/each}
					</div>
				</Card>
			</section>
		{/if}

		<!-- Recent reports -->
		<section>
			<h3>Recent Reports</h3>
			{#if reports.length > 0}
				<div class="report-list">
					{#each reports.slice(0, 10) as report}
						<Card>
							<div class="report-row">
								<strong>{report.type ?? report.name ?? report.report_id ?? 'Report'}</strong>
								<span class="report-date">{report.created_at ? new Date(String(report.created_at)).toLocaleDateString() : '—'}</span>
								<Badge variant={report.status === 'complete' ? 'success' : 'info'}>{String(report.status ?? 'pending')}</Badge>
							</div>
						</Card>
					{/each}
				</div>
			{:else}
				<Card><div class="empty">No reports yet. Generate one above.</div></Card>
			{/if}
		</section>

		<!-- Schedules -->
		{#if classifiedSchedules.length > 0}
			<section>
				<h3>Scheduled Reports</h3>
				<div class="schedule-list">
					{#each classifiedSchedules as sched}
						<Card>
							<div class="report-row">
								<strong>{sched.type ?? 'Schedule'}</strong>
								<Badge variant={sched.valid ? 'info' : 'warning'}>{sched.period}</Badge>
								<span class="report-date">
									{#if sched.periodMinutes > 0}
										every {sched.periodMinutes < 60 ? `${sched.periodMinutes} min` : sched.periodMinutes < 1440 ? `${sched.periodMinutes / 60} h` : `${sched.periodMinutes / 1440} d`}
									{:else}
										—
									{/if}
								</span>
								<Badge variant={sched.active ? 'success' : 'warning'}>{sched.active ? 'Active' : 'Paused'}</Badge>
							</div>
							{#if sched.warning}
								<p class="schedule-warn">{sched.warning}</p>
							{/if}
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
	.quick-links { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 1rem; }
	.top-actions { display: flex; gap: 0.5rem; flex-wrap: wrap; margin-bottom: 1.25rem; }
	section { margin-bottom: 2rem; }

	.dash-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 0.75rem; margin-bottom: 1.5rem; }
	.dash-stat { padding: 1rem; text-align: center; }
	.dash-label { font-size: 0.6875rem; text-transform: uppercase; color: var(--text-muted); display: block; }
	.dash-val { font-size: 1.25rem; font-weight: 700; }

	.gen-row { display: flex; gap: 0.5rem; align-items: center; }
	.type-select {
		padding: 0.375rem 0.75rem; border: 1px solid var(--border); border-radius: var(--radius-md);
		background: var(--bg-primary); color: var(--text-primary); font-size: 0.875rem; min-width: 200px;
	}

	.report-list, .schedule-list { display: flex; flex-direction: column; gap: 0.5rem; }
	.report-row { padding: 0.75rem; display: flex; align-items: center; gap: 0.75rem; }
	.report-row strong { flex: 1; text-transform: capitalize; font-size: 0.875rem; }
	.report-date { font-size: 0.75rem; color: var(--text-muted); font-family: monospace; }

	/* Local digest */
	.section-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.75rem; }
	.section-head h3 { margin: 0; }
	.digest-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 0.6rem; margin-bottom: 0.85rem; }
	.digest-stat { padding: 0.85rem 1rem; text-align: center; display: flex; flex-direction: column; gap: 0.2rem; }
	.digest-stat .warn { color: #fcd34d; }
	.status-chips { display: flex; flex-wrap: wrap; gap: 0.4rem; margin-bottom: 0.85rem; }
	.status-chip { font-size: 0.72rem; font-family: monospace; font-weight: 600; padding: 0.18rem 0.55rem; border-radius: 999px; background: var(--bg-card); border: 1px solid var(--border); color: var(--text-secondary); }
	.status-chip.status-complete { color: #86efac; border-color: rgba(34, 197, 94, 0.35); }
	.status-chip.status-failed { color: #fca5a5; border-color: rgba(239, 68, 68, 0.35); }
	.status-chip.status-pending { color: #fcd34d; border-color: rgba(245, 158, 11, 0.35); }
	.status-chip.status-in_progress { color: #67e8f9; border-color: rgba(6, 182, 212, 0.35); }
	.type-list { list-style: none; padding: 0; margin: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 0.4rem; }
	.type-list li { display: flex; justify-content: space-between; font-size: 0.8rem; padding: 0.45rem 0.65rem; background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius-sm); }
	.type-list strong { text-transform: capitalize; }
	.type-meta { font-family: monospace; color: var(--text-muted); }
	.schedule-warn { font-size: 0.72rem; color: #fcd34d; margin: 0.4rem 0 0 0; padding: 0 0.75rem; font-style: italic; }

	.gen-detail { padding: 1rem; display: flex; flex-direction: column; gap: 0.375rem; }
	.report-kv { display: flex; justify-content: space-between; font-size: 0.8125rem; text-transform: capitalize; }
	.report-key { color: var(--text-muted); }
	.report-val { font-weight: 600; font-family: monospace; max-width: 300px; overflow: hidden; text-overflow: ellipsis; }
	.empty { padding: 2rem; text-align: center; color: var(--text-muted); font-size: 0.875rem; }
	.center { display: flex; justify-content: center; padding: 3rem; }

	@media (max-width: 768px) {
		.quick-links { justify-content: flex-start; }
	}
</style>
