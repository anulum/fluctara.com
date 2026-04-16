<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Research Page (CCW-parity: study management, export, statistics)
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { browser } from '$app/environment';
	import { researchApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let studies = $state<Record<string, unknown>[]>([]);
	let templates = $state<Record<string, unknown>[]>([]);
let dashboardData = $state<Record<string, unknown> | null>(null);
let loading = $state(true);
let selectedStudy = $state<Record<string, unknown> | null>(null);
let statistics = $state<Record<string, unknown> | null>(null);
let exporting = $state(false);
let exportFormat = $state<'json' | 'csv'>('json');
let exportGranularity = $state<'raw' | '1s' | '10s' | '1m' | 'session'>('10s');
let exportIncludeRaw = $state(false);
let exportIncludeDemographics = $state(false);
let exportManifest = $state<Record<string, unknown> | null>(null);
const relatedSurfaces = [
	{ href: '/app/studies', label: 'Studies' },
	{ href: '/app/research-collab', label: 'Research Collab' },
	{ href: '/app/reporting', label: 'Reporting' },
	{ href: '/app/export', label: 'Export' },
	{ href: '/app/sessions', label: 'Sessions' },
	{ href: '/app/community', label: 'Community' },
	{ href: '/app/enterprise', label: 'Enterprise' },
	{ href: '/app/gamification', label: 'Gamification' },
	{ href: '/app/education', label: 'Learn' },
	{ href: '/app/discoveries', label: 'Discoveries' },
	{ href: '/app/favorites', label: 'Favorites' },
	{ href: '/app/cloud', label: 'Cloud Suite' }
] as const;

const exportFormats: Array<{ id: 'json' | 'csv'; label: string; note: string }> = [
	{ id: 'json', label: 'JSON', note: 'Structured manifest and summary payload' },
	{ id: 'csv', label: 'CSV', note: 'Tabular export payload' }
];

const exportGranularities: Array<{ id: 'raw' | '1s' | '10s' | '1m' | 'session'; label: string }> = [
	{ id: 'raw', label: 'Raw' },
	{ id: '1s', label: '1 second' },
	{ id: '10s', label: '10 seconds' },
	{ id: '1m', label: '1 minute' },
	{ id: 'session', label: 'Session summary' }
];

function download(filename: string, content: string, mime = 'application/json') {
	if (!browser) return;
	const blob = new Blob([content], { type: mime });
	const url = URL.createObjectURL(blob);
	const anchor = document.createElement('a');
	anchor.href = url;
	anchor.download = filename;
	anchor.click();
	URL.revokeObjectURL(url);
}

	onMount(async () => {
		await Promise.allSettled([
			researchApi.studies().then(s => {
				const d = s as unknown as Record<string, unknown>;
				studies = (d.studies ?? s) as Record<string, unknown>[];
			}),
			researchApi.templates().then(t => {
				const d = t as unknown as Record<string, unknown>;
				templates = (d.templates ?? t) as Record<string, unknown>[];
			}),
			researchApi.dashboard().then(d => { dashboardData = d; }),
		]);
		loading = false;
	});

	async function viewStudy(studyId: string) {
		try {
			selectedStudy = await researchApi.study(studyId);
		} catch { addToast('Failed to load study', 'error'); }
	}

	async function exportStudy(studyId: string) {
		exporting = true;
		try {
			const payload = await researchApi.exportStudy(studyId, exportFormat, {
				includeDemographics: exportIncludeDemographics,
				granularity: exportGranularity,
				includeRaw: exportIncludeRaw
			});
			exportManifest = payload;
			download(
				`fluctara-study-${studyId}-${exportFormat}.json`,
				JSON.stringify(payload, null, 2)
			);
			addToast('Study data exported', 'success');
		} catch { addToast('Export failed', 'error'); }
		exporting = false;
	}

	async function viewStatistics(studyId: string) {
		try {
			statistics = await researchApi.statistics(studyId);
			addToast('Statistics loaded', 'success');
		} catch { addToast('Statistics unavailable', 'info'); }
	}

	function closeStudy() { selectedStudy = null; }
</script>

<svelte:head><title>Research — Fluctara</title></svelte:head>

<TierGate required="pro">
<div class="page">
	<h2>Research</h2>
	<p class="subtitle">Study management, data export, templates, and statistical analysis</p>
	<div class="quick-links">
		<a href="/app/studies"><Button variant="secondary" size="sm">Studies</Button></a>
		<a href="/app/export"><Button variant="ghost" size="sm">Session Export</Button></a>
		<a href="/app/cloud"><Button variant="ghost" size="sm">Cloud Suite</Button></a>
		{#each relatedSurfaces as surface}
			<a href={surface.href}><Button variant="ghost" size="sm">{surface.label}</Button></a>
		{/each}
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		{#if dashboardData}
			<div class="dash-row">
				{#each Object.entries(dashboardData).filter(([k]) => typeof dashboardData![k] === 'number').slice(0, 4) as [key, val]}
					<Card>
						<div class="dash-stat">
							<span class="dash-label">{key.replace(/_/g, ' ')}</span>
							<span class="dash-val">{val}</span>
						</div>
					</Card>
				{/each}
			</div>
		{/if}

		{#if selectedStudy}
			<Card>
				<div class="study-detail">
					<div class="detail-header">
						<h3>{selectedStudy.title ?? selectedStudy.name ?? selectedStudy.study_id}</h3>
						<button class="close-btn" onclick={closeStudy}>×</button>
					</div>
					{#each Object.entries(selectedStudy).filter(([k]) => k !== 'study_id' && k !== 'id').slice(0, 8) as [key, val]}
						<div class="kv-row">
							<span class="kv-key">{key.replace(/_/g, ' ')}</span>
							<span class="kv-val">{typeof val === 'object' ? JSON.stringify(val).slice(0, 60) : String(val)}</span>
						</div>
					{/each}
					<div class="detail-actions">
						<Button variant="primary" size="sm" onclick={() => exportStudy(String(selectedStudy!.study_id ?? selectedStudy!.id))} loading={exporting}>Export</Button>
						<Button variant="secondary" size="sm" onclick={() => viewStatistics(String(selectedStudy!.study_id ?? selectedStudy!.id))}>Statistics</Button>
					</div>
					<div class="export-controls">
						<div class="export-row">
							<span class="kv-key">Format</span>
							<div class="pill-group">
								{#each exportFormats as option}
									<button
										class:active={exportFormat === option.id}
										class="pill"
										type="button"
										onclick={() => (exportFormat = option.id)}
									>{option.label}</button>
								{/each}
							</div>
						</div>
						<div class="export-row">
							<span class="kv-key">Granularity</span>
							<div class="pill-group">
								{#each exportGranularities as option}
									<button
										class:active={exportGranularity === option.id}
										class="pill"
										type="button"
										onclick={() => (exportGranularity = option.id)}
									>{option.label}</button>
								{/each}
							</div>
						</div>
						<div class="export-row">
							<span class="kv-key">Include raw</span>
							<button class="pill" type="button" class:active={exportIncludeRaw} onclick={() => (exportIncludeRaw = !exportIncludeRaw)}>
								{exportIncludeRaw ? 'Yes' : 'No'}
							</button>
							<span class="kv-key">Include demographics</span>
							<button class="pill" type="button" class:active={exportIncludeDemographics} onclick={() => (exportIncludeDemographics = !exportIncludeDemographics)}>
								{exportIncludeDemographics ? 'Yes' : 'No'}
							</button>
						</div>
					</div>
				</div>
			</Card>
		{/if}

		{#if statistics}
			<section>
				<h3>Statistical Analysis</h3>
				<Card>
					<div class="stats-panel">
						{#each Object.entries(statistics).filter(([k]) => !k.startsWith('_')).slice(0, 12) as [key, val]}
							<div class="kv-row">
								<span class="kv-key">{key.replace(/_/g, ' ')}</span>
								<span class="kv-val">{typeof val === 'number' ? (val as number).toFixed(4) : typeof val === 'object' ? JSON.stringify(val).slice(0, 80) : String(val)}</span>
							</div>
						{/each}
					</div>
				</Card>
			</section>
		{/if}

		<section>
			<h3>Studies ({studies.length})</h3>
			{#if studies.length > 0}
				<div class="study-list">
					{#each studies as study}
						<Card hover>
							<button class="study-card" onclick={() => viewStudy(String(study.study_id ?? study.id))}>
								<strong>{study.title ?? study.name ?? study.study_id}</strong>
								<p class="meta">{study.description ?? ''}</p>
								<Badge variant={study.status === 'active' ? 'success' : 'info'}>{String(study.status ?? 'draft')}</Badge>
							</button>
						</Card>
					{/each}
				</div>
			{:else}
				<Card><div class="empty">No studies yet.</div></Card>
			{/if}
		</section>

		{#if templates.length > 0}
			<section>
				<h3>Templates</h3>
				<div class="tpl-grid">
					{#each templates as tpl}
						<Card>
							<div class="tpl-card">
								<strong>{tpl.name ?? tpl.template_id}</strong>
								<p class="meta">{tpl.description ?? ''}</p>
							</div>
						</Card>
					{/each}
				</div>
			</section>
		{/if}

		{#if exportManifest}
			<section>
				<h3>Export manifest</h3>
				<Card>
					<div class="stats-panel">
						{#each Object.entries(exportManifest).slice(0, 12) as [key, val]}
							<div class="kv-row">
								<span class="kv-key">{key.replace(/_/g, ' ')}</span>
								<span class="kv-val">{typeof val === 'object' ? JSON.stringify(val).slice(0, 80) : String(val)}</span>
							</div>
						{/each}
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
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; margin-bottom: 1.5rem; }
	.quick-links { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 1rem; }
	section { margin-bottom: 2rem; }
	.dash-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 0.75rem; margin-bottom: 1.5rem; }
	.dash-stat { padding: 1rem; text-align: center; }
	.dash-label { font-size: 0.6875rem; text-transform: uppercase; color: var(--text-muted); display: block; }
	.dash-val { font-size: 1.25rem; font-weight: 700; }
	.study-list { display: flex; flex-direction: column; gap: 0.5rem; }
	.study-card { padding: 1rem; width: 100%; text-align: left; background: none; border: none; cursor: pointer; font: inherit; color: var(--text-primary); display: flex; flex-direction: column; gap: 0.375rem; }
	.study-detail { padding: 1.5rem; margin-bottom: 1rem; }
	.detail-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 1rem; }
	.detail-header h3 { margin: 0; }
	.close-btn { background: none; border: none; color: var(--text-muted); cursor: pointer; font-size: 1.25rem; }
	.kv-row { display: flex; justify-content: space-between; font-size: 0.8125rem; text-transform: capitalize; padding: 0.25rem 0; }
	.kv-key { color: var(--text-muted); }
	.kv-val { font-weight: 600; font-family: monospace; font-size: 0.8125rem; max-width: 60%; text-align: right; }
	.detail-actions { display: flex; gap: 0.5rem; margin-top: 1rem; }
	.export-controls { display: flex; flex-direction: column; gap: 0.5rem; margin-top: 1rem; }
	.export-row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; }
	.pill-group { display: flex; flex-wrap: wrap; gap: 0.4rem; }
	.pill {
		padding: 0.35rem 0.7rem;
		border-radius: 999px;
		border: 1px solid var(--border);
		background: transparent;
		color: var(--text-secondary);
		cursor: pointer;
	}
	.pill.active {
		border-color: var(--accent-cyan);
		color: var(--accent-cyan);
		background: rgba(0, 212, 255, 0.08);
	}
	.tpl-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 0.75rem; }
	.tpl-card { padding: 0.75rem; }
	.meta { font-size: 0.8125rem; color: var(--text-secondary); margin: 0; }
	.stats-panel { padding: 1rem; display: flex; flex-direction: column; gap: 0.375rem; }
	.empty { padding: 2rem; text-align: center; color: var(--text-muted); font-size: 0.875rem; }
	.center { display: flex; justify-content: center; padding: 3rem; }

	@media (max-width: 640px) {
		.quick-links { justify-content: flex-start; }
	}
</style>
