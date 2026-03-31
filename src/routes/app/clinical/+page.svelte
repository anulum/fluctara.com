<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Clinical (compliance, outcome recording, FHIR R4 export, regulatory, insurance)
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
	let fhirBundle = $state<Record<string, unknown> | null>(null);
	let loading = $state(true);
	let recording = $state(false);
	let exporting = $state(false);

	// Outcome form
	let outcomeMetric = $state('improvement');
	let outcomeValue = $state(1);
	let outcomeNotes = $state('');

	const OUTCOME_METRICS = [
		{ id: 'improvement', label: 'General Improvement' },
		{ id: 'pain_reduction', label: 'Pain Reduction' },
		{ id: 'anxiety_reduction', label: 'Anxiety Reduction' },
		{ id: 'sleep_quality', label: 'Sleep Quality' },
		{ id: 'focus_improvement', label: 'Focus Improvement' },
		{ id: 'hrv_coherence', label: 'HRV Coherence' },
		{ id: 'tinnitus_reduction', label: 'Tinnitus Reduction' },
		{ id: 'mood_improvement', label: 'Mood Improvement' },
	] as const;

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
			await clinicalApi.record({
				session_id: 'latest',
				metric: outcomeMetric,
				value: outcomeValue,
				notes: outcomeNotes || undefined,
			});
			outcomes = await clinicalApi.outcomes();
			outcomeNotes = '';
			addToast(`Outcome recorded: ${outcomeMetric} = ${outcomeValue}`, 'success');
		} catch { addToast('Failed to record outcome', 'error'); }
		recording = false;
	}

	async function exportFhir(sessionId: string) {
		exporting = true;
		try {
			fhirBundle = await clinicalApi.fhir(sessionId);
			addToast('FHIR R4 bundle generated', 'success');
		} catch { addToast('FHIR export failed', 'error'); }
		exporting = false;
	}

	function downloadFhirJson() {
		if (!fhirBundle) return;
		const blob = new Blob([JSON.stringify(fhirBundle, null, 2)], { type: 'application/json' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = 'fhir_r4_bundle.json';
		a.click();
		URL.revokeObjectURL(url);
		addToast('FHIR JSON downloaded', 'success');
	}

	let complianceScore = $derived(() => {
		if (!compliance) return 0;
		const entries = Object.values(compliance);
		const passed = entries.filter(v => v === true).length;
		return entries.length > 0 ? Math.round((passed / entries.length) * 100) : 0;
	});

	let outcomeAvg = $derived(() => {
		if (outcomes.length === 0) return null;
		const vals = outcomes.filter(o => typeof o.value === 'number').map(o => o.value as number);
		return vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
	});
</script>

<svelte:head><title>Clinical — Fluctara</title></svelte:head>

<TierGate required="pro">
<div class="page">
	<div class="page-header">
		<div>
			<h2>Clinical</h2>
			<p class="subtitle">Compliance tracking, outcome recording, FHIR R4 export, regulatory status</p>
		</div>
		<div class="header-actions">
			<Button variant="primary" size="sm" onclick={() => exportFhir('latest')} loading={exporting}>FHIR Export</Button>
			{#if fhirBundle}
				<Button variant="secondary" size="sm" onclick={downloadFhirJson}>Download JSON</Button>
			{/if}
		</div>
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<!-- Compliance score bar -->
		{#if compliance}
			<div class="compliance-bar-section">
				<div class="compliance-header">
					<h3>Compliance</h3>
					<span class="compliance-pct">{complianceScore()}%</span>
				</div>
				<div class="compliance-bar"><div class="compliance-fill" style:width="{complianceScore()}%"></div></div>
				<Card>
					<div class="compliance-detail">
						{#each Object.entries(compliance) as [key, val]}
							<div class="comp-row">
								<span>{key.replace(/_/g, ' ')}</span>
								<Badge variant={val ? 'success' : 'warning'}>{val ? 'Pass' : 'Pending'}</Badge>
							</div>
						{/each}
					</div>
				</Card>
			</div>
		{/if}

		<div class="grid-2">
			<!-- Record Outcome -->
			<section>
				<h3>Record Outcome</h3>
				<Card>
					<div class="outcome-form">
						<div class="form-row">
							<label for="metric">Metric:</label>
							<select id="metric" bind:value={outcomeMetric}>
								{#each OUTCOME_METRICS as m}
									<option value={m.id}>{m.label}</option>
								{/each}
							</select>
						</div>
						<div class="form-row">
							<label for="value">Score (1–10):</label>
							<input id="value" type="range" min="1" max="10" bind:value={outcomeValue} />
							<span class="range-val">{outcomeValue}</span>
						</div>
						<div class="form-row">
							<label for="notes">Notes:</label>
							<input id="notes" type="text" bind:value={outcomeNotes} placeholder="Optional clinical notes" />
						</div>
						<Button variant="primary" size="sm" onclick={recordOutcome} loading={recording}>Record</Button>
					</div>
				</Card>
			</section>

			<!-- Outcomes summary -->
			<section>
				<h3>Outcomes ({outcomes.length}){outcomeAvg() != null ? ` · avg ${(outcomeAvg() as number).toFixed(1)}` : ''}</h3>
				<Card>
					<div class="outcomes-list">
						{#if outcomes.length > 0}
							{#each outcomes.slice(0, 12) as outcome}
								<div class="outcome-row">
									<span class="outcome-metric">{String(outcome.metric ?? outcome.type ?? '—').replace(/_/g, ' ')}</span>
									<span class="outcome-val">{outcome.value ?? '—'}</span>
									{#if outcome.notes}
										<span class="outcome-notes">{outcome.notes}</span>
									{/if}
									<span class="outcome-date">{outcome.recorded_at ? new Date(String(outcome.recorded_at)).toLocaleDateString() : ''}</span>
								</div>
							{/each}
						{:else}
							<p class="empty">No outcomes recorded yet.</p>
						{/if}
					</div>
				</Card>
			</section>
		</div>

		<!-- FHIR Bundle -->
		{#if fhirBundle}
			<section>
				<h3>FHIR R4 Bundle</h3>
				<Card>
					<div class="fhir-panel">
						<div class="fhir-meta">
							<Badge variant="success">Generated</Badge>
							<span class="fhir-type">{fhirBundle.resourceType ?? 'Bundle'}</span>
							{#if fhirBundle.total}
								<span class="fhir-count">{fhirBundle.total} resources</span>
							{/if}
						</div>
						<div class="fhir-entries">
							{#each Object.entries(fhirBundle).filter(([k]) => !k.startsWith('_') && k !== 'entry').slice(0, 8) as [key, val]}
								<div class="kv-row">
									<span class="kv-key">{key.replace(/_/g, ' ')}</span>
									<span class="kv-val">{typeof val === 'object' ? JSON.stringify(val).slice(0, 80) : String(val)}</span>
								</div>
							{/each}
						</div>
						{#if Array.isArray(fhirBundle.entry)}
							<h4>Resources ({(fhirBundle.entry as unknown[]).length})</h4>
							<div class="fhir-resources">
								{#each (fhirBundle.entry as Record<string, unknown>[]).slice(0, 8) as entry}
									{@const resource = (entry.resource ?? entry) as Record<string, unknown>}
									<div class="fhir-resource">
										<Badge variant="info">{resource.resourceType ?? 'Resource'}</Badge>
										<span>{resource.id ?? resource.status ?? ''}</span>
									</div>
								{/each}
							</div>
						{/if}
					</div>
				</Card>
			</section>
		{/if}

		<!-- Regulatory Checklist -->
		{#if checklist}
			<section>
				<h3>Regulatory Checklist (510(k))</h3>
				<Card>
					<div class="compliance-detail">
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

		<!-- Insurance Codes -->
		{#if insuranceCodes.length > 0}
			<section>
				<h3>Insurance Codes</h3>
				<div class="codes-grid">
					{#each insuranceCodes as code}
						<Card>
							<div class="code-card">
								<strong>{code.code ?? code.service_type}</strong>
								<p>{code.description ?? ''}</p>
								{#if code.rate}
									<span class="code-rate">{code.rate}</span>
								{/if}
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
	h4 { font-size: 0.875rem; font-weight: 600; margin: 0.75rem 0 0.375rem; color: var(--text-secondary); }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; }
	section { margin-bottom: 2rem; }
	.page-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 1.5rem; }
	.header-actions { display: flex; gap: 0.5rem; }
	.grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }

	.compliance-bar-section { margin-bottom: 1.5rem; }
	.compliance-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.375rem; }
	.compliance-header h3 { margin-bottom: 0; }
	.compliance-pct { font-size: 1.25rem; font-weight: 700; font-family: monospace; }
	.compliance-bar { height: 8px; background: var(--bg-card); border-radius: 4px; overflow: hidden; margin-bottom: 0.75rem; border: 1px solid var(--border); }
	.compliance-fill { height: 100%; background: var(--accent-green); border-radius: 4px; transition: width 0.5s; }
	.compliance-detail { padding: 1rem; display: flex; flex-direction: column; gap: 0.375rem; }
	.comp-row { display: flex; justify-content: space-between; align-items: center; text-transform: capitalize; font-size: 0.875rem; }

	.outcome-form { padding: 1.25rem; display: flex; flex-direction: column; gap: 0.75rem; }
	.form-row { display: flex; align-items: center; gap: 0.5rem; font-size: 0.8125rem; }
	.form-row label { min-width: 80px; color: var(--text-secondary); }
	.form-row select, .form-row input[type="text"] {
		flex: 1; padding: 0.375rem 0.5rem; border: 1px solid var(--border); border-radius: var(--radius-md);
		background: var(--bg-primary); color: var(--text-primary); font-size: 0.8125rem;
	}
	.form-row input[type="range"] { flex: 1; }
	.range-val { font-weight: 700; font-family: monospace; min-width: 24px; text-align: center; }

	.outcomes-list { padding: 1rem; display: flex; flex-direction: column; gap: 0.375rem; }
	.outcome-row { display: flex; align-items: center; gap: 0.5rem; font-size: 0.8125rem; flex-wrap: wrap; }
	.outcome-metric { font-weight: 600; text-transform: capitalize; min-width: 100px; }
	.outcome-val { font-weight: 700; font-family: monospace; color: var(--accent-cyan); }
	.outcome-notes { font-size: 0.75rem; color: var(--text-muted); font-style: italic; }
	.outcome-date { font-size: 0.6875rem; color: var(--text-muted); margin-left: auto; font-family: monospace; }

	.fhir-panel { padding: 1rem; }
	.fhir-meta { display: flex; align-items: center; gap: 0.75rem; margin-bottom: 0.75rem; }
	.fhir-type { font-weight: 600; }
	.fhir-count { font-size: 0.8125rem; color: var(--text-muted); }
	.fhir-entries { display: flex; flex-direction: column; gap: 0.25rem; }
	.kv-row { display: flex; justify-content: space-between; font-size: 0.8125rem; text-transform: capitalize; }
	.kv-key { color: var(--text-muted); }
	.kv-val { font-weight: 600; font-family: monospace; max-width: 300px; overflow: hidden; text-overflow: ellipsis; }
	.fhir-resources { display: flex; flex-direction: column; gap: 0.25rem; }
	.fhir-resource { display: flex; align-items: center; gap: 0.5rem; font-size: 0.8125rem; }

	.codes-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 0.75rem; }
	.code-card { padding: 0.75rem; }
	.code-card p { font-size: 0.8125rem; color: var(--text-secondary); margin: 0.25rem 0 0; }
	.code-rate { font-size: 0.75rem; color: var(--accent-cyan); font-family: monospace; }

	.empty { color: var(--text-muted); font-size: 0.8125rem; text-align: center; padding: 1rem; }
	.center { display: flex; justify-content: center; padding: 3rem; }
	@media (max-width: 768px) { .grid-2 { grid-template-columns: 1fr; } .page-header { flex-direction: column; gap: 0.5rem; } }
</style>
