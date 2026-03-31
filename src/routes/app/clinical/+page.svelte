<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Clinical Page
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { clinicalApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let compliance = $state<Record<string, unknown> | null>(null);
	let outcomes = $state<Record<string, unknown>[]>([]);
	let insuranceCodes = $state<Record<string, unknown>[]>([]);
	let checklist = $state<Record<string, unknown> | null>(null);
	let loading = $state(true);
	let recording = $state(false);
	let exporting = $state(false);

	onMount(async () => {
		await Promise.allSettled([
			clinicalApi.compliance().then(c => { compliance = c; }),
			clinicalApi.outcomes().then(o => { outcomes = o; }),
			clinicalApi.insuranceCodes().then(c => { insuranceCodes = c; }),
			clinicalApi.regulatoryChecklist().then(c => { checklist = c; }),
		]);
		loading = false;
	});

	async function recordOutcome() {
		recording = true;
		try {
			await clinicalApi.record({ session_id: 'latest', metric: 'improvement', value: 1 });
			outcomes = await clinicalApi.outcomes();
			addToast('Outcome recorded', 'success');
		} catch { addToast('Failed to record', 'error'); }
		recording = false;
	}

	async function exportFhir(sessionId: string) {
		exporting = true;
		try {
			const bundle = await clinicalApi.fhir(sessionId);
			addToast('FHIR R4 bundle exported', 'success');
		} catch { addToast('FHIR export failed', 'error'); }
		exporting = false;
	}
</script>

<svelte:head><title>Clinical — Fluctara</title></svelte:head>

<TierGate required="pro">
<div class="page">
	<div class="clinical-header">
		<div>
			<h2>Clinical</h2>
			<p class="subtitle">Compliance tracking, FHIR export, regulatory status, and insurance codes</p>
		</div>
		<div class="header-actions">
			<Button variant="secondary" size="sm" onclick={recordOutcome} loading={recording}>Record Outcome</Button>
			<Button variant="primary" size="sm" onclick={() => exportFhir('latest')} loading={exporting}>FHIR Export</Button>
		</div>
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<div class="grid-2">
			<section>
				<h3>Compliance</h3>
				<Card>
					<div class="compliance">
						{#if compliance}
							{#each Object.entries(compliance) as [key, val]}
								<div class="comp-row">
									<span>{key.replace(/_/g, ' ')}</span>
									<Badge variant={val ? 'success' : 'warning'}>{val ? 'Pass' : 'Pending'}</Badge>
								</div>
							{/each}
						{:else}
							<p class="empty">No compliance data.</p>
						{/if}
					</div>
				</Card>
			</section>

			<section>
				<h3>Clinical Outcomes</h3>
				<Card>
					<div class="outcomes">
						{#each outcomes.slice(0, 10) as outcome}
							<div class="outcome-row">
								<span>{outcome.metric ?? outcome.type ?? 'Outcome'}</span>
								<span class="val">{outcome.value ?? '—'}</span>
							</div>
						{/each}
						{#if outcomes.length === 0}
							<p class="empty">No outcomes recorded.</p>
						{/if}
					</div>
				</Card>
			</section>
		</div>

		{#if checklist}
			<section>
				<h3>Regulatory Checklist (510(k))</h3>
				<Card>
					<div class="compliance">
						{#each Object.entries(checklist).filter(([k]) => k !== 'id') as [key, val]}
							<div class="comp-row">
								<span>{key.replace(/_/g, ' ')}</span>
								<Badge variant={val ? 'success' : 'warning'}>{val ? 'Met' : 'Required'}</Badge>
							</div>
						{/each}
					</div>
				</Card>
			</section>
		{/if}

		{#if insuranceCodes.length > 0}
			<section>
				<h3>Insurance Codes</h3>
				<div class="codes-grid">
					{#each insuranceCodes as code}
						<Card>
							<div class="code-card">
								<strong>{code.code ?? code.service_type}</strong>
								<p>{code.description ?? ''}</p>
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
	.grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
	.compliance, .outcomes { padding: 1rem; display: flex; flex-direction: column; gap: 0.5rem; }
	.comp-row, .outcome-row { display: flex; justify-content: space-between; align-items: center; text-transform: capitalize; font-size: 0.875rem; }
	.val { font-weight: 600; font-family: monospace; }
	.codes-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 0.75rem; }
	.code-card { padding: 0.75rem; }
	.code-card p { font-size: 0.8125rem; color: var(--text-secondary); margin: 0.25rem 0 0; }
	.clinical-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 1.5rem; }
	.header-actions { display: flex; gap: 0.5rem; }
	.empty { color: var(--text-muted); font-size: 0.8125rem; text-align: center; }
	.center { display: flex; justify-content: center; padding: 3rem; }
	@media (max-width: 768px) { .grid-2 { grid-template-columns: 1fr; } }
</style>
