<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Sleep Page
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { auth } from '$lib/stores/auth.svelte';
	import { sleepApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import TierGate from '$lib/components/ui/TierGate.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let sessions = $state<Record<string, unknown>[]>([]);
	let circadian = $state<Record<string, unknown> | null>(null);
	let stages = $state<Record<string, unknown>[]>([]);
	let recommendation = $state<Record<string, unknown> | null>(null);
	let loading = $state(true);
	let activeSession = $state<string | null>(null);

	onMount(async () => {
		const userId = auth.user?.id;
		await Promise.allSettled([
			sleepApi.sessions().then(s => { sessions = s; }),
			userId ? sleepApi.circadianProfile(userId).then(c => { circadian = c; }) : Promise.resolve(),
			sleepApi.stages().then(s => { stages = s; })
		]);
		loading = false;
	});

	async function startSleep(stage: string) {
		try {
			const res = await sleepApi.startSession(stage);
			activeSession = res.session_id as string;
			addToast(`Sleep session started (${stage})`, 'success');
		} catch { addToast('Failed to start', 'error'); }
	}

	async function stopSleep() {
		if (!activeSession) return;
		try {
			await sleepApi.stopSession(activeSession);
			activeSession = null;
			sessions = await sleepApi.sessions();
			addToast('Session stopped', 'info');
		} catch { addToast('Failed to stop', 'error'); }
	}

	let chronotype = $state('intermediate');
	let wakeTime = $state('07:00');
	let sleepTime = $state('23:00');

	async function saveCircadian() {
		try {
			await sleepApi.setCircadian({
				user_id: auth.user?.id ?? 'default',
				chronotype, wake_time: wakeTime, sleep_time: sleepTime
			});
			const userId = auth.user?.id;
			if (userId) circadian = await sleepApi.circadianProfile(userId);
			addToast('Circadian profile saved', 'success');
		} catch { addToast('Failed to save profile', 'error'); }
	}

	async function getRecommendation() {
		const userId = auth.user?.id;
		if (!userId) return;
		try {
			recommendation = await sleepApi.circadianRecommend(userId);
			addToast('Circadian recommendation loaded', 'success');
		} catch { addToast('No recommendation available', 'info'); }
	}
</script>

<svelte:head><title>Sleep — Fluctara</title></svelte:head>

<TierGate required="pro">
<div class="page">
	<h2>Sleep &amp; Circadian</h2>
	<p class="subtitle">Sleep stage entrainment, circadian profiling, and dream protocols</p>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<div class="grid-2">
			<section>
				<h3>Sleep Entrainment</h3>
				{#if activeSession}
					<Card>
						<div class="active-session">
							<Badge variant="success">Active</Badge>
							<p>Session in progress</p>
							<Button variant="danger" size="sm" onclick={stopSleep}>Stop</Button>
						</div>
					</Card>
				{:else}
					<div class="stage-grid">
						{#each ['N1', 'N2', 'N3', 'REM'] as stage}
							<Card hover>
								<div class="stage-card">
									<strong>{stage}</strong>
									<p class="stage-desc">
										{stage === 'N1' ? 'Light sleep onset' : stage === 'N2' ? 'Spindle-rich sleep' : stage === 'N3' ? 'Deep slow-wave' : 'Dream state'}
									</p>
									<Button variant="primary" size="sm" onclick={() => startSleep(stage)}>Start</Button>
								</div>
							</Card>
						{/each}
					</div>
				{/if}
			</section>

			<section>
				<h3>Circadian Profile</h3>
				<Card>
					<div class="circadian">
						{#if circadian}
							{#each Object.entries(circadian).filter(([k]) => k !== 'user_id') as [key, val]}
								<div class="circ-row">
									<span>{key.replace(/_/g, ' ')}</span>
									<span class="val">{val}</span>
								</div>
							{/each}
						{:else}
							<p class="empty">No circadian profile set.</p>
						{/if}
						<div class="circ-form">
							<div class="form-row">
								<label for="chrono">Chronotype:</label>
								<select id="chrono" bind:value={chronotype}>
									<option value="early">Early (Lion)</option>
									<option value="intermediate">Intermediate (Bear)</option>
									<option value="late">Late (Wolf)</option>
									<option value="irregular">Irregular (Dolphin)</option>
								</select>
							</div>
							<div class="form-row">
								<label for="wake">Wake:</label>
								<input id="wake" type="time" bind:value={wakeTime} />
							</div>
							<div class="form-row">
								<label for="bed">Sleep:</label>
								<input id="bed" type="time" bind:value={sleepTime} />
							</div>
							<div class="form-actions">
								<Button variant="primary" size="sm" onclick={saveCircadian}>Save</Button>
								<Button variant="secondary" size="sm" onclick={getRecommendation}>Recommend</Button>
							</div>
						</div>
					</div>
				</Card>
			</section>
		</div>

		{#if recommendation}
			<section>
				<h3>Circadian Recommendation</h3>
				<Card>
					<div class="circadian">
						{#each Object.entries(recommendation).filter(([k]) => k !== 'user_id').slice(0, 8) as [key, val]}
							<div class="circ-row">
								<span>{key.replace(/_/g, ' ')}</span>
								<span class="val">{typeof val === 'number' ? (val as number).toFixed(2) : String(val)}</span>
							</div>
						{/each}
					</div>
				</Card>
			</section>
		{/if}

		{#if sessions.length > 0}
			<section>
				<h3>Recent Sessions</h3>
				<div class="session-list">
					{#each sessions.slice(0, 10) as s}
						<Card>
							<div class="session-row">
								<span>{s.target_stage ?? '—'}</span>
								<span class="val">{s.duration_s ? `${Math.round(Number(s.duration_s) / 60)} min` : '—'}</span>
								<Badge>{s.status ?? 'completed'}</Badge>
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
	.stage-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; }
	.stage-card { padding: 1rem; display: flex; flex-direction: column; gap: 0.5rem; }
	.stage-desc { font-size: 0.8125rem; color: var(--text-secondary); margin: 0; }
	.active-session { padding: 1.5rem; text-align: center; display: flex; flex-direction: column; align-items: center; gap: 0.75rem; }
	.circadian { padding: 1rem; display: flex; flex-direction: column; gap: 0.5rem; }
	.circ-row { display: flex; justify-content: space-between; text-transform: capitalize; font-size: 0.875rem; }
	.val { font-weight: 600; font-family: monospace; }
	.session-list { display: flex; flex-direction: column; gap: 0.5rem; }
	.session-row { padding: 0.75rem; display: flex; justify-content: space-between; align-items: center; }
	.circ-form { margin-top: 0.75rem; padding-top: 0.75rem; border-top: 1px solid var(--border); display: flex; flex-direction: column; gap: 0.5rem; }
	.form-row { display: flex; align-items: center; gap: 0.5rem; font-size: 0.8125rem; }
	.form-row label { min-width: 80px; color: var(--text-secondary); }
	.form-row select, .form-row input { padding: 0.25rem 0.5rem; border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--bg-primary); color: var(--text-primary); font-size: 0.8125rem; }
	.form-actions { display: flex; gap: 0.5rem; }
	.empty { color: var(--text-muted); font-size: 0.8125rem; text-align: center; padding: 1rem; }
	.center { display: flex; justify-content: center; padding: 3rem; }
	@media (max-width: 768px) { .grid-2, .stage-grid { grid-template-columns: 1fr; } }
</style>
