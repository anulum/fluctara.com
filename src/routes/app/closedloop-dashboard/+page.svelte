<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Closed-Loop Dashboard (biometric feedback adaptation engine)
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { closedLoopApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let status = $state<Record<string, unknown> | null>(null);
	let startResult = $state<Record<string, unknown> | null>(null);
	let loading = $state(true);
	let starting = $state(false);
	let stopping = $state(false);

	// Configurable adaptation rules
	let rules = $state([
		{ metric: 'hrv_rmssd', threshold: 30, action: 'increase_frequency' },
		{ metric: 'eeg_alpha', threshold: 0.5, action: 'maintain' },
		{ metric: 'coherence', threshold: 0.6, action: 'deepen' },
	]);

	onMount(async () => {
		await Promise.allSettled([
			closedLoopApi.status().then(r => { status = r; }).catch(() => {}),
		]);
		loading = false;
	});

	async function startLoop() {
		starting = true;
		try {
			startResult = await closedLoopApi.start(rules);
			status = await closedLoopApi.status();
			addToast('Closed-loop started', 'success');
		} catch { addToast('Start failed', 'error'); }
		starting = false;
	}

	async function stopLoop() {
		stopping = true;
		try {
			await closedLoopApi.stop();
			startResult = null;
			status = await closedLoopApi.status();
			addToast('Closed-loop stopped', 'info');
		} catch { addToast('Stop failed', 'error'); }
		stopping = false;
	}

	async function refreshStatus() {
		try {
			status = await closedLoopApi.status();
		} catch { addToast('Status unavailable', 'info'); }
	}

	function addRule() {
		rules = [...rules, { metric: 'stress', threshold: 0.5, action: 'reduce_intensity' }];
	}

	function removeRule(index: number) {
		rules = rules.filter((_, i) => i !== index);
	}

	let isActive = $derived(() => {
		if (!status) return false;
		return status.active === true || status.state === 'running';
	});
</script>

<svelte:head><title>Closed-Loop Dashboard — Fluctara</title></svelte:head>

<TierGate required="premium">
<div class="page">
	<div class="page-header">
		<div>
			<h2>Closed-Loop Dashboard</h2>
			<p class="subtitle">Real-time biometric feedback adaptation engine</p>
			<div style="display:flex; gap:0.5rem; flex-wrap:wrap; margin-top:0.75rem;">
				<a href="/app/workflows"><Button variant="secondary" size="sm">Workflows</Button></a>
				<a href="/app/clinical"><Button variant="secondary" size="sm">Clinical</Button></a>
				<a href="/app/biometrics"><Button variant="secondary" size="sm">Biometrics</Button></a>
				<a href="/app/evs-dashboard"><Button variant="ghost" size="sm">EVS Dashboard</Button></a>
				<a href="/app/monitor"><Button variant="ghost" size="sm">Monitor</Button></a>
				<a href="/app/calibration"><Button variant="ghost" size="sm">Calibration</Button></a>
				<a href="/app/cgm"><Button variant="ghost" size="sm">CGM</Button></a>
				<a href="/app/hardware"><Button variant="ghost" size="sm">Hardware</Button></a>
				<a href="/app/alerts"><Button variant="ghost" size="sm">Alerts</Button></a>
				<a href="/app/biofeedback"><Button variant="ghost" size="sm">Biofeedback</Button></a>
				<a href="/app/brain-health"><Button variant="ghost" size="sm">Brain Health</Button></a>
			</div>
		</div>
		<div class="header-actions">
			{#if isActive()}
				<Badge variant="success">Active</Badge>
				<Button variant="danger" size="sm" onclick={stopLoop} loading={stopping}>Stop</Button>
			{:else}
				<Badge variant="warning">Idle</Badge>
				<Button variant="primary" size="sm" onclick={startLoop} loading={starting}>Start</Button>
			{/if}
			<Button variant="secondary" size="sm" onclick={refreshStatus}>Refresh</Button>
		</div>
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<!-- Adaptation Rules -->
		<section>
			<h3>Adaptation Rules</h3>
			<Card>
				<div class="rules-panel">
					{#each rules as rule, i}
						<div class="rule-row">
							<select bind:value={rule.metric} class="rule-select">
								{#each ['hrv_rmssd', 'eeg_alpha', 'eeg_theta', 'coherence', 'stress', 'heart_rate'] as m}
									<option value={m}>{m.replace(/_/g, ' ')}</option>
								{/each}
							</select>
							<span class="rule-op">&ge;</span>
							<input type="number" bind:value={rule.threshold} min="0" max="200" step="0.1" class="rule-input" />
							<select bind:value={rule.action} class="rule-select">
								{#each ['increase_frequency', 'decrease_frequency', 'maintain', 'deepen', 'reduce_intensity', 'pause'] as a}
									<option value={a}>{a.replace(/_/g, ' ')}</option>
								{/each}
							</select>
							<button class="remove-btn" onclick={() => removeRule(i)}>×</button>
						</div>
					{/each}
					<Button variant="secondary" size="sm" onclick={addRule}>Add Rule</Button>
				</div>
			</Card>
		</section>

		<!-- Status -->
		{#if status}
			<section>
				<h3>Engine Status</h3>
				<Card>
					<div class="status-panel">
						{#each Object.entries(status).filter(([k]) => !k.startsWith('_')).slice(0, 10) as [key, val]}
							<div class="kv-row">
								<span class="kv-key">{key.replace(/_/g, ' ')}</span>
								<span class="kv-val">{typeof val === 'number' ? (val as number).toFixed(3) : typeof val === 'object' ? JSON.stringify(val).slice(0, 60) : String(val)}</span>
							</div>
						{/each}
					</div>
				</Card>
			</section>
		{/if}

		<!-- Start Result -->
		{#if startResult}
			<section>
				<h3>Session Info</h3>
				<Card>
					<div class="status-panel">
						{#each Object.entries(startResult).filter(([k]) => !k.startsWith('_')).slice(0, 8) as [key, val]}
							<div class="kv-row">
								<span class="kv-key">{key.replace(/_/g, ' ')}</span>
								<span class="kv-val">{typeof val === 'number' ? (val as number).toFixed(3) : String(val)}</span>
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
	.subtitle { color: var(--text-secondary); font-size: 0.875rem; }
	section { margin-bottom: 2rem; }
	.page-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 1.5rem; }
	.header-actions { display: flex; gap: 0.5rem; align-items: center; }

	.rules-panel { padding: 1.25rem; display: flex; flex-direction: column; gap: 0.5rem; }
	.rule-row { display: flex; align-items: center; gap: 0.5rem; }
	.rule-select {
		padding: 0.375rem 0.5rem; border: 1px solid var(--border); border-radius: var(--radius-md);
		background: var(--bg-primary); color: var(--text-primary); font-size: 0.8125rem; text-transform: capitalize;
	}
	.rule-op { font-size: 0.8125rem; color: var(--text-muted); }
	.rule-input {
		width: 70px; padding: 0.375rem 0.5rem; border: 1px solid var(--border); border-radius: var(--radius-md);
		background: var(--bg-primary); color: var(--text-primary); font-size: 0.8125rem; font-family: monospace;
	}
	.remove-btn { background: none; border: none; color: var(--text-muted); cursor: pointer; font-size: 1.125rem; padding: 0 0.25rem; }
	.remove-btn:hover { color: var(--accent-red); }

	.status-panel { padding: 1rem; display: flex; flex-direction: column; gap: 0.375rem; }
	.kv-row { display: flex; justify-content: space-between; font-size: 0.8125rem; text-transform: capitalize; }
	.kv-key { color: var(--text-muted); }
	.kv-val { font-weight: 600; font-family: monospace; max-width: 250px; overflow: hidden; text-overflow: ellipsis; }

	.center { display: flex; justify-content: center; padding: 3rem; }
	@media (max-width: 768px) { .rule-row { flex-wrap: wrap; } .page-header { flex-direction: column; gap: 0.5rem; } }
</style>
