<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Lazarus Protocol Page
-->
<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { lazarusApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let targets = $state<string[]>([]);
	let selectedTarget = $state('stress_reduction');
	let session = $state<Record<string, unknown> | null>(null);
	let loading = $state(true);
	let updating = $state(false);
	let updateTimer: ReturnType<typeof setInterval> | null = null;

	onMount(async () => {
		await Promise.allSettled([
			lazarusApi.targets().then(t => { targets = t; }),
			lazarusApi.session().then(s => {
				if (s.active) session = s;
			})
		]);
		loading = false;
	});

	async function startSession() {
		try {
			const result = await lazarusApi.startSession(selectedTarget);
			session = { active: true, ...result };
			startAutoUpdate();
			addToast('Lazarus session started', 'success');
		} catch { addToast('Failed to start session', 'error'); }
	}

	function startAutoUpdate() {
		if (updateTimer) return;
		updateTimer = setInterval(async () => {
			if (!session?.active) { stopAutoUpdate(); return; }
			updating = true;
			try {
				const result = await lazarusApi.update(0.1, 0.0);
				session = { ...session, ...result, active: true };
			} catch { /* continue */ }
			updating = false;
		}, 500);
	}

	function stopAutoUpdate() {
		if (updateTimer) { clearInterval(updateTimer); updateTimer = null; }
	}

	async function stopSession() {
		stopAutoUpdate();
		try {
			const summary = await lazarusApi.stopSession();
			session = null;
			addToast(`Session complete — Phi: ${summary.final_phi}`, 'info');
		} catch { addToast('Failed to stop session', 'error'); }
	}

	onDestroy(() => stopAutoUpdate());
</script>

<svelte:head><title>Lazarus Protocol — Fluctara</title></svelte:head>

<TierGate required="pro">
<div class="page">
	<h2>Lazarus Protocol</h2>
	<p class="subtitle">Consciousness-mediated healing via 16-layer SCPN phase synchronisation</p>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else if session?.active}
		<div class="active-session">
			<div class="session-header">
				<div>
					<h3>Active Session</h3>
					<span class="target-label">{session.target}</span>
				</div>
				<Badge variant={session.theurgic_mode ? 'success' : 'warning'}>
					{session.theurgic_mode ? 'Theurgic Mode' : 'Synchronising'}
				</Badge>
			</div>

			<div class="metrics-grid">
				<Card>
					<div class="metric">
						<span class="metric-label">Phi (Coherence)</span>
						<span class="metric-value" class:theurgic={Number(session.phi) >= 0.95}>
							{Number(session.phi ?? 0).toFixed(3)}
						</span>
						<div class="phi-bar"><div class="phi-fill" style:width="{Number(session.phi ?? 0) * 100}%"></div></div>
					</div>
				</Card>
				<Card>
					<div class="metric">
						<span class="metric-label">Healing Factor</span>
						<span class="metric-value">{Number(session.alpha_heal ?? 1).toFixed(2)}x</span>
					</div>
				</Card>
				<Card>
					<div class="metric">
						<span class="metric-label">VIBRANA Strength</span>
						<span class="metric-value">{(Number(session.vibrana_strength ?? 0) * 100).toFixed(0)}%</span>
					</div>
				</Card>
			</div>

			<Button variant="secondary" size="sm" onclick={stopSession}>End Session</Button>
		</div>
	{:else}
		<div class="start-panel">
			<Card>
				<div class="start-card">
					<h3>Start Healing Session</h3>
					<p class="info">Select a healing target and begin the Lazarus protocol. The engine will synchronise 16 SCPN layers towards global coherence.</p>
					<div class="target-select">
						<label for="target">Target:</label>
						<select id="target" bind:value={selectedTarget}>
							{#each targets.length > 0 ? targets : ['stress_reduction', 'wound_healing', 'immune_boost', 'cognitive_enhancement'] as t}
								<option value={t}>{t.replace(/_/g, ' ')}</option>
							{/each}
						</select>
					</div>
					<Button variant="primary" onclick={startSession}>Start Lazarus Protocol</Button>
				</div>
			</Card>
		</div>
	{/if}
</div>
</TierGate>

<style>
	.page { max-width: 700px; }
	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 0.25rem; }
	h3 { font-size: 1rem; font-weight: 600; margin-bottom: 0.5rem; }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; margin-bottom: 1.5rem; }
	.center { display: flex; justify-content: center; padding: 3rem; }

	.active-session { display: flex; flex-direction: column; gap: 1rem; }
	.session-header { display: flex; justify-content: space-between; align-items: flex-start; }
	.target-label { font-size: 0.8125rem; color: var(--text-secondary); text-transform: capitalize; }
	.metrics-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.75rem; }
	.metric { padding: 1rem; text-align: center; display: flex; flex-direction: column; gap: 0.25rem; }
	.metric-label { font-size: 0.625rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); }
	.metric-value { font-size: 1.5rem; font-weight: 700; font-variant-numeric: tabular-nums; }
	.metric-value.theurgic { color: var(--accent-amber); }
	.phi-bar { height: 4px; background: var(--bg-card); border-radius: 2px; overflow: hidden; border: 1px solid var(--border); }
	.phi-fill { height: 100%; background: linear-gradient(90deg, var(--accent-cyan), var(--accent-amber)); border-radius: 2px; transition: width 0.3s; }

	.start-card { padding: 1.5rem; display: flex; flex-direction: column; gap: 1rem; }
	.info { font-size: 0.875rem; color: var(--text-secondary); margin: 0; }
	.target-select { display: flex; align-items: center; gap: 0.5rem; }
	.target-select label { font-size: 0.875rem; color: var(--text-secondary); }
	.target-select select {
		padding: 0.375rem 0.75rem; border-radius: var(--radius-md);
		border: 1px solid var(--border); background: var(--bg-primary);
		color: var(--text-primary); font-size: 0.875rem; text-transform: capitalize;
	}

	@media (max-width: 768px) { .metrics-grid { grid-template-columns: 1fr; } }
</style>
