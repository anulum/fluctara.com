<!--
  SPDX-License-Identifier: AGPL-3.0-or-later
  Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — Sessions Page
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import type { Session } from '$lib/types/api';
	import { sessionsApi } from '$lib/api/endpoints';
	import { addToast } from '$lib/stores/toast.svelte';
	import SessionTable from '$lib/components/sessions/SessionTable.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';
	import Button from '$lib/components/ui/Button.svelte';

	let sessions = $state<Session[]>([]);
	let loading = $state(true);

	onMount(async () => {
		await fetchSessions();
	});

	async function fetchSessions() {
		loading = true;
		try {
			sessions = await sessionsApi.list(50);
		} catch { /* API unavailable */ }
		loading = false;
	}

	async function deleteSession(id: string) {
		try {
			await sessionsApi.delete(id);
			sessions = sessions.filter(s => s.id !== id);
			addToast('Session deleted', 'info');
		} catch {
			addToast('Failed to delete session', 'error');
		}
	}
</script>

<svelte:head>
	<title>Sessions — Fluctara</title>
</svelte:head>

<div class="page">
	<div class="header-row">
		<h2>Sessions</h2>
		<a href="/app/player"><Button variant="primary" size="sm">New Session</Button></a>
	</div>

	{#if loading}
		<div class="center"><Spinner /></div>
	{:else if sessions.length === 0}
		<div class="empty">
			<p>No sessions yet. Start your first entrainment session.</p>
			<a href="/app/player"><Button variant="primary">Start Session</Button></a>
		</div>
	{:else}
		<SessionTable {sessions} ondelete={deleteSession} />
	{/if}
</div>

<style>
	.page { max-width: 900px; }

	.header-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 1.5rem;
	}

	h2 { font-size: 1.375rem; font-weight: 600; margin: 0; }

	.center { display: flex; justify-content: center; padding: 3rem; }

	.empty {
		text-align: center;
		padding: 3rem;
		color: var(--text-secondary);
	}

	.empty p { margin-bottom: 1rem; }
</style>
