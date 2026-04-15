<!--
  SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
  © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
  © Code 2020–2026 Miroslav Šotek. All rights reserved.
  ORCID: 0009-0009-3560-0851
  Contact: www.anulum.li | protoscience@anulum.li
  Fluctara — CCW Auth Entrypoint Route
-->
<script lang="ts">
	import { page } from '$app/stores';
	import AuthEntrypoint from '$lib/components/auth/AuthEntrypoint.svelte';

	let mode = $derived(($page.url.searchParams.get('tab') === 'register' ? 'register' : 'login') as 'login' | 'register');
</script>

<svelte:head>
	<title>CCW Access — Fluctara</title>
</svelte:head>

<AuthEntrypoint {mode} />
