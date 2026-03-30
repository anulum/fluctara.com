<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Dashboard Page
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import type { Session } from '$lib/types/api';
	import { sessionsApi, analyticsApi, discoveryApi } from '$lib/api/endpoints';
	import { auth } from '$lib/stores/auth.svelte';
	import { tier } from '$lib/stores/tier.svelte';
	import StatCard from '$lib/components/dashboard/StatCard.svelte';
	import RecentSessions from '$lib/components/dashboard/RecentSessions.svelte';
	import QuickStart from '$lib/components/dashboard/QuickStart.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let sessions = $state<Session[]>([]);
	let metrics = $state<Record<string, unknown> | null>(null);
	let readiness = $state<Record<string, unknown> | null>(null);
	let loading = $state(true);

	onMount(async () => {
		const userId = auth.user?.id;
		if (!userId) { loading = false; return; }

		const promises: Promise<void>[] = [
			sessionsApi.list(10).then(s => { sessions = s; }).catch(() => {}),
			analyticsApi.metrics(userId, 'week').then(m => { metrics = m; }).catch(() => {}),
			discoveryApi.readiness({
				prior_sleep_quality: 70,
				pre_hrv_rmssd: 35,
				chronotype_alignment: 0.7,
				estimated_stress: 0.4,
				days_since_last_session: 1,
				total_session_count: sessions.length,
				hour_of_day: new Date().getHours()
			}).then(r => { readiness = r; }).catch(() => {})
		];

		await Promise.allSettled(promises);
		loading = false;
	});

	let totalSessions = $derived(
		(metrics as Record<string, number>)?.sessions_completed ?? sessions.length
	);
	let avgEvs = $derived(() => {
		const val = (metrics as Record<string, number>)?.average_evs;
		if (val != null) return val.toFixed(0);
		const scored = sessions.filter(s => s.evs_avg != null);
		if (scored.length === 0) return '—';
		return (scored.reduce((a, s) => a + s.evs_avg!, 0) / scored.length).toFixed(0);
	});
	let totalMinutes = $derived(() => {
		const val = (metrics as Record<string, number>)?.total_duration_min;
		if (val != null) return Math.round(val);
		return Math.round(sessions.reduce((a, s) => a + s.duration_s, 0) / 60);
	});
	let readinessScore = $derived(() => {
		const score = (readiness as Record<string, number>)?.readiness_score;
		return score != null ? Math.round(score) : null;
	});
	let tierLabel = $derived(tier.current.charAt(0).toUpperCase() + tier.current.slice(1));
</script>

<svelte:head>
	<title>Dashboard — Fluctara</title>
</svelte:head>

<div class="dashboard">
	<div class="header-row">
		<h2>Welcome back{auth.user ? `, ${auth.user.display_name}` : ''}</h2>
		<Badge variant={tier.current === 'free' ? 'default' : 'success'}>{tierLabel}</Badge>
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<div class="stats">
			<StatCard label="Sessions" value={totalSessions} />
			<StatCard label="Avg EVS" value={avgEvs()} sub="out of 100" />
			<StatCard label="Total Time" value="{totalMinutes()} min" />
			{#if readinessScore() != null}
				<StatCard label="Readiness" value={readinessScore() ?? 0} sub="out of 100" />
			{/if}
		</div>

		<div class="grid">
			<RecentSessions {sessions} />
			<div class="side">
				<QuickStart />
				{#if tier.current === 'free'}
					<Card>
						<div class="upgrade-hint">
							<strong>Unlock more</strong>
							<p>Upgrade to Premium for analytics, biometrics, devices, and AI features.</p>
							<a href="/app/billing" class="upgrade-link">View plans</a>
						</div>
					</Card>
				{/if}
			</div>
		</div>
	{/if}
</div>

<style>
	.dashboard { max-width: 900px; }

	.header-row {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		margin-bottom: 1.5rem;
	}

	h2 {
		font-size: 1.375rem;
		font-weight: 600;
		margin: 0;
	}

	.stats {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
		gap: 1rem;
		margin-bottom: 1.5rem;
	}

	.grid {
		display: grid;
		grid-template-columns: 2fr 1fr;
		gap: 1rem;
	}

	.side {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	.center {
		display: flex;
		justify-content: center;
		padding: 3rem;
	}

	.upgrade-hint {
		text-align: center;
	}

	.upgrade-hint p {
		font-size: 0.8125rem;
		color: var(--text-secondary);
		margin: 0.5rem 0;
	}

	.upgrade-link {
		font-size: 0.8125rem;
		color: var(--accent-cyan);
	}

	@media (max-width: 768px) {
		.grid { grid-template-columns: 1fr; }
	}
</style>
