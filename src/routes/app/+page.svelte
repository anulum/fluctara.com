<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Dashboard Page
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import type { Session } from '$lib/types/api';
	import { sessionsApi } from '$lib/api/endpoints';
	import { auth } from '$lib/stores/auth.svelte';
	import StatCard from '$lib/components/dashboard/StatCard.svelte';
	import RecentSessions from '$lib/components/dashboard/RecentSessions.svelte';
	import QuickStart from '$lib/components/dashboard/QuickStart.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let sessions = $state<Session[]>([]);
	let loading = $state(true);

	onMount(async () => {
		try {
			sessions = await sessionsApi.list(5);
		} catch { /* API unavailable */ }
		loading = false;
	});

	let totalSessions = $derived(sessions.length);
	let avgEvs = $derived(() => {
		const scored = sessions.filter(s => s.evs_avg != null);
		if (scored.length === 0) return '—';
		const avg = scored.reduce((a, s) => a + s.evs_avg!, 0) / scored.length;
		return avg.toFixed(0);
	});
	let totalMinutes = $derived(() => {
		const secs = sessions.reduce((a, s) => a + s.duration_s, 0);
		return Math.round(secs / 60);
	});
</script>

<svelte:head>
	<title>Dashboard — Fluctara</title>
</svelte:head>

<div class="dashboard">
	<h2>Welcome back{auth.user ? `, ${auth.user.display_name}` : ''}</h2>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<div class="stats">
			<StatCard label="Sessions" value={totalSessions} />
			<StatCard label="Avg EVS" value={avgEvs()} sub="out of 100" />
			<StatCard label="Total Time" value="{totalMinutes()} min" />
		</div>

		<div class="grid">
			<RecentSessions {sessions} />
			<QuickStart />
		</div>
	{/if}
</div>

<style>
	.dashboard {
		max-width: 900px;
	}

	h2 {
		font-size: 1.375rem;
		font-weight: 600;
		margin-bottom: 1.5rem;
	}

	.stats {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
		gap: 1rem;
		margin-bottom: 1.5rem;
	}

	.grid {
		display: grid;
		grid-template-columns: 2fr 1fr;
		gap: 1rem;
	}

	.center {
		display: flex;
		justify-content: center;
		padding: 3rem;
	}

	@media (max-width: 768px) {
		.grid { grid-template-columns: 1fr; }
	}
</style>
