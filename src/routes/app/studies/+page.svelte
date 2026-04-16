<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Studies Hub
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { researchApi } from '$lib/api/endpoints';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Input from '$lib/components/ui/Input.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import { addToast } from '$lib/stores/toast.svelte';

	let studies = $state<Record<string, unknown>[]>([]);
	let templates = $state<Record<string, unknown>[]>([]);
	let dashboard = $state<Record<string, unknown> | null>(null);
	let loading = $state(true);
let selectedStudy = $state<Record<string, unknown> | null>(null);
let statistics = $state<Record<string, unknown> | null>(null);
let creating = $state(false);
let newTitle = $state('');
let newDescription = $state('');
const relatedSurfaces = [
	{ href: '/app/research', label: 'Research' },
	{ href: '/app/research-collab', label: 'Research Collab' },
	{ href: '/app/reporting', label: 'Reporting' },
	{ href: '/app/export', label: 'Export' },
	{ href: '/app/community', label: 'Community' },
	{ href: '/app/gamification', label: 'Gamification' },
	{ href: '/app/enterprise', label: 'Enterprise' },
	{ href: '/app/education', label: 'Learn' },
	{ href: '/app/discoveries', label: 'Discoveries' },
	{ href: '/app/favorites', label: 'Favorites' }
] as const;

	function studyLabel(study: Record<string, unknown>) {
		return String(study.title ?? study.name ?? study.study_id ?? study.id ?? 'study');
	}

	function studyId(study: Record<string, unknown>) {
		return String(study.study_id ?? study.id ?? '');
	}

	onMount(async () => {
		await Promise.allSettled([
			researchApi.studies().then((data) => { studies = data; }),
			researchApi.templates().then((data) => { templates = data; }),
			researchApi.dashboard().then((data) => { dashboard = data; })
		]);
		loading = false;
	});

	async function viewStudy(studyId: string) {
		try {
			selectedStudy = await researchApi.study(studyId);
		} catch {
			addToast('Failed to load study', 'error');
		}
	}

	async function loadStatistics(studyId: string) {
		try {
			statistics = await researchApi.statistics(studyId);
			addToast('Statistics loaded', 'success');
		} catch {
			addToast('Statistics unavailable', 'info');
		}
	}

	async function createStudy() {
		if (!newTitle.trim()) return;
		creating = true;
		try {
			const created = await researchApi.createStudy({ title: newTitle.trim(), description: newDescription.trim() });
			studies = [created, ...studies];
			newTitle = '';
			newDescription = '';
			addToast('Study created', 'success');
		} catch {
			addToast('Study creation failed', 'error');
		}
		creating = false;
	}
</script>

<svelte:head>
	<title>Studies — Fluctara</title>
</svelte:head>

<div class="page">
	<section class="hero">
		<div>
			<p class="eyebrow">Standalone studies tab</p>
			<h1>Study management</h1>
			<p class="lede">This hub exposes the research workflow that the standalone app bundled into one tab.</p>
			<div style="display:flex; gap:0.5rem; flex-wrap:wrap; margin-top:0.75rem;">
				<a href="/app/research"><Button variant="primary">Research</Button></a>
				{#each relatedSurfaces as surface}
					<a href={surface.href}><Button variant="ghost">{surface.label}</Button></a>
				{/each}
			</div>
		</div>
		<div class="hero-actions">
			<a href="/app/research"><Button variant="primary">Open research</Button></a>
			<a href="/app/reporting"><Button variant="secondary">Open reports</Button></a>
		</div>
	</section>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		{#if dashboard}
			<section class="grid">
				{#each Object.entries(dashboard).filter(([, value]) => typeof value === 'number').slice(0, 4) as [key, value]}
					<Card hover={true}>
						<div class="stat-card">
							<p class="eyebrow">{key.replace(/_/g, ' ')}</p>
							<h2>{value}</h2>
						</div>
					</Card>
				{/each}
			</section>
		{/if}

		<section class="block">
			<h2>Create study</h2>
			<Card>
				<div class="form">
					<Input label="Title" bind:value={newTitle} placeholder="New study title" />
					<Input label="Description" bind:value={newDescription} placeholder="What is this study for?" />
					<Button variant="primary" onclick={createStudy} loading={creating}>Create study</Button>
				</div>
			</Card>
		</section>

		{#if selectedStudy}
			<section class="block">
				<h2>Selected study</h2>
				<Card>
					<div class="detail">
						<div class="detail-head">
							<strong>{studyLabel(selectedStudy)}</strong>
							<Button variant="secondary" size="sm" onclick={() => loadStatistics(studyId(selectedStudy!))}>Statistics</Button>
						</div>
						{#each Object.entries(selectedStudy).slice(0, 12) as [key, value]}
							<div class="row">
								<span>{key.replace(/_/g, ' ')}</span>
								<span>{typeof value === 'object' ? JSON.stringify(value).slice(0, 90) : String(value)}</span>
							</div>
						{/each}
					</div>
				</Card>
			</section>
		{/if}

		{#if statistics}
			<section class="block">
				<h2>Statistics</h2>
				<Card>
					<div class="detail">
						{#each Object.entries(statistics).slice(0, 12) as [key, value]}
							<div class="row">
								<span>{key.replace(/_/g, ' ')}</span>
								<span>{typeof value === 'object' ? JSON.stringify(value).slice(0, 90) : String(value)}</span>
							</div>
						{/each}
					</div>
				</Card>
			</section>
		{/if}

		<section class="block">
			<h2>Studies ({studies.length})</h2>
			<div class="list">
				{#each studies as study}
					<Card hover={true}>
						<button class="study-card" onclick={() => viewStudy(String(study.study_id ?? study.id))}>
							<strong>{study.title ?? study.name ?? study.study_id}</strong>
							<p>{study.description ?? ''}</p>
							<Badge variant={study.status === 'active' ? 'success' : 'info'}>{String(study.status ?? 'draft')}</Badge>
						</button>
					</Card>
				{/each}
			</div>
		</section>

		<section class="block">
			<h2>Templates</h2>
			<div class="template-grid">
				{#each templates as tpl}
					<Card>
						<div class="tpl">
							<strong>{tpl.name ?? tpl.template_id}</strong>
							<p>{tpl.description ?? ''}</p>
						</div>
					</Card>
				{/each}
			</div>
		</section>
	{/if}
</div>

<style>
	.page { display: flex; flex-direction: column; gap: 1.25rem; max-width: 1000px; }
	.hero { padding: 1.5rem; border-radius: 1.35rem; border: 1px solid rgba(0, 212, 255, 0.16); background: linear-gradient(180deg, rgba(20, 26, 46, 0.92), rgba(10, 14, 26, 0.86)); display: flex; justify-content: space-between; gap: 1rem; }
	.eyebrow { font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.08em; color: var(--accent-cyan); }
	h1 { font-size: clamp(2rem, 4vw, 2.6rem); line-height: 1.05; margin-top: 0.3rem; }
	h2 { font-size: 1.05rem; margin-bottom: 0.5rem; }
	.lede, p { color: var(--text-muted); line-height: 1.5; }
	.hero-actions { display: flex; flex-wrap: wrap; gap: 0.6rem; align-items: flex-start; justify-content: flex-end; }
	.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 0.75rem; }
	.stat-card { padding: 1rem; }
	.block { display: flex; flex-direction: column; gap: 0.75rem; }
	.form { display: grid; gap: 0.75rem; }
	.detail { padding: 1rem; display: flex; flex-direction: column; gap: 0.35rem; }
	.detail-head { display: flex; justify-content: space-between; align-items: center; gap: 1rem; margin-bottom: 0.5rem; }
	.row { display: flex; justify-content: space-between; gap: 1rem; font-size: 0.82rem; }
	.row span:last-child { color: var(--text-secondary); text-align: right; overflow-wrap: anywhere; }
	.list { display: flex; flex-direction: column; gap: 0.5rem; }
	.study-card { width: 100%; text-align: left; background: none; border: none; color: var(--text-primary); cursor: pointer; padding: 1rem; display: flex; flex-direction: column; gap: 0.35rem; }
	.template-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 0.75rem; }
	.tpl { padding: 0.9rem; }
	.center { display: flex; justify-content: center; padding: 3rem; }
	@media (max-width: 768px) {
		.hero, .detail-head { flex-direction: column; align-items: flex-start; }
		.hero-actions { justify-content: flex-start; }
		.row { flex-direction: column; gap: 0.25rem; }
		.row span:last-child { text-align: left; }
	}
</style>
