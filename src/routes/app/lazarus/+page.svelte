<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Lazarus Kuramoto Sync
-->
<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { lazarusApi } from '$lib/api/endpoints';
	import { biofeedback } from '$lib/stores/biofeedback.svelte';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let targets = $state<string[]>([]);
	let selectedTarget = $state('');
	let activeSession = $state<any>(null);
	let loading = $state(true);
	let interval: ReturnType<typeof setInterval> | null = null;
	const relatedStations = [
		{ href: '/app/fnirs', label: 'fNIRS' },
		{ href: '/app/biometrics', label: 'Biometrics' },
		{ href: '/app/monitor', label: 'Monitor' },
		{ href: '/app/crossmodal', label: 'Cross-Modal' },
		{ href: '/app/voice', label: 'Voice AI' },
		{ href: '/app/wellness', label: 'Wellness AI' },
		{ href: '/app/atlas', label: 'Body Atlas' },
		{ href: '/app/somatic', label: 'Somatic' }
	];

	onMount(async () => {
		try {
			targets = await lazarusApi.targets();
			if (targets.length > 0) selectedTarget = targets[0];
			activeSession = await lazarusApi.session();
			if (activeSession) startPolling();
		} catch {
			addToast('Failed to load Lazarus system', 'error');
		} finally {
			loading = false;
		}
	});

	async function startSession() {
		try {
			activeSession = await lazarusApi.startSession(selectedTarget);
			startPolling();
			addToast(`Lazarus sync started: ${selectedTarget}`, 'success');
		} catch {
			addToast('Failed to start Lazarus session', 'error');
		}
	}

	async function stopSession() {
		try {
			await lazarusApi.stopSession();
			activeSession = null;
			stopPolling();
			addToast('Lazarus sync stopped', 'info');
		} catch {
			addToast('Error stopping session', 'error');
		}
	}

	function startPolling() {
		if (interval) clearInterval(interval);
		interval = setInterval(async () => {
			try {
				const coh = biofeedback.hrv_rmssd ? 0.7 : 0.5;
				activeSession = await lazarusApi.update(0.5, coh);
			} catch { stopPolling(); }
		}, 1000);
	}

	function stopPolling() {
		if (interval) clearInterval(interval);
		interval = null;
	}

	onDestroy(stopPolling);
</script>

<svelte:head><title>Lazarus — Fluctara</title></svelte:head>

<TierGate required="pro">
	<div class="page">
	<h2>Lazarus System</h2>
	<p class="subtitle">Multi-scale Kuramoto synchronization for deep biological entrainment</p>
	<div class="top-actions">
		<a href="/app/scpn"><Button variant="secondary">Open SCPN</Button></a>
		{#each relatedStations as station}
			<a href={station.href}><Button variant="ghost">Open {station.label}</Button></a>
		{/each}
		<a href="/app/evs-dashboard"><Button variant="ghost">Open EVS Dashboard</Button></a>
	</div>

		{#if loading}
			<div class="center"><Spinner /></div>
		{:else}
			<div class="grid">
				<Card>
					<div class="panel">
						<h3>Session Control</h3>
						{#if !activeSession}
							<div class="field">
								<label for="target">Target State</label>
								<select id="target" bind:value={selectedTarget}>
									{#each targets as t}
										<option value={t}>{t.replace(/_/g, ' ').toUpperCase()}</option>
									{/each}
								</select>
							</div>
							<Button variant="primary" onclick={startSession} disabled={!selectedTarget}>
								Begin Lazarus Sync
							</Button>
						{:else}
							<div class="active-info">
								<Badge variant="success">Sync Active</Badge>
								<span class="target-name">{activeSession.target || selectedTarget}</span>
								<Button variant="secondary" onclick={stopSession}>Stop Session</Button>
							</div>
						{/if}
					</div>
				</Card>

				{#if activeSession}
					<Card>
						<div class="panel metrics">
							<h3>Real-time Dynamics</h3>
							<div class="metric-row">
								<span class="label">Order Parameter (R)</span>
								<span class="value accent">{(activeSession.r_global * 100).toFixed(1)}%</span>
							</div>
							<div class="progress-bg">
								<div class="progress-fill" style="width: {(activeSession.r_global * 100)}%"></div>
							</div>
							<div class="metric-row">
								<span class="label">Coupling Force</span>
								<span class="value">{activeSession.coupling_force?.toFixed(3) ?? '0.420'}</span>
							</div>
							<div class="metric-row">
								<span class="label">Steps</span>
								<span class="value">{activeSession.step_count}</span>
							</div>
						</div>
					</Card>
				{/if}
			</div>
		{/if}
	</div>
</TierGate>

<style>
	.page { max-width: 800px; }
	h2 { font-size: 1.5rem; font-weight: 700; margin: 0; color: var(--accent-purple); }
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; margin-bottom: 1.5rem; }
	.top-actions { display: flex; gap: 0.5rem; flex-wrap: wrap; margin-bottom: 1.25rem; }
	.grid { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
	.panel { padding: 1.5rem; display: flex; flex-direction: column; gap: 1rem; }
	h3 { font-size: 0.875rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); }
	.field { display: flex; flex-direction: column; gap: 0.375rem; }
	label { font-size: 0.75rem; color: var(--text-secondary); }
	select { 
		background: var(--bg-primary); border: 1px solid var(--border); color: var(--text-primary);
		padding: 0.5rem; border-radius: var(--radius-md); font-size: 0.875rem;
	}
	.active-info { display: flex; flex-direction: column; align-items: center; gap: 1rem; padding: 1rem 0; }
	.target-name { font-size: 1.125rem; font-weight: 700; color: var(--accent-cyan); text-transform: uppercase; }
	.metric-row { display: flex; justify-content: space-between; align-items: center; margin-top: 0.5rem; }
	.label { font-size: 0.8125rem; color: var(--text-muted); }
	.value { font-family: monospace; font-weight: 600; }
	.value.accent { color: var(--accent-cyan); font-size: 1.25rem; }
	.progress-bg { height: 8px; background: var(--bg-primary); border-radius: 4px; overflow: hidden; margin: 0.5rem 0; }
	.progress-fill { height: 100%; background: linear-gradient(90deg, var(--accent-cyan), var(--accent-purple)); transition: width 0.5s ease; }
	.center { display: flex; justify-content: center; padding: 4rem; }
	@media (max-width: 600px) { .grid { grid-template-columns: 1fr; } }
</style>
