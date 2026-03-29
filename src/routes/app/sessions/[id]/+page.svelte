<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Session Detail Page
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/stores';
	import type { Session, EVSSnapshot } from '$lib/types/api';
	import { sessionsApi, evsApi } from '$lib/api/endpoints';
	import Card from '$lib/components/ui/Card.svelte';
	import EVSBadge from '$lib/components/sessions/EVSBadge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import type { DataPoint } from '$lib/types/charts';
	import LineChart from '$lib/components/charts/LineChart.svelte';

	let session = $state<Session | null>(null);
	let evsHistory = $state<EVSSnapshot[]>([]);
	let loading = $state(true);
	let error = $state('');

	onMount(async () => {
		try {
			const [s, evs] = await Promise.allSettled([
				sessionsApi.get($page.params.id!),
				evsApi.history(100)
			]);
			if (s.status === 'fulfilled') session = s.value;
			else error = 'Session not found';
			if (evs.status === 'fulfilled') evsHistory = evs.value;
		} catch {
			error = 'Session not found';
		}
		loading = false;
	});

	function formatDuration(s: number) {
		const m = Math.floor(s / 60);
		const sec = Math.floor(s % 60);
		return `${m}:${sec.toString().padStart(2, '0')}`;
	}

	function formatDate(iso: string) {
		return new Date(iso).toLocaleString();
	}

	function computeEvsTimeline(): DataPoint[] {
		if (!evsHistory.length) return [];
		return evsHistory.slice(-30).map((snap, i) => ({
			label: `${i + 1}`,
			value: snap.evs_score * 100
		}));
	}

	function computeVerifiedPct(): number | null {
		if (!evsHistory.length) return null;
		const verified = evsHistory.filter((s) => s.is_verified).length;
		return Math.round((verified / evsHistory.length) * 100);
	}

	function computeAvgConfidence(): number | null {
		if (!evsHistory.length) return null;
		return evsHistory.reduce((a, s) => a + s.confidence, 0) / evsHistory.length;
	}

	let evsTimeline = $derived(computeEvsTimeline());
	let verifiedPct = $derived(computeVerifiedPct());
	let avgConfidence = $derived(computeAvgConfidence());
</script>

<svelte:head>
	<title>Session Detail — Fluctara</title>
</svelte:head>

<div class="page">
	<a href="/app/sessions" class="back">&larr; Sessions</a>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else if error}
		<p class="error-msg">{error}</p>
	{:else if session}
		<h2>Session Detail</h2>

		<div class="grid">
			<Card>
				<div class="card-inner">
					<h3>Session Info</h3>
					<dl>
						<dt>Protocol</dt><dd>{session.protocol_id ?? '—'}</dd>
						<dt>Date</dt><dd>{formatDate(session.created_at)}</dd>
						<dt>Duration</dt><dd>{formatDuration(session.duration_s)}</dd>
						<dt>Updated</dt><dd>{formatDate(session.updated_at)}</dd>
					</dl>
				</div>
			</Card>
			<Card>
				<div class="card-inner">
					<h3>EVS Performance</h3>
					<dl>
						<dt>Grade</dt>
						<dd><EVSBadge grade={session.evs_grade} score={session.evs_avg} /></dd>
						<dt>Average</dt><dd>{session.evs_avg?.toFixed(1) ?? '—'}</dd>
						<dt>Peak</dt><dd>{session.evs_peak?.toFixed(0) ?? '—'}</dd>
						{#if verifiedPct != null}
							<dt>Verified</dt><dd>{verifiedPct}%</dd>
						{/if}
						{#if avgConfidence != null}
							<dt>Confidence</dt><dd>{(avgConfidence! * 100).toFixed(0)}%</dd>
						{/if}
					</dl>
				</div>
			</Card>
		</div>

		{#if evsTimeline.length >= 2}
			<Card>
				<div class="card-inner">
					<h3>EVS Timeline</h3>
					<LineChart data={evsTimeline} color="var(--accent-cyan)" yLabel="EVS" height={180} />
				</div>
			</Card>
		{/if}

		{#if Object.keys(session.state).length > 0}
			<Card>
				<div class="card-inner">
					<h3>Session State</h3>
					<div class="state-grid">
						{#each Object.entries(session.state) as [key, val]}
							<div class="state-item">
								<span class="state-key">{key.replace(/_/g, ' ')}</span>
								<span class="state-val">{typeof val === 'number' ? val.toFixed(2) : String(val)}</span>
							</div>
						{/each}
					</div>
				</div>
			</Card>
		{/if}
	{/if}
</div>

<style>
	.page { max-width: 800px; }

	.back {
		display: inline-block;
		font-size: 0.8125rem;
		color: var(--text-secondary);
		margin-bottom: 1rem;
	}

	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 1.5rem; }
	h3 { font-size: 0.9375rem; font-weight: 600; margin-bottom: 0.75rem; }

	.grid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 1rem;
		margin-bottom: 1rem;
	}

	.card-inner { padding: 1.25rem; }

	dl {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 0.5rem 1rem;
	}

	dt { font-size: 0.8125rem; color: var(--text-muted); }
	dd { font-size: 0.875rem; font-variant-numeric: tabular-nums; }

	.state-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
		gap: 0.5rem;
	}

	.state-item {
		background: var(--bg-input);
		border-radius: var(--radius-md);
		padding: 0.5rem 0.75rem;
	}

	.state-key {
		display: block;
		font-size: 0.6875rem;
		color: var(--text-muted);
		text-transform: capitalize;
		margin-bottom: 0.125rem;
	}

	.state-val {
		font-size: 0.875rem;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}

	.center { display: flex; justify-content: center; padding: 3rem; }
	.error-msg { color: var(--accent-red); }

	@media (max-width: 600px) { .grid { grid-template-columns: 1fr; } }
</style>
