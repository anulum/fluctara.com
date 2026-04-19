<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Global Protocol Evolution (Federated Learning)
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { federatedApi, sessionsApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import {
		convergenceMetric,
		fedAvg,
		privacyBudget
	} from '$lib/ccw/runtime/fed-learning/consensus';
	import type {
		ClientUpdate,
		ConsensusWeights
	} from '$lib/ccw/runtime/fed-learning/types';

	let status = $state<any>(null);
	let loading = $state(true);
	let syncing = $state(false);
	let result = $state<any>(null);
	let pendingUpdates = $state<ClientUpdate[]>([]);
	let previousPreview = $state<ConsensusWeights | null>(null);
	const relatedStations = [
		{ href: '/app/research-collab', label: 'Research Collab' },
		{ href: '/app/community', label: 'Community' },
		{ href: '/app/protocolgen', label: 'Protocol Generator' },
		{ href: '/app/enterprise', label: 'Enterprise' },
		{ href: '/app/docs', label: 'Docs' },
		{ href: '/app/sessions', label: 'Sessions' },
		{ href: '/app/export', label: 'Export' },
		{ href: '/app/studies', label: 'Studies' }
	] as const;

	onMount(async () => {
		try {
			status = await federatedApi.status();
		} catch {
			addToast('Failed to connect to Global Evolution network', 'error');
		} finally {
			loading = false;
		}
	});

	async function runConsensusSync() {
		syncing = true;
		try {
			const sessions = await sessionsApi.list(12);
			const updates = sessions
				.filter((session) => session.evs_avg != null || session.evs_peak != null)
				.slice(0, 3)
				.map((session, index) => {
					const evsAvg = Number(session.evs_avg ?? session.evs_peak ?? 0);
					const evsScore = evsAvg > 1 ? evsAvg / 100 : evsAvg;
					const state = session.state as Record<string, unknown>;
					return {
						protocol_id: String(session.protocol_id ?? session.id ?? `session-${index + 1}`),
						parameters: {
							duration_s: Number(session.duration_s ?? 0),
							evs_avg: evsAvg,
							evs_peak: Number(session.evs_peak ?? evsAvg),
							normalized_evs: evsScore,
							sample_count: Number(state?.sample_count ?? 0),
							time_verified_pct: Number(state?.time_verified_pct ?? 0)
						},
						evs_score: evsScore
					};
				});

			if (updates.length === 0) {
				addToast('No scored sessions available to aggregate', 'info');
				return;
			}

			pendingUpdates = updates.map((u) => ({
				protocol_id: u.protocol_id,
				parameters: u.parameters,
				weight: u.evs_score
			}));
			previousPreview = localPreview;

			result = await federatedApi.aggregate(updates, 1.0);
			addToast(`Aggregated ${updates.length} live sessions`, 'success');
		} catch {
			addToast('Synchronization failed', 'error');
		} finally {
			syncing = false;
		}
	}

	let localPreview = $derived.by(() => (pendingUpdates.length > 0 ? fedAvg(pendingUpdates) : null));
	let dpBudget = $derived(privacyBudget(1.0, 1.0, 1));
	let convergence = $derived.by(() =>
		localPreview && previousPreview ? convergenceMetric(previousPreview, localPreview) : null
	);
</script>

<svelte:head><title>Global Evolution — Fluctara</title></svelte:head>

<TierGate required="pro">
<div class="page">
	<header>
		<h2>Global Protocol Evolution</h2>
		<p class="subtitle">Collective intelligence for the "God Protocol" via privacy-preserving Federated Learning</p>
		<div class="top-actions">
			<a href="/app/research-collab"><Button variant="secondary" size="sm">Research Collab</Button></a>
			{#each relatedStations as station}
				<a href={station.href}><Button variant="ghost" size="sm">{station.label}</Button></a>
			{/each}
		</div>
	</header>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<div class="grid">
			<div class="stats-panel">
				<Card>
					<div class="panel">
						<h3>Network Status</h3>
						{#if status}
							<div class="status-rows">
								<div class="status-row">
									<span class="label">Algorithm</span>
									<Badge variant="default">{status.algorithm}</Badge>
								</div>
								<div class="status-row">
									<span class="label">Privacy Layer</span>
									<Badge variant="success">{status.privacy}</Badge>
								</div>
								<div class="status-row">
									<span class="label">Active Nodes</span>
									<span class="val accent">{status.active_nodes}</span>
								</div>
							</div>
						{/if}
						<Button variant="primary" onclick={runConsensusSync} disabled={syncing}>
							{#if syncing}<Spinner size={16} />{:else}Aggregate Live Sessions{/if}
						</Button>
					</div>
				</Card>
			</div>

			<div class="details-panel">
				{#if localPreview}
					<Card>
						<div class="panel">
							<h3>Local Preview (before submission)</h3>
							<div class="preview-box">
								<div class="preview-meta">
									<span>Participants: <strong>{localPreview.participants}</strong></span>
									<span>Total weight: <strong>{localPreview.totalWeight.toFixed(2)}</strong></span>
								</div>
								<div class="param-list">
									{#each Object.entries(localPreview.parameters) as [key, val]}
										<div class="param-row">
											<span class="p-key">{key}</span>
											<span class="p-val">{val.toFixed(4)}</span>
										</div>
									{/each}
								</div>
							</div>
							<div class="dp-box">
								<span class="dp-label">Laplacian noise preview</span>
								<span class="dp-val">b = {dpBudget.noiseScale.toFixed(3)} · ε = {dpBudget.epsilon.toFixed(2)}</span>
							</div>
							{#if convergence}
								<div class="conv-box">
									<span class="conv-label">Convergence since last round</span>
									<span class="conv-val">L2 = {convergence.l2Distance.toFixed(4)} · max Δ = {convergence.maxDelta.toFixed(4)}</span>
								</div>
							{/if}
						</div>
					</Card>
				{/if}

				<Card>
					<div class="panel">
						<h3>Global Protocol State</h3>
						{#if result}
							<div class="result-box">
								<div class="res-header">
									<strong>{result.protocol_id.toUpperCase()}</strong>
									<span class="evs">Avg EVS: {(result.avg_evs * 100).toFixed(1)}%</span>
								</div>
								<div class="param-list">
									{#each Object.entries(result.parameters) as [key, val]}
										<div class="param-row">
											<span class="p-key">{key}</span>
											<span class="p-val">{(val as number).toFixed(4)}</span>
										</div>
									{/each}
								</div>
								<p class="dp-notice">Consensus weights includes Laplacian Differential Privacy noise.</p>
							</div>
						{:else}
							<div class="empty">No active consensus. Initiate sync to view global weights.</div>
						{/if}
					</div>
				</Card>
			</div>
		</div>
	{/if}
</div>
</TierGate>

<style>
	.page { max-width: 960px; }
	header { margin-bottom: 1.5rem; }
	h2 { font-size: 1.5rem; font-weight: 700; color: var(--accent-purple); margin: 0; }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; }

	.grid { display: grid; grid-template-columns: 320px 1fr; gap: 1.5rem; }
	.panel { padding: 1.25rem; display: flex; flex-direction: column; gap: 1rem; }
	h3 { font-size: 0.875rem; font-weight: 600; text-transform: uppercase; color: var(--text-muted); margin: 0; }

	.status-rows { display: flex; flex-direction: column; gap: 0.75rem; margin-bottom: 0.5rem; }
	.status-row { display: flex; justify-content: space-between; align-items: center; }
	.label { font-size: 0.8125rem; color: var(--text-muted); }
	.val.accent { font-weight: 700; color: var(--accent-cyan); font-family: monospace; font-size: 1.125rem; }

	.result-box { background: var(--bg-primary); border: 1px solid var(--border); border-radius: var(--radius-md); padding: 1rem; display: flex; flex-direction: column; gap: 1rem; }
	.res-header { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid var(--border); padding-bottom: 0.5rem; }
	.evs { font-size: 0.8125rem; color: var(--accent-cyan); font-weight: 600; }
	
	.param-list { display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem; }
	.param-row { display: flex; justify-content: space-between; font-size: 0.75rem; background: var(--bg-card); padding: 0.375rem 0.5rem; border-radius: var(--radius-sm); }
	.p-key { color: var(--text-secondary); }
	.p-val { font-family: monospace; font-weight: 600; color: var(--accent-purple); }

	.preview-box { background: var(--bg-primary); border: 1px solid var(--border); border-radius: var(--radius-md); padding: 0.9rem; display: flex; flex-direction: column; gap: 0.6rem; }
	.preview-meta { display: flex; justify-content: space-between; font-size: 0.8rem; color: var(--text-secondary); }
	.preview-meta strong { color: var(--accent-purple); font-family: monospace; }
	.dp-box, .conv-box { display: flex; justify-content: space-between; font-size: 0.75rem; padding: 0.5rem 0.75rem; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--bg-card); }
	.dp-label, .conv-label { color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.04em; font-size: 0.65rem; }
	.dp-val, .conv-val { font-family: monospace; color: var(--accent-cyan); }
	.details-panel { display: flex; flex-direction: column; gap: 1rem; }
	.dp-notice { font-size: 0.6875rem; color: var(--text-muted); font-style: italic; margin: 0; }
	.empty { color: var(--text-muted); font-size: 0.875rem; text-align: center; padding: 2rem 0; }
	.center { display: flex; justify-content: center; padding: 4rem; }

	@media (max-width: 800px) { .grid { grid-template-columns: 1fr; } }
</style>
