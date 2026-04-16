<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Reports Page (CCW-parity: type picker, generate, schedules, submissions)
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
	{ href: '/app/research', label: 'Research' },
	{ href: '/app/studies', label: 'Studies' }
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
		{#if schedules.length > 0}
			<section>
				<h3>Scheduled Reports</h3>
				<div class="schedule-list">
					{#each schedules as sched}
						<Card>
							<div class="report-row">
								<strong>{sched.type ?? sched.name ?? 'Schedule'}</strong>
								<span class="report-date">{sched.frequency ?? sched.interval ?? '—'}</span>
								<Badge variant={sched.active ? 'success' : 'warning'}>{sched.active ? 'Active' : 'Paused'}</Badge>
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
