<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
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
	import SessionTable from '$lib/components/sessions/SessionTable.svelte';
	import Spinner from '$lib/components/ui/Spinner.svelte';

	let sessions = $state<Session[]>([]);
	let loading = $state(true);

	onMount(async () => {
		try {
			sessions = await sessionsApi.list(50);
		} catch { /* API unavailable */ }
		loading = false;
	});
</script>

<svelte:head>
	<title>Sessions — Fluctara</title>
</svelte:head>

<div class="page">
	<h2>Sessions</h2>
	{#if loading}
		<div class="center"><Spinner /></div>
	{:else}
		<SessionTable {sessions} />
	{/if}
</div>

<style>
	.page { max-width: 900px; }
	h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 1.5rem; }
	.center { display: flex; justify-content: center; padding: 3rem; }
</style>
