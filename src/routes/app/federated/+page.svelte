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
	import { federatedApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let status = $state<any>(null);
	let loading = $state(true);
	let syncing = $state(false);
	let result = $state<any>(null);

	onMount(async () => {
		try {
			status = await federatedApi.status();
		} catch {
			addToast('Failed to connect to Global Evolution network', 'error');
		} finally {
			loading = false;
		}
	});

	async function runMockSync() {
		syncing = true;
		try {
			// Mock local updates from successful sessions
			const mockUpdates = [
				{ protocol_id: 'focus_gamma', parameters: { 'beta_carrier': 40.2, 'gamma_mod': 0.85 }, evs_score: 0.92 },
				{ protocol_id: 'focus_gamma', parameters: { 'beta_carrier': 39.8, 'gamma_mod': 0.78 }, evs_score: 0.88 },
				{ protocol_id: 'focus_gamma', parameters: { 'beta_carrier': 40.0, 'gamma_mod': 0.82 }, evs_score: 0.95 }
			];
			result = await federatedApi.aggregate(mockUpdates, 1.0);
			addToast('Global Protocol Consensus Updated', 'success');
		} catch {
			addToast('Synchronization failed', 'error');
		} finally {
			syncing = false;
		}
	}
</script>

<svelte:head><title>Global Evolution — Fluctara</title></svelte:head>

<TierGate required="pro">
<div class="page">
	<header>
		<h2>Global Protocol Evolution</h2>
		<p class="subtitle">Collective intelligence for the "God Protocol" via privacy-preserving Federated Learning</p>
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
						<Button variant="primary" onclick={runMockSync} disabled={syncing}>
							{#if syncing}<Spinner size={16} />{:else}Sync with Master Cluster{/if}
						</Button>
					</div>
				</Card>
			</div>

			<div class="details-panel">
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

	.dp-notice { font-size: 0.6875rem; color: var(--text-muted); font-style: italic; margin: 0; }
	.empty { color: var(--text-muted); font-size: 0.875rem; text-align: center; padding: 2rem 0; }
	.center { display: flex; justify-content: center; padding: 4rem; }

	@media (max-width: 800px) { .grid { grid-template-columns: 1fr; } }
</style>
