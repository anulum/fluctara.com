<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — EVS Dashboard (baseline, session, snapshot, history)
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { evsStandaloneApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let history = $state<Record<string, unknown>[]>([]);
	let snapshot = $state<Record<string, unknown> | null>(null);
	let baseline = $state<Record<string, unknown> | null>(null);
	let loading = $state(true);
	let phase = $state<'idle' | 'baseline' | 'session'>('idle');

	onMount(async () => {
		await Promise.allSettled([
			evsStandaloneApi.history(30).then(h => {
				history = (Array.isArray(h) ? h : (h as Record<string, unknown>).history ?? []) as Record<string, unknown>[];
			}),
			evsStandaloneApi.snapshot().then(s => { snapshot = s; }),
		]);
		loading = false;
	});

	async function startBaseline() {
		try {
			await evsStandaloneApi.baselineStart();
			phase = 'baseline';
			addToast('Baseline started — collecting samples', 'success');
		} catch { addToast('Failed to start baseline', 'error'); }
	}

	async function finalizeBaseline() {
		try {
			baseline = await evsStandaloneApi.baselineFinalize();
			phase = 'idle';
			addToast('Baseline finalized', 'success');
		} catch { addToast('Finalize failed', 'error'); }
	}

	async function startSession() {
		try {
			await evsStandaloneApi.sessionStart();
			phase = 'session';
			addToast('EVS session started', 'success');
		} catch { addToast('Failed to start session', 'error'); }
	}

	async function stopSession() {
		try {
			await evsStandaloneApi.sessionStop();
			phase = 'idle';
			const raw = await evsStandaloneApi.history(30) as unknown;
			if (Array.isArray(raw)) { history = raw as Record<string, unknown>[]; }
			else { const d = raw as Record<string, unknown>; history = (d.history ?? []) as Record<string, unknown>[]; }
			addToast('Session stopped', 'info');
		} catch { addToast('Failed to stop', 'error'); }
	}

	async function refreshSnapshot() {
		try {
			snapshot = await evsStandaloneApi.snapshot();
		} catch { addToast('Snapshot unavailable', 'info'); }
	}

	async function resetEvs() {
		try {
			await evsStandaloneApi.reset();
			snapshot = null;
			baseline = null;
			phase = 'idle';
			addToast('EVS reset', 'info');
		} catch { addToast('Reset failed', 'error'); }
	}
</script>

<svelte:head><title>EVS Dashboard — Fluctara</title></svelte:head>

<div class="page">
	<h2>EVS Dashboard</h2>
	<p class="subtitle">Entrainment Verification Scoring — baseline, session measurement, and history</p>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<!-- Controls -->
		<Card>
			<div class="control-panel">
				<div class="control-header">
					<h3>Controls</h3>
					<Badge variant={phase === 'session' ? 'success' : phase === 'baseline' ? 'warning' : 'default'}>{phase}</Badge>
				</div>
				<div class="btn-row">
					{#if phase === 'idle'}
						<Button variant="primary" size="sm" onclick={startBaseline}>Start Baseline</Button>
						<Button variant="secondary" size="sm" onclick={startSession}>Start Session</Button>
					{:else if phase === 'baseline'}
						<Button variant="primary" size="sm" onclick={finalizeBaseline}>Finalise Baseline</Button>
					{:else}
						<Button variant="secondary" size="sm" onclick={stopSession}>Stop Session</Button>
					{/if}
					<Button variant="secondary" size="sm" onclick={refreshSnapshot}>Snapshot</Button>
					<Button variant="secondary" size="sm" onclick={resetEvs}>Reset</Button>
				</div>
			</div>
		</Card>

		<div class="grid-2">
			<!-- Snapshot -->
			<section>
				<h3>Current Snapshot</h3>
				<Card>
					<div class="snapshot-panel">
						{#if snapshot}
							{#each Object.entries(snapshot).filter(([k]) => k !== 'raw').slice(0, 10) as [key, val]}
								<div class="kv-row">
									<span class="kv-key">{key.replace(/_/g, ' ')}</span>
									<span class="kv-val">{typeof val === 'number' ? val.toFixed(3) : String(val)}</span>
								</div>
							{/each}
						{:else}
							<p class="empty">No snapshot. Start a baseline or session.</p>
						{/if}
					</div>
				</Card>
			</section>

			<!-- Baseline -->
			<section>
				<h3>Baseline</h3>
				<Card>
					<div class="snapshot-panel">
						{#if baseline}
							{#each Object.entries(baseline).slice(0, 8) as [key, val]}
								<div class="kv-row">
									<span class="kv-key">{key.replace(/_/g, ' ')}</span>
									<span class="kv-val">{typeof val === 'number' ? val.toFixed(3) : String(val)}</span>
								</div>
							{/each}
						{:else}
							<p class="empty">No baseline recorded.</p>
						{/if}
					</div>
				</Card>
			</section>
		</div>

		<!-- History -->
		<section>
			<h3>History ({history.length})</h3>
			{#if history.length > 0}
				<div class="history-list">
					{#each history.slice(0, 20) as entry}
						<Card>
							<div class="history-row">
								<span class="score">{typeof entry.evs_score === 'number' ? (entry.evs_score as number).toFixed(0) : entry.evs_score ?? '—'}</span>
								<span class="meta">{entry.timestamp ?? entry.created_at ?? ''}</span>
								{#if entry.grade}
									<Badge variant={entry.grade === 'A' ? 'success' : 'info'}>{entry.grade}</Badge>
								{/if}
							</div>
						</Card>
					{/each}
				</div>
			{:else}
				<Card><div class="empty">No EVS history. Complete a session to see scores.</div></Card>
			{/if}
		</section>
	{/if}
</div>

<style>
	.page { max-width: 960px; }
	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 0.25rem; }
	h3 { font-size: 1rem; font-weight: 600; margin-bottom: 0.75rem; }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; margin-bottom: 1.5rem; }
	section { margin-bottom: 2rem; }
	.grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; margin-bottom: 1rem; }
	.control-panel { padding: 1.25rem; margin-bottom: 1rem; }
	.control-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.75rem; }
	.control-header h3 { margin: 0; }
	.btn-row { display: flex; gap: 0.5rem; flex-wrap: wrap; }
	.snapshot-panel { padding: 1rem; display: flex; flex-direction: column; gap: 0.375rem; }
	.kv-row { display: flex; justify-content: space-between; font-size: 0.8125rem; text-transform: capitalize; }
	.kv-key { color: var(--text-muted); }
	.kv-val { font-weight: 600; font-family: monospace; }
	.history-list { display: flex; flex-direction: column; gap: 0.375rem; }
	.history-row { padding: 0.5rem 0.75rem; display: flex; align-items: center; gap: 0.75rem; }
	.score { font-size: 1.25rem; font-weight: 700; min-width: 3rem; }
	.meta { font-size: 0.75rem; color: var(--text-muted); font-family: monospace; flex: 1; }
	.empty { padding: 1.5rem; text-align: center; color: var(--text-muted); font-size: 0.875rem; }
	.center { display: flex; justify-content: center; padding: 3rem; }
	@media (max-width: 768px) { .grid-2 { grid-template-columns: 1fr; } }
</style>
